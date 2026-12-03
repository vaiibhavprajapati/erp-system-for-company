from datetime import date, datetime
from typing import Any, Dict, Optional
from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, JSON, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import SoftDeleteMixin, TenantMixin, TimestampMixin


class Department(Base, TimestampMixin, TenantMixin, SoftDeleteMixin):
    __tablename__ = "departments"
    __table_args__ = (UniqueConstraint("company_id", "code", name="uq_dept_company_code"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    code: Mapped[str] = mapped_column(String(40), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    manager_employee_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)


class Designation(Base, TimestampMixin, TenantMixin):
    __tablename__ = "designations"
    __table_args__ = (UniqueConstraint("company_id", "title", name="uq_desig_company_title"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    title: Mapped[str] = mapped_column(String(150), nullable=False)
    level: Mapped[str] = mapped_column(String(40), default="Mid", nullable=False)
    department_id: Mapped[Optional[int]] = mapped_column(ForeignKey("departments.id", ondelete="SET NULL"), nullable=True)


class Employee(Base, TimestampMixin, TenantMixin, SoftDeleteMixin):
    __tablename__ = "employees"
    __table_args__ = (UniqueConstraint("company_id", "employee_code", name="uq_emp_company_code"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    branch_id: Mapped[Optional[int]] = mapped_column(ForeignKey("branches.id", ondelete="SET NULL"), nullable=True)
    department_id: Mapped[Optional[int]] = mapped_column(ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True)
    designation_id: Mapped[Optional[int]] = mapped_column(ForeignKey("designations.id", ondelete="SET NULL"), nullable=True)
    manager_id: Mapped[Optional[int]] = mapped_column(ForeignKey("employees.id", ondelete="SET NULL"), nullable=True, index=True)

    employee_code: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    first_name: Mapped[str] = mapped_column(String(100), nullable=False)
    last_name: Mapped[str] = mapped_column(String(100), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    phone: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    hire_date: Mapped[date] = mapped_column(Date, default=date.today, nullable=False)
    termination_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    employment_type: Mapped[str] = mapped_column(String(40), default="full_time", nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="active", nullable=False, index=True)  # onboarding | active | on_leave | offboarding | terminated
    onboarding_checklist: Mapped[list[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    offboarding_checklist: Mapped[list[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    employment_history: Mapped[list[Dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    documents_complete: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    department: Mapped[Optional["Department"]] = relationship(foreign_keys=[department_id])
    designation: Mapped[Optional["Designation"]] = relationship(foreign_keys=[designation_id])


class Attendance(Base, TimestampMixin, TenantMixin):
    __tablename__ = "attendance"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)
    work_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    shift_name: Mapped[str] = mapped_column(String(60), default="Standard (09:00-17:30)", nullable=False)
    check_in: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    check_out: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    worked_hours: Mapped[float] = mapped_column(Numeric(6, 2), default=0, nullable=False)
    late_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    overtime_hours: Mapped[float] = mapped_column(Numeric(6, 2), default=0, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="present", nullable=False)  # present | late | absent | half_day
    correction_requested: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    correction_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    correction_status: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)  # pending | approved | rejected


class LeaveBalance(Base, TimestampMixin, TenantMixin):
    __tablename__ = "leave_balances"
    __table_args__ = (UniqueConstraint("company_id", "employee_id", "year", name="uq_leave_bal_emp_year"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)
    year: Mapped[int] = mapped_column(Integer, nullable=False)
    casual_total: Mapped[float] = mapped_column(Numeric(5, 1), default=10.0, nullable=False)
    casual_used: Mapped[float] = mapped_column(Numeric(5, 1), default=0.0, nullable=False)
    sick_total: Mapped[float] = mapped_column(Numeric(5, 1), default=10.0, nullable=False)
    sick_used: Mapped[float] = mapped_column(Numeric(5, 1), default=0.0, nullable=False)
    earned_total: Mapped[float] = mapped_column(Numeric(5, 1), default=15.0, nullable=False)
    earned_used: Mapped[float] = mapped_column(Numeric(5, 1), default=0.0, nullable=False)


class LeaveRequest(Base, TimestampMixin, TenantMixin):
    __tablename__ = "leave_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)
    leave_type: Mapped[str] = mapped_column(String(30), nullable=False)  # casual | sick | earned
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    days_count: Mapped[float] = mapped_column(Numeric(5, 1), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="pending", nullable=False, index=True)  # pending | approved | rejected | canceled
    approver_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    decision_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class SalaryStructure(Base, TimestampMixin, TenantMixin):
    __tablename__ = "salary_structures"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)
    basic_salary: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)
    housing_allowance: Mapped[float] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    transport_allowance: Mapped[float] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    other_allowances: Mapped[float] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    standard_deductions: Mapped[float] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    tax_rate_percent: Mapped[float] = mapped_column(Numeric(5, 2), default=15.0, nullable=False)
    effective_from: Mapped[date] = mapped_column(Date, default=date.today, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class Payroll(Base, TimestampMixin, TenantMixin):
    __tablename__ = "payroll"
    __table_args__ = (UniqueConstraint("company_id", "employee_id", "pay_period", name="uq_payroll_emp_period"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id", ondelete="CASCADE"), nullable=False, index=True)
    pay_period: Mapped[str] = mapped_column(String(7), nullable=False, index=True)  # YYYY-MM
    basic_salary: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)
    allowances: Mapped[float] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    bonus: Mapped[float] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    overtime_pay: Mapped[float] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    deductions: Mapped[float] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    tax_amount: Mapped[float] = mapped_column(Numeric(12, 2), default=0, nullable=False)
    gross_pay: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)
    net_pay: Mapped[float] = mapped_column(Numeric(12, 2), nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="draft", nullable=False)  # draft | approved | paid
    payslip_number: Mapped[str] = mapped_column(String(60), nullable=False)
    compliance_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
