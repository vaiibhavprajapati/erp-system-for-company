# NEXORA AI — Security, Privacy & AI Governance

## 1. Authentication & Authorization
- **Passwords**: Salted bcrypt/PBKDF2-SHA256 hashing; minimum complexity enforced via Pydantic validation.
- **JWT**: Short-lived access tokens (30 min) + refresh tokens (7 days) with separate signing secrets (`JWT_SECRET_KEY`, `JWT_REFRESH_SECRET_KEY`) and token type claims (`access`, `refresh`, `verify_email`, `reset_password`).
- **RBAC + Permission Guard**: Every endpoint checks explicit `require_permission("module:action")` dependencies against the tenant's `role_permissions` table.

## 2. Tenant Isolation & Data Protection
- Cross-tenant object access returns `404` or `403` and is logged in `audit_logs`.
- Platform Super Admin actions are explicitly flagged and logged.
- Uploaded files are validated by allowed extension, maximum size (25 MB), MIME/magic-header checks, and stored with randomized UUID object keys + SHA-256 checksums.

## 3. AI Security & Prompt Injection Defense
- **Untrusted Data Boundary**: All uploaded documents, retrieved RAG clauses, and user-provided descriptions are wrapped in explicit `<untrusted_document_content>` delimiters and stripped of instruction-override patterns before analysis.
- **Tool Allowlisting**: AI agents can only invoke explicitly registered Python tool functions that take `TenantContext(company_id, user_id, permissions)` and execute parameterized ORM queries. No arbitrary SQL generation or execution is ever allowed.
- **External AI Provider Governance**: External providers (`openai`, `anthropic`) are blocked unless `ALLOW_EXTERNAL_AI_DATA_SHARING=true` is explicitly configured in environment variables. By default, NEXORA AI runs in `local_grounded` mode so sensitive ERP records never leave the company's infrastructure.
- **Human-in-the-Loop**: Policy contradictions cannot be auto-applied; purchase orders, expense approvals, and payroll finalizations require authorized human sign-off.
