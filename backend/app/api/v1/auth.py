import re
import secrets
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import TenantContext, check_user_quota, get_current_context, record_audit, require_permission
from app.core.rbac import get_role_permissions, provision_company_roles
from app.core.security import (
    create_access_token,
    create_purpose_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.models.auth import Role, User
from app.models.saas import Branch, Company
from app.schemas.auth import (
    AcceptInviteRequest,
    AccountRegisterRequest,
    ChangePasswordRequest,
    CompanyRegisterRequest,
    InviteUserRequest,
    LoginRequest,
    PasswordResetConfirm,
    PasswordResetRequest,
    RefreshRequest,
    TokenResponse,
    UserOut,
)
from app.services.saas_service import create_trial_subscription

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return slug or "company"


def _generate_join_code(db: Session) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    for _ in range(10):
        code = "NX-" + "".join(secrets.choice(alphabet) for _ in range(6))
        if not db.query(Company).filter(Company.join_code == code).first():
            return code
    return "NX-" + secrets.token_hex(4).upper()


def _create_company_workspace(
    db: Session,
    company_name: str,
    industry: str,
    currency: str,
    owner_name: str,
    owner_email: str,
    password: str,
    plan_code: str,
    billing_cycle: str,
    ip_address: str | None,
) -> User:
    base_slug = _slugify(company_name)
    slug = base_slug
    counter = 1
    while db.query(Company).filter(Company.slug == slug).first():
        counter += 1
        slug = f"{base_slug}-{counter}"

    company = Company(
        name=company_name,
        slug=slug,
        join_code=_generate_join_code(db),
        industry=industry,
        currency=currency,
        email=owner_email.lower(),
    )
    db.add(company)
    db.flush()

    hq = Branch(company_id=company.id, name="Headquarters", code="HQ-01", is_headquarters=True)
    db.add(hq)

    roles = provision_company_roles(db, company.id)
    owner_role = roles["company_owner"]

    user = User(
        company_id=company.id,
        role_id=owner_role.id,
        email=owner_email.lower(),
        full_name=owner_name,
        password_hash=hash_password(password),
        is_active=True,
        is_email_verified=False,
        is_super_admin=False,
        last_login_at=datetime.now(timezone.utc),
    )
    db.add(user)
    db.flush()

    create_trial_subscription(db, company.id, plan_code, billing_cycle)
    record_audit(
        db,
        action="company_registered",
        resource_type="company",
        resource_id=company.id,
        company_id=company.id,
        user_id=user.id,
        ip_address=ip_address,
        details={"plan_code": plan_code},
    )
    db.commit()
    db.refresh(user)
    return user


def _build_token_response(db: Session, user: User) -> TokenResponse:
    role = db.query(Role).filter(Role.id == user.role_id).first()
    role_name = role.name if role else "employee"
    perms = sorted(get_role_permissions(db, user.role_id))
    company = db.query(Company).filter(Company.id == user.company_id).first() if user.company_id else None
    access = create_access_token(user.id, user.company_id, role_name, user.is_super_admin)
    refresh = create_refresh_token(user.id, user.company_id)
    return TokenResponse(
        access_token=access,
        refresh_token=refresh,
        user=UserOut.model_validate(user),
        role_name=role_name,
        permissions=perms,
        company={"id": company.id, "name": company.name, "slug": company.slug, "currency": company.currency}
        if company
        else None,
    )


@router.post("/register-company", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register_company(payload: CompanyRegisterRequest, request: Request, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == payload.owner_email.lower()).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered")

    user = _create_company_workspace(
        db=db,
        company_name=payload.company_name,
        industry=payload.industry,
        currency=payload.currency,
        owner_name=payload.owner_name,
        owner_email=payload.owner_email,
        password=payload.password,
        plan_code=payload.plan_code,
        billing_cycle=payload.billing_cycle,
        ip_address=request.client.host if request.client else None,
    )
    return _build_token_response(db, user)


@router.post("/register-account", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register_account(payload: AccountRegisterRequest, request: Request, db: Session = Depends(get_db)):
    if db.query(User).filter(User.email == payload.email.lower()).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered")

    ip = request.client.host if request.client else None
    if payload.workspace_mode == "join":
        code = (payload.join_code or "").strip()
        if not code:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Workspace join code is required")
        company = (
            db.query(Company)
            .filter(
                ((Company.join_code == code.upper()) | (Company.slug == code.lower())),
                Company.is_deleted.is_(False),
                Company.is_active.is_(True),
            )
            .first()
        )
        if not company:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found for that join code")
        check_user_quota(db, company.id)
        roles = provision_company_roles(db, company.id)
        emp_role = roles["employee"]
        user = User(
            company_id=company.id,
            role_id=emp_role.id,
            email=payload.email.lower(),
            full_name=payload.full_name.strip(),
            password_hash=hash_password(payload.password),
            is_active=True,
            is_email_verified=False,
            is_super_admin=False,
            last_login_at=datetime.now(timezone.utc),
        )
        db.add(user)
        db.flush()
        record_audit(
            db,
            action="member_joined_workspace",
            resource_type="user",
            resource_id=user.id,
            company_id=company.id,
            user_id=user.id,
            ip_address=ip,
            details={"join_code": code.upper()},
        )
        db.commit()
        db.refresh(user)
        return _build_token_response(db, user)

    workspace_name = (payload.company_name or "").strip() or f"{payload.full_name.strip()}'s Workspace"
    user = _create_company_workspace(
        db=db,
        company_name=workspace_name,
        industry=payload.industry,
        currency=payload.currency,
        owner_name=payload.full_name.strip(),
        owner_email=payload.email,
        password=payload.password,
        plan_code=payload.plan_code,
        billing_cycle="monthly",
        ip_address=ip,
    )
    return _build_token_response(db, user)


@router.post("/accept-invite", response_model=TokenResponse)
def accept_invite(payload: AcceptInviteRequest, request: Request, db: Session = Depends(get_db)):
    decoded = decode_token(payload.token.strip(), expected_type="invite")
    email = decoded["sub"].lower()
    user = db.query(User).filter(User.email == email, User.is_deleted.is_(False)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invitation not found or expired")
    user.password_hash = hash_password(payload.password)
    if payload.full_name:
        user.full_name = payload.full_name.strip()
    user.is_active = True
    user.is_email_verified = True
    user.invitation_token = None
    user.last_login_at = datetime.now(timezone.utc)
    record_audit(
        db,
        action="invite_accepted",
        resource_type="user",
        resource_id=user.id,
        company_id=user.company_id,
        user_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    db.refresh(user)
    return _build_token_response(db, user)


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    ctx: TenantContext = Depends(get_current_context),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, ctx.user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")
    ctx.user.password_hash = hash_password(payload.new_password)
    record_audit(
        db,
        action="password_changed",
        resource_type="user",
        resource_id=ctx.user.id,
        company_id=ctx.company_id,
        user_id=ctx.user.id,
    )
    db.commit()
    return {"message": "Password updated successfully"}


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower(), User.is_deleted.is_(False)).first()
    if not user or not verify_password(payload.password, user.password_hash):
        record_audit(
            db,
            action="login_failed",
            resource_type="user",
            company_id=user.company_id if user else None,
            user_id=user.id if user else None,
            status_val="failed",
            ip_address=request.client.host if request.client else None,
            details={"email": payload.email.lower()},
        )
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is deactivated")

    user.last_login_at = datetime.now(timezone.utc)
    record_audit(
        db,
        action="login_success",
        resource_type="user",
        resource_id=user.id,
        company_id=user.company_id,
        user_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    db.refresh(user)
    return _build_token_response(db, user)


@router.post("/refresh", response_model=TokenResponse)
def refresh_token(payload: RefreshRequest, db: Session = Depends(get_db)):
    decoded = decode_token(payload.refresh_token, expected_type="refresh")
    user_id = int(decoded["sub"])
    user = db.query(User).filter(User.id == user_id, User.is_deleted.is_(False), User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return _build_token_response(db, user)


@router.post("/logout")
def logout(ctx: TenantContext = Depends(get_current_context), db: Session = Depends(get_db)):
    record_audit(
        db,
        action="logout",
        resource_type="user",
        resource_id=ctx.user.id,
        company_id=ctx.company_id,
        user_id=ctx.user.id,
    )
    db.commit()
    return {"message": "Logged out successfully"}


@router.get("/me")
def me(ctx: TenantContext = Depends(get_current_context), db: Session = Depends(get_db)):
    company = db.query(Company).filter(Company.id == ctx.company_id).first() if ctx.company_id else None
    companies = []
    if ctx.is_super_admin:
        companies = [
            {"id": c.id, "name": c.name, "slug": c.slug, "currency": c.currency}
            for c in db.query(Company).filter(Company.is_deleted.is_(False)).all()
        ]
    elif company:
        companies = [{"id": company.id, "name": company.name, "slug": company.slug, "currency": company.currency}]

    return {
        "user": UserOut.model_validate(ctx.user),
        "role_name": ctx.role_name,
        "permissions": sorted(ctx.permissions),
        "company": {"id": company.id, "name": company.name, "slug": company.slug, "currency": company.currency}
        if company
        else None,
        "accessible_companies": companies,
    }


@router.post("/request-verification")
def request_email_verification(ctx: TenantContext = Depends(get_current_context)):
    token = create_purpose_token(ctx.user.email, "verify_email", minutes=120)
    # In production, dispatch via transactional email service; returned in dev for testability
    return {"message": "Verification token generated", "verification_token": token}


@router.post("/verify-email")
def verify_email(token: str, db: Session = Depends(get_db)):
    payload = decode_token(token, expected_type="verify_email")
    email = payload["sub"]
    user = db.query(User).filter(User.email == email).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    user.is_email_verified = True
    db.commit()
    return {"message": "Email verified successfully"}


@router.post("/password-reset/request")
def request_password_reset(payload: PasswordResetRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower(), User.is_deleted.is_(False)).first()
    if not user:
        return {"message": "If an account exists for this email, a reset link has been generated."}
    token = create_purpose_token(user.email, "reset_password", minutes=30)
    return {"message": "Password reset token issued", "reset_token": token}


@router.post("/password-reset/confirm")
def confirm_password_reset(payload: PasswordResetConfirm, db: Session = Depends(get_db)):
    decoded = decode_token(payload.token, expected_type="reset_password")
    email = decoded["sub"]
    user = db.query(User).filter(User.email == email, User.is_deleted.is_(False)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    user.password_hash = hash_password(payload.new_password)
    record_audit(db, action="password_reset", resource_type="user", resource_id=user.id, company_id=user.company_id, user_id=user.id)
    db.commit()
    return {"message": "Password updated successfully"}


@router.post("/invite", status_code=status.HTTP_201_CREATED)
def invite_user(
    payload: InviteUserRequest,
    ctx: TenantContext = Depends(require_permission("users:write")),
    db: Session = Depends(get_db),
):
    assert ctx.company_id is not None
    check_user_quota(db, ctx.company_id)

    if db.query(User).filter(User.email == payload.email.lower()).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already exists")

    role = db.query(Role).filter(Role.company_id == ctx.company_id, Role.name == payload.role_name).first()
    if not role:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Role '{payload.role_name}' not found")

    raw_pw = payload.password or secrets.token_urlsafe(14)
    invite_tok = create_purpose_token(payload.email.lower(), "invite", minutes=60 * 72)
    user = User(
        company_id=ctx.company_id,
        role_id=role.id,
        email=payload.email.lower(),
        full_name=payload.full_name,
        password_hash=hash_password(raw_pw),
        is_active=True,
        is_email_verified=False,
        invitation_token=invite_tok,
    )
    db.add(user)
    db.flush()
    record_audit(
        db,
        action="user_invited",
        resource_type="user",
        resource_id=user.id,
        company_id=ctx.company_id,
        user_id=ctx.user.id,
        details={"invited_email": user.email, "role": role.name},
    )
    db.commit()
    db.refresh(user)
    return {
        "user": UserOut.model_validate(user),
        "role_name": role.name,
        "invitation_token": invite_tok,
        "invite_path": f"/login?invite={invite_tok}",
    }


@router.get("/workspace-code")
def get_workspace_code(
    ctx: TenantContext = Depends(require_permission("users:read")),
    db: Session = Depends(get_db),
):
    assert ctx.company_id is not None
    company = db.query(Company).filter(Company.id == ctx.company_id).first()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    if not company.join_code:
        company.join_code = _generate_join_code(db)
        db.commit()
    return {"join_code": company.join_code, "company_name": company.name, "slug": company.slug}


@router.post("/workspace-code/regenerate")
def regenerate_workspace_code(
    ctx: TenantContext = Depends(require_permission("users:write")),
    db: Session = Depends(get_db),
):
    assert ctx.company_id is not None
    company = db.query(Company).filter(Company.id == ctx.company_id).first()
    if not company:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workspace not found")
    company.join_code = _generate_join_code(db)
    record_audit(
        db,
        action="workspace_code_regenerated",
        resource_type="company",
        resource_id=company.id,
        company_id=company.id,
        user_id=ctx.user.id,
    )
    db.commit()
    return {"join_code": company.join_code, "company_name": company.name, "slug": company.slug}
