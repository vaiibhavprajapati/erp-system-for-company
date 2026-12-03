import secrets
from datetime import date
from typing import Any, Dict, List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import TenantContext, check_user_quota, record_audit, require_permission
from app.core.security import create_purpose_token, hash_password
from app.models.auth import Role, User
from app.models.hrm import Department, Designation, Employee, LeaveBalance
from app.schemas.erp import DepartmentCreate, DesignationCreate, EmployeeCreate, EmployeeUpdate

router = APIRouter(prefix="/hrm", tags=["Human Resource Management"])

DEFAULT_ONBOARDING = [
    {"step": "Verify Government ID & Tax Forms", "completed": False},
    {"step": "Sign Employment Contract & NDA", "completed": False},
    {"step": "Provision Corporate Email & RBAC Access", "completed": False},
    {"step": "Assign Manager & Department Orientation", "completed": False},
]

DEFAULT_OFFBOARDING = [
    {"step": "Revoke System & VPN Credentials", "completed": False},
    {"step": "Collect Company Hardware & Badges", "completed": False},
    {"step": "Finalize Exit Interview & Settlement", "completed": False},
]


@router.get("/departments")
def list_departments(
    ctx: TenantContext = Depends(require_permission("hrm:read")),
    db: Session = Depends(get_db),
):
    depts = db.query(Department).filter(Department.company_id == ctx.company_id, Department.is_deleted.is_(False)).all()
    return [
        {"id": d.id, "name": d.name, "code": d.code, "description": d.description, "manager_employee_id": d.manager_employee_id}
        for d in depts
    ]


@router.post("/departments", status_code=status.HTTP_201_CREATED)
def create_department(
    payload: DepartmentCreate,
    ctx: TenantContext = Depends(require_permission("hrm:write")),
    db: Session = Depends(get_db),
):
    dept = Department(company_id=ctx.company_id, **payload.model_dump())
    db.add(dept)
    db.commit()
    db.refresh(dept)
    return {"id": dept.id, "name": dept.name, "code": dept.code, "description": dept.description}


@router.get("/designations")
def list_designations(
    ctx: TenantContext = Depends(require_permission("hrm:read")),
    db: Session = Depends(get_db),
):
    items = db.query(Designation).filter(Designation.company_id == ctx.company_id).all()
    return [{"id": x.id, "title": x.title, "level": x.level, "department_id": x.department_id} for x in items]


@router.post("/designations", status_code=status.HTTP_201_CREATED)
def create_designation(
    payload: DesignationCreate,
    ctx: TenantContext = Depends(require_permission("hrm:write")),
    db: Session = Depends(get_db),
):
    desig = Designation(company_id=ctx.company_id, **payload.model_dump())
    db.add(desig)
    db.commit()
    db.refresh(desig)
    return {"id": desig.id, "title": desig.title, "level": desig.level, "department_id": desig.department_id}


@router.get("/employees")
def list_employees(
    status_filter: str | None = None,
    department_id: int | None = None,
    ctx: TenantContext = Depends(require_permission("hrm:read")),
    db: Session = Depends(get_db),
):
    q = db.query(Employee).filter(Employee.company_id == ctx.company_id, Employee.is_deleted.is_(False))
    if status_filter:
        q = q.filter(Employee.status == status_filter)
    if department_id:
        q = q.filter(Employee.department_id == department_id)
    employees = q.order_by(Employee.id).all()
    depts = {d.id: d.name for d in db.query(Department).filter(Department.company_id == ctx.company_id).all()}
    desigs = {d.id: d.title for d in db.query(Designation).filter(Designation.company_id == ctx.company_id).all()}
    return [
        {
            "id": e.id,
            "employee_code": e.employee_code,
            "first_name": e.first_name,
            "last_name": e.last_name,
            "full_name": f"{e.first_name} {e.last_name}",
            "email": e.email,
            "phone": e.phone,
            "department_id": e.department_id,
            "department_name": depts.get(e.department_id, "Unassigned"),
            "designation_id": e.designation_id,
            "designation_title": desigs.get(e.designation_id, "Staff"),
            "manager_id": e.manager_id,
            "hire_date": e.hire_date,
            "employment_type": e.employment_type,
            "status": e.status,
            "documents_complete": e.documents_complete,
            "onboarding_checklist": e.onboarding_checklist,
            "offboarding_checklist": e.offboarding_checklist,
            "employment_history": e.employment_history,
        }
        for e in employees
    ]


