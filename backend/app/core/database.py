import os
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.engine.url import make_url
from sqlalchemy.orm import declarative_base, sessionmaker

from app.core.config import BACKEND_ROOT, settings


def prepare_database_url(database_url: str) -> str:
    """Resolve SQLite files to an absolute path and create the parent directory."""
    url = make_url(database_url)
    if url.get_backend_name() != "sqlite":
        return database_url

    database = url.database
    if not database or database == ":memory:":
        return database_url

    db_path = Path(database)
    if not db_path.is_absolute():
        db_path = (BACKEND_ROOT / db_path).resolve()
    else:
        db_path = db_path.resolve()

    try:
        db_path.parent.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise RuntimeError(
            f"Cannot create SQLite directory {db_path.parent}. "
            "Create it and grant write access, or set DATABASE_URL to a writable path "
            f"such as sqlite:///{(BACKEND_ROOT / 'vyoops.db').as_posix()}."
        ) from exc

    if not os.access(db_path.parent, os.W_OK):
        raise RuntimeError(
            f"SQLite directory {db_path.parent} is not writable by this user. "
            f"Set DATABASE_URL to a writable path such as "
            f"sqlite:///{(BACKEND_ROOT / 'vyoops.db').as_posix()}."
        )

    return f"sqlite:///{db_path.as_posix()}"


DATABASE_URL = prepare_database_url(settings.DATABASE_URL)
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args,
    pool_pre_ping=True,
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
