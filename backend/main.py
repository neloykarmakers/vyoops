from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from app.core.config import settings
from app.core.database import engine, Base
import app.models.models  # Register models with SQLAlchemy metadata
from app.api.servers import router as servers_router
from app.api.vault import router as vault_router
from app.api.files import router as files_router
from app.api.deployments import router as deployments_router
from app.api.auth import router as auth_router
from app.ws.terminal import ws_router

# Ensure tables exist
Base.metadata.create_all(bind=engine)

# Safe lightweight migration for existing SQLite DBs
with engine.connect() as conn:
    try:
        conn.exec_driver_sql("ALTER TABLE credentials ADD COLUMN revoked_at DATETIME")
        conn.commit()
    except Exception:
        pass

@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    lifespan=lifespan
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Allow all for web/desktop/mobile during dev
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount REST API routers
app.include_router(auth_router, prefix=settings.API_V1_STR)
app.include_router(servers_router, prefix=settings.API_V1_STR)
app.include_router(vault_router, prefix=settings.API_V1_STR)
app.include_router(files_router, prefix=settings.API_V1_STR)
app.include_router(deployments_router, prefix=settings.API_V1_STR)

# Mount WebSocket router
app.include_router(ws_router)

@app.get("/")
def root():
    return {
        "platform": "VyoOps",
        "status": "operational",
        "version": settings.VERSION,
        "docs": "/docs"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
