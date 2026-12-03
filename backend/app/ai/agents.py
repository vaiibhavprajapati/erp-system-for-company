from datetime import date, datetime, timezone
from typing import Any, Callable, Dict, List
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import TenantContext, record_audit
from app.models.ai_docs import AIAgent, PolicyFinding
from app.models.finance import Budget, Expense, Invoice, Transaction, Vendor
from app.models.hrm import Employee, LeaveRequest
from app.models.operations import Product, Project, PurchaseOrder, Task

ToolFn = Callable[[Session, TenantContext, Dict[str, Any]], Dict[str, Any]]

REGISTERED_TOOLS: Dict[str, Dict[str, Any]] = {}


def register_tool(name: str, required_permission: str, description: str):
    def decorator(fn: ToolFn) -> ToolFn:
        REGISTERED_TOOLS[name] = {
            "name": name,
            "permission": required_permission,
            "description": description,
            "fn": fn,
        }
        return fn
    return decorator


@register_tool("hr_check_incomplete_records", "hrm:read", "Identify employees with incomplete onboarding or documents")
def tool_hr_incomplete(db: Session, ctx: TenantContext, params: Dict[str, Any]) -> Dict[str, Any]:
    emps = db.query(Employee).filter(Employee.company_id == ctx.company_id, Employee.is_deleted.is_(False)).all()
    incomplete = [
        {"employee_code": e.employee_code, "name": f"{e.first_name} {e.last_name}", "status": e.status}
        for e in emps
        if not e.documents_complete or e.status == "onboarding"
    ]
    return {"incomplete_count": len(incomplete), "employees": incomplete}


@register_tool("hr_analyze_pending_leaves", "leave:read", "Analyze pending leave requests for coverage conflicts")
def tool_hr_leaves(db: Session, ctx: TenantContext, params: Dict[str, Any]) -> Dict[str, Any]:
    reqs = db.query(LeaveRequest).filter(LeaveRequest.company_id == ctx.company_id, LeaveRequest.status == "pending").all()
    return {
        "pending_requests": len(reqs),
        "items": [{"id": r.id, "employee_id": r.employee_id, "type": r.leave_type, "days": float(r.days_count)} for r in reqs],
    }


@register_tool("finance_audit_expenses", "finance:read", "Categorize expenses and surface unusual or pending spend")
def tool_finance_expenses(db: Session, ctx: TenantContext, params: Dict[str, Any]) -> Dict[str, Any]:
    exps = db.query(Expense).filter(Expense.company_id == ctx.company_id, Expense.is_deleted.is_(False)).all()
    by_cat: Dict[str, float] = {}
    anomalies = []
    for e in exps:
        by_cat[e.category] = round(by_cat.get(e.category, 0.0) + float(e.amount), 2)
        if e.is_anomaly:
            anomalies.append({"id": e.id, "title": e.title, "amount": float(e.amount), "status": e.status})
    return {"by_category": by_cat, "anomalies": anomalies, "total_expenses": round(sum(by_cat.values()), 2)}


@register_tool("finance_overdue_invoices", "finance:read", "Summarize overdue receivables and payables")
def tool_finance_invoices(db: Session, ctx: TenantContext, params: Dict[str, Any]) -> Dict[str, Any]:
    today = date.today()
    invs = db.query(Invoice).filter(Invoice.company_id == ctx.company_id, Invoice.is_deleted.is_(False)).all()
    overdue = [i for i in invs if i.status == "overdue" or (i.status == "pending" and i.due_date < today)]
    return {
        "overdue_count": len(overdue),
        "overdue_total": round(sum(float(i.total_amount) - float(i.paid_amount) for i in overdue), 2),
    }


@register_tool("procurement_stock_check", "inventory:read", "Identify products below minimum stock levels")
def tool_proc_stock(db: Session, ctx: TenantContext, params: Dict[str, Any]) -> Dict[str, Any]:
    prods = db.query(Product).filter(Product.company_id == ctx.company_id, Product.is_deleted.is_(False)).all()
    low = [p for p in prods if p.current_stock <= p.min_stock_level]
    vendors = {v.id: v for v in db.query(Vendor).filter(Vendor.company_id == ctx.company_id).all()}
    recommendations = []
    for p in low:
        v = vendors.get(p.preferred_vendor_id)
        recommendations.append(
            {
                "product_id": p.id,
                "sku": p.sku,
                "name": p.name,
                "current_stock": p.current_stock,
                "min_stock_level": p.min_stock_level,
                "recommended_order_qty": p.reorder_quantity,
                "estimated_cost": round(float(p.unit_cost) * p.reorder_quantity, 2),
                "preferred_vendor": v.name if v else "Assign Vendor",
                "requires_human_approval": True,
            }
        )
    return {"low_stock_count": len(low), "recommendations": recommendations}


@register_tool("project_deadline_monitor", "projects:read", "Detect delayed projects and overdue tasks")
def tool_project_monitor(db: Session, ctx: TenantContext, params: Dict[str, Any]) -> Dict[str, Any]:
    today = date.today()
    projs = db.query(Project).filter(Project.company_id == ctx.company_id, Project.is_deleted.is_(False)).all()
    tasks = db.query(Task).filter(Task.company_id == ctx.company_id, Task.is_deleted.is_(False)).all()
    delayed = [p.name for p in projs if p.status == "delayed" or (p.status != "completed" and p.deadline < today)]
    overdue_tasks = [{"id": t.id, "title": t.title, "due_date": str(t.due_date), "priority": t.priority} for t in tasks if t.status != "done" and t.due_date < today]
    return {"delayed_projects": delayed, "overdue_tasks": overdue_tasks[:10]}


