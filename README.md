# NEXORA AI

**AI-Native Enterprise Resource Planning & Business Intelligence Platform**

NEXORA AI is a multi-tenant commercial SaaS platform unifying core Enterprise Resource Planning (HRM, Attendance, Leave, Payroll, Finance, Inventory, Projects, Procurement, Documents, Recruitment) with an integrated AI Intelligence Center (Database-grounded Copilot, Policy Intelligence & Contradiction Engine, Tool-Using Workflow Agents, Predictive ML Analytics, Proactive Monitoring, and Workflow Automation).

## Architecture Overview

- **Frontend**: React 18, TypeScript, Tailwind CSS, shadcn/ui-inspired component primitives, Lucide Icons, Recharts, TanStack React Query, React Router v6.
- **Backend**: Python 3.11+, FastAPI, SQLAlchemy 2.0, Pydantic v2, Alembic.
- **Database & Vector Store**: PostgreSQL 16 + `pgvector` (with seamless SQLite fallback for local development/CI without Docker), Redis for caching, rate limiting & background jobs.
- **Storage**: S3-compatible object storage (MinIO in Docker, local encrypted-capable storage adapter in dev).
- **AI / ML**: Model-independent `LLMProvider` (OpenAI, Anthropic, Local/Ollama, Deterministic Grounded Fallback), `sentence-transformers` / TF-IDF semantic indexing, `scikit-learn` & `xgboost` predictive models, `pdfplumber` & `python-docx` NLP extraction.

## Documentation

- [Architecture Specification](docs/ARCHITECTURE.md)
- [Database Schema & RLS Design](docs/DATABASE_SCHEMA.md)
- [Security & Privacy Controls](docs/SECURITY_AND_COMPLIANCE.md)

## Quick Start (Docker Compose)

```bash
cp .env.example .env
docker compose up --build
```

- Frontend: http://localhost:5173
- Backend API Docs: http://localhost:8000/docs
- MinIO Console: http://localhost:9001

## Local Development (Without Docker)

### Backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate | Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
python -m app.seed
uvicorn app.main:app --reload --port 8000
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

### Running Tests
```bash
cd backend
pytest -v
```
