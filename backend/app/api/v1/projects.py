from datetime import date
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import TenantContext, require_permission
from app.models.hrm import Department, Employee
from app.models.operations import Project, Task, TaskComment
from app.schemas.erp import ProjectCreate, ProjectUpdate, TaskCreate, TaskUpdate

router = APIRouter(prefix="/projects", tags=["Project Management"])


@router.get("/")
def list_projects(ctx: TenantContext = Depends(require_permission("projects:read")), db: Session = Depends(get_db)):
    projs = db.query(Project).filter(Project.company_id == ctx.company_id, Project.is_deleted.is_(False)).all()
    depts = {d.id: d.name for d in db.query(Department).filter(Department.company_id == ctx.company_id).all()}
    today = date.today()
    out = []
    for p in projs:
        tasks = db.query(Task).filter(Task.project_id == p.id, Task.is_deleted.is_(False)).all()
        overdue_tasks = sum(1 for t in tasks if t.status != "done" and t.due_date < today)
        is_delayed = p.status == "delayed" or (p.status != "completed" and p.deadline < today)
        out.append(
            {
                "id": p.id,
                "code": p.code,
                "name": p.name,
                "description": p.description,
                "department_name": depts.get(p.department_id, "Cross-Functional"),
                "start_date": p.start_date,
                "deadline": p.deadline,
                "budget": float(p.budget),
                "spent_budget": float(p.spent_budget),
                "progress_percent": p.progress_percent,
                "status": "delayed" if is_delayed else p.status,
                "total_tasks": len(tasks),
                "overdue_tasks": overdue_tasks,
                "allocated_employee_ids": p.allocated_employee_ids,
            }
        )
    return out


@router.post("/", status_code=status.HTTP_201_CREATED)
def create_project(payload: ProjectCreate, ctx: TenantContext = Depends(require_permission("projects:write")), db: Session = Depends(get_db)):
    p = Project(
        company_id=ctx.company_id,
        department_id=payload.department_id,
        manager_employee_id=payload.manager_employee_id,
        code=payload.code,
        name=payload.name,
        description=payload.description,
        start_date=payload.start_date or date.today(),
        deadline=payload.deadline,
        budget=payload.budget,
        allocated_employee_ids=payload.allocated_employee_ids,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    return {"id": p.id, "code": p.code, "name": p.name}


@router.patch("/{project_id}")
def update_project(project_id: int, payload: ProjectUpdate, ctx: TenantContext = Depends(require_permission("projects:write")), db: Session = Depends(get_db)):
    proj = db.query(Project).filter(Project.id == project_id, Project.company_id == ctx.company_id, Project.is_deleted.is_(False)).first()
    if not proj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(proj, k, v)
    db.commit()
    return {"id": proj.id, "status": proj.status, "progress_percent": proj.progress_percent}


@router.get("/{project_id}/tasks")
def list_tasks(project_id: int, ctx: TenantContext = Depends(require_permission("projects:read")), db: Session = Depends(get_db)):
    proj = db.query(Project).filter(Project.id == project_id, Project.company_id == ctx.company_id).first()
    if not proj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    tasks = db.query(Task).filter(Task.project_id == project_id, Task.is_deleted.is_(False)).order_by(Task.due_date.asc()).all()
    emps = {e.id: f"{e.first_name} {e.last_name}" for e in db.query(Employee).filter(Employee.company_id == ctx.company_id).all()}
    today = date.today()
    return [
        {
            "id": t.id,
            "project_id": t.project_id,
            "title": t.title,
            "description": t.description,
            "assigned_employee_id": t.assigned_employee_id,
            "assignee_name": emps.get(t.assigned_employee_id, "Unassigned"),
            "priority": t.priority,
            "due_date": t.due_date,
            "progress_percent": t.progress_percent,
            "estimated_hours": float(t.estimated_hours),
            "status": t.status,
            "is_overdue": t.status != "done" and t.due_date < today,
        }
        for t in tasks
    ]


@router.post("/tasks", status_code=status.HTTP_201_CREATED)
def create_task(payload: TaskCreate, ctx: TenantContext = Depends(require_permission("projects:write")), db: Session = Depends(get_db)):
    proj = db.query(Project).filter(Project.id == payload.project_id, Project.company_id == ctx.company_id).first()
    if not proj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    task = Task(company_id=ctx.company_id, **payload.model_dump())
    db.add(task)
    db.commit()
    db.refresh(task)
    return {"id": task.id, "title": task.title, "status": task.status}


@router.patch("/tasks/{task_id}")
def update_task(task_id: int, payload: TaskUpdate, ctx: TenantContext = Depends(require_permission("projects:write")), db: Session = Depends(get_db)):
    task = db.query(Task).filter(Task.id == task_id, Task.company_id == ctx.company_id).first()
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(task, k, v)
    if task.status == "done":
        task.progress_percent = 100

    # Recompute project progress
    all_tasks = db.query(Task).filter(Task.project_id == task.project_id, Task.is_deleted.is_(False)).all()
    if all_tasks:
        avg_prog = int(sum(t.progress_percent for t in all_tasks) / len(all_tasks))
        proj = db.query(Project).filter(Project.id == task.project_id).first()
        if proj:
            proj.progress_percent = avg_prog
            if avg_prog == 100:
                proj.status = "completed"
    db.commit()
    return {"id": task.id, "status": task.status, "progress_percent": task.progress_percent}


@router.get("/tasks/{task_id}/comments")
def list_task_comments(task_id: int, ctx: TenantContext = Depends(require_permission("projects:read")), db: Session = Depends(get_db)):
    task = db.query(Task).filter(Task.id == task_id, Task.company_id == ctx.company_id).first()
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    rows = db.query(TaskComment).filter(TaskComment.task_id == task_id, TaskComment.company_id == ctx.company_id).order_by(TaskComment.id.desc()).all()
    return [{"id": c.id, "content": c.content, "created_at": c.created_at} for c in rows]


@router.post("/tasks/{task_id}/comments", status_code=status.HTTP_201_CREATED)
def add_task_comment(task_id: int, content: str, ctx: TenantContext = Depends(require_permission("projects:write")), db: Session = Depends(get_db)):
    task = db.query(Task).filter(Task.id == task_id, Task.company_id == ctx.company_id).first()
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    c = TaskComment(company_id=ctx.company_id, task_id=task.id, author_user_id=ctx.user.id, content=content)
    db.add(c)
    db.commit()
    return {"id": c.id, "content": c.content}
