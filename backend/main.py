import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import settings
from app.core.database import engine, Base
import app.models.models  # Register models with SQLAlchemy metadata
from app.api.servers import router as servers_router
from app.api.vault import router as vault_router
from app.api.files import router as files_router
from app.api.deployments import router as deployments_router
from app.api.auth import router as auth_router
from app.ws.terminal import ws_router


def _ensure_schema() -> None:
    Base.metadata.create_all(bind=engine)
    statements = [
        "ALTER TABLE credentials ADD COLUMN revoked_at DATETIME",
        "ALTER TABLE users ADD COLUMN github_token_encrypted TEXT",
        "ALTER TABLE deployment_projects ADD COLUMN github_token_encrypted TEXT",
    ]
    with engine.connect() as conn:
        for sql in statements:
            try:
                conn.exec_driver_sql(sql)
                conn.commit()
            except Exception:
                pass


_ensure_schema()


@asynccontextmanager
async def lifespan(app: FastAPI):
    _ensure_schema()
    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router, prefix=settings.API_V1_STR)
app.include_router(servers_router, prefix=settings.API_V1_STR)
app.include_router(vault_router, prefix=settings.API_V1_STR)
app.include_router(files_router, prefix=settings.API_V1_STR)
app.include_router(deployments_router, prefix=settings.API_V1_STR)
app.include_router(ws_router)


@app.get("/")
def root():
    return {
        "platform": "VyoOps",
        "status": "operational",
        "version": settings.VERSION,
        "docs": "/docs",
    }


@app.get("/health")
def health():
    return {"status": "ok"}


if __name__ == "__main__":
    from run_server import main as run

    run()
