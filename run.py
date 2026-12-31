#!/usr/bin/env python3
"""
VyoOps Universal Cross-Platform Setup & Dev Runner (Linux / Bash / macOS / Windows)
Usage: python3 run.py
"""

import os
import sys
import signal
import shutil
import subprocess
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = ROOT_DIR / "backend"
FRONTEND_DIR = ROOT_DIR / "frontend"
VENV_DIR = BACKEND_DIR / ".venv"
IS_WINDOWS = os.name == "nt"


def get_venv_python() -> Path:
    if IS_WINDOWS:
        return VENV_DIR / "Scripts" / "python.exe"
    return VENV_DIR / "bin" / "python"


def get_npm_cmd() -> str:
    if IS_WINDOWS:
        return "npm.cmd"
    return "npm"


def run_step(cmd: list[str], cwd: Path, env: dict | None = None, desc: str = ""):
    if desc:
        print(f"\n[VyoOps] {desc}...")
    merged_env = os.environ.copy()
    if env:
        merged_env.update(env)
    subprocess.run(cmd, cwd=str(cwd), env=merged_env, check=True)


def setup_backend() -> Path:
    venv_python = get_venv_python()
    if not venv_python.exists():
        print("[VyoOps] Creating Python virtual environment in backend/.venv...")
        subprocess.run([sys.executable, "-m", "venv", str(VENV_DIR)], check=True)

    # Check if fastapi is installed; if not, install requirements
    check = subprocess.run(
        [str(venv_python), "-c", "import fastapi, uvicorn, sqlalchemy, asyncssh"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    if check.returncode != 0:
        run_step(
            [str(venv_python), "-m", "pip", "install", "-r", "requirements.txt"],
            cwd=BACKEND_DIR,
            desc="Installing backend Python dependencies",
        )

    # Initialize SQLite database tables
    run_step(
        [
            str(venv_python),
            "-c",
            "from app.core.database import Base, engine; import app.models.models; Base.metadata.create_all(bind=engine)",
        ],
        cwd=BACKEND_DIR,
        env={"PYTHONPATH": str(BACKEND_DIR)},
        desc="Initializing SQLite database",
    )
    return venv_python


def setup_frontend() -> str:
    npm_cmd = get_npm_cmd()
    if shutil.which(npm_cmd) is None:
        print("[VyoOps] Error: 'npm' not found in PATH. Please install Node.js.", file=sys.stderr)
        sys.exit(1)

    node_modules = FRONTEND_DIR / "node_modules"
    if not node_modules.exists():
        run_step(
            [npm_cmd, "install"],
            cwd=FRONTEND_DIR,
            desc="Installing frontend Node.js dependencies",
        )
    return npm_cmd


def main():
    print("===================================================")
    print("         VyoOps Universal Setup & Runner")
    print("===================================================")

    venv_python = setup_backend()
    npm_cmd = setup_frontend()

    backend_env = os.environ.copy()
    backend_env["PYTHONPATH"] = str(BACKEND_DIR)

    print("\n[VyoOps] Starting Backend (http://localhost:8000/docs)...")
    backend_proc = subprocess.Popen(
        [
            str(venv_python),
            "-m",
            "uvicorn",
            "main:app",
            "--host",
            "0.0.0.0",
            "--port",
            "8000",
            "--reload",
        ],
        cwd=str(BACKEND_DIR),
        env=backend_env,
    )

    print("[VyoOps] Starting Frontend (http://localhost:3000)...")
    frontend_proc = subprocess.Popen(
        [npm_cmd, "run", "dev"],
        cwd=str(FRONTEND_DIR),
        env=os.environ.copy(),
    )

    print("\n===================================================")
    print("  Web Dashboard : http://localhost:3000")
    print("  API Docs      : http://localhost:8000/docs")
    print("  Press Ctrl+C to stop both servers.")
    print("===================================================\n")

    def shutdown(signum=None, frame=None):
        print("\n[VyoOps] Shutting down servers...")
        for proc in (frontend_proc, backend_proc):
            if proc.poll() is None:
                proc.terminate()
        for proc in (frontend_proc, backend_proc):
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
        sys.exit(0)

    signal.signal(signal.SIGINT, shutdown)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, shutdown)

    try:
        while True:
            if backend_proc.poll() is not None:
                print("[VyoOps] Backend process exited unexpectedly.")
                shutdown()
            if frontend_proc.poll() is not None:
                print("[VyoOps] Frontend process exited unexpectedly.")
                shutdown()
            signal.pause() if hasattr(signal, "pause") else backend_proc.wait(timeout=1)
    except subprocess.TimeoutExpired:
        pass
    except KeyboardInterrupt:
        shutdown()


if __name__ == "__main__":
    main()
