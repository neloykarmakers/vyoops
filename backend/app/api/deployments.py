import json
import secrets
from fastapi import APIRouter, Depends, HTTPException, status, Request, Header
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy.orm import Session
from datetime import datetime
from typing import List, Optional

from app.core.database import get_db
from app.core.security import decrypt_secret
from app.models.models import DeploymentProject, DeploymentLog, Server, Credential, ProjectStatus, User
from app.schemas.schemas import (
    DeploymentCreate,
    DeploymentResponse,
    DeploymentLogResponse,
    EnvInspectResponse,
    EnvSaveRequest,
)
from app.api.auth import get_current_user
from app.services.ssh_service import SSHManager
from app.services.deploy_script import build_deploy_script, build_env_inspect_script, extract_env_example
from app.services.env_inspect import build_inspect_payload, fetch_github_env_example
from app.services.env_template import parse_env_text, render_env_file

router = APIRouter(prefix="/deployments", tags=["Deployments"])


def get_optional_user(
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db),
) -> Optional[User]:
    if not authorization:
        return None
    return get_current_user(authorization=authorization, db=db)


def _plain_github_token(encrypted: Optional[str]) -> str:
    if not encrypted:
        return ""
    try:
        return decrypt_secret(encrypted) or ""
    except ValueError:
        return ""


def _resolve_github_token(project: DeploymentProject, user: Optional[User], db: Session) -> str:
    if user and user.github_token_encrypted:
        token = _plain_github_token(user.github_token_encrypted)
        if token:
            if project.github_token_encrypted != user.github_token_encrypted:
                project.github_token_encrypted = user.github_token_encrypted
                db.commit()
            return token
    return _plain_github_token(project.github_token_encrypted)


def _redact_token(text: str, token: str) -> str:
    if not text or not token:
        return text or ""
    return text.replace(token, "***")


def _with_clone_hint(logs: str, repo_url: str, github_token: str) -> str:
    if github_token:
        return logs
    if "github.com" not in (repo_url or "").lower():
        return logs
    if "could not read Username" not in logs and "Authentication failed" not in logs:
        return logs
    return (
        logs
        + "\n[VyoOps Runner] Private GitHub repositories need a connected GitHub account. "
        "Log in with GitHub and deploy again.\n"
    )


def _serialize_project(project: DeploymentProject) -> dict:
    return {
        "id": project.id,
        "name": project.name,
        "repo_url": project.repo_url,
        "branch": project.branch,
        "build_type": project.build_type,
        "container_name": project.container_name,
        "published_port": project.published_port,
        "server_id": project.server_id,
        "status": project.status,
        "webhook_token": project.webhook_token,
        "last_deployed_at": project.last_deployed_at,
        "created_at": project.created_at,
        "env_configured": bool((project.env_vars or "").strip()),
    }


async def _load_env_example(project: DeploymentProject, db: Session, github_token: str) -> str:
    example = await fetch_github_env_example(project.repo_url, project.branch or "main", github_token or None)
    if example.strip():
        return example

    server = db.query(Server).filter(Server.id == project.server_id).first()
    credential = db.query(Credential).filter(Credential.id == server.credential_id).first() if server and server.credential_id else None
    if not server:
        return ""
    exit_code, stdout, stderr = await SSHManager.run_command(
        server, credential, build_env_inspect_script(project, github_token or None)
    )
    if exit_code != 0:
        return ""
    combined = _redact_token((stdout or "") + "\n" + (stderr or ""), github_token)
    return extract_env_example(combined)


async def _inspect_project_env(project: DeploymentProject, db: Session, github_token: str) -> dict:
    example = await _load_env_example(project, db, github_token)
    return build_inspect_payload(example, project.env_vars)


