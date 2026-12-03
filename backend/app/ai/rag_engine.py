import hashlib
import io
import math
import os
import re
from typing import Dict, List, Tuple

from sqlalchemy.orm import Session

from app.core.security import sanitize_untrusted_text
from app.models.ai_docs import Document, DocumentChunk, DocumentEmbedding, DocumentVersion

EMBEDDING_DIM = 128

CLAUSE_KEYWORDS = {
    "leave": ["leave", "vacation", "pto", "sick", "casual", "earned", "holiday"],
    "expense_approval": ["expense", "reimbursement", "approval", "limit", "threshold", "sign-off", "receipt", "travel"],
    "procurement": ["purchase", "vendor", "supplier", "po", "procurement", "bid", "quote"],
    "payroll_benefits": ["salary", "payroll", "bonus", "allowance", "overtime", "benefit", "insurance", "health"],
    "working_hours": ["hours", "shift", "remote", "hybrid", "attendance", "late", "overtime"],
    "security_compliance": ["password", "mfa", "confidential", "gdpr", "retention", "audit", "access"],
    "termination_notice": ["notice", "termination", "probation", "resignation", "offboarding"],
}


def extract_text_from_bytes(filename: str, data: bytes) -> str:
    """Extract readable text from PDF, DOCX, TXT, CSV, or fallback UTF-8."""
    _, ext = os.path.splitext(filename.lower())
    if ext == ".pdf":
        try:
            import pdfplumber
            with pdfplumber.open(io.BytesIO(data)) as pdf:
                pages = [p.extract_text() or "" for p in pdf.pages]
            text = "\n".join(pages).strip()
            if text:
                return text
        except Exception:
            pass
    elif ext == ".docx":
        try:
            from docx import Document as DocxDocument
            doc = DocxDocument(io.BytesIO(data))
            parts = [p.text for p in doc.paragraphs if p.text.strip()]
            for table in doc.tables:
                for row in table.rows:
                    parts.append(" | ".join(c.text.strip() for c in row.cells))
            text = "\n".join(parts).strip()
            if text:
                return text
        except Exception:
            pass

    return data.decode("utf-8", errors="ignore").strip()


def classify_clause(text: str) -> str:
    lower = text.lower()
    best_cat = "general"
    best_hits = 0
    for cat, kws in CLAUSE_KEYWORDS.items():
        hits = sum(1 for kw in kws if kw in lower)
        if hits > best_hits:
            best_hits = hits
            best_cat = cat
    return best_cat


def extract_sections_and_clauses(text: str) -> List[Tuple[str, str, str]]:
    """Split document text into (section_number, clause_category, clause_text)."""
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    clauses: List[Tuple[str, str, str]] = []
    current_section = "1.0"
    buffer: List[str] = []

    section_re = re.compile(r"^(?:Section\s+)?(\d+(?:\.\d+)*)[:.)]?\s+(.*)$", re.IGNORECASE)

    for line in lines:
        m = section_re.match(line)
        if m:
            if buffer:
                body = " ".join(buffer).strip()
                if len(body) >= 15:
                    clauses.append((current_section, classify_clause(body), body))
                buffer = []
            current_section = m.group(1)
            rest = m.group(2).strip()
            if rest:
                buffer.append(rest)
        else:
            buffer.append(line)
            if len(" ".join(buffer)) > 480:
                body = " ".join(buffer).strip()
                clauses.append((current_section, classify_clause(body), body))
                buffer = []

    if buffer:
        body = " ".join(buffer).strip()
        if len(body) >= 10:
            clauses.append((current_section, classify_clause(body), body))

    if not clauses and text.strip():
        clauses.append(("1.0", classify_clause(text), text.strip()[:1000]))

    return clauses


def compute_embedding(text: str, dim: int = EMBEDDING_DIM) -> List[float]:
    """Deterministic feature-hashing + n-gram embedding (zero external network dependency)."""
    vec = [0.0] * dim
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    if not tokens:
        return vec
    grams = tokens + [f"{tokens[i]}_{tokens[i+1]}" for i in range(len(tokens) - 1)]
    for tok in grams:
        digest = hashlib.md5(tok.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:4], "little") % dim
        sign = 1.0 if (digest[4] % 2 == 0) else -1.0
        vec[idx] += sign

    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]


def cosine_similarity(a: List[float], b: List[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(y * y for y in b)) or 1.0
    return dot / (na * nb)


def index_document_version(db: Session, document: Document, version: DocumentVersion) -> int:
    """Chunk extracted text and store embeddings for RAG & Policy Intelligence."""
    db.query(DocumentChunk).filter(DocumentChunk.version_id == version.id).delete()
    safe_text = sanitize_untrusted_text(version.extracted_text)
    clauses = extract_sections_and_clauses(safe_text)
    for idx, (sec_no, cat, content) in enumerate(clauses):
        chunk = DocumentChunk(
            company_id=document.company_id,
            document_id=document.id,
            version_id=version.id,
            chunk_index=idx,
            section_number=sec_no,
            clause_category=cat,
            content=content,
        )
        db.add(chunk)
        db.flush()
        emb = DocumentEmbedding(
            company_id=document.company_id,
            chunk_id=chunk.id,
            model_name="local_hash_ngram_128",
            embedding_vector=compute_embedding(content),
        )
        db.add(emb)
    db.flush()
    return len(clauses)


def semantic_retrieve(
    db: Session,
    company_id: int,
    query: str,
    role_name: str,
    top_k: int = 5,
    exclude_document_id: int | None = None,
) -> List[Dict]:
    """Permission-aware, tenant-isolated semantic search over company document chunks."""
    q_vec = compute_embedding(query)
    q_tokens = set(re.findall(r"[a-z0-9]+", query.lower()))

    docs = {
        d.id: d
        for d in db.query(Document)
        .filter(Document.company_id == company_id, Document.is_deleted.is_(False))
        .all()
    }
    rows = (
        db.query(DocumentChunk, DocumentEmbedding)
        .join(DocumentEmbedding, DocumentEmbedding.chunk_id == DocumentChunk.id)
        .filter(DocumentChunk.company_id == company_id)
        .all()
    )
    scored = []
    for chunk, emb in rows:
        doc = docs.get(chunk.document_id)
        if not doc:
            continue
        if exclude_document_id and doc.id == exclude_document_id:
            continue
        if doc.allowed_roles and role_name not in doc.allowed_roles and role_name not in ("company_owner", "company_admin", "platform_super_admin"):
            continue
        sim = cosine_similarity(q_vec, emb.embedding_vector)
        c_tokens = set(re.findall(r"[a-z0-9]+", chunk.content.lower()))
        lexical = len(q_tokens & c_tokens) / (len(q_tokens) or 1)
        score = round(0.65 * sim + 0.35 * lexical, 4)
        scored.append(
            {
                "chunk_id": chunk.id,
                "document_id": doc.id,
                "document_title": doc.title,
                "category": doc.category,
                "section_number": chunk.section_number,
                "clause_category": chunk.clause_category,
                "content": chunk.content,
                "score": score,
            }
        )
    scored.sort(key=lambda x: x["score"], reverse=True)
    return scored[:top_k]
