from datetime import datetime
from typing import Any, Dict, Optional
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.base import SoftDeleteMixin, TenantMixin, TimestampMixin


class Document(Base, TimestampMixin, TenantMixin, SoftDeleteMixin):
    __tablename__ = "documents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(60), default="hr_policy", nullable=False, index=True)  # hr_policy | contract | rulebook | financial | sop
    doc_type: Mapped[str] = mapped_column(String(30), default="txt", nullable=False)
    owner_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    employee_id: Mapped[Optional[int]] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"), nullable=True)
    allowed_roles: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)  # empty = all company roles
    current_version_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_policy_analyzed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class DocumentVersion(Base, TimestampMixin, TenantMixin):
    __tablename__ = "document_versions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(500), nullable=False)
    checksum_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    extracted_text: Mapped[str] = mapped_column(Text, default="", nullable=False)
    uploaded_by_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)


class DocumentChunk(Base, TimestampMixin, TenantMixin):
    __tablename__ = "document_chunks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    version_id: Mapped[int] = mapped_column(ForeignKey("document_versions.id", ondelete="CASCADE"), nullable=False, index=True)
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    section_number: Mapped[str] = mapped_column(String(60), default="1.0", nullable=False)
    clause_category: Mapped[str] = mapped_column(String(80), default="general", nullable=False, index=True)
    content: Mapped[str] = mapped_column(Text, nullable=False)


class DocumentEmbedding(Base, TimestampMixin, TenantMixin):
    __tablename__ = "document_embeddings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    chunk_id: Mapped[int] = mapped_column(ForeignKey("document_chunks.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    model_name: Mapped[str] = mapped_column(String(100), default="local_tfidf_256", nullable=False)
    embedding_vector: Mapped[list[float]] = mapped_column(JSON, nullable=False)


class PolicyFinding(Base, TimestampMixin, TenantMixin):
    __tablename__ = "policy_findings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    related_document_id: Mapped[Optional[int]] = mapped_column(ForeignKey("documents.id", ondelete="SET NULL"), nullable=True)
    document_name: Mapped[str] = mapped_column(String(255), nullable=False)
    related_document_name: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    section_number: Mapped[str] = mapped_column(String(60), nullable=False)
    related_section_number: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    finding_type: Mapped[str] = mapped_column(String(60), nullable=False, index=True)  # direct_contradiction | numerical_inconsistency | date_conflict | eligibility_conflict | benefit_contradiction | approval_limit_conflict | ambiguity | missing_definition
    original_clause: Mapped[str] = mapped_column(Text, nullable=False)
    conflicting_clause: Mapped[str] = mapped_column(Text, default="", nullable=False)
    conflict_explanation: Mapped[str] = mapped_column(Text, nullable=False)
    severity: Mapped[str] = mapped_column(String(20), default="medium", nullable=False, index=True)  # low | medium | high | critical
    confidence_score: Mapped[float] = mapped_column(Numeric(4, 2), default=0.85, nullable=False)
    business_impact: Mapped[str] = mapped_column(Text, nullable=False)
    suggested_resolution: Mapped[str] = mapped_column(Text, nullable=False)
    review_status: Mapped[str] = mapped_column(String(30), default="open", nullable=False, index=True)  # open | acknowledged | resolved | dismissed


class PolicyReview(Base, TimestampMixin, TenantMixin):
    __tablename__ = "policy_reviews"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    finding_id: Mapped[int] = mapped_column(ForeignKey("policy_findings.id", ondelete="CASCADE"), nullable=False, index=True)
    reviewer_user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    decision: Mapped[str] = mapped_column(String(30), nullable=False)  # acknowledged | resolved | dismissed
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)


class AIConversation(Base, TimestampMixin, TenantMixin):
    __tablename__ = "ai_conversations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(200), default="New Copilot Session", nullable=False)


class AIMessage(Base, TimestampMixin, TenantMixin):
    __tablename__ = "ai_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    conversation_id: Mapped[int] = mapped_column(ForeignKey("ai_conversations.id", ondelete="CASCADE"), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(20), nullable=False)  # user | assistant
    content: Mapped[str] = mapped_column(Text, nullable=False)
    citations: Mapped[list[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    chart_data: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    follow_ups: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)


class AIAgent(Base, TimestampMixin, TenantMixin):
    __tablename__ = "ai_agents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    agent_key: Mapped[str] = mapped_column(String(50), nullable=False, index=True)  # hr | finance | procurement | project | compliance
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    allowed_tools: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    last_run_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    last_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class WorkflowDefinition(Base, TimestampMixin, TenantMixin):
    __tablename__ = "workflow_definitions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    key: Mapped[str] = mapped_column(String(60), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    trigger_event: Mapped[str] = mapped_column(String(80), nullable=False)
    approval_role: Mapped[str] = mapped_column(String(80), default="company_admin", nullable=False)
    rules: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    steps: Mapped[list[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    max_retries: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class WorkflowExecution(Base, TimestampMixin, TenantMixin):
    __tablename__ = "workflow_executions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    workflow_id: Mapped[int] = mapped_column(ForeignKey("workflow_definitions.id", ondelete="CASCADE"), nullable=False, index=True)
    triggered_by_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    approved_by_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="running", nullable=False, index=True)  # running | awaiting_approval | completed | failed | rejected
    current_step: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    retry_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    context_data: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    step_logs: Mapped[list[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class Notification(Base, TimestampMixin, TenantMixin):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    severity: Mapped[str] = mapped_column(String(20), default="warning", nullable=False)  # info | warning | critical
    category: Mapped[str] = mapped_column(String(60), default="proactive_ai", nullable=False)
    title: Mapped[str] = mapped_column(String(220), nullable=False)
    what_happened: Mapped[str] = mapped_column(Text, nullable=False)
    why_it_matters: Mapped[str] = mapped_column(Text, nullable=False)
    supporting_data: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    recommended_action: Mapped[str] = mapped_column(Text, nullable=False)
    responsible_department: Mapped[str] = mapped_column(String(100), nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)


class AuditLog(Base, TimestampMixin):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    company_id: Mapped[Optional[int]] = mapped_column(ForeignKey("companies.id", ondelete="SET NULL"), nullable=True, index=True)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    action: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    resource_type: Mapped[str] = mapped_column(String(80), nullable=False)
    resource_id: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="success", nullable=False)
    ip_address: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    details: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
