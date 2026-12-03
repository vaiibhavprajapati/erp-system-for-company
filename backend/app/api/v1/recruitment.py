from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import TenantContext, require_permission
from app.core.security import validate_upload_file
from app.core.storage import storage_service
from app.models.hrm import Department
from app.models.operations import Candidate, JobOpening
from app.schemas.erp import CandidateCreate, CandidateStageUpdate, JobOpeningCreate

router = APIRouter(prefix="/recruitment", tags=["Recruitment"])


@router.get("/jobs")
def list_jobs(ctx: TenantContext = Depends(require_permission("recruitment:read")), db: Session = Depends(get_db)):
    jobs = db.query(JobOpening).filter(JobOpening.company_id == ctx.company_id, JobOpening.is_deleted.is_(False)).all()
    depts = {d.id: d.name for d in db.query(Department).filter(Department.company_id == ctx.company_id).all()}
    return [
        {
            "id": j.id,
            "title": j.title,
            "department_id": j.department_id,
            "department_name": depts.get(j.department_id, "General"),
            "employment_type": j.employment_type,
            "location": j.location,
            "openings_count": j.openings_count,
            "requirements": j.requirements,
            "status": j.status,
        }
        for j in jobs
    ]


@router.post("/jobs", status_code=status.HTTP_201_CREATED)
def create_job(payload: JobOpeningCreate, ctx: TenantContext = Depends(require_permission("recruitment:write")), db: Session = Depends(get_db)):
    job = JobOpening(company_id=ctx.company_id, **payload.model_dump())
    db.add(job)
    db.commit()
    db.refresh(job)
    return {"id": job.id, "title": job.title, "status": job.status}


@router.patch("/jobs/{job_id}")
def update_job_status(job_id: int, status_val: str, ctx: TenantContext = Depends(require_permission("recruitment:write")), db: Session = Depends(get_db)):
    job = db.query(JobOpening).filter(JobOpening.id == job_id, JobOpening.company_id == ctx.company_id).first()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job opening not found")
    job.status = status_val
    db.commit()
    return {"id": job.id, "status": job.status}


@router.get("/candidates")
def list_candidates(job_opening_id: int | None = None, ctx: TenantContext = Depends(require_permission("recruitment:read")), db: Session = Depends(get_db)):
    q = db.query(Candidate).filter(Candidate.company_id == ctx.company_id, Candidate.is_deleted.is_(False))
    if job_opening_id:
        q = q.filter(Candidate.job_opening_id == job_opening_id)
    rows = q.order_by(Candidate.id.desc()).all()
    jobs = {j.id: j.title for j in db.query(JobOpening).filter(JobOpening.company_id == ctx.company_id).all()}
    return [
        {
            "id": c.id,
            "job_opening_id": c.job_opening_id,
            "job_title": jobs.get(c.job_opening_id, "Role"),
            "full_name": c.full_name,
            "email": c.email,
            "phone": c.phone,
            "stage": c.stage,
            "interview_scheduled_at": c.interview_scheduled_at,
            "interview_feedback": c.interview_feedback,
            "score": c.score,
            "has_resume": bool(c.resume_storage_key),
        }
        for c in rows
    ]


@router.post("/candidates", status_code=status.HTTP_201_CREATED)
def register_candidate(payload: CandidateCreate, ctx: TenantContext = Depends(require_permission("recruitment:write")), db: Session = Depends(get_db)):
    job = db.query(JobOpening).filter(JobOpening.id == payload.job_opening_id, JobOpening.company_id == ctx.company_id).first()
    if not job:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job opening not found")
    cand = Candidate(company_id=ctx.company_id, **payload.model_dump())
    db.add(cand)
    db.commit()
    db.refresh(cand)
    return {"id": cand.id, "full_name": cand.full_name, "stage": cand.stage}


@router.post("/candidates/{candidate_id}/resume")
async def upload_resume(
    candidate_id: int,
    file: UploadFile = File(...),
    ctx: TenantContext = Depends(require_permission("recruitment:write")),
    db: Session = Depends(get_db),
):
    assert ctx.company_id is not None
    cand = db.query(Candidate).filter(Candidate.id == candidate_id, Candidate.company_id == ctx.company_id).first()
    if not cand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate not found")
    content, filename, _ = await validate_upload_file(file)
    key = storage_service.save_bytes(ctx.company_id, filename, content, file.content_type or "application/pdf")
    cand.resume_storage_key = key
    db.commit()
    return {"id": cand.id, "resume_uploaded": True}


@router.patch("/candidates/{candidate_id}")
def update_candidate_stage(
    candidate_id: int,
    payload: CandidateStageUpdate,
    ctx: TenantContext = Depends(require_permission("recruitment:write")),
    db: Session = Depends(get_db),
):
    cand = db.query(Candidate).filter(Candidate.id == candidate_id, Candidate.company_id == ctx.company_id).first()
    if not cand:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Candidate not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(cand, k, v)
    db.commit()
    return {"id": cand.id, "stage": cand.stage, "score": cand.score}


@router.get("/analytics")
def recruitment_analytics(ctx: TenantContext = Depends(require_permission("recruitment:read")), db: Session = Depends(get_db)):
    cands = db.query(Candidate).filter(Candidate.company_id == ctx.company_id, Candidate.is_deleted.is_(False)).all()
    stages = {}
    for c in cands:
        stages[c.stage] = stages.get(c.stage, 0) + 1
    open_jobs = db.query(JobOpening).filter(JobOpening.company_id == ctx.company_id, JobOpening.status == "open", JobOpening.is_deleted.is_(False)).count()
    return {
        "open_positions": open_jobs,
        "total_candidates": len(cands),
        "pipeline_stages": [{"stage": k, "count": v} for k, v in stages.items()],
    }
