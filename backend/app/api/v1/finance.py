from datetime import date
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import TenantContext, record_audit, require_permission
from app.models.finance import Budget, Customer, Expense, Invoice, Transaction, Vendor
from app.models.hrm import Department
from app.schemas.erp import BudgetCreate, CustomerCreate, ExpenseCreate, InvoiceCreate, TransactionCreate, VendorCreate

router = APIRouter(prefix="/finance", tags=["Finance & Accounting"])


@router.get("/customers")
def list_customers(ctx: TenantContext = Depends(require_permission("finance:read")), db: Session = Depends(get_db)):
    rows = db.query(Customer).filter(Customer.company_id == ctx.company_id, Customer.is_deleted.is_(False)).all()
    return [{"id": c.id, "name": c.name, "email": c.email, "phone": c.phone, "tax_id": c.tax_id} for c in rows]


@router.post("/customers", status_code=status.HTTP_201_CREATED)
def create_customer(payload: CustomerCreate, ctx: TenantContext = Depends(require_permission("finance:write")), db: Session = Depends(get_db)):
    row = Customer(company_id=ctx.company_id, **payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "name": row.name}


@router.get("/vendors")
def list_vendors(ctx: TenantContext = Depends(require_permission("finance:read")), db: Session = Depends(get_db)):
    rows = db.query(Vendor).filter(Vendor.company_id == ctx.company_id, Vendor.is_deleted.is_(False)).all()
    return [
        {
            "id": v.id,
            "name": v.name,
            "category": v.category,
            "email": v.email,
            "payment_terms_days": v.payment_terms_days,
            "performance_score": float(v.performance_score),
            "on_time_delivery_rate": float(v.on_time_delivery_rate),
        }
        for v in rows
    ]


@router.post("/vendors", status_code=status.HTTP_201_CREATED)
def create_vendor(payload: VendorCreate, ctx: TenantContext = Depends(require_permission("finance:write")), db: Session = Depends(get_db)):
    row = Vendor(company_id=ctx.company_id, **payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "name": row.name}


@router.get("/budgets")
def list_budgets(ctx: TenantContext = Depends(require_permission("finance:read")), db: Session = Depends(get_db)):
    rows = db.query(Budget).filter(Budget.company_id == ctx.company_id).all()
    depts = {d.id: d.name for d in db.query(Department).filter(Department.company_id == ctx.company_id).all()}
    return [
        {
            "id": b.id,
            "department_id": b.department_id,
            "department_name": depts.get(b.department_id, "Company-Wide"),
            "category": b.category,
            "fiscal_period": b.fiscal_period,
            "allocated_amount": float(b.allocated_amount),
            "spent_amount": float(b.spent_amount),
            "utilization_percent": round((float(b.spent_amount) / float(b.allocated_amount)) * 100, 1) if float(b.allocated_amount) > 0 else 0.0,
            "alert_threshold_percent": b.alert_threshold_percent,
        }
        for b in rows
    ]


@router.post("/budgets", status_code=status.HTTP_201_CREATED)
def create_budget(payload: BudgetCreate, ctx: TenantContext = Depends(require_permission("finance:write")), db: Session = Depends(get_db)):
    row = Budget(company_id=ctx.company_id, **payload.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "category": row.category, "allocated_amount": float(row.allocated_amount)}


@router.get("/invoices")
def list_invoices(
    invoice_type: str | None = None,
    status_filter: str | None = None,
    ctx: TenantContext = Depends(require_permission("finance:read")),
    db: Session = Depends(get_db),
):
    q = db.query(Invoice).filter(Invoice.company_id == ctx.company_id, Invoice.is_deleted.is_(False))
    if invoice_type:
        q = q.filter(Invoice.invoice_type == invoice_type)
    if status_filter:
        q = q.filter(Invoice.status == status_filter)
    rows = q.order_by(Invoice.due_date.asc()).all()
    today = date.today()
    customers = {c.id: c.name for c in db.query(Customer).filter(Customer.company_id == ctx.company_id).all()}
    vendors = {v.id: v.name for v in db.query(Vendor).filter(Vendor.company_id == ctx.company_id).all()}
    return [
        {
            "id": inv.id,
            "invoice_number": inv.invoice_number,
            "invoice_type": inv.invoice_type,
            "counterparty": customers.get(inv.customer_id) if inv.invoice_type == "receivable" else vendors.get(inv.vendor_id, "Vendor"),
            "issue_date": inv.issue_date,
            "due_date": inv.due_date,
            "total_amount": float(inv.total_amount),
            "paid_amount": float(inv.paid_amount),
            "status": "overdue" if inv.status == "pending" and inv.due_date < today else inv.status,
            "line_items": inv.line_items,
        }
        for inv in rows
    ]


