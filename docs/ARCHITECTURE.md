# NEXORA AI — System Architecture Specification

## 1. Architectural Principles

NEXORA AI is a multi-tenant, AI-native Enterprise Resource Planning (ERP) and Business Intelligence SaaS platform designed around six core pillars:

1. **Strict Multi-Tenant Isolation**: Every tenant (`companies`) has isolated data via mandatory `company_id` scoping at the ORM/service layer AND PostgreSQL Row-Level Security (RLS) policies in production (`app.current_company_id` session variable).
2. **RBAC + Permission-Based Access Control**: 9 enterprise roles mapped to granular `resource:action` permissions (`hrm:read`, `payroll:run`, `finance:approve`, `policy:review`, `ai:copilot`, etc.), editable via a live Permission Management UI.
3. **Database-Grounded AI Intelligence**: AI modules never fabricate metrics or execute unrestricted SQL. The Copilot, Agents, Policy Engine, Predictive ML, and Proactive Monitor operate exclusively through permission-checked backend service tools scoped to the authenticated user's tenant and role.
4. **Model-Independent LLM Abstraction**: `LLMProvider` interface supports OpenAI, Anthropic, local Ollama, and a deterministic grounded local engine (`local_grounded`) so the platform works offline, air-gapped, or with commercial LLM APIs—subject to `ALLOW_EXTERNAL_AI_DATA_SHARING` governance.
5. **Human-in-the-Loop Governance**: Policy contradictions are never auto-modified; financially consequential AI workflow actions (PO generation, expense approval, payroll finalization) require explicit human approval gates.
6. **Event-Driven Workflow & Monitoring**: Configurable workflow definitions and alert rules execute with audit trails, retry mechanisms, and failure handling.

---

## 2. High-Level System Topology

```mermaid
flowchart TB
    Client["React + TypeScript SPA (Tailwind / Recharts / React Query)"]
    Gateway["FastAPI REST API + JWT Auth + Rate Limiter + Tenant Context"]
    RBAC["RBAC & Permission Guard"]
    ERP["Core ERP Services (HRM, Attendance, Leave, Payroll, Finance, Inventory, Projects, Procurement, Docs, Recruitment)"]
    AI["AI Intelligence Center"]
    Copilot["AI Business Copilot (Intent + Tool Grounding + Charts)"]
    Policy["AI Policy Intelligence Engine (Extract -> Clause -> Embed -> Contradiction Analysis)"]
    Agents["5 Specialized Tool-Using Agents (HR, Finance, Procurement, Project, Compliance)"]
    ML["Predictive ML (Scikit-Learn / XGBoost / IsolationForest)"]
    Monitor["Proactive AI Monitoring & Alert Rules"]
    WF["Workflow Automation Engine (Approvals, Retries, Audit Logs)"]
    PG["PostgreSQL 16 + pgvector + Row-Level Security"]
    Redis["Redis (Cache, Rate Limit, Background Queues)"]
    S3["S3-Compatible Object Storage (MinIO / S3 / Local Encrypted Adapter)"]

    Client --> Gateway
    Gateway --> RBAC
    RBAC --> ERP
    RBAC --> AI
    RBAC --> WF
    AI --> Copilot
    AI --> Policy
    AI --> Agents
    AI --> ML
    AI --> Monitor
    ERP --> PG
    AI --> PG
    WF --> PG
    Gateway --> Redis
    ERP --> S3
    Policy --> S3
```

---

## 3. Backend Module Architecture (`backend/app`)

- `core/config.py`: Pydantic Settings loaded from `.env` with environment-based configuration.
- `core/database.py`: SQLAlchemy 2.0 engine, session management, PostgreSQL RLS session GUC setter (`SET LOCAL app.current_company_id`), and automatic soft-delete/tenant-scoping helpers.
- `core/security.py`: Bcrypt/PBKDF2 password hashing, JWT access/refresh token issuance & rotation, email verification & password reset tokens, prompt-injection sanitizer, and file upload validator (magic-byte + extension + size checks).
- `core/deps.py`: FastAPI dependencies for `get_current_user`, `require_permission(perm)`, `require_roles(...)`, `enforce_subscription_limit(...)`, and `get_tenant_db`.
- `core/rate_limit.py`: Sliding-window API rate limiter backed by Redis (with automatic in-memory fallback when Redis is unavailable).
- `core/storage.py`: S3-compatible storage abstraction (boto3/MinIO or local filesystem storage under `STORAGE_BACKEND`).
- `models/`: 44 normalized SQLAlchemy models covering SaaS, RBAC, all 10 ERP domains, AI conversations/agents/policies, workflows, notifications, and audit logs.
- `ai/`:
  - `llm_provider.py`: Model-independent provider interface (`LocalGroundedProvider`, `OpenAIProvider`, `AnthropicProvider`, `OllamaProvider`).
  - `rag_engine.py`: Document text extraction (`pdfplumber`, `python-docx`, TXT), section/clause chunking, embedding generation (`sentence-transformers` or TF-IDF vector fallback), cosine/pgvector semantic retrieval, untrusted-data framing.
  - `policy_engine.py`: 10-stage Policy Intelligence pipeline detecting direct contradictions, numerical conflicts, date conflicts, approval limit mismatches, eligibility conflicts, ambiguous clauses, and missing definitions.
  - `agents.py`: 5 domain agents (`HR`, `Finance`, `Procurement`, `Project`, `Compliance`) using explicitly registered permission-checked tools.
  - `predictive_ml.py`: Cash flow forecasting (Ridge/XGBoost), expense forecasting, inventory demand & stockout prediction, project delay classification (RandomForest/XGBoost), employee workload scoring, and anomaly detection (IsolationForest / Z-score) with confidence intervals and data-sufficiency guards.
  - `monitoring.py`: Proactive rule evaluator producing structured alerts (`what_happened`, `why_it_matters`, `supporting_data`, `recommended_action`, `responsible_department`).
- `services/workflow_engine.py`: Multi-step workflow execution engine supporting rule evaluation, role-based approval pauses, retries, failure tracking, and audit logging.

---

## 4. Frontend Architecture (`frontend/src`)

- **Design System**:
  - Light & Dark themes with exact enterprise tokens (`#F5F6FA` background, `#151B2B` sidebar, `#5268E8` primary, `#8B5CF6` accent, `#20283A` text, `#64748B` secondary, `#16A34A` success, `#F59E0B` warning, `#DC2626` danger).
  - Reusable shadcn/ui-style primitives (`Button`, `Card`, `Badge`, `Input`, `Select`, `Dialog`, `Table`, `Tabs`, `Toast`, `Skeleton`, `EmptyState`).
- **Layout Shell**:
  - Collapsible role-aware sidebar, top navigation bar, global search command bar, company switcher (for Platform Super Admin / multi-company owners), live notification center, theme toggle, and user profile menu.
- **Role-Tailored Experiences**:
  - Platform Super Admin: Tenant directory, plan enforcement, platform usage analytics.
  - Company Owner / Admin: Executive AI Dashboard, RBAC Permission Matrix, SaaS Billing, all ERP & AI modules.
  - Managers (HR, Finance, Procurement, Project, Department): Domain operations, approval queues, domain AI agents.
  - Employees: Self-service attendance check-in/out, leave requests, payslips, assigned tasks, AI Copilot (employee-scoped).
