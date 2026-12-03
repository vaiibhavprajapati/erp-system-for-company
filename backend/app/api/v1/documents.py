import os
from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.ai.rag_engine import extract_text_from_bytes, index_document_version
from app.core.database import get_db
from app.core.deps import TenantContext, record_audit, require_permission
from app.core.security import validate_upload_file
from app.core.storage import storage_service
from app.models.ai_docs import Document, DocumentVersion

router = APIRouter(prefix="/documents", tags=["Document Management"])


def _can_access_doc(doc: Document, ctx: TenantContext) -> bool:
    if ctx.is_super_admin or ctx.role_name in ("company_owner", "company_admin"):
        return True
    if not doc.allowed_roles:
        return True
    return ctx.role_name in doc.allowed_roles


@router.get("/")
def list_documents(
    category: str | None = None,
    q: str | None = None,
    ctx: TenantContext = Depends(require_permission("documents:read")),
    db: Session = Depends(get_db),
):
    query = db.query(Document).filter(Document.company_id == ctx.company_id, Document.is_deleted.is_(False))
    if category:
        query = query.filter(Document.category == category)
    docs = query.order_by(Document.updated_at.desc()).all()

    results = []
    for d in docs:
        if not _can_access_doc(d, ctx):
            continue
        latest_ver = (
            db.query(DocumentVersion)
            .filter(DocumentVersion.document_id == d.id, DocumentVersion.version_number == d.current_version_number)
            .first()
        )
        if q:
            ql = q.lower()
            haystack = f"{d.title} {d.category} {latest_ver.extracted_text if latest_ver else ''}".lower()
            if ql not in haystack:
                continue
        results.append(
            {
                "id": d.id,
                "title": d.title,
                "category": d.category,
                "doc_type": d.doc_type,
                "current_version_number": d.current_version_number,
                "allowed_roles": d.allowed_roles,
                "is_policy_analyzed": d.is_policy_analyzed,
                "file_name": latest_ver.file_name if latest_ver else "",
                "size_bytes": latest_ver.size_bytes if latest_ver else 0,
                "excerpt": (latest_ver.extracted_text[:280] if latest_ver else ""),
                "updated_at": d.updated_at,
            }
        )
    return results


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_document(
    title: str = Form(...),
    category: str = Form("hr_policy"),
    allowed_roles: str = Form(""),
    document_id: int | None = Form(default=None),
    file: UploadFile = File(...),
    ctx: TenantContext = Depends(require_permission("documents:write")),
    db: Session = Depends(get_db),
):
    assert ctx.company_id is not None
    content, filename, checksum = await validate_upload_file(file)
    _, ext = os.path.splitext(filename.lower())
    extracted_text = extract_text_from_bytes(filename, content)
    storage_key = storage_service.save_bytes(ctx.company_id, filename, content, file.content_type or "application/octet-stream")
    roles_list = [r.strip() for r in allowed_roles.split(",") if r.strip()]

    if document_id:
        doc = db.query(Document).filter(Document.id == document_id, Document.company_id == ctx.company_id, Document.is_deleted.is_(False)).first()
        if not doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
        doc.current_version_number += 1
        doc.is_policy_analyzed = False
        ver_num = doc.current_version_number
    else:
        doc = Document(
            company_id=ctx.company_id,
            title=title,
            category=category,
            doc_type=ext.lstrip(".") or "txt",
            owner_user_id=ctx.user.id,
            allowed_roles=roles_list,
            current_version_number=1,
        )
        db.add(doc)
        db.flush()
        ver_num = 1

    version = DocumentVersion(
        company_id=ctx.company_id,
        document_id=doc.id,
        version_number=ver_num,
        file_name=filename,
        storage_key=storage_key,
        checksum_sha256=checksum,
        size_bytes=len(content),
        extracted_text=extracted_text,
        uploaded_by_user_id=ctx.user.id,
    )
    db.add(version)
    db.flush()

    chunks_indexed = index_document_version(db, doc, version)
    record_audit(
        db,
        action="document_uploaded",
        resource_type="document",
        resource_id=doc.id,
        company_id=ctx.company_id,
        user_id=ctx.user.id,
        details={"version": ver_num, "filename": filename, "chunks_indexed": chunks_indexed},
    )
    db.commit()
    return {
        "id": doc.id,
        "title": doc.title,
        "version": ver_num,
        "chunks_indexed": chunks_indexed,
        "extracted_preview": extracted_text[:300],
    }


@router.get("/{document_id}/content")
def get_document_content(
    document_id: int,
    ctx: TenantContext = Depends(require_permission("documents:read")),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id, Document.company_id == ctx.company_id, Document.is_deleted.is_(False)).first()
    if not doc or not _can_access_doc(doc, ctx):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found or access denied")

    versions = (
        db.query(DocumentVersion)
        .filter(DocumentVersion.document_id == doc.id)
        .order_by(DocumentVersion.version_number.desc())
        .all()
    )
    latest = versions[0] if versions else None
    return {
        "id": doc.id,
        "title": doc.title,
        "category": doc.category,
        "current_version_number": doc.current_version_number,
        "extracted_text": latest.extracted_text if latest else "",
        "versions": [
            {"version_number": v.version_number, "file_name": v.file_name, "checksum_sha256": v.checksum_sha256, "created_at": v.created_at}
            for v in versions
        ],
    }


@router.get("/{document_id}/download")
def download_document(
    document_id: int,
    ctx: TenantContext = Depends(require_permission("documents:read")),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id, Document.company_id == ctx.company_id, Document.is_deleted.is_(False)).first()
    if not doc or not _can_access_doc(doc, ctx):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found or access denied")

    ver = (
        db.query(DocumentVersion)
        .filter(DocumentVersion.document_id == doc.id, DocumentVersion.version_number == doc.current_version_number)
        .first()
    )
    if not ver:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document version missing")
    raw = storage_service.read_bytes(ver.storage_key)
    if raw is None:
        raw = ver.extracted_text.encode("utf-8")
    return Response(
        content=raw,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{ver.file_name}"'},
    )


@router.delete("/{document_id}")
def delete_document(
    document_id: int,
    ctx: TenantContext = Depends(require_permission("documents:write")),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id, Document.company_id == ctx.company_id, Document.is_deleted.is_(False)).first()
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Document not found")
    doc.is_deleted = True
    record_audit(db, action="document_deleted", resource_type="document", resource_id=doc.id, company_id=ctx.company_id, user_id=ctx.user.id)
    db.commit()
    return {"ok": True}
