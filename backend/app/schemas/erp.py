from datetime import date, datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, EmailStr, Field


# --- HRM ---
class DepartmentCreate(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    code: str = Field(min_length=2, max_length=40)
    description: Optional[str] = None


class DesignationCreate(BaseModel):
    title: str = Field(min_length=2, max_length=150)
    level: str = "Mid"
    department_id: Optional[int] = None


class EmployeeCreate(BaseModel):
    first_name: str = Field(min_length=1, max_length=100)
    last_name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    phone: Optional[str] = None
    department_id: Optional[int] = None
    designation_id: Optional[int] = None
    manager_id: Optional[int] = None
    branch_id: Optional[int] = None
    hire_date: Optional[date] = None
    employment_type: str = "full_time"
    status: str = "onboarding"
    create_user_account: bool = False
    role_name: str = "employee"


class EmployeeUpdate(BaseModel):
    department_id: Optional[int] = None
    designation_id: Optional[int] = None
    manager_id: Optional[int] = None
    status: Optional[str] = None
    phone: Optional[str] = None
    documents_complete: Optional[bool] = None
    onboarding_checklist: Optional[List[Dict[str, Any]]] = None
    offboarding_checklist: Optional[List[Dict[str, Any]]] = None
    termination_date: Optional[date] = None


# --- Attendance ---
class CheckInRequest(BaseModel):
    employee_id: int
    shift_name: str = "Standard (09:00-17:30)"


class CheckOutRequest(BaseModel):
    employee_id: int


class AttendanceCorrectionRequest(BaseModel):
    attendance_id: int
    reason: str = Field(min_length=3)


class AttendanceCorrectionDecision(BaseModel):
    decision: str  # approved | rejected
    worked_hours: Optional[float] = None


# --- Leave ---
class LeaveRequestCreate(BaseModel):
    employee_id: int
    leave_type: str  # casual | sick | earned
    start_date: date
    end_date: date
    reason: str = Field(min_length=3)


class LeaveDecisionRequest(BaseModel):
    decision: str  # approved | rejected
    notes: Optional[str] = None


# --- Payroll ---
class SalaryStructureCreate(BaseModel):
    employee_id: int
    basic_salary: float = Field(gt=0)
    housing_allowance: float = Field(ge=0, default=0)
    transport_allowance: float = Field(ge=0, default=0)
    other_allowances: float = Field(ge=0, default=0)
    standard_deductions: float = Field(ge=0, default=0)
    tax_rate_percent: float = Field(ge=0, le=60, default=15.0)


class PayrollRunRequest(BaseModel):
    pay_period: str = Field(pattern=r"^\d{4}-\d{2}$")
    bonuses: Dict[int, float] = Field(default_factory=dict)
    compliance_verified: bool = True


# --- Finance ---
class CustomerCreate(BaseModel):
    name: str
    email: Optional[str] = None
    phone: Optional[str] = None
    tax_id: Optional[str] = None
    address: Optional[str] = None


class VendorCreate(BaseModel):
    name: str
    category: str = "General"
    email: Optional[str] = None
    phone: Optional[str] = None
    payment_terms_days: int = 30


class BudgetCreate(BaseModel):
    department_id: Optional[int] = None
    category: str
    fiscal_period: str
    allocated_amount: float = Field(gt=0)
    alert_threshold_percent: int = Field(ge=10, le=100, default=85)


class InvoiceCreate(BaseModel):
    invoice_type: str = "receivable"
    customer_id: Optional[int] = None
    vendor_id: Optional[int] = None
    due_date: date
    line_items: List[Dict[str, Any]] = Field(default_factory=list)
    subtotal: float = Field(gt=0)
    tax_amount: float = Field(ge=0, default=0)
    notes: Optional[str] = None


class ExpenseCreate(BaseModel):
    department_id: Optional[int] = None
    vendor_id: Optional[int] = None
    title: str
    category: str
    amount: float = Field(gt=0)
    expense_date: Optional[date] = None
    notes: Optional[str] = None


class TransactionCreate(BaseModel):
    tx_type: str = "income"  # income | expense
    category: str
    amount: float = Field(gt=0)
    transaction_date: Optional[date] = None
    description: str = ""


# --- Inventory & Procurement ---
class WarehouseCreate(BaseModel):
    name: str
    code: str
    location: str = ""
    capacity_units: int = 10000


class ProductCreate(BaseModel):
    warehouse_id: Optional[int] = None
    preferred_vendor_id: Optional[int] = None
    sku: str
    name: str
    category: str
    unit: str = "pcs"
    unit_cost: float = Field(ge=0)
    selling_price: float = Field(ge=0, default=0)
    current_stock: int = Field(ge=0, default=0)
    min_stock_level: int = Field(ge=0, default=10)
    reorder_quantity: int = Field(ge=1, default=50)


class StockMovementCreate(BaseModel):
    product_id: int
    warehouse_id: Optional[int] = None
    movement_type: str  # in | out | adjustment | transfer
    quantity: int = Field(gt=0)
    reference: Optional[str] = None
    notes: Optional[str] = None


class PurchaseOrderCreate(BaseModel):
    vendor_id: int
    items: List[Dict[str, Any]]
    expected_delivery_date: Optional[date] = None
    notes: Optional[str] = None


# --- Projects ---
class ProjectCreate(BaseModel):
    department_id: Optional[int] = None
    manager_employee_id: Optional[int] = None
    code: str
    name: str
    description: Optional[str] = None
    start_date: Optional[date] = None
    deadline: date
    budget: float = Field(ge=0, default=0)
    allocated_employee_ids: List[int] = Field(default_factory=list)


class TaskCreate(BaseModel):
    project_id: int
    assigned_employee_id: Optional[int] = None
    title: str
    description: Optional[str] = None
    priority: str = "medium"
    due_date: date
    estimated_hours: float = 8.0


class TaskUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = None
    progress_percent: Optional[int] = Field(default=None, ge=0, le=100)
    priority: Optional[str] = None
    assigned_employee_id: Optional[int] = None
    due_date: Optional[date] = None
    estimated_hours: Optional[float] = Field(default=None, gt=0)


class ProjectUpdate(BaseModel):
    status: Optional[str] = None
    progress_percent: Optional[int] = Field(default=None, ge=0, le=100)
    deadline: Optional[date] = None
    budget: Optional[float] = Field(default=None, ge=0)
    spent_budget: Optional[float] = Field(default=None, ge=0)


# --- Recruitment ---
class JobOpeningCreate(BaseModel):
    department_id: Optional[int] = None
    title: str
    employment_type: str = "full_time"
    location: str = "Remote / Hybrid"
    openings_count: int = 1
    requirements: Optional[str] = None


class CandidateCreate(BaseModel):
    job_opening_id: int
    full_name: str
    email: EmailStr
    phone: Optional[str] = None


class CandidateStageUpdate(BaseModel):
    stage: str
    interview_scheduled_at: Optional[datetime] = None
    interview_feedback: Optional[str] = None
    score: Optional[int] = Field(default=None, ge=1, le=100)
