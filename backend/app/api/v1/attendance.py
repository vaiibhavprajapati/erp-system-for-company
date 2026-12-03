from datetime import date, datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import TenantContext, require_permission
from app.models.hrm import Attendance, Employee
from app.schemas.erp import (
    AttendanceCorrectionDecision,
    AttendanceCorrectionRequest,
    CheckInRequest,
    CheckOutRequest,
)

router = APIRouter(prefix="/attendance", tags=["Attendance Management"])


@router.get("/")
def list_attendance(
    employee_id: int | None = None,
    month: str | None = None,
    ctx: TenantContext = Depends(require_permission("attendance:read")),
    db: Session = Depends(get_db),
):
    q = db.query(Attendance).filter(Attendance.company_id == ctx.company_id)
    if employee_id:
        q = q.filter(Attendance.employee_id == employee_id)
    rows = q.order_by(Attendance.work_date.desc(), Attendance.id.desc()).limit(200).all()
    if month:
        rows = [r for r in rows if r.work_date.strftime("%Y-%m") == month]
    emps = {e.id: f"{e.first_name} {e.last_name}" for e in db.query(Employee).filter(Employee.company_id == ctx.company_id).all()}
    return [
        {
            "id": r.id,
            "employee_id": r.employee_id,
            "employee_name": emps.get(r.employee_id, "Employee"),
            "work_date": r.work_date,
            "shift_name": r.shift_name,
            "check_in": r.check_in,
            "check_out": r.check_out,
            "worked_hours": float(r.worked_hours),
            "late_minutes": r.late_minutes,
            "overtime_hours": float(r.overtime_hours),
            "status": r.status,
            "correction_requested": r.correction_requested,
            "correction_reason": r.correction_reason,
            "correction_status": r.correction_status,
        }
        for r in rows
    ]


@router.post("/check-in", status_code=status.HTTP_201_CREATED)
def check_in(
    payload: CheckInRequest,
    ctx: TenantContext = Depends(require_permission("attendance:write")),
    db: Session = Depends(get_db),
):
    emp = db.query(Employee).filter(Employee.id == payload.employee_id, Employee.company_id == ctx.company_id).first()
    if not emp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee not found")

    today = date.today()
    existing = db.query(Attendance).filter(
        Attendance.company_id == ctx.company_id,
        Attendance.employee_id == emp.id,
        Attendance.work_date == today,
    ).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Already checked in for today")

    now = datetime.now(timezone.utc)
    shift_start = now.replace(hour=9, minute=0, second=0, microsecond=0)
    late_mins = max(0, int((now - shift_start).total_seconds() // 60)) if now > shift_start else 0

    record = Attendance(
        company_id=ctx.company_id,
        employee_id=emp.id,
        work_date=today,
        shift_name=payload.shift_name,
        check_in=now,
        late_minutes=late_mins,
        status="late" if late_mins > 15 else "present",
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return {"id": record.id, "check_in": record.check_in, "late_minutes": record.late_minutes, "status": record.status}


@router.post("/check-out")
def check_out(
    payload: CheckOutRequest,
    ctx: TenantContext = Depends(require_permission("attendance:write")),
    db: Session = Depends(get_db),
):
    today = date.today()
    record = db.query(Attendance).filter(
        Attendance.company_id == ctx.company_id,
        Attendance.employee_id == payload.employee_id,
        Attendance.work_date == today,
    ).first()
    if not record or not record.check_in:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No active check-in found for today")

    now = datetime.now(timezone.utc)
    check_in_dt = record.check_in
    if check_in_dt.tzinfo is None:
        check_in_dt = check_in_dt.replace(tzinfo=timezone.utc)
    hours = round(max(0.0, (now - check_in_dt).total_seconds() / 3600.0), 2)
    overtime = round(max(0.0, hours - 8.0), 2)

    record.check_out = now
    record.worked_hours = hours
    record.overtime_hours = overtime
    db.commit()
    return {"id": record.id, "check_out": record.check_out, "worked_hours": hours, "overtime_hours": overtime}


@router.post("/correction")
def request_correction(
    payload: AttendanceCorrectionRequest,
    ctx: TenantContext = Depends(require_permission("attendance:write")),
    db: Session = Depends(get_db),
):
    record = db.query(Attendance).filter(Attendance.id == payload.attendance_id, Attendance.company_id == ctx.company_id).first()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attendance record not found")
    record.correction_requested = True
    record.correction_reason = payload.reason
    record.correction_status = "pending"
    db.commit()
    return {"id": record.id, "correction_status": record.correction_status}


@router.post("/{attendance_id}/correction-decision")
def decide_correction(
    attendance_id: int,
    payload: AttendanceCorrectionDecision,
    ctx: TenantContext = Depends(require_permission("leave:approve")),
    db: Session = Depends(get_db),
):
    record = db.query(Attendance).filter(Attendance.id == attendance_id, Attendance.company_id == ctx.company_id).first()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attendance record not found")
    record.correction_status = payload.decision
    if payload.decision == "approved" and payload.worked_hours is not None:
        record.worked_hours = payload.worked_hours
        record.status = "present"
        record.late_minutes = 0
    db.commit()
    return {"id": record.id, "correction_status": record.correction_status, "worked_hours": float(record.worked_hours)}


@router.get("/monthly-report")
def monthly_attendance_report(
    month: str | None = None,
    ctx: TenantContext = Depends(require_permission("attendance:read")),
    db: Session = Depends(get_db),
):
    target_month = month or date.today().strftime("%Y-%m")
    rows = [
        r for r in db.query(Attendance).filter(Attendance.company_id == ctx.company_id).all()
        if r.work_date.strftime("%Y-%m") == target_month
    ]
    total_hours = round(sum(float(r.worked_hours) for r in rows), 2)
    total_overtime = round(sum(float(r.overtime_hours) for r in rows), 2)
    late_count = sum(1 for r in rows if r.status == "late" or r.late_minutes > 15)
    return {
        "month": target_month,
        "total_records": len(rows),
        "total_worked_hours": total_hours,
        "total_overtime_hours": total_overtime,
        "late_arrivals": late_count,
    }
