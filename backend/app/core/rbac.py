from typing import Dict, List, Tuple
from sqlalchemy.orm import Session

from app.models.auth import Permission, Role, RolePermission

# Granular permission catalog across all modules
PERMISSION_CATALOG: List[Tuple[str, str, str]] = [
    ("platform:manage", "platform", "Manage platform tenants, plans, and global settings"),
    ("rbac:read", "rbac", "View roles and permission matrix"),
    ("rbac:write", "rbac", "Modify role permissions and user roles"),
    ("users:read", "users", "View company users"),
    ("users:write", "users", "Invite and manage company users"),
    ("billing:read", "billing", "View subscription and usage analytics"),
    ("billing:write", "billing", "Upgrade, downgrade, or manage billing"),
    ("hrm:read", "hrm", "View employees, departments, designations, org chart"),
    ("hrm:write", "hrm", "Create and update employee profiles and org structure"),
    ("attendance:read", "attendance", "View attendance logs and reports"),
    ("attendance:write", "attendance", "Check-in/out and manage attendance corrections"),
    ("leave:read", "leave", "View leave requests and balances"),
    ("leave:write", "leave", "Submit leave applications"),
    ("leave:approve", "leave", "Approve or reject leave requests"),
    ("payroll:read", "payroll", "View salary structures and payslips"),
    ("payroll:write", "payroll", "Configure salary structures and run payroll"),
    ("finance:read", "finance", "View invoices, expenses, budgets, P&L, cash flow"),
    ("finance:write", "finance", "Create invoices, expenses, budgets, transactions"),
    ("finance:approve", "finance", "Approve expenses and vendor payments"),
    ("inventory:read", "inventory", "View products, warehouses, stock levels"),
    ("inventory:write", "inventory", "Manage products, warehouses, stock movements"),
    ("projects:read", "projects", "View projects and tasks"),
    ("projects:write", "projects", "Create/update projects, tasks, allocations"),
    ("procurement:read", "procurement", "View vendors and purchase orders"),
    ("procurement:write", "procurement", "Create purchase requests and manage vendors"),
    ("procurement:approve", "procurement", "Approve purchase orders"),
    ("documents:read", "documents", "View and download authorized documents"),
    ("documents:write", "documents", "Upload, version, and categorize documents"),
    ("recruitment:read", "recruitment", "View job openings and candidates"),
    ("recruitment:write", "recruitment", "Manage job openings, interviews, candidates"),
    ("ai:copilot", "ai", "Use the AI Business Copilot"),
    ("ai:policy_analyze", "ai", "Run AI Policy Intelligence analysis"),
    ("ai:policy_review", "ai", "Review and resolve policy findings"),
    ("ai:agents", "ai", "Invoke specialized AI Workflow Agents"),
    ("ai:predictive", "ai", "Access Predictive Business Intelligence"),
    ("ai:monitoring", "ai", "View and configure Proactive AI Monitoring rules"),
    ("workflows:read", "workflows", "View workflow definitions and executions"),
    ("workflows:write", "workflows", "Trigger, approve, and manage workflows"),
    ("audit:read", "audit", "View audit trails and compliance logs"),
]

ALL_COMPANY_PERMS = [p[0] for p in PERMISSION_CATALOG if p[0] != "platform:manage"]

