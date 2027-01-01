# VyoOps 🛡️⚡
> **Next-Generation Unified Server Management & Automated Git CI/CD Platform**  
> *Developed under VyoSec*

---

## 🚀 Overview

**VyoOps** brings together the best of two essential DevOps tools into one powerful, unified, self-hosted platform:
1. **Termius-Class Server Management:**
   - Multi-server credentials & SSH Key Vault (AES-256 encrypted).
   - High-performance Web SSH Terminal (powered by `xterm.js` and WebSockets).
   - SFTP File Explorer (upload, download, view, and edit remote files).
   - Real-time Server Metrics (Live CPU, Memory, Disk, Network usage).
   - Docker Container & Systemd Service Manager.

2. **OneDeploy / Coolify-Class CI/CD Automation:**
   - Automated Git deployment runner (GitHub / GitLab / custom Git Webhooks).
   - Automatic Dockerfile and `docker-compose.yml` build detection.
   - Environment variables & secrets management.
   - Zero-downtime container redeployment and build logs streaming.

3. **Universal Cross-Platform Architecture:**
   - **Web App:** Clean, modern, responsive responsive dashboard.
   - **Desktop (.exe):** Ultra-fast, lightweight 15MB desktop client via **Tauri**.
   - **Mobile (.apk):** Native biometric auth, alerts, and management via **Capacitor**.

---

## 🛠️ Architecture & Tech Stack

```text
               +-------------------------------------------------------+
               |                  Universal Frontend                   |
               |       (Next.js / React + Tailwind CSS + xterm.js)     |
               +---------------------------+---------------------------+
                                           |
               +---------------------------+---------------------------+
               |                           |                           |
        [Web Browser]            [Tauri Desktop (.exe)]     [Capacitor Mobile (.apk)]
               |                           |                           |
               +---------------------------+---------------------------+
                                           |
                              REST API + Secure WebSockets
                                           |
               +---------------------------v---------------------------+
               |                   VyoOps Core Hub                     |
               |              (Python FastAPI / AsyncSSH)              |
               +---------------------------+---------------------------+
                                           |
                     +---------------------+---------------------+
                     |                     |                     |
           [SSH / SFTP Engine]   [Git Webhook Runner]   [Docker API Client]
                     |                     |                     |
                     +---------------------+---------------------+
                                           |
                                  Remote Managed VPS
```

### Stack Details
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, Lucide Icons, `xterm.js`.
- **Backend:** Python FastAPI, AsyncSSH / Paramiko, WebSockets, Docker SDK.
- **Database:** SQLite (embedded, zero-configuration, production-safe).
- **Security:** AES-GCM 256-bit encryption for stored SSH private keys and passwords.
- **Desktop Packaging:** Tauri (Rust-based, native WebView2, ultra-low RAM usage).
- **Mobile Packaging:** Capacitor (Android Studio integration, Push notifications, Biometrics).

---

## 📂 Project Directory Structure

```text
VyoOps/
├── backend/                  # Core Hub & API Engine
│   ├── app/
│   │   ├── api/              # REST endpoints (auth, servers, deployments, files)
│   │   ├── core/             # Config, security, crypto vault, database
│   │   ├── models/           # SQLAlchemy models (Server, Deployment, User, Log)
│   │   ├── services/         # SSH terminal service, SFTP manager, Docker runner
│   │   └── ws/               # WebSocket handlers (xterm PTY stream, live stats)
│   ├── requirements.txt
│   └── main.py
├── frontend/                 # Universal Web & Client UI
│   ├── src/
│   │   ├── app/              # Next.js App Router (Dashboard, Terminal, SFTP, Deploys)
│   │   ├── components/       # Terminal, File Manager, Metrics Charts, Host Card
│   │   └── lib/              # API client, WebSocket manager, terminal themes
│   ├── package.json
│   └── tailwind.config.ts
├── desktop/                  # Tauri Desktop Wrapper configuration (.exe)
├── mobile/                   # Capacitor Android Project configuration (.apk)
└── README.md
```

---

## 🚀 Quick Start (Development)

Run both Backend and Frontend together in one terminal:

```bash
python run.py
```

Windows:

```powershell
.\start-dev.bat
```

Linux/macOS production on a VPS:

```bash
python3 run.py --prod
```

Or start them individually:

**Backend (FastAPI):**
```powershell
cd backend
$env:PYTHONPATH="."
.\.venv\Scripts\python.exe run_server.py
```

Linux/macOS:

```bash
cd backend
source ../.venv/bin/activate
python run_server.py
```

Use `127.0.0.1` or `0.0.0.0` as the bind host. `127.0.0.0.1` is invalid and makes uvicorn exit with `Name or service not known`.
*Interactive Swagger Documentation available at: [http://localhost:8000/docs](http://localhost:8000/docs)*

**Frontend (Next.js):**
```powershell
cd frontend
npm.cmd run dev
```
*Web dashboard available at: [http://localhost:3000](http://localhost:3000)*

---

## Production on AWS EC2

Keep any existing website on port 80. Run VyoOps on `127.0.0.1:8100` (API), `127.0.0.1:3100` (UI), and optionally nginx `:8088`. Start both VyoOps processes with `python3 run.py --prod`. Full steps: [docs/guides/AWS_EC2_PRODUCTION.md](docs/guides/AWS_EC2_PRODUCTION.md).

## 🗺️ Development Roadmap

- [x] **Phase 1: Foundation & Vault**
  - Database schema for Servers, Groups, Credentials, and Projects.
  - AES-256 Vault for private keys and SSH passwords.
- [x] **Phase 2: Termius Web Terminal & SFTP**
  - Bidirectional WebSocket PTY bridge with `xterm.js`.
  - Remote SFTP file browser with built-in code editor.
  - Live system stats polling (CPU, RAM, Disk, Uptime).
- [x] **Phase 3: OneDeploy CI/CD Runner (Web Implementation)**
  - Git repository connection and automated webhook listener.
  - Docker container builder, runner, and live log stream.
- [ ] **Phase 4: Packaging to Desktop (.exe) & Mobile (.apk)**
  - Tauri build pipeline for Windows executable.
  - Capacitor integration for Android package.
