from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field


class ORMBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class CompanyRegisterRequest(BaseModel):
    company_name: str = Field(min_length=2, max_length=200)
    industry: str = "Technology"
    currency: str = "USD"
    owner_name: str = Field(min_length=2, max_length=200)
    owner_email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    plan_code: str = "growth"
    billing_cycle: str = "monthly"


class AccountRegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    workspace_mode: str = "create"  # create | join
    company_name: Optional[str] = Field(default=None, max_length=200)
    industry: str = "Technology"
    currency: str = "USD"
    plan_code: str = "growth"
    join_code: Optional[str] = Field(default=None, max_length=64)


class AcceptInviteRequest(BaseModel):
    token: str
    password: str = Field(min_length=8, max_length=128)
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=200)


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class InviteUserRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=200)
    role_name: str = "employee"
    password: Optional[str] = Field(default=None, min_length=8, max_length=128)


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetConfirm(BaseModel):
    token: str
    new_password: str = Field(min_length=8, max_length=128)


class RolePermissionUpdate(BaseModel):
    permission_codes: List[str]


class UserRoleUpdate(BaseModel):
    role_id: int
    is_active: Optional[bool] = None


class PlanChangeRequest(BaseModel):
    plan_code: str
    billing_cycle: str = "monthly"


class UserOut(ORMBase):
    id: int
    company_id: Optional[int]
    role_id: int
    email: str
    full_name: str
    is_active: bool
    is_email_verified: bool
    is_super_admin: bool
    last_login_at: Optional[datetime]


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserOut
    role_name: str
    permissions: List[str]
    company: Optional[Dict[str, Any]] = None
