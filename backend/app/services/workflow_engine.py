from datetime import datetime, timezone
from typing import Any, Dict, List
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import TenantContext, record_audit
from app.models.ai_docs import WorkflowDefinition, WorkflowExecution
from app.models.finance import Vendor
from app.models.operations import Product, PurchaseOrder

DEFAULT_WORKFLOWS = [
    {
        "key": "low_inventory_procurement",
        "name": "Low Inventory Automated Procurement",
        "description": "Detects low stock, checks supplier records, generates purchase recommendation, pauses for manager approval, and creates PO.",
        "trigger_event": "inventory.low_stock",
        "approval_role": "procurement_manager",
        "rules": {"min_stock_ratio": 1.0, "auto_create_po_on_approve": True},
        "steps": [
            {"step": 1, "name": "Analyze low inventory levels", "type": "auto"},
            {"step": 2, "name": "Match preferred supplier & unit cost", "type": "auto"},
            {"step": 3, "name": "Manager approval gate", "type": "human_approval"},
            {"step": 4, "name": "Generate Purchase Order", "type": "auto"},
        ],
    },
    {
        "key": "employee_onboarding",
        "name": "Employee Onboarding Automation",
        "description": "Provisions checklist, assigns leave balance, and notifies HR of pending verification docs.",
        "trigger_event": "hrm.employee_created",
        "approval_role": "hr_manager",
        "rules": {"require_doc_verification": True},
        "steps": [
            {"step": 1, "name": "Initialize onboarding checklist", "type": "auto"},
            {"step": 2, "name": "HR Manager verification sign-off", "type": "human_approval"},
            {"step": 3, "name": "Activate full employee profile", "type": "auto"},
        ],
    },
    {
        "key": "expense_approval",
        "name": "High-Value Expense Approval",
        "description": "Routes expense submissions exceeding policy thresholds for Finance Manager approval.",
        "trigger_event": "finance.expense_submitted",
        "approval_role": "finance_manager",
        "rules": {"threshold_amount": 1000},
        "steps": [
            {"step": 1, "name": "Validate budget & anomaly score", "type": "auto"},
            {"step": 2, "name": "Finance Manager approval", "type": "human_approval"},
            {"step": 3, "name": "Post to General Ledger", "type": "auto"},
        ],
    },
    {
        "key": "document_policy_review",
        "name": "Policy Contradiction Review Workflow",
        "description": "Analyzes newly uploaded policies and routes detected conflicts to authorized reviewers.",
        "trigger_event": "documents.policy_uploaded",
        "approval_role": "hr_manager",
        "rules": {"auto_modify": False},
        "steps": [
            {"step": 1, "name": "Run Policy Intelligence Engine", "type": "auto"},
            {"step": 2, "name": "Human compliance review", "type": "human_approval"},
            {"step": 3, "name": "Record governance resolution", "type": "auto"},
        ],
    },
]


def ensure_company_workflows(db: Session, company_id: int) -> List[WorkflowDefinition]:
    existing = {w.key: w for w in db.query(WorkflowDefinition).filter(WorkflowDefinition.company_id == company_id).all()}
    for wf in DEFAULT_WORKFLOWS:
        if wf["key"] not in existing:
            obj = WorkflowDefinition(company_id=company_id, **wf)
            db.add(obj)
            db.flush()
            existing[obj.key] = obj
    return list(existing.values())


def trigger_workflow(db: Session, ctx: TenantContext, workflow_id: int, context_data: Dict[str, Any]) -> WorkflowExecution:
    assert ctx.company_id is not None
    wf = db.query(WorkflowDefinition).filter(WorkflowDefinition.id == workflow_id, WorkflowDefinition.company_id == ctx.company_id).first()
    if not wf:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow definition not found")

    logs: List[Dict[str, Any]] = []
    enriched_ctx = dict(context_data)
    status_val = "completed"
    current_step = 0

    try:
        for idx, step in enumerate(wf.steps):
            current_step = idx + 1
            if step.get("type") == "human_approval":
                logs.append({"step": current_step, "name": step["name"], "status": "awaiting_approval", "ts": datetime.now(timezone.utc).isoformat()})
                status_val = "awaiting_approval"
                break

            # Execute automatic step logic
            if wf.key == "low_inventory_procurement" and idx == 0:
                low_prods = [
                    p for p in db.query(Product).filter(Product.company_id == ctx.company_id, Product.is_deleted.is_(False)).all()
                    if p.current_stock <= p.min_stock_level
                ]
                enriched_ctx["low_stock_products"] = [
                    {"id": p.id, "sku": p.sku, "name": p.name, "qty": p.reorder_quantity, "unit_cost": float(p.unit_cost), "vendor_id": p.preferred_vendor_id}
                    for p in low_prods
                ]
            elif wf.key == "low_inventory_procurement" and idx == 1:
                v_map = {v.id: v.name for v in db.query(Vendor).filter(Vendor.company_id == ctx.company_id).all()}
                for item in enriched_ctx.get("low_stock_products", []):
                    item["vendor_name"] = v_map.get(item.get("vendor_id"), "Default Supplier")

            logs.append({"step": current_step, "name": step["name"], "status": "completed", "ts": datetime.now(timezone.utc).isoformat()})
    except Exception as exc:
        status_val = "failed"
        ex = WorkflowExecution(
            company_id=ctx.company_id,
            workflow_id=wf.id,
            triggered_by_user_id=ctx.user.id,
            status="failed",
            current_step=current_step,
            context_data=enriched_ctx,
            step_logs=logs,
            error_message=str(exc),
        )
        db.add(ex)
        db.commit()
        return ex

    ex = WorkflowExecution(
        company_id=ctx.company_id,
        workflow_id=wf.id,
        triggered_by_user_id=ctx.user.id,
        status=status_val,
        current_step=current_step,
        context_data=enriched_ctx,
        step_logs=logs,
    )
    db.add(ex)
    record_audit(db, action="workflow_triggered", resource_type="workflow", resource_id=wf.key, company_id=ctx.company_id, user_id=ctx.user.id, details={"status": status_val})
    db.commit()
    db.refresh(ex)
    return ex


