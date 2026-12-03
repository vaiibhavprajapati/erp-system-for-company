from datetime import date
from typing import Any, Dict, List
from sqlalchemy.orm import Session

from app.ai.llm_provider import get_llm_provider
from app.ai.rag_engine import semantic_retrieve
from app.core.deps import TenantContext
from app.core.security import detect_prompt_injection, sanitize_untrusted_text
from app.models.ai_docs import PolicyFinding
from app.models.finance import Expense, Invoice
from app.models.hrm import Department, Employee, LeaveRequest
from app.models.operations import Product, Project
from app.services.saas_service import increment_ai_usage


def run_business_copilot(db: Session, ctx: TenantContext, question: str) -> Dict[str, Any]:
    """
    Permission-aware, database-grounded AI Business Copilot.
    Routes queries to verified ERP datasets and RAG chunks; never fabricates figures.
    """
    assert ctx.company_id is not None
    if detect_prompt_injection(question):
        return {
            "answer": "Request blocked by AI security guardrails: unsafe instruction-override pattern detected. Please ask a standard business intelligence or ERP question.",
            "citations": [],
            "chart_data": None,
            "follow_ups": ["Show me this month's company expenses", "Which projects are delayed?"],
        }

    clean_q = sanitize_untrusted_text(question)
    ql = clean_q.lower()
    increment_ai_usage(db, ctx.company_id)

    citations: List[Dict[str, Any]] = []
    chart_data: Dict[str, Any] | None = None
    facts: List[str] = []
    follow_ups: List[str] = []

    def has_perm(p: str) -> bool:
        return ctx.is_super_admin or p in ctx.permissions

    # 1. Expenses / Department Spend
    if any(k in ql for k in ("expense", "spend", "spending", "cost", "budget")):
        if not has_perm("finance:read"):
            return {"answer": "Access denied: you do not have `finance:read` permission to view company expenses.", "citations": [], "chart_data": None, "follow_ups": []}
        exps = db.query(Expense).filter(Expense.company_id == ctx.company_id, Expense.is_deleted.is_(False)).all()
        depts = {d.id: d.name for d in db.query(Department).filter(Department.company_id == ctx.company_id).all()}
        this_month = date.today().strftime("%Y-%m")
        monthly_exps = [e for e in exps if e.expense_date.strftime("%Y-%m") == this_month]
        target = monthly_exps if ("month" in ql and monthly_exps) else exps

        by_dept: Dict[str, float] = {}
        for e in target:
            dname = depts.get(e.department_id, "General")
            by_dept[dname] = round(by_dept.get(dname, 0.0) + float(e.amount), 2)

        total = round(sum(float(e.amount) for e in target), 2)
        sorted_depts = sorted(by_dept.items(), key=lambda x: x[1], reverse=True)
        facts.append(f"Total recorded expenses ({'current month' if target is monthly_exps else 'all tracked periods'}): ${total:,.2f} across {len(target)} entries.")
        if sorted_depts:
            facts.append(f"Highest spending department: {sorted_depts[0][0]} (${sorted_depts[0][1]:,.2f}).")
            chart_data = {
                "type": "bar",
                "title": "Expenses by Department",
                "xKey": "department",
                "yKey": "amount",
                "data": [{"department": k, "amount": v} for k, v in sorted_depts],
            }
        citations.append({"source": "finance.expenses", "record_count": len(target), "scope": f"company_id={ctx.company_id}"})
        follow_ups = ["Which invoices are overdue?", "Forecast next quarter expenses", "Show unusual expense transactions"]

    # 2. Leave Requests
    elif any(k in ql for k in ("leave", "pto", "vacation", "absent")):
        if not has_perm("leave:read"):
            return {"answer": "Access denied: missing `leave:read` permission.", "citations": [], "chart_data": None, "follow_ups": []}
        reqs = db.query(LeaveRequest).filter(LeaveRequest.company_id == ctx.company_id, LeaveRequest.status == "pending").all()
        emps = {e.id: f"{e.first_name} {e.last_name}" for e in db.query(Employee).filter(Employee.company_id == ctx.company_id).all()}
        facts.append(f"There are {len(reqs)} pending leave request(s).")
        for r in reqs[:8]:
            facts.append(f"• {emps.get(r.employee_id, 'Employee')}: {r.leave_type} leave ({r.start_date} to {r.end_date}, {float(r.days_count):g} days) — {r.reason}")
        citations.append({"source": "hrm.leave_requests", "record_count": len(reqs), "scope": "status=pending"})
        follow_ups = ["Show employee leave balances", "Which departments have overlapping leaves?"]

    # 3. Delayed Projects
    elif any(k in ql for k in ("project", "delayed", "deadline", "milestone", "task")):
        if not has_perm("projects:read"):
            return {"answer": "Access denied: missing `projects:read` permission.", "citations": [], "chart_data": None, "follow_ups": []}
        projs = db.query(Project).filter(Project.company_id == ctx.company_id, Project.is_deleted.is_(False)).all()
        today = date.today()
        delayed = [p for p in projs if p.status == "delayed" or (p.status != "completed" and p.deadline < today)]
        facts.append(f"Active portfolio: {len(projs)} projects, of which {len(delayed)} are delayed or past deadline.")
        for p in delayed:
            facts.append(f"• [{p.code}] {p.name}: deadline {p.deadline}, progress {p.progress_percent}%")
        chart_data = {
            "type": "bar",
            "title": "Project Completion Progress (%)",
            "xKey": "project",
            "yKey": "progress",
            "data": [{"project": p.code, "progress": p.progress_percent} for p in projs[:8]],
        }
        citations.append({"source": "projects.projects", "record_count": len(projs), "delayed_count": len(delayed)})
        follow_ups = ["Run Project AI Agent for delay mitigation", "Show employee workload analytics"]

    # 4. Overdue Invoices
    elif any(k in ql for k in ("invoice", "overdue", "receivable", "payable", "ar", "ap")):
        if not has_perm("finance:read"):
            return {"answer": "Access denied: missing `finance:read` permission.", "citations": [], "chart_data": None, "follow_ups": []}
        invs = db.query(Invoice).filter(Invoice.company_id == ctx.company_id, Invoice.is_deleted.is_(False)).all()
        today = date.today()
        overdue = [i for i in invs if i.status == "overdue" or (i.status == "pending" and i.due_date < today)]
        overdue_total = round(sum(float(i.total_amount) - float(i.paid_amount) for i in overdue), 2)
        facts.append(f"Found {len(overdue)} overdue invoice(s) totaling ${overdue_total:,.2f} outstanding.")
        for i in overdue[:8]:
            facts.append(f"• {i.invoice_number} ({i.invoice_type}): due {i.due_date}, balance ${float(i.total_amount) - float(i.paid_amount):,.2f}")
        citations.append({"source": "finance.invoices", "record_count": len(overdue), "scope": "overdue"})
        follow_ups = ["Show P&L and cash flow summary", "Forecast next 3 months cash flow"]

    # 5. Inventory
    elif any(k in ql for k in ("inventory", "stock", "warehouse", "product", "sku")):
        if not has_perm("inventory:read"):
            return {"answer": "Access denied: missing `inventory:read` permission.", "citations": [], "chart_data": None, "follow_ups": []}
        prods = db.query(Product).filter(Product.company_id == ctx.company_id, Product.is_deleted.is_(False)).all()
        total_units = sum(p.current_stock for p in prods)
        total_val = round(sum(float(p.unit_cost) * p.current_stock for p in prods), 2)
        low = [p for p in prods if p.current_stock <= p.min_stock_level]
        facts.append(f"Inventory summary: {len(prods)} SKUs, {total_units:,} total units, total valuation ${total_val:,.2f}.")
        facts.append(f"{len(low)} product(s) are at or below minimum stock levels: {', '.join(p.name for p in low[:5]) or 'None'}.")
        chart_data = {
            "type": "bar",
            "title": "Current Stock vs Minimum Threshold",
            "xKey": "sku",
            "yKey": "stock",
            "data": [{"sku": p.sku, "stock": p.current_stock, "min": p.min_stock_level} for p in prods[:8]],
        }
        citations.append({"source": "inventory.products", "record_count": len(prods), "low_stock": len(low)})
        follow_ups = ["Run Procurement Agent to prepare reorder POs", "Predict stockout dates"]

    # 6. Policy / Document RAG Search
    else:
        rag_hits = semantic_retrieve(db, ctx.company_id, clean_q, ctx.role_name, top_k=4)
        open_findings = db.query(PolicyFinding).filter(PolicyFinding.company_id == ctx.company_id, PolicyFinding.review_status == "open").count()
        if rag_hits:
            facts.append(f"Retrieved {len(rag_hits)} relevant policy/document clause(s) (with {open_findings} open policy finding(s) under review):")
            for h in rag_hits:
                facts.append(f"• [{h['document_title']} §{h['section_number']}] {h['content']}")
                citations.append({"source": f"document:{h['document_title']}", "section": h["section_number"], "score": h["score"]})
        else:
            emp_count = db.query(Employee).filter(Employee.company_id == ctx.company_id, Employee.is_deleted.is_(False)).count()
            facts.append(f"Company operational snapshot: {emp_count} active employee records and {open_findings} open policy findings. Ask about expenses, invoices, leave requests, projects, inventory, or uploaded policies.")
        follow_ups = ["Show me this month's company expenses", "Which invoices are overdue?", "Which projects are delayed?"]

    provider = get_llm_provider()
    if provider.provider_name == "local_grounded":
        answer = "\n".join(facts)
    else:
        answer = provider.generate(
            "You are NEXORA AI Copilot. Summarize ONLY the provided verified company facts concisely without inventing numbers.",
            clean_q,
            facts,
        )

    db.commit()
    return {
        "answer": answer,
        "provider": provider.provider_name,
        "citations": citations,
        "chart_data": chart_data,
        "follow_ups": follow_ups,
    }
