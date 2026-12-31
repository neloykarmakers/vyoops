import secrets
from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.orm import Session
from datetime import datetime
from typing import List

from app.core.database import get_db
from app.models.models import DeploymentProject, DeploymentLog, Server, Credential, ProjectStatus
from app.schemas.schemas import DeploymentCreate, DeploymentResponse, DeploymentLogResponse
from app.services.ssh_service import SSHManager
from app.services.deploy_script import build_deploy_script

router = APIRouter(prefix="/deployments", tags=["Deployments"])


async def _run_project_deploy(project: DeploymentProject, db: Session, triggered_by: str, commit_hash: str | None = None, commit_message: str | None = None):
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
    return db.query(DeploymentProject).all()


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
    return project


@router.post("/{project_id}/deploy")
async def trigger_deploy(project_id: int, db: Session = Depends(get_db)):
    project = db.query(DeploymentProject).filter(DeploymentProject.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return await _run_project_deploy(project, db, triggered_by="manual")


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
    return {"status": "ok", "result": result["status"]}
