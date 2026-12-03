from datetime import date
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import TenantContext, record_audit, require_permission
from app.models.finance import Transaction
from app.models.hrm import Employee, Payroll, SalaryStructure
from app.schemas.erp import PayrollRunRequest, SalaryStructureCreate

router = APIRouter(prefix="/payroll", tags=["Payroll Management"])


@router.get("/structures")
def list_salary_structures(
    ctx: TenantContext = Depends(require_permission("payroll:read")),
    db: Session = Depends(get_db),
):
    rows = db.query(SalaryStructure).filter(SalaryStructure.company_id == ctx.company_id, SalaryStructure.is_active.is_(True)).all()
    emps = {e.id: f"{e.first_name} {e.last_name}" for e in db.query(Employee).filter(Employee.company_id == ctx.company_id).all()}
    return [
        {
            "id": s.id,
            "employee_id": s.employee_id,
            "employee_name": emps.get(s.employee_id, "Employee"),
            "basic_salary": float(s.basic_salary),
            "housing_allowance": float(s.housing_allowance),
            "transport_allowance": float(s.transport_allowance),
            "other_allowances": float(s.other_allowances),
            "standard_deductions": float(s.standard_deductions),
            "tax_rate_percent": float(s.tax_rate_percent),
        }
        for s in rows
    ]


@router.post("/structures", status_code=status.HTTP_201_CREATED)
def upsert_salary_structure(
    payload: SalaryStructureCreate,
    ctx: TenantContext = Depends(require_permission("payroll:write")),
    db: Session = Depends(get_db),
):
    emp = db.query(Employee).filter(Employee.id == payload.employee_id, Employee.company_id == ctx.company_id).first()
    if not emp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee not found")

    db.query(SalaryStructure).filter(
        SalaryStructure.company_id == ctx.company_id,
        SalaryStructure.employee_id == emp.id,
        SalaryStructure.is_active.is_(True),
    ).update({"is_active": False})

    struct = SalaryStructure(company_id=ctx.company_id, **payload.model_dump(), is_active=True)
    db.add(struct)
    record_audit(db, action="salary_structure_updated", resource_type="salary_structure", resource_id=emp.id, company_id=ctx.company_id, user_id=ctx.user.id)
    db.commit()
    db.refresh(struct)
    return {"id": struct.id, "employee_id": struct.employee_id, "basic_salary": float(struct.basic_salary)}


@router.post("/run")
def run_monthly_payroll(
    payload: PayrollRunRequest,
    ctx: TenantContext = Depends(require_permission("payroll:write")),
    db: Session = Depends(get_db),
):
    assert ctx.company_id is not None
    structures = db.query(SalaryStructure).filter(
        SalaryStructure.company_id == ctx.company_id, SalaryStructure.is_active.is_(True)
    ).all()
    if not structures:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No active salary structures configured")

    generated = []
    for s in structures:
        existing = db.query(Payroll).filter(
            Payroll.company_id == ctx.company_id,
            Payroll.employee_id == s.employee_id,
            Payroll.pay_period == payload.pay_period,
        ).first()
        if existing:
            generated.append(existing.id)
            continue

        allowances = float(s.housing_allowance) + float(s.transport_allowance) + float(s.other_allowances)
        bonus = float(payload.bonuses.get(s.employee_id, 0.0))
        gross = round(float(s.basic_salary) + allowances + bonus, 2)
        tax = round(gross * (float(s.tax_rate_percent) / 100.0), 2)
        deductions = float(s.standard_deductions)
        net = round(max(0.0, gross - tax - deductions), 2)

        slip_no = f"PAY-{ctx.company_id}-{payload.pay_period.replace('-', '')}-{s.employee_id:04d}"
        row = Payroll(
            company_id=ctx.company_id,
            employee_id=s.employee_id,
            pay_period=payload.pay_period,
            basic_salary=float(s.basic_salary),
            allowances=allowances,
            bonus=bonus,
            overtime_pay=0.0,
            deductions=deductions,
            tax_amount=tax,
            gross_pay=gross,
            net_pay=net,
            status="approved" if payload.compliance_verified else "draft",
            payslip_number=slip_no,
            compliance_verified=payload.compliance_verified,
        )
        db.add(row)
        db.flush()
        db.add(
            Transaction(
                company_id=ctx.company_id,
                transaction_date=date.today(),
                tx_type="payroll",
                category="Payroll",
                amount=net,
                reference_type="payroll",
                reference_id=row.id,
                description=f"Payroll {payload.pay_period} ({slip_no})",
            )
        )
        generated.append(row.id)

    record_audit(
        db,
        action="payroll_run",
        resource_type="payroll",
        company_id=ctx.company_id,
        user_id=ctx.user.id,
        details={"pay_period": payload.pay_period, "count": len(generated), "compliance_verified": payload.compliance_verified},
    )
    db.commit()
    return {
        "pay_period": payload.pay_period,
        "processed_count": len(generated),
        "compliance_notice": "Verify statutory tax and labor law compliance before production disbursement.",
    }


@router.get("/history")
def list_payroll_history(
    pay_period: str | None = None,
    ctx: TenantContext = Depends(require_permission("payroll:read")),
    db: Session = Depends(get_db),
):
    q = db.query(Payroll).filter(Payroll.company_id == ctx.company_id)
    if pay_period:
        q = q.filter(Payroll.pay_period == pay_period)
    rows = q.order_by(Payroll.pay_period.desc(), Payroll.id.desc()).all()
    emps = {e.id: f"{e.first_name} {e.last_name}" for e in db.query(Employee).filter(Employee.company_id == ctx.company_id).all()}
    return [
        {
            "id": p.id,
            "employee_id": p.employee_id,
            "employee_name": emps.get(p.employee_id, "Employee"),
            "pay_period": p.pay_period,
            "payslip_number": p.payslip_number,
            "basic_salary": float(p.basic_salary),
            "allowances": float(p.allowances),
            "bonus": float(p.bonus),
            "deductions": float(p.deductions),
            "tax_amount": float(p.tax_amount),
            "gross_pay": float(p.gross_pay),
            "net_pay": float(p.net_pay),
            "status": p.status,
            "compliance_verified": p.compliance_verified,
        }
        for p in rows
    ]