@router.post("/employees", status_code=status.HTTP_201_CREATED)
def create_employee(
    payload: EmployeeCreate,
    ctx: TenantContext = Depends(require_permission("hrm:write")),
    db: Session = Depends(get_db),
):
    assert ctx.company_id is not None
    count = db.query(Employee).filter(Employee.company_id == ctx.company_id).count()
    emp_code = f"EMP-{count + 1:04d}"

    user_id = None
    invite_tok = None
    if payload.create_user_account:
        check_user_quota(db, ctx.company_id)
        if db.query(User).filter(User.email == payload.email.lower()).first():
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User email already exists")
        role = db.query(Role).filter(Role.company_id == ctx.company_id, Role.name == payload.role_name).first()
        if not role:
            role = db.query(Role).filter(Role.company_id == ctx.company_id, Role.name == "employee").first()
        invite_tok = create_purpose_token(payload.email.lower(), "invite", minutes=60 * 72)
        user = User(
            company_id=ctx.company_id,
            role_id=role.id,
            email=payload.email.lower(),
            full_name=f"{payload.first_name} {payload.last_name}",
            password_hash=hash_password(secrets.token_urlsafe(14)),
            is_active=True,
            invitation_token=invite_tok,
        )
        db.add(user)
        db.flush()
        user_id = user.id

    emp = Employee(
        company_id=ctx.company_id,
        user_id=user_id,
        branch_id=payload.branch_id,
        department_id=payload.department_id,
        designation_id=payload.designation_id,
        manager_id=payload.manager_id,
        employee_code=emp_code,
        first_name=payload.first_name,
        last_name=payload.last_name,
        email=payload.email.lower(),
        phone=payload.phone,
        hire_date=payload.hire_date or date.today(),
        employment_type=payload.employment_type,
        status=payload.status,
        onboarding_checklist=DEFAULT_ONBOARDING,
        offboarding_checklist=DEFAULT_OFFBOARDING,
        employment_history=[{"date": str(payload.hire_date or date.today()), "event": "Hired", "status": payload.status}],
    )
    db.add(emp)
    db.flush()
    db.add(LeaveBalance(company_id=ctx.company_id, employee_id=emp.id, year=date.today().year))
    record_audit(db, action="employee_created", resource_type="employee", resource_id=emp.id, company_id=ctx.company_id, user_id=ctx.user.id)
    db.commit()
    db.refresh(emp)
    return {
        "id": emp.id,
        "employee_code": emp.employee_code,
        "full_name": f"{emp.first_name} {emp.last_name}",
        "status": emp.status,
        "invitation_token": invite_tok,
        "invite_path": f"/login?invite={invite_tok}" if invite_tok else None,
    }


@router.patch("/employees/{employee_id}")
def update_employee(
    employee_id: int,
    payload: EmployeeUpdate,
    ctx: TenantContext = Depends(require_permission("hrm:write")),
    db: Session = Depends(get_db),
):
    emp = db.query(Employee).filter(Employee.id == employee_id, Employee.company_id == ctx.company_id, Employee.is_deleted.is_(False)).first()
    if not emp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Employee not found")

    updates = payload.model_dump(exclude_unset=True)
    history = list(emp.employment_history or [])
    if "status" in updates and updates["status"] != emp.status:
        history.append({"date": str(date.today()), "event": f"Status changed to {updates['status']}", "by": ctx.user.email})
    for k, v in updates.items():
        setattr(emp, k, v)
    emp.employment_history = history
    record_audit(db, action="employee_updated", resource_type="employee", resource_id=emp.id, company_id=ctx.company_id, user_id=ctx.user.id)
    db.commit()
    return {"id": emp.id, "status": emp.status, "documents_complete": emp.documents_complete}


@router.get("/org-chart")
def get_org_chart(
    ctx: TenantContext = Depends(require_permission("hrm:read")),
    db: Session = Depends(get_db),
):
    employees = db.query(Employee).filter(Employee.company_id == ctx.company_id, Employee.is_deleted.is_(False)).all()
    depts = {d.id: d.name for d in db.query(Department).filter(Department.company_id == ctx.company_id).all()}
    desigs = {d.id: d.title for d in db.query(Designation).filter(Designation.company_id == ctx.company_id).all()}

    nodes: Dict[int, Dict[str, Any]] = {}
    for e in employees:
        nodes[e.id] = {
            "id": e.id,
            "employee_code": e.employee_code,
            "name": f"{e.first_name} {e.last_name}",
            "title": desigs.get(e.designation_id, "Staff"),
            "department": depts.get(e.department_id, "General"),
            "manager_id": e.manager_id,
            "status": e.status,
            "reports": [],
        }

    roots: List[Dict[str, Any]] = []
    for node in nodes.values():
        mid = node["manager_id"]
        if mid and mid in nodes and mid != node["id"]:
            nodes[mid]["reports"].append(node)
        else:
            roots.append(node)
    return roots
