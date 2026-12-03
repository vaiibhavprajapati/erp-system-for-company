from datetime import date
from typing import Any, Dict, List
from sqlalchemy.orm import Session

from app.models.ai_docs import Notification, PolicyFinding
from app.models.finance import Budget, Expense
from app.models.hrm import Employee
from app.models.operations import Product, Task


def run_proactive_monitoring(db: Session, company_id: int, persist: bool = True) -> List[Dict[str, Any]]:
    """
    Continuously evaluates company metrics against alert rules and generates structured
    operational alerts without executing unauthorized actions.
    """
    alerts: List[Dict[str, Any]] = []
    today = date.today()

    # Rule 1: Incomplete Employee Documents
    incomplete_emps = (
        db.query(Employee)
        .filter(Employee.company_id == company_id, Employee.is_deleted.is_(False), Employee.documents_complete.is_(False))
        .all()
    )
    if incomplete_emps:
        alerts.append(
            {
                "severity": "warning",
                "category": "hr_compliance",
                "title": f"{len(incomplete_emps)} employee(s) have incomplete onboarding documents",
                "what_happened": f"Employees missing mandatory documentation: {', '.join(e.employee_code for e in incomplete_emps[:5])}.",
                "why_it_matters": "Incomplete tax or contract files expose the organization to labor audit penalties.",
                "supporting_data": {"count": len(incomplete_emps), "employee_codes": [e.employee_code for e in incomplete_emps]},
                "recommended_action": "Follow up with listed employees via HR Portal to upload signed contracts and ID verification.",
                "responsible_department": "Human Resources",
            }
        )

    # Rule 2: Budget Threshold Exceeded
    budgets = db.query(Budget).filter(Budget.company_id == company_id).all()
    for b in budgets:
        alloc = float(b.allocated_amount)
        spent = float(b.spent_amount)
        if alloc > 0 and (spent / alloc) * 100 >= b.alert_threshold_percent:
            pct = round((spent / alloc) * 100, 1)
            alerts.append(
                {
                    "severity": "critical" if pct >= 100 else "warning",
                    "category": "budget_overrun",
                    "title": f"Budget alert: {b.category} ({b.fiscal_period}) at {pct}% utilization",
                    "what_happened": f"Spend reached ${spent:,.2f} against allocated budget of ${alloc:,.2f}.",
                    "why_it_matters": "Exceeding fiscal budget threatens departmental margin targets.",
                    "supporting_data": {"category": b.category, "allocated": alloc, "spent": spent, "utilization_percent": pct},
                    "recommended_action": "Review pending expenses in Finance & require CFO/Department Manager sign-off.",
                    "responsible_department": "Finance",
                }
            )

    # Rule 3: Low Inventory Threshold
    low_stock = [
        p for p in db.query(Product).filter(Product.company_id == company_id, Product.is_deleted.is_(False)).all()
        if p.current_stock <= p.min_stock_level
    ]
    if low_stock:
        alerts.append(
            {
                "severity": "critical",
                "category": "inventory_shortage",
                "title": f"{len(low_stock)} product(s) below minimum stock threshold",
                "what_happened": f"SKUs at risk: {', '.join(f'{p.sku} ({p.current_stock}/{p.min_stock_level})' for p in low_stock[:5])}.",
                "why_it_matters": "Stockouts interrupt fulfillment and delay customer deliveries.",
                "supporting_data": {"skus": [p.sku for p in low_stock]},
                "recommended_action": "Run the Procurement AI Agent or trigger the Low-Inventory Replenishment workflow.",
                "responsible_department": "Procurement",
            }
        )

    # Rule 4: Unresolved Policy Conflicts
    open_policies = db.query(PolicyFinding).filter(PolicyFinding.company_id == company_id, PolicyFinding.review_status == "open").all()
    if open_policies:
        crit = sum(1 for f in open_policies if f.severity in ("critical", "high"))
        alerts.append(
            {
                "severity": "critical" if crit > 0 else "warning",
                "category": "policy_conflict",
                "title": f"{len(open_policies)} unresolved policy contradiction(s) detected",
                "what_happened": f"{crit} high/critical policy conflicts remain open in Policy Intelligence.",
                "why_it_matters": "Contradictory HR/Finance clauses create compliance risk and inconsistent approvals.",
                "supporting_data": {"open_count": len(open_policies), "high_or_critical": crit},
                "recommended_action": "Review findings in the Policy Intelligence Comparison view and record formal resolution.",
                "responsible_department": "Compliance & HR",
            }
        )

    # Rule 5: Overdue Tasks
    overdue_tasks = [
        t for t in db.query(Task).filter(Task.company_id == company_id, Task.is_deleted.is_(False)).all()
        if t.status != "done" and t.due_date < today
    ]
    if overdue_tasks:
        alerts.append(
            {
                "severity": "warning",
                "category": "project_delay",
                "title": f"{len(overdue_tasks)} project task(s) are past due",
                "what_happened": f"Overdue items include: {', '.join(t.title for t in overdue_tasks[:4])}.",
                "why_it_matters": "Missed task deadlines cascade into project delivery delays and budget overruns.",
                "supporting_data": {"overdue_count": len(overdue_tasks)},
                "recommended_action": "Rebalance team workload in Project Management or extend milestone timelines.",
                "responsible_department": "Project Management",
            }
        )

    # Rule 6: Unusual Financial Transactions
    unusual_exps = db.query(Expense).filter(Expense.company_id == company_id, Expense.is_anomaly.is_(True), Expense.status == "pending").all()
    if unusual_exps:
        alerts.append(
            {
                "severity": "critical",
                "category": "financial_anomaly",
                "title": f"{len(unusual_exps)} unusual expense transaction(s) flagged for review",
                "what_happened": f"Flagged entries: {', '.join(f'{e.title} (${float(e.amount):,.2f})' for e in unusual_exps[:3])}.",
                "why_it_matters": "Outlier spend may indicate duplicate billing, policy violation, or fraud.",
                "supporting_data": {"expense_ids": [e.id for e in unusual_exps]},
                "recommended_action": "Verify supporting receipts before approving payout in Finance.",
                "responsible_department": "Finance",
            }
        )

    if persist:
        existing_titles = {
            n.title for n in db.query(Notification).filter(Notification.company_id == company_id, Notification.is_read.is_(False)).all()
        }
        for a in alerts:
            if a["title"] not in existing_titles:
                db.add(Notification(company_id=company_id, **a))
        db.commit()

    return alerts