async def _run_project_deploy(
    project: DeploymentProject,
    db: Session,
    triggered_by: str,
    github_token: str = "",
    commit_hash: str | None = None,
    commit_message: str | None = None,
):
    inspect = await _inspect_project_env(project, db, github_token)
    if inspect["needs_input"]:
        project.status = ProjectStatus.IDLE.value
        db.commit()
        return {
            "status": "needs_env",
            "exit_code": 2,
            "logs": "Missing required environment values: " + ", ".join(inspect["missing"]),
            "inspect": inspect,
        }

    server = db.query(Server).filter(Server.id == project.server_id).first()
    credential = db.query(Credential).filter(Credential.id == server.credential_id).first() if server and server.credential_id else None

    project.status = ProjectStatus.BUILDING.value
    db.commit()

    deploy_script = build_deploy_script(project, github_token or None)
    exit_code, stdout, stderr = await SSHManager.run_command(server, credential, deploy_script)

    full_log = _redact_token(stdout + ("\nErrors:\n" + stderr if stderr else ""), github_token)
    full_log = _with_clone_hint(full_log, project.repo_url, github_token)
    status_result = "success" if exit_code == 0 else "failed"

    project.status = ProjectStatus.RUNNING.value if exit_code == 0 else ProjectStatus.FAILED.value
    project.last_deployed_at = datetime.utcnow()

    log_entry = DeploymentLog(
        project_id=project.id,
        status=status_result,
        logs=full_log,
        triggered_by=triggered_by,
        commit_hash=commit_hash,
        commit_message=commit_message,
    )
    db.add(log_entry)
    db.commit()

    return {
        "status": status_result,
        "exit_code": exit_code,
        "logs": full_log,
    }


@router.get("/", response_model=List[DeploymentResponse])
def get_deployments(db: Session = Depends(get_db)):
    return [_serialize_project(project) for project in db.query(DeploymentProject).all()]