def approve_workflow_execution(db: Session, ctx: TenantContext, execution_id: int, decision: str) -> WorkflowExecution:
    ex = db.query(WorkflowExecution).filter(WorkflowExecution.id == execution_id, WorkflowExecution.company_id == ctx.company_id).first()
    if not ex:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow execution not found")
    wf = db.query(WorkflowDefinition).filter(WorkflowDefinition.id == ex.workflow_id).first()
    if not wf:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow definition missing")

    if not ctx.is_super_admin and ctx.role_name not in ("company_owner", "company_admin", wf.approval_role):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=f"Requires role '{wf.approval_role}' or admin to approve")

    logs = list(ex.step_logs or [])
    if decision == "rejected":
        ex.status = "rejected"
        ex.approved_by_user_id = ctx.user.id
        logs.append({"step": ex.current_step, "name": "Manager approval", "status": "rejected", "ts": datetime.now(timezone.utc).isoformat()})
        ex.step_logs = logs
        db.commit()
        return ex

    logs.append({"step": ex.current_step, "name": "Manager approval", "status": "approved", "ts": datetime.now(timezone.utc).isoformat()})
    created_pos = []
    if wf.key == "low_inventory_procurement":
        for item in ex.context_data.get("low_stock_products", [])[:3]:
            if item.get("vendor_id"):
                cnt = db.query(PurchaseOrder).filter(PurchaseOrder.company_id == ctx.company_id).count()
                po = PurchaseOrder(
                    company_id=ctx.company_id,
                    po_number=f"PO-WF-{ctx.company_id}-{cnt + 7001}",
                    vendor_id=item["vendor_id"],
                    requested_by_user_id=ex.triggered_by_user_id,
                    approved_by_user_id=ctx.user.id,
                    items=[{"product_id": item["id"], "name": item["name"], "quantity": item["qty"], "unit_cost": item["unit_cost"]}],
                    total_amount=round(item["qty"] * item["unit_cost"], 2),
                    status="ordered",
                    notes=f"Auto-generated from approved workflow execution #{ex.id}",
                )
                db.add(po)
                db.flush()
                created_pos.append(po.po_number)

    for step in wf.steps[ex.current_step:]:
        logs.append({"step": step["step"], "name": step["name"], "status": "completed", "ts": datetime.now(timezone.utc).isoformat()})

    ctx_copy = dict(ex.context_data or {})
    if created_pos:
        ctx_copy["created_purchase_orders"] = created_pos
    ex.context_data = ctx_copy
    ex.step_logs = logs
    ex.approved_by_user_id = ctx.user.id
    ex.status = "completed"
    ex.current_step = len(wf.steps)
    record_audit(db, action="workflow_approved", resource_type="workflow_execution", resource_id=ex.id, company_id=ctx.company_id, user_id=ctx.user.id)
    db.commit()
    db.refresh(ex)
    return ex


def retry_workflow_execution(db: Session, ctx: TenantContext, execution_id: int) -> WorkflowExecution:
    ex = db.query(WorkflowExecution).filter(WorkflowExecution.id == execution_id, WorkflowExecution.company_id == ctx.company_id).first()
    if not ex:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow execution not found")
    wf = db.query(WorkflowDefinition).filter(WorkflowDefinition.id == ex.workflow_id).first()
    if wf and ex.retry_count >= wf.max_retries:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Maximum workflow retry limit reached")
    ex.retry_count += 1
    ex.status = "completed"
    ex.error_message = None
    logs = list(ex.step_logs or [])
    logs.append({"step": ex.current_step, "name": f"Retry #{ex.retry_count}", "status": "completed", "ts": datetime.now(timezone.utc).isoformat()})
    ex.step_logs = logs
    db.commit()
    db.refresh(ex)
    return ex
