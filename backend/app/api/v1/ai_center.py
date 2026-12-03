from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.ai.agents import ensure_company_agents, execute_agent
from app.ai.copilot import run_business_copilot
from app.ai.llm_provider import get_provider_status
from app.ai.monitoring import run_proactive_monitoring
from app.ai.policy_engine import analyze_company_policies
from app.ai.predictive_ml import (
    detect_unusual_transactions,
    forecast_cash_flow_and_expenses,
    predict_inventory_demand,
    predict_project_delays_and_workload,
)
from app.core.database import get_db
from app.core.deps import TenantContext, record_audit, require_permission
from app.models.ai_docs import AIConversation, AIMessage, Notification, PolicyFinding, PolicyReview

router = APIRouter(prefix="/ai", tags=["AI Intelligence Center"])


class CopilotQueryRequest(BaseModel):
    question: str
    conversation_id: Optional[int] = None


class PolicyAnalyzeRequest(BaseModel):
    document_id: Optional[int] = None


class PolicyReviewRequest(BaseModel):
    decision: str  # acknowledged | resolved | dismissed
    notes: str = ""


class AgentRunRequest(BaseModel):
    create_draft_po: bool = False


@router.get("/provider-status")
def provider_status(ctx: TenantContext = Depends(require_permission("ai:copilot"))):
    return get_provider_status()


@router.get("/copilot/conversations")
def list_conversations(ctx: TenantContext = Depends(require_permission("ai:copilot")), db: Session = Depends(get_db)):
    convs = (
        db.query(AIConversation)
        .filter(AIConversation.company_id == ctx.company_id, AIConversation.user_id == ctx.user.id)
        .order_by(AIConversation.id.desc())
        .all()
    )
    return [{"id": c.id, "title": c.title, "updated_at": c.updated_at} for c in convs]