DEFAULT_ROLES: Dict[str, Dict[str, object]] = {
    "platform_super_admin": {
        "display_name": "Platform Super Admin",
        "description": "Global platform administrator across all SaaS tenants",
        "permissions": [p[0] for p in PERMISSION_CATALOG],
    },
    "company_owner": {
        "display_name": "Company Owner",
        "description": "Tenant owner with full company-level authority",
        "permissions": ALL_COMPANY_PERMS,
    },
    "company_admin": {
        "display_name": "Company Administrator",
        "description": "Company administrator managing operations, users, and permissions",
        "permissions": ALL_COMPANY_PERMS,
    },
    "hr_manager": {
        "display_name": "HR Manager",
        "description": "Manages HR, attendance, leave, payroll, recruitment, and HR policies",
        "permissions": [
            "users:read", "users:write",
            "hrm:read", "hrm:write",
            "attendance:read", "attendance:write",
            "leave:read", "leave:write", "leave:approve",
            "payroll:read", "payroll:write",
            "documents:read", "documents:write",
            "recruitment:read", "recruitment:write",
            "ai:copilot", "ai:policy_analyze", "ai:policy_review", "ai:agents", "ai:predictive", "ai:monitoring",
            "workflows:read", "workflows:write",
        ],
    },
    "finance_manager": {
        "display_name": "Finance Manager",
        "description": "Manages accounting, budgets, invoices, expenses, and payroll verification",
        "permissions": [
            "hrm:read", "payroll:read", "payroll:write",
            "finance:read", "finance:write", "finance:approve",
            "procurement:read", "procurement:approve",
            "documents:read", "documents:write",
            "ai:copilot", "ai:policy_analyze", "ai:policy_review", "ai:agents", "ai:predictive", "ai:monitoring",
            "workflows:read", "workflows:write", "audit:read",
        ],
    },
    "department_manager": {
        "display_name": "Department Manager",
        "description": "Oversees department team, attendance, leave approvals, budgets, and projects",
        "permissions": [
            "hrm:read", "attendance:read", "attendance:write",
            "leave:read", "leave:write", "leave:approve",
            "finance:read", "finance:write",
            "projects:read", "projects:write",
            "documents:read", "recruitment:read",
            "ai:copilot", "ai:agents", "ai:predictive", "ai:monitoring",
            "workflows:read", "workflows:write",
        ],
    },
    "procurement_manager": {
        "display_name": "Procurement Manager",
        "description": "Manages inventory, warehouses, vendors, and purchase orders",
        "permissions": [
            "inventory:read", "inventory:write",
            "procurement:read", "procurement:write", "procurement:approve",
            "finance:read", "documents:read", "documents:write",
            "ai:copilot", "ai:agents", "ai:predictive", "ai:monitoring",
            "workflows:read", "workflows:write",
        ],
    },
    "project_manager": {
        "display_name": "Project Manager",
        "description": "Manages projects, tasks, allocations, deadlines, and budgets",
        "permissions": [
            "hrm:read", "attendance:read", "leave:read",
            "projects:read", "projects:write",
            "finance:read", "documents:read", "documents:write",
            "ai:copilot", "ai:agents", "ai:predictive", "ai:monitoring",
            "workflows:read",
        ],
    },
    "employee": {
        "display_name": "Employee",
        "description": "Standard employee self-service access",
        "permissions": [
            "hrm:read", "attendance:read", "attendance:write",
            "leave:read", "leave:write",
            "payroll:read", "projects:read", "projects:write",
            "documents:read", "ai:copilot",
        ],
    },
}


def seed_global_permissions(db: Session) -> Dict[str, Permission]:
    existing = {p.code: p for p in db.query(Permission).all()}
    for code, module, desc in PERMISSION_CATALOG:
        if code not in existing:
            perm = Permission(code=code, module=module, description=desc)
            db.add(perm)
            db.flush()
            existing[code] = perm
    return existing


def ensure_platform_super_admin_role(db: Session) -> Role:
    perms = seed_global_permissions(db)
    role = db.query(Role).filter(Role.company_id.is_(None), Role.name == "platform_super_admin").first()
    if not role:
        meta = DEFAULT_ROLES["platform_super_admin"]
        role = Role(
            company_id=None,
            name="platform_super_admin",
            display_name=str(meta["display_name"]),
            description=str(meta["description"]),
            is_system=True,
        )
        db.add(role)
        db.flush()
        for code in meta["permissions"]:  # type: ignore[attr-defined]
            db.add(RolePermission(role_id=role.id, permission_id=perms[code].id, company_id=None))
        db.flush()
    return role


def provision_company_roles(db: Session, company_id: int) -> Dict[str, Role]:
    """Create the 8 tenant-scoped enterprise roles and default permissions for a new company."""
    perms = seed_global_permissions(db)
    existing_roles = {
        r.name: r for r in db.query(Role).filter(Role.company_id == company_id).all()
    }
    for role_name, meta in DEFAULT_ROLES.items():
        if role_name == "platform_super_admin":
            continue
        if role_name in existing_roles:
            continue
        role = Role(
            company_id=company_id,
            name=role_name,
            display_name=str(meta["display_name"]),
            description=str(meta["description"]),
            is_system=True,
        )
        db.add(role)
        db.flush()
        for code in meta["permissions"]:  # type: ignore[attr-defined]
            if code in perms:
                db.add(RolePermission(role_id=role.id, permission_id=perms[code].id, company_id=company_id))
        existing_roles[role_name] = role
    db.flush()
    return existing_roles


def get_role_permissions(db: Session, role_id: int) -> set[str]:
    rows = (
        db.query(Permission.code)
        .join(RolePermission, RolePermission.permission_id == Permission.id)
        .filter(RolePermission.role_id == role_id)
        .all()
    )
    return {r[0] for r in rows}