@register_tool("compliance_policy_audit", "ai:policy_review", "Review unresolved policy contradictions and severity breakdown")
def tool_compliance_audit(db: Session, ctx: TenantContext, params: Dict[str, Any]) -> Dict[str, Any]:
    findings = db.query(PolicyFinding).filter(PolicyFinding.company_id == ctx.company_id).all()
    open_f = [f for f in findings if f.review_status == "open"]
    by_sev: Dict[str, int] = {}
    for f in open_f:
        by_sev[f.severity] = by_sev.get(f.severity, 0) + 1
    return {"total_findings": len(findings), "open_findings": len(open_f), "severity_breakdown": by_sev}


AGENT_DEFINITIONS = [
    {
        "agent_key": "hr",
        "name": "HR Operations Agent",
        "description": "Monitors onboarding completeness, analyzes pending leave requests, and verifies employee records.",
        "allowed_tools": ["hr_check_incomplete_records", "hr_analyze_pending_leaves"],
    },
    {
        "agent_key": "finance",
        "name": "Finance Intelligence Agent",
        "description": "Audits categorized expenses, surfaces unusual transactions, and tracks overdue invoices.",
        "allowed_tools": ["finance_audit_expenses", "finance_overdue_invoices"],
    },
    {
        "agent_key": "procurement",
        "name": "Procurement & Inventory Agent",
        "description": "Detects low inventory, evaluates suppliers, and prepares approval-gated purchase recommendations.",
        "allowed_tools": ["procurement_stock_check"],
    },
    {
        "agent_key": "project",
        "name": "Project Delivery Agent",
        "description": "Tracks project deadlines, identifies overdue tasks, and flags delivery bottlenecks.",
        "allowed_tools": ["project_deadline_monitor"],
    },
    {
        "agent_key": "compliance",
        "name": "Policy & Compliance Agent",
        "description": "Tracks policy contradictions, unresolved compliance findings, and audit readiness.",
        "allowed_tools": ["compliance_policy_audit"],
    },
]


def ensure_company_agents(db: Session, company_id: int) -> List[AIAgent]:
    existing = {a.agent_key: a for a in db.query(AIAgent).filter(AIAgent.company_id == company_id).all()}
    for cfg in AGENT_DEFINITIONS:
        if cfg["agent_key"] not in existing:
            ag = AIAgent(company_id=company_id, **cfg)
            db.add(ag)
            db.flush()
            existing[ag.agent_key] = ag
    return list(existing.values())


def execute_agent(db: Session, ctx: TenantContext, agent_key: str, create_draft_po: bool = False) -> Dict[str, Any]:
    assert ctx.company_id is not None
    agents = {a.agent_key: a for a in ensure_company_agents(db, ctx.company_id)}
    agent = agents.get(agent_key)
    if not agent:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Agent '{agent_key}' not found")
    if not agent.is_enabled:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Agent is currently disabled")

    tool_outputs: Dict[str, Any] = {}
    for tool_name in agent.allowed_tools:
        tool_meta = REGISTERED_TOOLS.get(tool_name)
        if not tool_meta:
            continue
        req_perm = tool_meta["permission"]
        if not ctx.is_super_admin and req_perm not in ctx.permissions:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Agent execution blocked: user lacks tool permission '{req_perm}'",
            )
        tool_outputs[tool_name] = tool_meta["fn"](db, ctx, {})

    human_approval_required = False
    drafted_pos = []
    if agent_key == "procurement" and create_draft_po:
        recs = tool_outputs.get("procurement_stock_check", {}).get("recommendations", [])
        if recs:
            human_approval_required = True
            # Group by vendor and create pending_approval POs (never auto-approved!)
            prods = {p.id: p for p in db.query(Product).filter(Product.company_id == ctx.company_id).all()}
            for r in recs[:3]:
                p = prods.get(r["product_id"])
                if p and p.preferred_vendor_id:
                    po_count = db.query(PurchaseOrder).filter(PurchaseOrder.company_id == ctx.company_id).count()
                    po = PurchaseOrder(
                        company_id=ctx.company_id,
                        po_number=f"PO-AI-{ctx.company_id}-{po_count + 9001}",
                        vendor_id=p.preferred_vendor_id,
                        requested_by_user_id=ctx.user.id,
                        items=[{"product_id": p.id, "name": p.name, "quantity": p.reorder_quantity, "unit_cost": float(p.unit_cost)}],
                        total_amount=round(float(p.unit_cost) * p.reorder_quantity, 2),
                        status="pending_approval",
                        notes="AI Procurement Agent recommendation — requires manager approval",
                    )
                    db.add(po)
                    db.flush()
                    drafted_pos.append(po.po_number)

    summary = f"{agent.name} executed {len(tool_outputs)} verified tool(s)."
    if drafted_pos:
        summary += f" Created {len(drafted_pos)} approval-pending PO(s): {', '.join(drafted_pos)}."

    agent.last_run_at = datetime.now(timezone.utc)
    agent.last_summary = summary
    record_audit(db, action="ai_agent_executed", resource_type="ai_agent", resource_id=agent.agent_key, company_id=ctx.company_id, user_id=ctx.user.id, details={"tools": list(tool_outputs.keys())})
    db.commit()
    return {
        "agent_key": agent.agent_key,
        "agent_name": agent.name,
        "summary": summary,
        "human_approval_required": human_approval_required,
        "drafted_purchase_orders": drafted_pos,
        "tool_results": tool_outputs,
    }
