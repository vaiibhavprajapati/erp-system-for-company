# NEXORA AI — Database Schema & Multi-Tenant Isolation

## 1. Entity Inventory (44 Normalized Tables)

### SaaS & Tenancy
1. `subscription_plans` — Tier definitions (`Starter`, `Growth`, `Enterprise`), monthly/annual pricing, user/storage/AI quotas.
2. `companies` — Tenant organizations, industry, tax/currency config, status.
3. `company_subscriptions` — Active plan, billing cycle, trial dates, Stripe customer/subscription IDs, status.
4. `branches` — Company office/warehouse locations.
5. `usage_records` — Metered users, storage bytes, and AI token/request usage per billing period.

### Auth & RBAC
6. `users` — Credentials, MFA/email verification flags, `company_id` (nullable only for Platform Super Admin), `is_super_admin`.
7. `roles` — 9 standard system roles + custom company roles.
8. `permissions` — Granular `resource:action` catalog.
9. `role_permissions` — Many-to-many role-to-permission mappings (tenant-customizable).

### HRM, Attendance, Leave & Payroll
10. `departments` — Organizational units with manager references and budget codes.
11. `designations` — Job titles and grade levels.
12. `employees` — Auto-generated `employee_code`, personal/employment metadata, manager hierarchy (`manager_id`), onboarding/offboarding checklist state, employment history JSON.
13. `attendance` — Daily check-in/out, shift, worked hours, late minutes, overtime hours, correction requests & approval status.
14. `leave_balances` — Casual, sick, and earned leave allocations/used balances per employee & year.
15. `leave_requests` — Leave applications, date ranges, approval workflow state.
16. `salary_structures` — Configurable basic salary, allowances, deductions, tax rate/brackets.
17. `payroll` — Monthly payroll runs, gross/net calculations, tax withheld, payslip metadata, lock/approval state.

### Finance & Accounting
18. `customers` — B2B/B2C customer accounts for Accounts Receivable.
19. `vendors` — Supplier accounts with payment terms and performance scores.
20. `invoices` — AR/AP invoices, line items, due dates, payment status, overdue tracking.
21. `expenses` — Categorized expenses, receipt references, budget linkage, approval status.
22. `transactions` — General ledger cash inflows/outflows for P&L and Cash Flow.
23. `budgets` — Department/category fiscal budgets and utilization.

### Inventory & Procurement
24. `warehouses` — Storage facilities per branch/company.
25. `products` — SKU catalog, category, unit cost, reorder point (`min_stock_level`), current stock quantity.
26. `stock_movements` — Inbound, outbound, transfer, and adjustment ledger.
27. `purchase_orders` — Purchase requests/orders, supplier link, approval workflow state, delivery tracking.

### Projects
28. `projects` — Project charter, manager, deadline, budget, status, completion %.
29. `tasks` — Assignees, priorities, deadlines, progress %, status.
30. `task_comments` — Collaborative task discussions.

### Recruitment
31. `job_openings` — Open requisitions, department, headcount, status.
32. `candidates` — Applicant profiles, resume file reference, pipeline stage, interview schedule, feedback, score.

### Documents & Policy Intelligence
33. `documents` — Document metadata, category (`hr_policy`, `contract`, `rulebook`, `financial`, `sop`), access roles, soft delete.
34. `document_versions` — Versioned file storage keys, SHA-256 checksums, extracted text.
35. `document_chunks` — Parsed section/clause segments with section numbers and clause categories.
36. `document_embeddings` — Vector embeddings (`pgvector` `VECTOR(384)` in PostgreSQL / JSON float array fallback in SQLite).
37. `policy_findings` — Detected contradictions, numerical/date conflicts, ambiguity, severity, confidence, business impact, suggested resolution, review status.
38. `policy_reviews` — Human review audit trail (reviewer, decision, notes, timestamp).

### AI, Workflows, Monitoring & Audit
39. `ai_conversations` — Copilot conversation threads per user & company.
40. `ai_messages` — User/assistant messages with structured citations, chart payloads, and follow-up suggestions.
41. `ai_agents` — Registered specialized agents, allowed tools, execution logs.
42. `workflow_definitions` — Configurable trigger rules, step definitions, approval roles, retry policy.
43. `workflow_executions` — Runtime instances, step state, retry count, error log, approver sign-off.
44. `notifications` — Proactive AI alerts & workflow notifications (`what_happened`, `why_it_matters`, `supporting_data`, `recommended_action`, `responsible_department`).
45. `audit_logs` — Immutable security & compliance trail for auth, RBAC, financial, HR, AI, and workflow events.

---

## 2. Multi-Tenant Isolation Strategy

1. **Application Layer**: Every tenant-owned model inherits `TenantMixin` (`company_id` NOT NULL indexed FK to `companies.id`), `TimestampMixin` (`created_at`, `updated_at`), and `SoftDeleteMixin` (`deleted_at`, `is_deleted`) where appropriate.
2. **PostgreSQL Row-Level Security (RLS)**:
   - On every request, `get_tenant_db` executes `SET LOCAL app.current_company_id = :cid` and `SET LOCAL app.is_super_admin = :is_sa`.
   - RLS policies enforce `company_id = app_current_company_id() OR app_is_super_admin()`.
3. **Zero Cross-Tenant Leakage**:
   - All foreign keys and lookups verify `record.company_id == current_user.company_id`.
   - RAG vector searches and AI tool queries filter by `company_id` before retrieval and before passing context to any LLM.