@router.post("/invoices", status_code=status.HTTP_201_CREATED)
def create_invoice(payload: InvoiceCreate, ctx: TenantContext = Depends(require_permission("finance:write")), db: Session = Depends(get_db)):
    count = db.query(Invoice).filter(Invoice.company_id == ctx.company_id).count()
    prefix = "INV" if payload.invoice_type == "receivable" else "AP"
    inv_num = f"{prefix}-{ctx.company_id}-{count + 1001}"
    total = round(payload.subtotal + payload.tax_amount, 2)
    inv = Invoice(
        company_id=ctx.company_id,
        invoice_number=inv_num,
        invoice_type=payload.invoice_type,
        customer_id=payload.customer_id,
        vendor_id=payload.vendor_id,
        issue_date=date.today(),
        due_date=payload.due_date,
        subtotal=payload.subtotal,
        tax_amount=payload.tax_amount,
        total_amount=total,
        status="overdue" if payload.due_date < date.today() else "pending",
        line_items=payload.line_items,
        notes=payload.notes,
    )
    db.add(inv)
    db.commit()
    db.refresh(inv)
    return {"id": inv.id, "invoice_number": inv.invoice_number, "total_amount": float(inv.total_amount)}


@router.post("/invoices/{invoice_id}/pay")
def mark_invoice_paid(invoice_id: int, ctx: TenantContext = Depends(require_permission("finance:approve")), db: Session = Depends(get_db)):
    inv = db.query(Invoice).filter(Invoice.id == invoice_id, Invoice.company_id == ctx.company_id).first()
    if not inv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice not found")
    inv.paid_amount = inv.total_amount
    inv.status = "paid"
    tx_type = "income" if inv.invoice_type == "receivable" else "vendor_payment"
    db.add(
        Transaction(
            company_id=ctx.company_id,
            transaction_date=date.today(),
            tx_type=tx_type,
            category="Sales Revenue" if tx_type == "income" else "Accounts Payable",
            amount=float(inv.total_amount),
            reference_type="invoice",
            reference_id=inv.id,
            description=f"Settlement for {inv.invoice_number}",
        )
    )
    record_audit(db, action="invoice_paid", resource_type="invoice", resource_id=inv.id, company_id=ctx.company_id, user_id=ctx.user.id)
    db.commit()
    return {"id": inv.id, "status": inv.status}


@router.get("/expenses")
def list_expenses(ctx: TenantContext = Depends(require_permission("finance:read")), db: Session = Depends(get_db)):
    rows = db.query(Expense).filter(Expense.company_id == ctx.company_id, Expense.is_deleted.is_(False)).order_by(Expense.expense_date.desc()).all()
    depts = {d.id: d.name for d in db.query(Department).filter(Department.company_id == ctx.company_id).all()}
    return [
        {
            "id": e.id,
            "title": e.title,
            "category": e.category,
            "department_id": e.department_id,
            "department_name": depts.get(e.department_id, "General"),
            "amount": float(e.amount),
            "expense_date": e.expense_date,
            "status": e.status,
            "is_anomaly": e.is_anomaly,
            "notes": e.notes,
        }
        for e in rows
    ]


@router.post("/expenses", status_code=status.HTTP_201_CREATED)
def create_expense(payload: ExpenseCreate, ctx: TenantContext = Depends(require_permission("finance:write")), db: Session = Depends(get_db)):
    assert ctx.company_id is not None
    # Detect simple statistical anomaly against historical expenses
    hist = [float(x.amount) for x in db.query(Expense).filter(Expense.company_id == ctx.company_id).all()]
    is_anomaly = False
    if len(hist) >= 5:
        avg = sum(hist) / len(hist)
        if payload.amount > avg * 3.0:
            is_anomaly = True

    exp = Expense(
        company_id=ctx.company_id,
        submitted_by_user_id=ctx.user.id,
        department_id=payload.department_id,
        vendor_id=payload.vendor_id,
        title=payload.title,
        category=payload.category,
        amount=payload.amount,
        expense_date=payload.expense_date or date.today(),
        status="pending",
        is_anomaly=is_anomaly,
        notes=payload.notes,
    )
    db.add(exp)
    db.commit()
    db.refresh(exp)
    return {"id": exp.id, "status": exp.status, "is_anomaly": exp.is_anomaly}


