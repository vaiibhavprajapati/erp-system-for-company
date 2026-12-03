from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import TenantContext, record_audit, require_permission, require_super_admin
from app.models.ai_docs import AuditLog
from app.models.auth import User
from app.models.saas import Branch, Company, CompanySubscription, SubscriptionPlan
from app.schemas.auth import PlanChangeRequest
from app.services.saas_service import billing_provider, get_or_create_usage, seed_subscription_plans

router = APIRouter(prefix="/saas", tags=["SaaS Subscription & Platform"])


@router.get("/plans")
def list_plans(db: Session = Depends(get_db)):
    seed_subscription_plans(db)
    db.commit()
    plans = db.query(SubscriptionPlan).filter(SubscriptionPlan.is_active.is_(True)).order_by(SubscriptionPlan.monthly_price).all()
    return [
        {
            "id": p.id,
            "code": p.code,
            "name": p.name,
            "description": p.description,
            "monthly_price": float(p.monthly_price),
            "annual_price": float(p.annual_price),
            "max_users": p.max_users,
            "max_storage_mb": p.max_storage_mb,
            "max_ai_queries_monthly": p.max_ai_queries_monthly,
            "features": p.features,
        }
        for p in plans
    ]


@router.get("/subscription")
def get_company_subscription(
    ctx: TenantContext = Depends(require_permission("billing:read")),
    db: Session = Depends(get_db),
):
    assert ctx.company_id is not None
    sub = (
        db.query(CompanySubscription)
        .filter(CompanySubscription.company_id == ctx.company_id)
        .order_by(CompanySubscription.id.desc())
        .first()
    )
    usage = get_or_create_usage(db, ctx.company_id)
    db.commit()
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No subscription found")
    return {
        "subscription": {
            "id": sub.id,
            "plan_code": sub.plan.code,
            "plan_name": sub.plan.name,
            "billing_cycle": sub.billing_cycle,
            "status": sub.status,
            "trial_ends_at": sub.trial_ends_at,
            "current_period_start": sub.current_period_start,
            "current_period_end": sub.current_period_end,
            "auto_renew": sub.auto_renew,
            "billing_history": sub.billing_history,
            "limits": {
                "max_users": sub.plan.max_users,
                "max_storage_mb": sub.plan.max_storage_mb,
                "max_ai_queries_monthly": sub.plan.max_ai_queries_monthly,
            },
        },
        "usage": {
            "period_month": usage.period_month,
            "active_users": usage.active_users,
            "storage_used_mb": float(usage.storage_used_mb),
            "ai_queries_count": usage.ai_queries_count,
        },
    }


@router.post("/subscription/change")
def change_subscription_plan(
    payload: PlanChangeRequest,
    ctx: TenantContext = Depends(require_permission("billing:write")),
    db: Session = Depends(get_db),
):
    assert ctx.company_id is not None
    plans = seed_subscription_plans(db)
    target_plan = plans.get(payload.plan_code)
    if not target_plan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found")

    sub = (
        db.query(CompanySubscription)
        .filter(CompanySubscription.company_id == ctx.company_id)
        .order_by(CompanySubscription.id.desc())
        .first()
    )
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Subscription not found")

    intent = billing_provider.create_checkout_intent(ctx.company_id, target_plan, payload.billing_cycle)
    now = datetime.now(timezone.utc)
    period_days = 365 if payload.billing_cycle == "annual" else 30

    sub.plan_id = target_plan.id
    sub.billing_cycle = payload.billing_cycle
    sub.status = "active"
    sub.current_period_start = now
    sub.current_period_end = now + timedelta(days=period_days)
    history = list(sub.billing_history or [])
    history.append(
        {
            "date": now.isoformat(),
            "event": "plan_changed",
            "plan": target_plan.name,
            "billing_cycle": payload.billing_cycle,
            "amount": intent["amount"],
            "status": "paid",
        }
    )
    sub.billing_history = history

    record_audit(
        db,
        action="subscription_changed",
        resource_type="company_subscription",
        resource_id=sub.id,
        company_id=ctx.company_id,
        user_id=ctx.user.id,
        details={"plan_code": target_plan.code, "billing_cycle": payload.billing_cycle, "amount": intent["amount"]},
    )
    db.commit()
    return {"message": f"Switched to {target_plan.name} ({payload.billing_cycle})", "checkout": intent}


@router.get("/branches")
def list_branches(
    ctx: TenantContext = Depends(require_permission("hrm:read")),
    db: Session = Depends(get_db),
):
    branches = db.query(Branch).filter(Branch.company_id == ctx.company_id, Branch.is_deleted.is_(False)).all()
    return [
        {
            "id": b.id,
            "name": b.name,
            "code": b.code,
            "city": b.city,
            "country": b.country,
            "is_headquarters": b.is_headquarters,
        }
        for b in branches
    ]


@router.get("/audit-logs")
def list_audit_logs(
    limit: int = 50,
    ctx: TenantContext = Depends(require_permission("audit:read")),
    db: Session = Depends(get_db),
):
    logs = (
        db.query(AuditLog)
        .filter(AuditLog.company_id == ctx.company_id)
        .order_by(AuditLog.id.desc())
        .limit(min(limit, 200))
        .all()
    )
    return [
        {
            "id": l.id,
            "action": l.action,
            "resource_type": l.resource_type,
            "resource_id": l.resource_id,
            "status": l.status,
            "user_id": l.user_id,
            "details": l.details,
            "created_at": l.created_at,
        }
        for l in logs
    ]


@router.get("/super-admin/tenants")
def list_all_tenants(
    ctx: TenantContext = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    companies = db.query(Company).filter(Company.is_deleted.is_(False)).all()
    result = []
    for c in companies:
        sub = (
            db.query(CompanySubscription)
            .filter(CompanySubscription.company_id == c.id)
            .order_by(CompanySubscription.id.desc())
            .first()
        )
        user_count = db.query(User).filter(User.company_id == c.id, User.is_deleted.is_(False)).count()
        usage = get_or_create_usage(db, c.id)
        result.append(
            {
                "id": c.id,
                "name": c.name,
                "slug": c.slug,
                "industry": c.industry,
                "currency": c.currency,
                "is_active": c.is_active,
                "plan_name": sub.plan.name if sub else "None",
                "subscription_status": sub.status if sub else "none",
                "user_count": user_count,
                "ai_queries_count": usage.ai_queries_count,
                "storage_used_mb": float(usage.storage_used_mb),
            }
        )
    db.commit()
    return result
