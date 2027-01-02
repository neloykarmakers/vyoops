export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
export const WS_BASE_URL = process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8000";

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  avatar_url?: string | null;
  auth_provider: string;
  role: string;
  created_at: string;
  github_connected?: boolean;
}

export interface GithubRepoItem {
  full_name: string;
  clone_url: string;
  private: boolean;
  default_branch: string;
}

function authHeaders(): HeadersInit {
  if (typeof window === "undefined") return {};
  const token = localStorage.getItem("vyoops_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export interface ServerItem {
  id: number;
  name: string;
  host: string;
  port: number;
  username: string;
  auth_type: "password" | "key";
  credential_id?: number | null;
  group?: string;
  status: "online" | "offline" | "unknown";
  os_info?: string | null;
  last_checked_at?: string | null;
  created_at: string;
}

export interface CredentialItem {
  id: number;
  name: string;
  type: "password" | "ssh_key";
  revoked_at?: string | null;
  created_at: string;
}

export interface StorageItem {
  path: string;
  size: string;
}

export interface SystemStats {
  cpu_percent: number;
  memory_used_mb: number;
  memory_total_mb: number;
  memory_percent: number;
  disk_used_gb: number;
  disk_total_gb: number;
  disk_percent: number;
  uptime: string;
  os_version: string;
  storage_breakdown?: StorageItem[];
}

export interface MonitorApp {
  name: string;
  image: string;
  status: string;
  ports: string;
  state: string;
  cpu: string;
  memory: string;
  net_io: string;
}

export interface MonitorRequest {
  ip: string;
  time: string;
  method: string;
  path: string;
  status: number;
  size: string;
}

export interface ServerMonitor {
  server_id: number;
  server_name: string;
  host: string;
  cpu_percent: number;
  memory_used_mb: number;
  memory_total_mb: number;
  memory_percent: number;
  disk_used_gb: number;
  disk_total_gb: number;
  disk_percent: number;
  load_1: number;
  load_5: number;
  load_15: number;
  uptime: string;
  apps: MonitorApp[];
  listeners: string[];
  connections: string[];
  connection_summary: string;
  rx_bytes: number;
  tx_bytes: number;
  requests: MonitorRequest[];
  requests_last_minute: number;
  unique_clients: number;
  status_counts: Record<string, number>;
  ssh_sessions: number;
  collected_at: string;
}

export interface DeployLiveEvent {
  type: "step" | "log" | "needs_env" | "done";
  id?: string;
  status?: string;
  message?: string;
  line?: string;
  step?: string;
  inspect?: EnvInspectResult;
  logs?: string;
  exit_code?: number;
}

export interface FileItem {
  name: string;
  path: string;
  is_dir: boolean;
  size: number;
  modified_time?: number | null;
  permissions?: string | null;
}

export interface DeploymentProject {
  id: number;
  name: string;
  repo_url: string;
  branch: string;
  build_type: string;
  container_name?: string | null;
  published_port?: number | null;
  server_id: number;
  status: "idle" | "building" | "running" | "failed";
  webhook_token: string;
  last_deployed_at?: string | null;
  created_at: string;
  env_configured?: boolean;
}

export interface EnvField {
  key: string;
  placeholder: string;
  required: boolean;
  secret: boolean;
  filled: boolean;
  suggested: string;
}

export interface EnvInspectResult {
  has_example: boolean;
  fields: EnvField[];
  missing: string[];
  needs_input: boolean;
}

export interface DeploymentLog {
  id: number;
  project_id: number;
  status: string;
  logs: string;
  triggered_by: string;
  commit_hash?: string | null;
  commit_message?: string | null;
  created_at: string;
}

// API Functions
export const api = {
  // Auth
  async register(data: { name: string; email: string; password: string }): Promise<{ access_token: string; user: AuthUser }> {
    const res = await fetch(`${API_BASE_URL}/api/v1/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Registration failed");
    }
    return res.json();
  },

  async login(data: { email: string; password: string }): Promise<{ access_token: string; user: AuthUser }> {
    const res = await fetch(`${API_BASE_URL}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Invalid email or password");
    }
    return res.json();
  },

  async getMe(token: string): Promise<AuthUser> {
    const res = await fetch(`${API_BASE_URL}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error("Session expired");
    return res.json();
  },

  // Servers
  async getServers(): Promise<ServerItem[]> {
    const res = await fetch(`${API_BASE_URL}/api/v1/servers/`);
    if (!res.ok) throw new Error("Failed to fetch servers");
    return res.json();
  },

  async createServer(data: any): Promise<ServerItem> {
    const res = await fetch(`${API_BASE_URL}/api/v1/servers/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error("Failed to create server");
    return res.json();
  },

  async updateServer(id: number, data: any): Promise<ServerItem> {
    const res = await fetch(`${API_BASE_URL}/api/v1/servers/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error("Failed to update server");
    return res.json();
  },

  async deleteServer(id: number): Promise<void> {
    const res = await fetch(`${API_BASE_URL}/api/v1/servers/${id}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete server");
  },

  async testConnection(id: number): Promise<{ success: boolean; message: string; status: string }> {
    const res = await fetch(`${API_BASE_URL}/api/v1/servers/${id}/test`, {
      method: "POST",
    });
    if (!res.ok) throw new Error("Connection test request failed");
    return res.json();
  },

  async getServerStats(id: number): Promise<SystemStats> {
    const res = await fetch(`${API_BASE_URL}/api/v1/servers/${id}/stats`);
    if (!res.ok) throw new Error("Failed to fetch server metrics");
    return res.json();
  },

  async getServerMonitor(id: number): Promise<ServerMonitor> {
    const res = await fetch(`${API_BASE_URL}/api/v1/servers/${id}/monitor`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || "Failed to fetch live monitoring");
    }
    return res.json();
  },

  // Vault
  async getCredentials(): Promise<CredentialItem[]> {
    const res = await fetch(`${API_BASE_URL}/api/v1/vault/credentials`);
    if (!res.ok) throw new Error("Failed to fetch credentials");
    return res.json();
  },

  async createCredential(data: { name: string; type: string; secret: string; passphrase?: string }): Promise<CredentialItem> {
    const res = await fetch(`${API_BASE_URL}/api/v1/vault/credentials`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error("Failed to save credential to vault");
    return res.json();
  },

  async revokeCredential(id: number): Promise<{ success: boolean; message: string }> {
    const res = await fetch(`${API_BASE_URL}/api/v1/vault/credentials/${id}/revoke`, {
      method: "POST",
    });
    if (!res.ok) throw new Error("Failed to revoke credential");
    return res.json();
  },

  async deleteCredential(id: number): Promise<void> {
    const res = await fetch(`${API_BASE_URL}/api/v1/vault/credentials/${id}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete credential");
  },

  // Files
  async listFiles(serverId: number, path: string = "/"): Promise<FileItem[]> {
    const res = await fetch(`${API_BASE_URL}/api/v1/files/${serverId}/list?path=${encodeURIComponent(path)}`);
    if (!res.ok) throw new Error("Failed to list files");
    return res.json();
  },

  async readFile(serverId: number, path: string): Promise<{ path: string; content: string }> {
    const res = await fetch(`${API_BASE_URL}/api/v1/files/${serverId}/read?path=${encodeURIComponent(path)}`);
    if (!res.ok) throw new Error("Failed to read file");
    return res.json();
  },

  async writeFile(serverId: number, path: string, content: string): Promise<{ success: boolean; path: string }> {
    const res = await fetch(`${API_BASE_URL}/api/v1/files/${serverId}/write`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, content }),
    });
    if (!res.ok) throw new Error("Failed to save file");
    return res.json();
  },

  async deleteFile(serverId: number, path: string, isDir: boolean): Promise<void> {
    const res = await fetch(`${API_BASE_URL}/api/v1/files/${serverId}/delete?path=${encodeURIComponent(path)}&is_dir=${isDir}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete file");
  },

  // Deployments
  async getDeployments(): Promise<DeploymentProject[]> {
    const res = await fetch(`${API_BASE_URL}/api/v1/deployments/`, {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error("Failed to fetch deployments");
    return res.json();
  },

  async createDeployment(data: any): Promise<DeploymentProject> {
    const res = await fetch(`${API_BASE_URL}/api/v1/deployments/`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error("Failed to create deployment");
    return res.json();
  },

  async inspectDeploymentEnv(id: number): Promise<EnvInspectResult> {
    const res = await fetch(`${API_BASE_URL}/api/v1/deployments/${id}/env/inspect`, {
      method: "POST",
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error("Failed to inspect environment variables");
    return res.json();
  },

  async saveDeploymentEnv(
    id: number,
    payload: { env_text?: string; values?: Record<string, string> }
  ): Promise<EnvInspectResult> {
    const res = await fetch(`${API_BASE_URL}/api/v1/deployments/${id}/env`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error("Failed to save environment variables");
    return res.json();
  },

  async triggerDeployment(id: number): Promise<{ status: string; exit_code: number; logs: string }> {
    const res = await fetch(`${API_BASE_URL}/api/v1/deployments/${id}/deploy`, {
      method: "POST",
      headers: authHeaders(),
    });
    if (res.status === 409) {
      const data = await res.json();
      const error = new Error("ENV_REQUIRED") as Error & { inspect?: EnvInspectResult };
      error.inspect = data.inspect;
      throw error;
    }
    if (!res.ok) throw new Error("Failed to trigger deployment runner");
    return res.json();
  },

  async startLiveDeployment(
    id: number,
    onEvent: (event: DeployLiveEvent) => void
  ): Promise<void> {
    const res = await fetch(`${API_BASE_URL}/api/v1/deployments/${id}/deploy/live`, {
      method: "POST",
      headers: authHeaders(),
    });
    if (!res.ok || !res.body) throw new Error("Failed to start live deployment");
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const chunks = buffer.split("\n\n");
      buffer = chunks.pop() || "";
      for (const chunk of chunks) {
        const line = chunk.split("\n").find((item) => item.startsWith("data: "));
        if (!line) continue;
        onEvent(JSON.parse(line.slice(6)) as DeployLiveEvent);
      }
    }
  },

  async getDeploymentLogs(id: number): Promise<DeploymentLog[]> {
    const res = await fetch(`${API_BASE_URL}/api/v1/deployments/${id}/logs`, {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error("Failed to fetch deployment logs");
    return res.json();
  },

  async getGithubRepos(): Promise<GithubRepoItem[]> {
    const res = await fetch(`${API_BASE_URL}/api/v1/auth/github/repos`, {
      headers: authHeaders(),
    });
    if (!res.ok) throw new Error("GitHub repositories are unavailable");
    return res.json();
  },
};
