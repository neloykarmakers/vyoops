from __future__ import annotations

PLACEHOLDER_MARKERS = (
    "replace-with",
    "your-",
    "changeme",
    "todo",
)

SECRET_MARKERS = ("SECRET", "PASS", "TOKEN", "KEY", "PASSWORD")


def parse_env_text(text: str | None) -> dict[str, str]:
    values: dict[str, str] = {}
    if not text:
        return values
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        if not key:
            continue
        values[key] = _strip_quotes(value.strip())
    return values


def parse_env_example(text: str | None) -> list[dict[str, str | bool]]:
    fields: list[dict[str, str | bool]] = []
    if not text:
        return fields

    pending_required = False
    pending_optional = False
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith("#"):
            comment = line.lstrip("#").strip().lower()
            pending_required = "required" in comment
            pending_optional = "optional" in comment
            continue
        if "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        placeholder = _strip_quotes(value.strip())
        required = pending_required or (
            not pending_optional and _looks_required(key, placeholder)
        )
        fields.append(
            {
                "key": key,
                "placeholder": placeholder,
                "required": required,
                "secret": any(marker in key.upper() for marker in SECRET_MARKERS),
            }
        )
        pending_required = False
        pending_optional = False
    return fields


def missing_required_keys(fields: list[dict[str, str | bool]], current: dict[str, str]) -> list[str]:
    missing: list[str] = []
    for field in fields:
        if not field["required"]:
            continue
        key = str(field["key"])
        value = (current.get(key) or "").strip()
        if not value or _looks_placeholder(value):
            missing.append(key)
    return missing


def render_env_file(values: dict[str, str]) -> str:
    lines = []
    for key, value in values.items():
        safe = str(value).replace("\n", "").replace("\r", "")
        if any(ch in safe for ch in (' ', '#', '"', "'")):
            escaped = safe.replace("\\", "\\\\").replace('"', '\\"')
            lines.append(f'{key}="{escaped}"')
        else:
            lines.append(f"{key}={safe}")
    return "\n".join(lines) + ("\n" if lines else "")


def _strip_quotes(value: str) -> str:
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
        return value[1:-1]
    return value


def _looks_placeholder(value: str) -> bool:
    lowered = value.lower()
    return any(marker in lowered for marker in PLACEHOLDER_MARKERS)


def _looks_required(key: str, placeholder: str) -> bool:
    if key.upper() in {"AUTH_SECRET", "APP_URL", "DATABASE_URL", "SMTP_HOST", "SMTP_PASS"}:
        return True
    return _looks_placeholder(placeholder)
