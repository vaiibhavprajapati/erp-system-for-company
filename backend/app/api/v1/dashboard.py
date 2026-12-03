from datetime import date
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import TenantContext, require_tenant_company
from app.models.ai_docs import Document, PolicyFinding, WorkflowExecution
from app.models.finance import Expense, Invoice, Transaction
from app.models.hrm import Attendance, Department, Employee, LeaveRequest
from app.models.operations import Product, Project, PurchaseOrder

router = APIRouter(prefix="/dashboard", tags=["Executive Dashboard & Global Search"])


@router.get("/executive")
def executive_dashboard(ctx: TenantContext = Depends(require_tenant_company), db: Session = Depends(get_db)):
    assert ctx.company_id is not None
    cid = ctx.company_id
    today = date.today()
    this_month = today.strftime("%Y-%m")

    employees = db.query(Employee).filter(Employee.company_id == cid, Employee.is_deleted.is_(False)).all()
    today_att = db.query(Attendance).filter(Attendance.company_id == cid, Attendance.work_date == today).all()

    txs = db.query(Transaction).filter(Transaction.company_id == cid).all()
    monthly_rev = sum(float(t.amount) for t in txs if t.tx_type == "income" and t.transaction_date.strftime("%Y-%m") == this_month)
    monthly_exp = sum(float(t.amount) for t in txs if t.tx_type in ("expense", "vendor_payment", "payroll") and t.transaction_date.strftime("%Y-%m") == this_month)
    if monthly_rev == 0:
        monthly_rev = sum(float(t.amount) for t in txs if t.tx_type == "income")
    if monthly_exp == 0:
        monthly_exp = sum(float(t.amount) for t in txs if t.tx_type in ("expense", "vendor_payment", "payroll"))

    invoices = db.query(Invoice).filter(Invoice.company_id == cid, Invoice.is_deleted.is_(False)).all()
    pending_invoices = [i for i in invoices if i.status in ("pending", "overdue")]
    overdue_invoices = [i for i in pending_invoices if i.status == "overdue" or i.due_date < today]

    projects = db.query(Project).filter(Project.company_id == cid, Project.is_deleted.is_(False)).all()
    delayed_projects = [p for p in projects if p.status == "delayed" or (p.status != "completed" and p.deadline < today)]

    products = db.query(Product).filter(Product.company_id == cid, Product.is_deleted.is_(False)).all()
    low_stock = [p for p in products if p.current_stock <= p.min_stock_level]

    open_conflicts = db.query(PolicyFinding).filter(PolicyFinding.company_id == cid, PolicyFinding.review_status == "open").count()
    pending_leaves = db.query(LeaveRequest).filter(LeaveRequest.company_id == cid, LeaveRequest.status == "pending").count()
    pending_expenses = db.query(Expense).filter(Expense.company_id == cid, Expense.status == "pending").count()
    pending_pos = db.query(PurchaseOrder).filter(PurchaseOrder.company_id == cid, PurchaseOrder.status == "pending_approval").count()
    pending_wfs = db.query(WorkflowExecution).filter(WorkflowExecution.company_id == cid, WorkflowExecution.status == "awaiting_approval").count()

    # Department performance breakdown
    depts = db.query(Department).filter(Department.company_id == cid, Department.is_deleted.is_(False)).all()
    exps = db.query(Expense).filter(Expense.company_id == cid, Expense.is_deleted.is_(False)).all()
    dept_perf = []
    for d in depts:
        headcount = sum(1 for e in employees if e.department_id == d.id)
        dept_spend = round(sum(float(e.amount) for e in exps if e.department_id == d.id), 2)
        dept_projs = [p for p in projects if p.department_id == d.id]
        avg_prog = round(sum(p.progress_percent for p in dept_projs) / len(dept_projs), 1) if dept_projs else 100.0
        dept_perf.append({"department": d.name, "headcount": headcount, "expenses": dept_spend, "project_progress": avg_prog})

    # Monthly cash flow chart series
    monthly_map: dict[str, dict[str, float]] = {}
    for t in sorted(txs, key=lambda x: x.transaction_date):
        m = t.transaction_date.strftime("%Y-%m")
        if m not in monthly_map:
            monthly_map[m] = {"month": m, "revenue": 0.0, "expenses": 0.0}  # type: ignore[assignment]
        if t.tx_type == "income":
            monthly_map[m]["revenue"] = round(monthly_map[m]["revenue"] + float(t.amount), 2)
        else:
            monthly_map[m]["expenses"] = round(monthly_map[m]["expenses"] + float(t.amount), 2)

    # Data-backed AI Insights Panel
    insights = []
    sorted_months = sorted(monthly_map.keys())
    if len(sorted_months) >= 2:
        prev_exp = monthly_map[sorted_months[-2]]["expenses"]
        curr_exp = monthly_map[sorted_months[-1]]["expenses"]
        if prev_exp > 0:
            diff_pct = round(((curr_exp - prev_exp) / prev_exp) * 100, 1)
            direction = "increased" if diff_pct > 0 else "decreased"
            insights.append({
                "severity": "warning" if diff_pct > 10 else "info",
                "message": f"Operating expenses {direction} by {abs(diff_pct)}% in {sorted_months[-1]} (${curr_exp:,.0f}) vs {sorted_months[-2]} (${prev_exp:,.0f}).",
                "source": "finance.transactions",
            })
    if low_stock:
        insights.append({
            "severity": "warning",
            "message": f"{len(low_stock)} product(s) are at or below minimum stock levels ({', '.join(p.name for p in low_stock[:3])}).",
            "source": "inventory.products",
        })
    if delayed_projects:
        insights.append({
            "severity": "danger",
            "message": f"{len(delayed_projects)} project(s) have missed or are behind scheduled deadlines ({', '.join(p.code for p in delayed_projects[:3])}).",
            "source": "projects.projects",
        })
    if open_conflicts:
        insights.append({
            "severity": "danger",
            "message": f"{open_conflicts} unresolved policy contradiction(s) require compliance review.",
            "source": "ai.policy_findings",
        })
    if overdue_invoices:
        insights.append({
            "severity": "warning",
            "message": f"{len(overdue_invoices)} invoice(s) are currently overdue for collection or settlement.",
            "source": "finance.invoices",
        })

    return {
        "kpis": {
            "total_employees": len(employees),
            "attendance_today": len(today_att),
            "monthly_revenue": round(monthly_rev, 2),
            "monthly_expenses": round(monthly_exp, 2),
            "pending_invoices": len(pending_invoices),
            "overdue_invoices": len(overdue_invoices),
            "active_projects": len([p for p in projects if p.status != "completed"]),
            "delayed_projects": len(delayed_projects),
            "total_skus": len(products),
            "low_stock_count": len(low_stock),
            "unresolved_policy_conflicts": open_conflicts,
            "pending_approvals": pending_leaves + pending_expenses + pending_pos + pending_wfs,
        },
        "department_performance": dept_perf,
        "revenue_vs_expenses": list(monthly_map.values()),
        "ai_insights": insights,
    }