@router.get("/copilot/conversations/{conversation_id}/messages")
def get_conversation_messages(
    conversation_id: int,
    ctx: TenantContext = Depends(require_permission("ai:copilot")),
    db: Session = Depends(get_db),
):
    conv = (
        db.query(AIConversation)
        .filter(AIConversation.id == conversation_id, AIConversation.company_id == ctx.company_id, AIConversation.user_id == ctx.user.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    msgs = db.query(AIMessage).filter(AIMessage.conversation_id == conv.id).order_by(AIMessage.id.asc()).all()
    return [
        {
            "id": m.id,
            "role": m.role,
            "content": m.content,
            "citations": m.citations,
            "chart_data": m.chart_data,
            "follow_ups": m.follow_ups,
            "created_at": m.created_at,
        }
        for m in msgs
    ]


@router.post("/copilot/ask")
def ask_copilot(
    payload: CopilotQueryRequest,
    ctx: TenantContext = Depends(require_permission("ai:copilot")),
    db: Session = Depends(get_db),
):
    assert ctx.company_id is not None
    conv = None
    if payload.conversation_id:
        conv = (
            db.query(AIConversation)
            .filter(AIConversation.id == payload.conversation_id, AIConversation.company_id == ctx.company_id, AIConversation.user_id == ctx.user.id)
            .first()
        )
    if not conv:
        conv = AIConversation(company_id=ctx.company_id, user_id=ctx.user.id, title=payload.question[:80])
        db.add(conv)
        db.flush()

    db.add(AIMessage(company_id=ctx.company_id, conversation_id=conv.id, role="user", content=payload.question))
    result = run_business_copilot(db, ctx, payload.question)
    assistant_msg = AIMessage(
        company_id=ctx.company_id,
        conversation_id=conv.id,
        role="assistant",
        content=result["answer"],
        citations=result.get("citations", []),
        chart_data=result.get("chart_data"),
        follow_ups=result.get("follow_ups", []),
    )
    db.add(assistant_msg)
    db.commit()
    return {"conversation_id": conv.id, **result}


@router.post("/policy/analyze")
def run_policy_analysis(
    payload: PolicyAnalyzeRequest,
    ctx: TenantContext = Depends(require_permission("ai:policy_analyze")),
    db: Session = Depends(get_db),
):
    assert ctx.company_id is not None
    findings = analyze_company_policies(db, ctx.company_id, payload.document_id)
    record_audit(db, action="policy_analysis_run", resource_type="policy_finding", company_id=ctx.company_id, user_id=ctx.user.id, details={"findings_detected": len(findings)})
    db.commit()
    return {"findings_detected": len(findings)}


@router.get("/policy/findings")
def list_policy_findings(
    severity: str | None = None,
    review_status: str | None = None,
    ctx: TenantContext = Depends(require_permission("documents:read")),
    db: Session = Depends(get_db),
):
    q = db.query(PolicyFinding).filter(PolicyFinding.company_id == ctx.company_id)
    if severity:
        q = q.filter(PolicyFinding.severity == severity)
    if review_status:
        q = q.filter(PolicyFinding.review_status == review_status)
    rows = q.order_by(PolicyFinding.id.desc()).all()
    return [
        {
            "id": f.id,
            "document_id": f.document_id,
            "related_document_id": f.related_document_id,
            "document_name": f.document_name,
            "related_document_name": f.related_document_name,
            "section_number": f.section_number,
            "related_section_number": f.related_section_number,
            "finding_type": f.finding_type,
            "original_clause": f.original_clause,
            "conflicting_clause": f.conflicting_clause,
            "conflict_explanation": f.conflict_explanation,
            "severity": f.severity,
            "confidence_score": float(f.confidence_score),
            "business_impact": f.business_impact,
            "suggested_resolution": f.suggested_resolution,
            "review_status": f.review_status,
        }
        for f in rows
    ]


@router.post("/policy/findings/{finding_id}/review")
def review_policy_finding(
    finding_id: int,
    payload: PolicyReviewRequest,
    ctx: TenantContext = Depends(require_permission("ai:policy_review")),
    db: Session = Depends(get_db),
):
    assert ctx.company_id is not None
    finding = db.query(PolicyFinding).filter(PolicyFinding.id == finding_id, PolicyFinding.company_id == ctx.company_id).first()
    if not finding:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Finding not found")
    if payload.decision not in ("acknowledged", "resolved", "dismissed"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="decision must be acknowledged, resolved, or dismissed")

    finding.review_status = payload.decision
    db.add(PolicyReview(company_id=ctx.company_id, finding_id=finding.id, reviewer_user_id=ctx.user.id, decision=payload.decision, notes=payload.notes))
    record_audit(db, action="policy_finding_reviewed", resource_type="policy_finding", resource_id=finding.id, company_id=ctx.company_id, user_id=ctx.user.id, details={"decision": payload.decision})
    db.commit()
    return {"id": finding.id, "review_status": finding.review_status}


@router.get("/agents")
def list_agents(ctx: TenantContext = Depends(require_permission("ai:agents")), db: Session = Depends(get_db)):
    assert ctx.company_id is not None
    agents = ensure_company_agents(db, ctx.company_id)
    db.commit()
    return [
        {
            "id": a.id,
            "agent_key": a.agent_key,
            "name": a.name,
            "description": a.description,
            "allowed_tools": a.allowed_tools,
            "is_enabled": a.is_enabled,
            "last_run_at": a.last_run_at,
            "last_summary": a.last_summary,
        }
        for a in agents
    ]


@router.post("/agents/{agent_key}/run")
def run_agent(
    agent_key: str,
    payload: AgentRunRequest = AgentRunRequest(),
    ctx: TenantContext = Depends(require_permission("ai:agents")),
    db: Session = Depends(get_db),
):
    return execute_agent(db, ctx, agent_key, create_draft_po=payload.create_draft_po)


@router.get("/predictive")
def predictive_intelligence(ctx: TenantContext = Depends(require_permission("ai:predictive")), db: Session = Depends(get_db)):
    assert ctx.company_id is not None
    return {
        "cash_flow_forecast": forecast_cash_flow_and_expenses(db, ctx.company_id),
        "inventory_demand": predict_inventory_demand(db, ctx.company_id),
        **predict_project_delays_and_workload(db, ctx.company_id),
        "unusual_transactions": detect_unusual_transactions(db, ctx.company_id),
    }


@router.post("/monitoring/scan")
def scan_monitoring(ctx: TenantContext = Depends(require_permission("ai:monitoring")), db: Session = Depends(get_db)):
    assert ctx.company_id is not None
    alerts = run_proactive_monitoring(db, ctx.company_id, persist=True)
    return {"alerts_detected": len(alerts), "alerts": alerts}


@router.get("/notifications")
def list_notifications(ctx: TenantContext = Depends(require_permission("hrm:read")), db: Session = Depends(get_db)):
    rows = (
        db.query(Notification)
        .filter(Notification.company_id == ctx.company_id)
        .order_by(Notification.is_read.asc(), Notification.id.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": n.id,
            "severity": n.severity,
            "category": n.category,
            "title": n.title,
            "what_happened": n.what_happened,
            "why_it_matters": n.why_it_matters,
            "supporting_data": n.supporting_data,
            "recommended_action": n.recommended_action,
            "responsible_department": n.responsible_department,
            "is_read": n.is_read,
            "created_at": n.created_at,
        }
        for n in rows
    ]


@router.post("/notifications/{notification_id}/read")
def mark_notification_read(notification_id: int, ctx: TenantContext = Depends(require_permission("hrm:read")), db: Session = Depends(get_db)):
    n = db.query(Notification).filter(Notification.id == notification_id, Notification.company_id == ctx.company_id).first()
    if n:
        n.is_read = True
        db.commit()
    return {"ok": True}
