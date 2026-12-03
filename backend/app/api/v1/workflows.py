from typing import Any, Dict
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import TenantContext, require_permission
from app.models.ai_docs import WorkflowDefinition, WorkflowExecution
from app.services.workflow_engine import (
    approve_workflow_execution,
    ensure_company_workflows,
    retry_workflow_execution,
    trigger_workflow,
)

router = APIRouter(prefix="/workflows", tags=["Workflow Automation"])


class WorkflowTriggerRequest(BaseModel):
    context_data: Dict[str, Any] = {}


class WorkflowDecisionRequest(BaseModel):
    decision: str = "approved"  # approved | rejected


@router.get("/definitions")
def list_workflows(ctx: TenantContext = Depends(require_permission("workflows:read")), db: Session = Depends(get_db)):
    assert ctx.company_id is not None
    wfs = ensure_company_workflows(db, ctx.company_id)
    db.commit()
    return [
        {
            "id": w.id,
            "key": w.key,
            "name": w.name,
            "description": w.description,
            "trigger_event": w.trigger_event,
            "approval_role": w.approval_role,
            "rules": w.rules,
            "steps": w.steps,
            "is_active": w.is_active,
        }
        for w in wfs
    ]


@router.get("/executions")
def list_executions(ctx: TenantContext = Depends(require_permission("workflows:read")), db: Session = Depends(get_db)):
    wfs = {w.id: w.name for w in db.query(WorkflowDefinition).filter(WorkflowDefinition.company_id == ctx.company_id).all()}
    rows = db.query(WorkflowExecution).filter(WorkflowExecution.company_id == ctx.company_id).order_by(WorkflowExecution.id.desc()).limit(50).all()
    return [
        {
            "id": e.id,
            "workflow_id": e.workflow_id,
            "workflow_name": wfs.get(e.workflow_id, "Workflow"),
            "status": e.status,
            "current_step": e.current_step,
            "retry_count": e.retry_count,
            "context_data": e.context_data,
            "step_logs": e.step_logs,
            "error_message": e.error_message,
            "created_at": e.created_at,
        }
        for e in rows
    ]


@router.post("/{workflow_id}/trigger")
def trigger_wf(
    workflow_id: int,
    payload: WorkflowTriggerRequest = WorkflowTriggerRequest(),
    ctx: TenantContext = Depends(require_permission("workflows:write")),
    db: Session = Depends(get_db),
):
    ex = trigger_workflow(db, ctx, workflow_id, payload.context_data)
    return {"execution_id": ex.id, "status": ex.status, "step_logs": ex.step_logs, "context_data": ex.context_data}


@router.post("/executions/{execution_id}/decision")
def decide_wf(
    execution_id: int,
    payload: WorkflowDecisionRequest,
    ctx: TenantContext = Depends(require_permission("workflows:write")),
    db: Session = Depends(get_db),
):
    ex = approve_workflow_execution(db, ctx, execution_id, payload.decision)
    return {"execution_id": ex.id, "status": ex.status, "context_data": ex.context_data}


@router.post("/executions/{execution_id}/retry")
def retry_wf(
    execution_id: int,
    ctx: TenantContext = Depends(require_permission("workflows:write")),
    db: Session = Depends(get_db),
):
    ex = retry_workflow_execution(db, ctx, execution_id)
    return {"execution_id": ex.id, "status": ex.status, "retry_count": ex.retry_count}