@router.post("/", response_model=DeploymentResponse, status_code=status.HTTP_201_CREATED)
def create_deployment(
    project_in: DeploymentCreate,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    server = db.query(Server).filter(Server.id == project_in.server_id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Target server not found")

    webhook_token = secrets.token_hex(24)
    project = DeploymentProject(
        name=project_in.name,
        repo_url=project_in.repo_url,
        branch=project_in.branch or "main",
        build_type=project_in.build_type or "auto",
        dockerfile_path=project_in.dockerfile_path or "./Dockerfile",
        compose_path=project_in.compose_path or "./docker-compose.yml",
        container_name=project_in.container_name or project_in.name.lower().replace(" ", "-"),
        published_port=project_in.published_port,
        env_vars=project_in.env_vars,
        github_token_encrypted=current_user.github_token_encrypted if current_user else None,
        server_id=project_in.server_id,
        webhook_token=webhook_token,
        status=ProjectStatus.IDLE.value,
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return _serialize_project(project)


@router.post("/{project_id}/env/inspect", response_model=EnvInspectResponse)
async def inspect_project_env(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    project = db.query(DeploymentProject).filter(DeploymentProject.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    github_token = _resolve_github_token(project, current_user, db)
    return await _inspect_project_env(project, db, github_token)


@router.put("/{project_id}/env", response_model=EnvInspectResponse)
async def save_project_env(
    project_id: int,
    payload: EnvSaveRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    project = db.query(DeploymentProject).filter(DeploymentProject.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    merged = parse_env_text(project.env_vars)
    if payload.env_text:
        merged.update(parse_env_text(payload.env_text))
    if payload.values:
        for key, value in payload.values.items():
            cleaned = (value or "").strip()
            if cleaned:
                merged[key] = cleaned

    project.env_vars = render_env_file(merged)
    db.commit()
    db.refresh(project)
    github_token = _resolve_github_token(project, current_user, db)
    return await _inspect_project_env(project, db, github_token)


def _sse(payload: dict) -> str:
    return f"data: {json.dumps(payload)}\n\n"


def _parse_step_line(line: str) -> Optional[dict]:
    prefix = "[VYOOPS_STEP] "
    if not line.startswith(prefix):
        return None
    parts = line[len(prefix):].split("|", 2)
    if len(parts) < 3:
        return None
    return {"type": "step", "id": parts[0].strip(), "status": parts[1].strip(), "message": parts[2].strip()}


@router.post("/{project_id}/deploy")
async def trigger_deploy(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    project = db.query(DeploymentProject).filter(DeploymentProject.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    github_token = _resolve_github_token(project, current_user, db)
    result = await _run_project_deploy(project, db, triggered_by="manual", github_token=github_token)
    if result["status"] == "needs_env":
        return JSONResponse(status_code=409, content=result)
    return result


@router.post("/{project_id}/deploy/live")
async def trigger_deploy_live(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    project = db.query(DeploymentProject).filter(DeploymentProject.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    github_token = _resolve_github_token(project, current_user, db)

    async def events():
        logs: list[str] = []
        current_step = "inspect"
        yield _sse({"type": "step", "id": "inspect", "status": "running", "message": "Reading repository and environment"})
        inspect = await _inspect_project_env(project, db, github_token)
        if inspect["needs_input"]:
            project.status = ProjectStatus.IDLE.value
            db.commit()
            yield _sse({"type": "step", "id": "env", "status": "waiting", "message": "Required environment values are missing"})
            yield _sse({"type": "needs_env", "inspect": inspect})
            return
        yield _sse({"type": "step", "id": "inspect", "status": "success", "message": "Repository environment is ready"})
        yield _sse({"type": "step", "id": "env", "status": "success", "message": "Environment values are saved"})

        server = db.query(Server).filter(Server.id == project.server_id).first()
        credential = db.query(Credential).filter(Credential.id == server.credential_id).first() if server and server.credential_id else None
        if not server:
            yield _sse({"type": "step", "id": "connect", "status": "error", "message": "Target server was not found"})
            yield _sse({"type": "done", "status": "failed", "logs": "Target server was not found"})
            return

        project.status = ProjectStatus.BUILDING.value
        db.commit()
        yield _sse({"type": "step", "id": "connect", "status": "running", "message": f"Connecting to {server.name}"})

        try:
            deploy_script = build_deploy_script(project, github_token or None)
        except ValueError as exc:
            project.status = ProjectStatus.FAILED.value
            db.commit()
            yield _sse({"type": "step", "id": "configure", "status": "error", "message": str(exc)})
            yield _sse({"type": "done", "status": "failed", "logs": str(exc)})
            return

        exit_code = 1
        async for kind, payload in SSHManager.run_command_stream(server, credential, deploy_script):
            if kind == "line":
                line = _redact_token(str(payload), github_token)
                logs.append(line)
                step = _parse_step_line(line)
                if step:
                    current_step = step["id"] if step["id"] != "error" else current_step
                    if step["id"] == "error":
                        yield _sse({"type": "step", "id": current_step, "status": "error", "message": step["message"]})
                    else:
                        yield _sse(step)
                    continue
                yield _sse({"type": "log", "line": line, "step": current_step})
            elif kind == "exit":
                exit_code = int(payload or 1)

        full_log = _with_clone_hint("\n".join(logs), project.repo_url, github_token)
        status_result = "success" if exit_code == 0 else "failed"
        if status_result == "failed":
            reason = next((line for line in reversed(logs) if line.strip()), "Deploy failed")
            yield _sse({"type": "step", "id": current_step, "status": "error", "message": reason[:240]})

        project.status = ProjectStatus.RUNNING.value if exit_code == 0 else ProjectStatus.FAILED.value
        project.last_deployed_at = datetime.utcnow()
        db.add(
            DeploymentLog(
                project_id=project.id,
                status=status_result,
                logs=full_log,
                triggered_by="manual",
            )
        )
        db.commit()
        yield _sse({"type": "done", "status": status_result, "exit_code": exit_code, "logs": full_log})

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/{project_id}/logs", response_model=List[DeploymentLogResponse])
def get_deployment_logs(project_id: int, db: Session = Depends(get_db)):
    return db.query(DeploymentLog).filter(DeploymentLog.project_id == project_id).order_by(DeploymentLog.created_at.desc()).limit(20).all()


@router.post("/webhook/{webhook_token}")
async def github_gitlab_webhook(webhook_token: str, request: Request, db: Session = Depends(get_db)):
    """Receives automated push webhooks from GitHub, GitLab, or Gitea."""
    project = db.query(DeploymentProject).filter(DeploymentProject.webhook_token == webhook_token).first()
    if not project:
        raise HTTPException(status_code=404, detail="Invalid webhook token")

    body = await request.json()
    commit_hash = body.get("after") or body.get("head_commit", {}).get("id", "webhook")
    commit_msg = body.get("head_commit", {}).get("message", "Triggered via Webhook")

    github_token = _resolve_github_token(project, None, db)
    result = await _run_project_deploy(
        project,
        db,
        triggered_by="webhook",
        github_token=github_token,
        commit_hash=str(commit_hash)[:10],
        commit_message=str(commit_msg)[:200],
    )
    if result["status"] == "needs_env":
        raise HTTPException(status_code=409, detail=result["logs"])
    return {"status": "ok", "result": result["status"]}