@router.post("/expenses/{expense_id}/decision")
def decide_expense(
    expense_id: int,
    decision: str,
    ctx: TenantContext = Depends(require_permission("finance:approve")),
    db: Session = Depends(get_db),
):
    exp = db.query(Expense).filter(Expense.id == expense_id, Expense.company_id == ctx.company_id).first()
    if not exp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found")
    if decision not in ("approved", "rejected"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="decision must be approved or rejected")

    exp.status = decision
    exp.approved_by_user_id = ctx.user.id
    if decision == "approved":
        db.add(
            Transaction(
                company_id=ctx.company_id,
                transaction_date=exp.expense_date,
                tx_type="expense",
                category=exp.category,
                amount=float(exp.amount),
                reference_type="expense",
                reference_id=exp.id,
                description=exp.title,
                is_flagged_unusual=exp.is_anomaly,
            )
        )
        budget = db.query(Budget).filter(Budget.company_id == ctx.company_id, Budget.department_id == exp.department_id).first()
        if budget:
            budget.spent_amount = float(budget.spent_amount) + float(exp.amount)

    record_audit(db, action=f"expense_{decision}", resource_type="expense", resource_id=exp.id, company_id=ctx.company_id, user_id=ctx.user.id)
    db.commit()
    return {"id": exp.id, "status": exp.status}


@router.get("/transactions")
def list_transactions(ctx: TenantContext = Depends(require_permission("finance:read")), db: Session = Depends(get_db)):
    rows = db.query(Transaction).filter(Transaction.company_id == ctx.company_id).order_by(Transaction.transaction_date.desc(), Transaction.id.desc()).limit(100).all()
    return [
        {
            "id": t.id,
            "transaction_date": t.transaction_date,
            "tx_type": t.tx_type,
            "category": t.category,
            "amount": float(t.amount),
            "description": t.description,
            "reference_type": t.reference_type,
        }
        for t in rows
    ]


@router.post("/transactions", status_code=status.HTTP_201_CREATED)
def create_transaction(payload: TransactionCreate, ctx: TenantContext = Depends(require_permission("finance:write")), db: Session = Depends(get_db)):
    if payload.tx_type not in ("income", "expense"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="tx_type must be income or expense")
    tx = Transaction(
        company_id=ctx.company_id,
        transaction_date=payload.transaction_date or date.today(),
        tx_type=payload.tx_type,
        category=payload.category,
        amount=payload.amount,
        reference_type="manual",
        description=payload.description or payload.category,
    )
    db.add(tx)
    record_audit(db, action="transaction_recorded", resource_type="transaction", company_id=ctx.company_id, user_id=ctx.user.id, details={"tx_type": payload.tx_type, "amount": payload.amount})
    db.commit()
    db.refresh(tx)
    return {"id": tx.id, "tx_type": tx.tx_type, "amount": float(tx.amount), "transaction_date": tx.transaction_date}


@router.get("/reports/summary")
def financial_reports(ctx: TenantContext = Depends(require_permission("finance:read")), db: Session = Depends(get_db)):
    txs = db.query(Transaction).filter(Transaction.company_id == ctx.company_id).order_by(Transaction.transaction_date.asc()).all()
    total_income = sum(float(t.amount) for t in txs if t.tx_type == "income")
    total_expenses = sum(float(t.amount) for t in txs if t.tx_type in ("expense", "vendor_payment", "payroll"))
    net_profit = round(total_income - total_expenses, 2)

    monthly: dict[str, dict[str, float]] = {}
    for t in txs:
        m = t.transaction_date.strftime("%Y-%m")
        if m not in monthly:
            monthly[m] = {"month": m, "income": 0.0, "expenses": 0.0, "net_cash_flow": 0.0}  # type: ignore[assignment]
        if t.tx_type == "income":
            monthly[m]["income"] += float(t.amount)
        else:
            monthly[m]["expenses"] += float(t.amount)
        monthly[m]["net_cash_flow"] = round(monthly[m]["income"] - monthly[m]["expenses"], 2)

    return {
        "profit_and_loss": {
            "total_revenue": round(total_income, 2),
            "total_operating_expenses": round(total_expenses, 2),
            "net_profit": net_profit,
            "margin_percent": round((net_profit / total_income) * 100, 1) if total_income > 0 else 0.0,
        },
        "cash_flow_series": list(monthly.values()),
    }
