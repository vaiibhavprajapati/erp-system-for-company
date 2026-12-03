from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.ai_docs import DocumentVersion
from app.models.auth import User
from app.models.saas import CompanySubscription, SubscriptionPlan, UsageRecord

settings = get_settings()

DEFAULT_PLANS = [
    {
        "code": "starter",
        "name": "Starter",
        "description": "Essential ERP + AI Copilot for emerging businesses",
        "monthly_price": 99.00,
        "annual_price": 990.00,
        "max_users": 15,
        "max_storage_mb": 2048,
        "max_ai_queries_monthly": 500,
        "features": {
            "erp_modules": ["hrm", "attendance", "leave", "finance", "projects", "documents"],
            "ai_copilot": True,
            "policy_intelligence": True,
            "predictive_ml": False,
            "workflow_automation": True,
        },
    },
    {
        "code": "growth",
        "name": "Growth",
        "description": "Full ERP suite + Policy Intelligence + Workflow Agents & Predictive BI",
        "monthly_price": 299.00,
        "annual_price": 2990.00,
        "max_users": 100,
        "max_storage_mb": 20480,
        "max_ai_queries_monthly": 5000,
        "features": {
            "erp_modules": "all",
            "ai_copilot": True,
            "policy_intelligence": True,
            "predictive_ml": True,
            "workflow_automation": True,
        },
    },
    {
        "code": "enterprise",
        "name": "Enterprise",
        "description": "Unlimited scale, custom SLAs, PostgreSQL RLS, dedicated AI model routing",
        "monthly_price": 799.00,
        "annual_price": 7990.00,
        "max_users": 1000,
        "max_storage_mb": 102400,
        "max_ai_queries_monthly": 50000,
        "features": {
            "erp_modules": "all",
            "ai_copilot": True,
            "policy_intelligence": True,
            "predictive_ml": True,
            "workflow_automation": True,
            "custom_llm": True,
        },
    },
]


def seed_subscription_plans(db: Session) -> Dict[str, SubscriptionPlan]:
    existing = {p.code: p for p in db.query(SubscriptionPlan).all()}
    for p_data in DEFAULT_PLANS:
        if p_data["code"] not in existing:
            plan = SubscriptionPlan(**p_data)
            db.add(plan)
            db.flush()
            existing[plan.code] = plan
    return existing


def get_or_create_usage(db: Session, company_id: int) -> UsageRecord:
    month_key = date.today().strftime("%Y-%m")
    rec = (
        db.query(UsageRecord)
        .filter(UsageRecord.company_id == company_id, UsageRecord.period_month == month_key)
        .first()
    )
    if not rec:
        rec = UsageRecord(company_id=company_id, period_month=month_key, recorded_date=date.today())
        db.add(rec)
        db.flush()

    active_users = db.query(User).filter(User.company_id == company_id, User.is_deleted.is_(False), User.is_active.is_(True)).count()
    total_bytes = sum(
        v.size_bytes for v in db.query(DocumentVersion).filter(DocumentVersion.company_id == company_id).all()
    )
    rec.active_users = active_users
    rec.storage_used_mb = round(total_bytes / (1024 * 1024), 2)
    return rec


def increment_ai_usage(db: Session, company_id: int) -> UsageRecord:
    rec = get_or_create_usage(db, company_id)
    rec.ai_queries_count += 1
    return rec


class BillingProviderInterface:
    """Payment provider abstraction keeping Stripe keys solely in environment variables."""

    def create_checkout_intent(self, company_id: int, plan: SubscriptionPlan, billing_cycle: str) -> Dict[str, Any]:
        amount = float(plan.annual_price if billing_cycle == "annual" else plan.monthly_price)
        return {
            "provider": settings.BILLING_PROVIDER,
            "configured": bool(settings.STRIPE_SECRET_KEY),
            "amount": amount,
            "currency": "USD",
            "plan_code": plan.code,
            "billing_cycle": billing_cycle,
            "status": "succeeded" if settings.BILLING_PROVIDER == "stripe_mock" else "requires_payment_method",
        }


billing_provider = BillingProviderInterface()


def create_trial_subscription(db: Session, company_id: int, plan_code: str = "growth", billing_cycle: str = "monthly") -> CompanySubscription:
    plans = seed_subscription_plans(db)
    plan = plans.get(plan_code) or plans["growth"]
    now = datetime.now(timezone.utc)
    period_days = 365 if billing_cycle == "annual" else 30
    sub = CompanySubscription(
        company_id=company_id,
        plan_id=plan.id,
        billing_cycle=billing_cycle,
        status="trialing",
        trial_ends_at=now + timedelta(days=14),
        current_period_start=now,
        current_period_end=now + timedelta(days=period_days),
        billing_history=[
            {
                "date": now.isoformat(),
                "event": "trial_started",
                "plan": plan.name,
                "amount": 0.0,
                "status": "trialing",
            }
        ],
    )
    db.add(sub)
    db.flush()
    return sub
