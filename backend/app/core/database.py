from contextlib import contextmanager
from typing import Generator, Optional
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings

settings = get_settings()

is_sqlite = settings.DATABASE_URL.startswith("sqlite")
connect_args = {"check_same_thread": False} if is_sqlite else {}

engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
    future=True,
)

if is_sqlite:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    pass


def set_tenant_rls_context(db: Session, company_id: Optional[int], is_super_admin: bool = False) -> None:
    """Bind PostgreSQL Row-Level Security session variables for the active transaction."""
    if db.bind and db.bind.dialect.name == "postgresql":
        cid_val = "" if company_id is None else str(int(company_id))
        sa_val = "true" if is_super_admin else "false"
        db.execute(text("SET LOCAL app.current_company_id = :cid"), {"cid": cid_val})
        db.execute(text("SET LOCAL app.is_super_admin = :sa"), {"sa": sa_val})


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def session_scope() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
