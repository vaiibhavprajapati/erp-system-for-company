from datetime import date
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import TenantContext, record_audit, require_permission
from app.models.hrm import Employee, LeaveBalance, LeaveRequest
from app.schemas.erp import LeaveDecisionRequest, LeaveRequestCreate

router = APIRouter(prefix="/leave", tags=["Leave Management"])

HOLIDAY_CALENDAR_2026 = [
    {"date": "2026-01-01", "name": "New Year's Day", "type": "public"},
    {"date": "2026-05-25", "name": "Memorial Day", "type": "public"},
    {"date": "2026-07-04", "name": "Independence Day", "type": "public"},
    {"date": "2026-09-07", "name": "Labor Day", "type": "public"},
    {"date": "2026-11-26", "name": "Thanksgiving Day", "type": "public"},
    {"date": "2026-12-25", "name": "Christmas Day", "type": "public"},
]


@router.get("/holidays")
def get_holidays(ctx: TenantContext = Depends(require_permission("leave:read"))):
    return HOLIDAY_CALENDAR_2026


@router.get("/balances")
def get_leave_balances(
    employee_id: int | None = None,
    ctx: TenantContext = Depends(require_permission("leave:read")),
    db: Session = Depends(get_db),
):
    q = db.query(LeaveBalance).filter(LeaveBalance.company_id == ctx.company_id)
    if employee_id:
        q = q.filter(LeaveBalance.employee_id == employee_id)
    balances = q.all()
    emps = {e.id: f"{e.first_name} {e.last_name}" for e in db.query(Employee).filter(Employee.company_id == ctx.company_id).all()}
    return [
        {
            "id": b.id,
            "employee_id": b.employee_id,
            "employee_name": emps.get(b.employee_id, "Employee"),
            "year": b.year,
            "casual_remaining": float(b.casual_total) - float(b.casual_used),
            "sick_remaining": float(b.sick_total) - float(b.sick_used),
            "earned_remaining": float(b.earned_total) - float(b.earned_used),
            "casual_total": float(b.casual_total),
            "sick_total": float(b.sick_total),
            "earned_total": float(b.earned_total),
        }
        for b in balances
    ]


@router.get("/requests")
def list_leave_requests(
    status_filter: str | None = None,
    ctx: TenantContext = Depends(require_permission("leave:read")),
    db: Session = Depends(get_db),
):
    q = db.query(LeaveRequest).filter(LeaveRequest.company_id == ctx.company_id)
    if status_filter:
        q = q.filter(LeaveRequest.status == status_filter)
    reqs = q.order_by(LeaveRequest.id.desc()).all()
    emps = {e.id: f"{e.first_name} {e.last_name}" for e in db.query(Employee).filter(Employee.company_id == ctx.company_id).all()}
    return [
        {
            "id": r.id,
            "employee_id": r.employee_id,
            "employee_name": emps.get(r.employee_id, "Employee"),
            "leave_type": r.leave_type,
            "start_date": r.start_date,
            "end_date": r.end_date,
            "days_count": float(r.days_count),
            "reason": r.reason,
            "status": r.status,
            "decision_notes": r.decision_notes,
        }
        for r in reqs
    ]


@router.post("/requests", status_code=status.HTTP_201_CREATED)
def apply_leave(
    payload: LeaveRequestCreate,
    ctx: TenantContext = Depends(require_permission("leave:write")),
    db: Session = Depends(get_db),
):
    emp = db.query(Employee).filter(Employee.id == payload.employee_id, Employee.company_id == ctx.company_id).first()
    if not emp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee not found")
    if payload.end_date < payload.start_date:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="end_date cannot precede start_date")
    if payload.leave_type not in ("casual", "sick", "earned"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="leave_type must be casual, sick, or earned")

    days = float((payload.end_date - payload.start_date).days + 1)
    req = LeaveRequest(
        company_id=ctx.company_id,
        employee_id=emp.id,
        leave_type=payload.leave_type,
        start_date=payload.start_date,
        end_date=payload.end_date,
        days_count=days,
        reason=payload.reason,
        status="pending",
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    return {"id": req.id, "days_count": days, "status": req.status}


@router.post("/requests/{request_id}/decision")
def decide_leave_request(
    request_id: int,
    payload: LeaveDecisionRequest,
    ctx: TenantContext = Depends(require_permission("leave:approve")),
    db: Session = Depends(get_db),
):
    req = db.query(LeaveRequest).filter(LeaveRequest.id == request_id, LeaveRequest.company_id == ctx.company_id).first()
    if not req:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Leave request not found")
    if payload.decision not in ("approved", "rejected"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="decision must be approved or rejected")

    if payload.decision == "approved" and req.status != "approved":
        bal = db.query(LeaveBalance).filter(
            LeaveBalance.company_id == ctx.company_id,
            LeaveBalance.employee_id == req.employee_id,
            LeaveBalance.year == req.start_date.year,
        ).first()
        if bal:
            field_used = f"{req.leave_type}_used"
            field_total = f"{req.leave_type}_total"
            remaining = float(getattr(bal, field_total)) - float(getattr(bal, field_used))
            if float(req.days_count) > remaining:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Insufficient leave balance")
            setattr(bal, field_used, float(getattr(bal, field_used)) + float(req.days_count))

    req.status = payload.decision
    req.approver_user_id = ctx.user.id
    req.decision_notes = payload.notes
    record_audit(db, action=f"leave_{payload.decision}", resource_type="leave_request", resource_id=req.id, company_id=ctx.company_id, user_id=ctx.user.id)
    db.commit()
    return {"id": req.id, "status": req.status}
