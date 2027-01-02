from __future__ import annotations

import re
import secrets

import httpx

from app.services.env_template import (
    _looks_placeholder,
    missing_required_keys,
    parse_env_example,
    parse_env_text,
)


GITHUB_RE = re.compile(
    r"github\.com[:/](?P<owner>[^/\s]+)/(?P<repo>[^/\s]+?)(?:\.git)?/?$",
    re.IGNORECASE,
)


async def fetch_github_env_example(repo_url: str, branch: str, github_token: str | None = None) -> str:
    match = GITHUB_RE.search((repo_url or "").strip())
    if not match:
        return ""
    owner = match.group("owner")
    repo = match.group("repo")
    ref = (branch or "main").strip() or "main"
    headers = {
        "Accept": "application/vnd.github.raw",
        "User-Agent": "VyoOps",
    }
    raw_url = f"https://raw.githubusercontent.com/{owner}/{repo}/{ref}/.env.example"
    api_url = f"https://api.github.com/repos/{owner}/{repo}/contents/.env.example?ref={ref}"
    try:
        async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
            if github_token:
                authed = dict(headers)
                authed["Authorization"] = f"Bearer {github_token}"
                response = await client.get(api_url, headers=authed)
                if response.status_code == 200:
                    return response.text
            response = await client.get(raw_url, headers={"User-Agent": "VyoOps"})
            if response.status_code == 200:
                return response.text
    except httpx.HTTPError:
        return ""
    return ""


def build_inspect_payload(example_text: str, current_env: str | None) -> dict:
    fields = parse_env_example(example_text)
    current = parse_env_text(current_env)
    missing = missing_required_keys(fields, current)
    payload_fields = []
    for field in fields:
        key = str(field["key"])
        placeholder = str(field["placeholder"] or "")
        current_value = (current.get(key) or "").strip()
        filled = bool(current_value) and not _looks_placeholder(current_value)
        suggested = ""
        if filled and not field["secret"]:
            suggested = current_value
        elif key == "AUTH_SECRET" and not filled:
            suggested = secrets.token_urlsafe(48)
        elif placeholder and not _looks_placeholder(placeholder):
            suggested = placeholder
        payload_fields.append(
            {
                "key": key,
                "placeholder": placeholder,
                "required": bool(field["required"]),
                "secret": bool(field["secret"]),
                "filled": filled,
                "suggested": suggested,
            }
        )
    return {
        "has_example": bool(fields),
        "fields": payload_fields,
        "missing": missing,
        "needs_input": bool(missing),
    }