@router.get("/search")
def global_search(q: str, ctx: TenantContext = Depends(require_tenant_company), db: Session = Depends(get_db)):
    cid = ctx.company_id
    ql = q.strip().lower()
    if not ql:
        return []
    hits = []
    for e in db.query(Employee).filter(Employee.company_id == cid, Employee.is_deleted.is_(False)).all():
        name = f"{e.first_name} {e.last_name}"
        if ql in name.lower() or ql in e.employee_code.lower():
            hits.append({"type": "Employee", "title": f"{name} ({e.employee_code})", "route": "/hrm"})
    for p in db.query(Project).filter(Project.company_id == cid, Project.is_deleted.is_(False)).all():
        if ql in p.name.lower() or ql in p.code.lower():
            hits.append({"type": "Project", "title": f"{p.code} — {p.name}", "route": "/projects"})
    for prod in db.query(Product).filter(Product.company_id == cid, Product.is_deleted.is_(False)).all():
        if ql in prod.name.lower() or ql in prod.sku.lower():
            hits.append({"type": "Product", "title": f"{prod.sku} — {prod.name}", "route": "/inventory"})
    for doc in db.query(Document).filter(Document.company_id == cid, Document.is_deleted.is_(False)).all():
        if ql in doc.title.lower() or ql in doc.category.lower():
            hits.append({"type": "Document", "title": doc.title, "route": "/documents"})
    return hits[:15]
