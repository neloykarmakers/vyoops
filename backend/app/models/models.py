import enum
import datetime
from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, Enum
from sqlalchemy.orm import relationship
from app.core.database import Base

class AuthType(str, enum.Enum):
    PASSWORD = "password"
    KEY = "key"

class ServerStatus(str, enum.Enum):
    ONLINE = "online"
    OFFLINE = "offline"
    UNKNOWN = "unknown"

class ProjectStatus(str, enum.Enum):
    IDLE = "idle"
    BUILDING = "building"
    RUNNING = "running"
    FAILED = "failed"

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    avatar_url = Column(String(500), nullable=True)
    hashed_password = Column(Text, nullable=True)
    github_token_encrypted = Column(Text, nullable=True)
    auth_provider = Column(String(50), default="local")  # "github", "google", "local"
    role = Column(String(50), default="admin")
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    @property
    def github_connected(self) -> bool:
        return bool(self.github_token_encrypted)

class Credential(Base):
    __tablename__ = "credentials"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    type = Column(String(50), nullable=False)  # "password" or "ssh_key"
    encrypted_secret = Column(Text, nullable=False)  # AES-256 encrypted password or private key
    passphrase_encrypted = Column(Text, nullable=True)  # AES-256 encrypted passphrase if key is encrypted
    revoked_at = Column(DateTime, nullable=True)  # Auto-purged 30 days after revocation
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    servers = relationship("Server", back_populates="credential")

class Server(Base):
    __tablename__ = "servers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    host = Column(String(255), nullable=False)
    port = Column(Integer, default=22, nullable=False)
    username = Column(String(100), default="root", nullable=False)
    auth_type = Column(String(50), default=AuthType.PASSWORD.value)  # "password" or "key"
    credential_id = Column(Integer, ForeignKey("credentials.id", ondelete="SET NULL"), nullable=True)
    group = Column(String(50), default="Default")
    status = Column(String(50), default=ServerStatus.UNKNOWN.value)
    os_info = Column(String(255), nullable=True)
    last_checked_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    credential = relationship("Credential", back_populates="servers")
    deployments = relationship("DeploymentProject", back_populates="server", cascade="all, delete-orphan")

class DeploymentProject(Base):
    __tablename__ = "deployment_projects"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    repo_url = Column(String(500), nullable=False)
    branch = Column(String(100), default="main")
    build_type = Column(String(50), default="dockerfile")  # "dockerfile", "docker-compose", "static"
    dockerfile_path = Column(String(255), default="./Dockerfile")
    compose_path = Column(String(255), default="./docker-compose.yml")
    container_name = Column(String(100), nullable=True)
    published_port = Column(Integer, nullable=True)
    env_vars = Column(Text, nullable=True)  # JSON or KEY=VALUE lines
    github_token_encrypted = Column(Text, nullable=True)
    server_id = Column(Integer, ForeignKey("servers.id", ondelete="CASCADE"), nullable=False)
    status = Column(String(50), default=ProjectStatus.IDLE.value)
    webhook_token = Column(String(64), unique=True, index=True, nullable=False)
    last_deployed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    server = relationship("Server", back_populates="deployments")
    logs = relationship("DeploymentLog", back_populates="project", cascade="all, delete-orphan")

class DeploymentLog(Base):
    __tablename__ = "deployment_logs"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("deployment_projects.id", ondelete="CASCADE"), nullable=False)
    status = Column(String(50), default="success")  # "success", "failed", "in_progress"
    logs = Column(Text, nullable=False)
    triggered_by = Column(String(100), default="manual")  # "manual", "webhook"
    commit_hash = Column(String(64), nullable=True)
    commit_message = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    project = relationship("DeploymentProject", back_populates="logs")
