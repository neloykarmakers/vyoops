from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime

# --- Auth & Users ---
class UserCreate(BaseModel):
    name: str
    email: str
    password: str

class UserLogin(BaseModel):
    email: str
    password: str

class UserResponse(BaseModel):
    id: int
    name: str
    email: str
    avatar_url: Optional[str] = None
    auth_provider: str
    role: str
    created_at: datetime
    github_connected: bool = False

    class Config:
        from_attributes = True

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse

# --- Vault / Credentials ---
class CredentialBase(BaseModel):
    name: str
    type: str  # "password" or "ssh_key"

class CredentialCreate(CredentialBase):
    secret: str  # Plaintext password or private key that will be encrypted
    passphrase: Optional[str] = None

class CredentialResponse(CredentialBase):
    id: int
    revoked_at: Optional[datetime] = None
    created_at: datetime

    class Config:
        from_attributes = True

# --- Servers ---
class ServerBase(BaseModel):
    name: str
    host: str
    port: int = 22
    username: str = "root"
    auth_type: str = "password"  # "password" or "key"
    group: Optional[str] = "Default"

class ServerCreate(ServerBase):
    credential_id: Optional[int] = None
    # Alternatively, inline credential setup:
    password: Optional[str] = None
    private_key: Optional[str] = None

class ServerUpdate(BaseModel):
    name: Optional[str] = None
    host: Optional[str] = None
    port: Optional[int] = None
    username: Optional[str] = None
    auth_type: Optional[str] = None
    group: Optional[str] = None
    credential_id: Optional[int] = None
    password: Optional[str] = None
    private_key: Optional[str] = None

class ServerResponse(ServerBase):
    id: int
    credential_id: Optional[int]
    status: str
    os_info: Optional[str]
    last_checked_at: Optional[datetime]
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

# --- Deployments ---
class DeploymentCreate(BaseModel):
    name: str
    repo_url: str
    branch: str = "main"
    build_type: str = "auto"
    dockerfile_path: Optional[str] = "./Dockerfile"
    compose_path: Optional[str] = "./docker-compose.yml"
    container_name: Optional[str] = None
    published_port: Optional[int] = None
    env_vars: Optional[str] = None
    server_id: int

class DeploymentResponse(BaseModel):
    id: int
    name: str
    repo_url: str
    branch: str
    build_type: str
    container_name: Optional[str]
    published_port: Optional[int]
    server_id: int
    status: str
    webhook_token: str
    last_deployed_at: Optional[datetime]
    created_at: datetime
    env_configured: bool = False

    class Config:
        from_attributes = True

class EnvField(BaseModel):
    key: str
    placeholder: str = ""
    required: bool = False
    secret: bool = False
    filled: bool = False
    suggested: str = ""

class EnvInspectResponse(BaseModel):
    has_example: bool
    fields: list[EnvField]
    missing: list[str]
    needs_input: bool

class EnvSaveRequest(BaseModel):
    env_text: Optional[str] = None
    values: Optional[dict[str, str]] = None

class DeploymentLogResponse(BaseModel):
    id: int
    project_id: int
    status: str
    logs: str
    triggered_by: str
    commit_hash: Optional[str]
    commit_message: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True

# --- SFTP Explorer ---
class FileItem(BaseModel):
    name: str
    path: str
    is_dir: bool
    size: int
    modified_time: Optional[float] = None
    permissions: Optional[str] = None

class FileWriteRequest(BaseModel):
    path: str
    content: str

# --- Stats ---
class StorageItem(BaseModel):
    path: str
    size: str

class SystemStats(BaseModel):
    cpu_percent: float
    memory_used_mb: float
    memory_total_mb: float
    memory_percent: float
    disk_used_gb: float
    disk_total_gb: float
    disk_percent: float
    uptime: str
    os_version: str
    storage_breakdown: List[StorageItem] = []


class MonitorApp(BaseModel):
    name: str
    image: str
    status: str
    ports: str
    state: str = "running"
    cpu: str = ""
    memory: str = ""
    net_io: str = ""


class MonitorRequest(BaseModel):
    ip: str
    time: str
    method: str
    path: str
    status: int
    size: str = ""


class ServerMonitorResponse(BaseModel):
    server_id: int
    server_name: str
    host: str
    cpu_percent: float
    memory_used_mb: float
    memory_total_mb: float
    memory_percent: float
    disk_used_gb: float
    disk_total_gb: float
    disk_percent: float
    load_1: float
    load_5: float
    load_15: float
    uptime: str
    apps: list[MonitorApp] = []
    listeners: list[str] = []
    connections: list[str] = []
    connection_summary: str = ""
    rx_bytes: int = 0
    tx_bytes: int = 0
    requests: list[MonitorRequest] = []
    requests_last_minute: int = 0
    unique_clients: int = 0
    status_counts: dict[str, int] = {}
    ssh_sessions: int = 0
    collected_at: str
