from dataclasses import dataclass
from typing import Callable, Optional, Set
from fastapi import Depends, Header, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.database import get_db, set_tenant_rls_context
from app.core.rbac import get_role_permissions
from app.core.security import decode_token
from app.models.ai_docs import AuditLog
from app.models.auth import Role, User
from app.models.saas import Company, CompanySubscription

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass
class TenantContext:
    user: User
    company_id: Optional[int]
    role_name: str
    permissions: Set[str]
    is_super_admin: bool


def record_audit(
    db: Session,
    action: str,
    resource_type: str,
    resource_id: Optional[str | int] = None,
    company_id: Optional[int] = None,
    user_id: Optional[int] = None,
    status_val: str = "success",
    details: Optional[dict] = None,
    ip_address: Optional[str] = None,
) -> None:
    log = AuditLog(
        company_id=company_id,
        user_id=user_id,
        action=action,
        resource_type=resource_type,
        resource_id=str(resource_id) if resource_id is not None else None,
        status=status_val,
        ip_address=ip_address,
        details=details or {},
    )
    db.add(log)


def get_current_context(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    x_company_id: Optional[int] = Header(default=None, alias="X-Company-Id"),
    db: Session = Depends(get_db),
) -> TenantContext:
    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")

    payload = decode_token(credentials.credentials, expected_type="access")
    user_id = int(payload["sub"])
    user = db.query(User).filter(User.id == user_id, User.is_deleted.is_(False)).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Inactive or missing user")

    role = db.query(Role).filter(Role.id == user.role_id).first()
    role_name = role.name if role else "employee"
    perms = get_role_permissions(db, user.role_id)

    # Tenant isolation: non-super-admins can NEVER switch into another company
    effective_company_id = user.company_id
    if user.is_super_admin and x_company_id is not None:
        company = db.query(Company).filter(Company.id == x_company_id, Company.is_deleted.is_(False)).first()
        if not company:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target company not found")
        effective_company_id = company.id
    elif x_company_id is not None and x_company_id != user.company_id:
        record_audit(
            db,
            action="cross_tenant_attempt",
            resource_type="company",
            resource_id=x_company_id,
            company_id=user.company_id,
            user_id=user.id,
            status_val="blocked",
            ip_address=request.client.host if request.client else None,
            details={"attempted_company_id": x_company_id},
        )
        db.commit()
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cross-tenant access denied")

    set_tenant_rls_context(db, effective_company_id, user.is_super_admin)

    return TenantContext(
        user=user,
        company_id=effective_company_id,
        role_name=role_name,
        permissions=perms,
        is_super_admin=user.is_super_admin,
    )


def require_tenant_company(ctx: TenantContext = Depends(get_current_context)) -> TenantContext:
    if ctx.company_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Company context is required. Super admins may pass X-Company-Id header.",
        )
    return ctx


def require_permission(permission_code: str) -> Callable[[TenantContext], TenantContext]:
    def dependency(ctx: TenantContext = Depends(require_tenant_company)) -> TenantContext:
        if ctx.is_super_admin or permission_code in ctx.permissions:
            return ctx
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Missing required permission: {permission_code}",
        )

    return dependency


def require_super_admin(ctx: TenantContext = Depends(get_current_context)) -> TenantContext:
    if not ctx.is_super_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Platform Super Admin access required")
    return ctx


def check_user_quota(db: Session, company_id: int) -> None:
    sub = (
        db.query(CompanySubscription)
        .filter(CompanySubscription.company_id == company_id)
        .order_by(CompanySubscription.id.desc())
        .first()
    )
    if not sub:
        return
    if sub.status == "canceled":
        raise HTTPException(status_code=status.HTTP_402_PAYMENT_REQUIRED, detail="Subscription is canceled")
    current_users = (
        db.query(User)
        .filter(User.company_id == company_id, User.is_deleted.is_(False), User.is_active.is_(True))
        .count()
    )
    if current_users >= sub.plan.max_users:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=f"Plan user limit ({sub.plan.max_users}) reached. Upgrade subscription to add more users.",
        )
