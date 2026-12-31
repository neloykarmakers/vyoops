#!/usr/bin/env python3
"""Start the VyoOps API with a validated bind address.

Uvicorn reports `[Errno -2] Name or service not known` when `--host` is not a
real IP or hostname. A common typo is `127.0.0.0.1` instead of `127.0.0.1`.
"""

from __future__ import annotations

import ipaddress
import os
import socket
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import settings  # noqa: E402


def normalize_bind_host(host: str) -> str:
    value = (host or "").strip()
    if not value:
        raise SystemExit("BACKEND_HOST is empty. Use 127.0.0.1 or 0.0.0.0.")

    if value == "127.0.0.0.1":
        raise SystemExit(
            "Invalid bind host '127.0.0.0.1'. "
            "Use 127.0.0.1 for localhost-only, or 0.0.0.0 to listen on all interfaces."
        )

    if value in {"0.0.0.0", "::", "localhost"}:
        return "127.0.0.1" if value == "localhost" else value

    try:
        ipaddress.ip_address(value)
        return value
    except ValueError:
        pass

    try:
        socket.getaddrinfo(value, None)
        return value
    except socket.gaierror as exc:
        raise SystemExit(
            f"Invalid bind host {value!r}: {exc}. Use 127.0.0.1 or 0.0.0.0."
        ) from exc


def main() -> None:
    import uvicorn

    os.chdir(BACKEND_DIR)
    host = normalize_bind_host(os.getenv("BACKEND_HOST", settings.BACKEND_HOST))
    port = int(os.getenv("BACKEND_PORT", str(settings.BACKEND_PORT)))
    reload = os.getenv("BACKEND_RELOAD", "").lower() in {"1", "true", "yes"}

    uvicorn.run(
        "main:app",
        host=host,
        port=port,
        reload=reload,
        proxy_headers=True,
    )


if __name__ == "__main__":
    main()
