import secrets
from fastapi import APIRouter, Depends, HTTPException, status, Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
from datetime import datetime
from typing import List

from app.core.database import get_db
from app.models.models import DeploymentProject, DeploymentLog, Server, Credential, ProjectStatus
from app.schemas.schemas import (
    DeploymentCreate,
    DeploymentResponse,
    DeploymentLogResponse,
    EnvInspectResponse,
    EnvSaveRequest,
)
from app.services.ssh_service import SSHManager
from app.services.deploy_script import build_deploy_script, build_env_inspect_script, extract_env_example
from app.services.env_inspect import build_inspect_payload, fetch_github_env_example
from app.services.env_template import parse_env_text, render_env_file

router = APIRouter(prefix="/deployments", tags=["Deployments"])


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


async def _load_env_example(project: DeploymentProject, db: Session) -> str:
    example = await fetch_github_env_example(project.repo_url, project.branch or "main")
    if example.strip():
        return example

    server = db.query(Server).filter(Server.id == project.server_id).first()
    credential = db.query(Credential).filter(Credential.id == server.credential_id).first() if server and server.credential_id else None
    if not server:
        return ""
    exit_code, stdout, _stderr = await SSHManager.run_command(server, credential, build_env_inspect_script(project))
    if exit_code != 0:
        return ""
    return extract_env_example(stdout or "")


async def _inspect_project_env(project: DeploymentProject, db: Session) -> dict:
    example = await _load_env_example(project, db)
    return build_inspect_payload(example, project.env_vars)


async def _run_project_deploy(project: DeploymentProject, db: Session, triggered_by: str, commit_hash: str | None = None, commit_message: str | None = None):
    inspect = await _inspect_project_env(project, db)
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

    deploy_script = build_deploy_script(project)
    exit_code, stdout, stderr = await SSHManager.run_command(server, credential, deploy_script)

    full_log = stdout + ("\nErrors:\n" + stderr if stderr else "")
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
def create_deployment(project_in: DeploymentCreate, db: Session = Depends(get_db)):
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
        server_id=project_in.server_id,
        webhook_token=webhook_token,
        status=ProjectStatus.IDLE.value,
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return _serialize_project(project)


@router.post("/{project_id}/env/inspect", response_model=EnvInspectResponse)
async def inspect_project_env(project_id: int, db: Session = Depends(get_db)):
    project = db.query(DeploymentProject).filter(DeploymentProject.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return await _inspect_project_env(project, db)


@router.put("/{project_id}/env", response_model=EnvInspectResponse)
async def save_project_env(project_id: int, payload: EnvSaveRequest, db: Session = Depends(get_db)):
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
    return await _inspect_project_env(project, db)


@router.post("/{project_id}/deploy")
async def trigger_deploy(project_id: int, db: Session = Depends(get_db)):
    project = db.query(DeploymentProject).filter(DeploymentProject.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    result = await _run_project_deploy(project, db, triggered_by="manual")
    if result["status"] == "needs_env":
        return JSONResponse(status_code=409, content=result)
    return result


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

    result = await _run_project_deploy(
        project,
        db,
        triggered_by="webhook",
        commit_hash=str(commit_hash)[:10],
        commit_message=str(commit_msg)[:200],
    )
    if result["status"] == "needs_env":
        raise HTTPException(status_code=409, detail=result["logs"])
    return {"status": "ok", "result": result["status"]}
