from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text

from app.api.v1 import (
    ai_center,
    attendance,
    auth,
    dashboard,
    documents,
    finance,
    hrm,
    inventory,
    leave,
    payroll,
    procurement,
    projects,
    rbac,
    recruitment,
    saas,
    workflows,
)
from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.core.rate_limit import RateLimitMiddleware
from app.core.rbac import ensure_platform_super_admin_role, seed_global_permissions
from app.services.saas_service import seed_subscription_plans

settings = get_settings()


def _ensure_schema_columns() -> None:
    """Safely add newly introduced columns on existing databases without dropping data."""
    try:
        insp = inspect(engine)
        if insp.has_table("companies"):
            cols = {c["name"] for c in insp.get_columns("companies")}
            if "join_code" not in cols:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE companies ADD COLUMN join_code VARCHAR(32)"))
    except Exception:
        pass


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _ensure_schema_columns()
    db = SessionLocal()
    try:
        seed_global_permissions(db)
        ensure_platform_super_admin_role(db)
        seed_subscription_plans(db)
        db.commit()
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description="AI-Native Enterprise Resource Planning and Business Intelligence SaaS Platform",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(RateLimitMiddleware, requests_per_minute=settings.RATE_LIMIT_PER_MINUTE)


@app.get("/health")
def health_check():
    return {"status": "healthy", "app": settings.APP_NAME, "environment": settings.APP_ENV}


prefix = settings.API_V1_PREFIX
app.include_router(auth.router, prefix=prefix)
app.include_router(rbac.router, prefix=prefix)
app.include_router(saas.router, prefix=prefix)
app.include_router(dashboard.router, prefix=prefix)
app.include_router(hrm.router, prefix=prefix)
app.include_router(attendance.router, prefix=prefix)
app.include_router(leave.router, prefix=prefix)
app.include_router(payroll.router, prefix=prefix)
app.include_router(finance.router, prefix=prefix)
app.include_router(inventory.router, prefix=prefix)
app.include_router(projects.router, prefix=prefix)
app.include_router(procurement.router, prefix=prefix)
app.include_router(documents.router, prefix=prefix)
app.include_router(recruitment.router, prefix=prefix)
app.include_router(ai_center.router, prefix=prefix)
app.include_router(workflows.router, prefix=prefix)
