from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import TenantContext, record_audit, require_permission
from app.core.rbac import get_role_permissions
from app.models.auth import Permission, Role, RolePermission, User
from app.schemas.auth import RolePermissionUpdate, UserOut, UserRoleUpdate

router = APIRouter(prefix="/rbac", tags=["RBAC & Permissions"])


@router.get("/permissions")
def list_permissions(
    ctx: TenantContext = Depends(require_permission("rbac:read")),
    db: Session = Depends(get_db),
):
    perms = db.query(Permission).order_by(Permission.module, Permission.code).all()
    return [{"id": p.id, "code": p.code, "module": p.module, "description": p.description} for p in perms]


@router.get("/roles")
def list_roles(
    ctx: TenantContext = Depends(require_permission("rbac:read")),
    db: Session = Depends(get_db),
):
    roles = db.query(Role).filter(Role.company_id == ctx.company_id).order_by(Role.id).all()
    return [
        {
            "id": r.id,
            "name": r.name,
            "display_name": r.display_name,
            "description": r.description,
            "is_system": r.is_system,
            "permissions": sorted(get_role_permissions(db, r.id)),
        }
        for r in roles
    ]


@router.put("/roles/{role_id}/permissions")
def update_role_permissions(
    role_id: int,
    payload: RolePermissionUpdate,
    ctx: TenantContext = Depends(require_permission("rbac:write")),
    db: Session = Depends(get_db),
):
    role = db.query(Role).filter(Role.id == role_id, Role.company_id == ctx.company_id).first()
    if not role:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Role not found in this company")

    valid_perms = {
        p.code: p for p in db.query(Permission).filter(Permission.code.in_(payload.permission_codes)).all()
    }
    db.query(RolePermission).filter(RolePermission.role_id == role.id).delete()
    for code in payload.permission_codes:
        if code in valid_perms and code != "platform:manage":
            db.add(RolePermission(role_id=role.id, permission_id=valid_perms[code].id, company_id=ctx.company_id))

    record_audit(
        db,
        action="role_permissions_updated",
        resource_type="role",
        resource_id=role.id,
        company_id=ctx.company_id,
        user_id=ctx.user.id,
        details={"role": role.name, "permissions_count": len(payload.permission_codes)},
    )
    db.commit()
    return {"id": role.id, "name": role.name, "permissions": sorted(get_role_permissions(db, role.id))}


@router.get("/users")
def list_company_users(
    ctx: TenantContext = Depends(require_permission("users:read")),
    db: Session = Depends(get_db),
):
    users = db.query(User).filter(User.company_id == ctx.company_id, User.is_deleted.is_(False)).all()
    roles = {r.id: r for r in db.query(Role).filter(Role.company_id == ctx.company_id).all()}
    return [
        {
            **UserOut.model_validate(u).model_dump(),
            "role_name": roles[u.role_id].name if u.role_id in roles else "employee",
            "role_display_name": roles[u.role_id].display_name if u.role_id in roles else "Employee",
        }
        for u in users
    ]


@router.put("/users/{user_id}/role")
def update_user_role(
    user_id: int,
    payload: UserRoleUpdate,
    ctx: TenantContext = Depends(require_permission("rbac:write")),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id, User.company_id == ctx.company_id, User.is_deleted.is_(False)).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    role = db.query(Role).filter(Role.id == payload.role_id, Role.company_id == ctx.company_id).first()
    if not role:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Role not found")

    user.role_id = role.id
    if payload.is_active is not None:
        user.is_active = payload.is_active

    record_audit(
        db,
        action="user_role_updated",
        resource_type="user",
        resource_id=user.id,
        company_id=ctx.company_id,
        user_id=ctx.user.id,
        details={"new_role": role.name, "is_active": user.is_active},
    )
    db.commit()
    return {"user_id": user.id, "role_id": role.id, "role_name": role.name, "is_active": user.is_active}
