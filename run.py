#!/usr/bin/env python3
"""
Start the VyoOps backend and frontend together in one terminal.

Local development:
    python run.py

VPS / production:
    python3 run.py --prod
"""

from __future__ import annotations

import argparse
import os
import signal
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = ROOT_DIR / "backend"
FRONTEND_DIR = ROOT_DIR / "frontend"
IS_WINDOWS = os.name == "nt"


def get_npm_cmd() -> str:
    return "npm.cmd" if IS_WINDOWS else "npm"


def venv_python(venv_dir: Path) -> Path:
    if IS_WINDOWS:
        return venv_dir / "Scripts" / "python.exe"
    return venv_dir / "bin" / "python"


def find_venv_python() -> Path | None:
    candidates: list[Path] = []
    virtual_env = os.environ.get("VIRTUAL_ENV")
    if virtual_env:
        candidates.append(Path(virtual_env))
    candidates.extend(
        [
            BACKEND_DIR / ".venv",
            ROOT_DIR / ".venv",
        ]
    )
    for venv_dir in candidates:
        python_path = venv_python(venv_dir)
        if python_path.exists():
            return python_path
    return None


def read_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.exists():
        return values
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def run_step(cmd: list[str], cwd: Path, env: dict | None = None, desc: str = "") -> None:
    if desc:
        print(f"\n[VyoOps] {desc}...")
    merged_env = os.environ.copy()
    if env:
        merged_env.update(env)
    subprocess.run(cmd, cwd=str(cwd), env=merged_env, check=True)


def setup_backend() -> Path:
    venv_python_path = find_venv_python()
    if venv_python_path is None:
        venv_dir = BACKEND_DIR / ".venv"
        print("[VyoOps] Creating Python virtual environment in backend/.venv...")
        subprocess.run([sys.executable, "-m", "venv", str(venv_dir)], check=True)
        venv_python_path = venv_python(venv_dir)

    check = subprocess.run(
        [str(venv_python_path), "-c", "import fastapi, uvicorn, sqlalchemy, asyncssh"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    if check.returncode != 0:
        run_step(
            [str(venv_python_path), "-m", "pip", "install", "-r", "requirements.txt"],
            cwd=BACKEND_DIR,
            desc="Installing backend Python dependencies",
        )

    run_step(
        [
            str(venv_python_path),
            "-c",
            "from app.core.database import Base, engine; import app.models.models; Base.metadata.create_all(bind=engine)",
        ],
        cwd=BACKEND_DIR,
        env={"PYTHONPATH": str(BACKEND_DIR)},
        desc="Initializing SQLite database",
    )
    return venv_python_path


def setup_frontend(npm_cmd: str, production: bool) -> None:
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

    if production and not (FRONTEND_DIR / ".next").exists():
        run_step(
            [npm_cmd, "run", "build"],
            cwd=FRONTEND_DIR,
            desc="Building frontend for production",
        )


def popen(cmd: list[str], cwd: Path, env: dict[str, str]) -> subprocess.Popen:
    kwargs: dict = {
        "cwd": str(cwd),
        "env": env,
    }
    if IS_WINDOWS:
        kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        kwargs["start_new_session"] = True
    return subprocess.Popen(cmd, **kwargs)


def stop_process(proc: subprocess.Popen) -> None:
    if proc.poll() is not None:
        return
    try:
        if IS_WINDOWS:
            proc.terminate()
        else:
            os.killpg(proc.pid, signal.SIGTERM)
    except OSError:
        proc.terminate()
    try:
        proc.wait(timeout=8)
    except subprocess.TimeoutExpired:
        try:
            if IS_WINDOWS:
                proc.kill()
            else:
                os.killpg(proc.pid, signal.SIGKILL)
        except OSError:
            proc.kill()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run VyoOps backend and frontend together.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--prod", action="store_true", help="Production mode: next start and no backend reload")
    mode.add_argument("--dev", action="store_true", help="Development mode: next dev and backend reload")
    return parser.parse_args()


def is_production(args: argparse.Namespace) -> bool:
    if args.prod:
        return True
    if args.dev:
        return False
    return os.getenv("VYOOPS_MODE", "").strip().lower() in {"prod", "production"}


def main() -> None:
    args = parse_args()
    production = is_production(args)
    backend_file_env = read_env_file(BACKEND_DIR / ".env")

    if production:
        backend_host = os.getenv("BACKEND_HOST", backend_file_env.get("BACKEND_HOST", "127.0.0.1"))
        backend_port = os.getenv("BACKEND_PORT", backend_file_env.get("BACKEND_PORT", "8100"))
        frontend_host = os.getenv("FRONTEND_HOST", "127.0.0.1")
        frontend_port = os.getenv("FRONTEND_PORT", "3100")
    else:
        backend_host = os.getenv("BACKEND_HOST", "127.0.0.1")
        backend_port = os.getenv("BACKEND_PORT", "8000")
        frontend_host = os.getenv("FRONTEND_HOST", "127.0.0.1")
        frontend_port = os.getenv("FRONTEND_PORT", "3000")

    print("===================================================")
    print("         VyoOps Universal Setup & Runner")
    print("===================================================")
    print(f"Mode            : {'production' if production else 'development'}")

    venv_python_path = setup_backend()
    npm_cmd = get_npm_cmd()
    setup_frontend(npm_cmd, production)

    backend_env = os.environ.copy()
    backend_env["PYTHONPATH"] = str(BACKEND_DIR)
    backend_env["BACKEND_HOST"] = backend_host
    backend_env["BACKEND_PORT"] = str(backend_port)
    backend_env["BACKEND_RELOAD"] = "false" if production else "true"

    frontend_env = os.environ.copy()
    frontend_env["NODE_ENV"] = "production" if production else "development"

    print(f"\n[VyoOps] Starting Backend (http://{backend_host}:{backend_port})...")
    backend_proc = popen(
        [str(venv_python_path), "run_server.py"],
        cwd=BACKEND_DIR,
        env=backend_env,
    )

    if production:
        frontend_cmd = [
            npm_cmd,
            "run",
            "start",
            "--",
            "--hostname",
            frontend_host,
            "--port",
            str(frontend_port),
        ]
    else:
        frontend_cmd = [
            npm_cmd,
            "run",
            "dev",
            "--",
            "--hostname",
            frontend_host,
            "--port",
            str(frontend_port),
        ]

    print(f"[VyoOps] Starting Frontend (http://{frontend_host}:{frontend_port})...")
    frontend_proc = popen(frontend_cmd, cwd=FRONTEND_DIR, env=frontend_env)

    print("\n===================================================")
    print(f"  Web Dashboard : http://{frontend_host}:{frontend_port}")
    print(f"  API           : http://{backend_host}:{backend_port}")
    print("  Press Ctrl+C to stop both servers.")
    print("===================================================\n")

    shutting_down = False

    def shutdown(signum=None, frame=None) -> None:
        nonlocal shutting_down
        if shutting_down:
            return
        shutting_down = True
        print("\n[VyoOps] Shutting down servers...")
        stop_process(frontend_proc)
        stop_process(backend_proc)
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
            time.sleep(1)
    except KeyboardInterrupt:
        shutdown()


if __name__ == "__main__":
    main()
