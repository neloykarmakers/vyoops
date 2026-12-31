import secrets
from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.orm import Session
from datetime import datetime
from typing import List

from app.core.database import get_db
from app.models.models import DeploymentProject, DeploymentLog, Server, Credential, ProjectStatus
from app.schemas.schemas import DeploymentCreate, DeploymentResponse, DeploymentLogResponse
from app.services.ssh_service import SSHManager

router = APIRouter(prefix="/deployments", tags=["Deployments"])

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
        build_type=project_in.build_type or "dockerfile",
        dockerfile_path=project_in.dockerfile_path or "./Dockerfile",
        compose_path=project_in.compose_path or "./docker-compose.yml",
        container_name=project_in.container_name or project_in.name.lower().replace(" ", "-"),
        published_port=project_in.published_port,
        env_vars=project_in.env_vars,
        server_id=project_in.server_id,
        webhook_token=webhook_token,
        status=ProjectStatus.IDLE.value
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
    
    server = db.query(Server).filter(Server.id == project.server_id).first()
    credential = db.query(Credential).filter(Credential.id == server.credential_id).first() if server.credential_id else None

    project.status = ProjectStatus.BUILDING.value
    db.commit()

    # Construct remote CI/CD deployment bash script
    project_slug = project.name.lower().replace(" ", "-")
    deploy_dir = f"/var/vyoops/apps/{project_slug}"
    port_mapping = f"-p {project.published_port}:{project.published_port}" if project.published_port else ""

    deploy_script = f"""
    set -e
    echo "[VyoOps Runner] Initializing deployment for {project.name}..."
    mkdir -p {deploy_dir}
    cd {deploy_dir}

    if [ ! -d ".git" ]; then
        echo "[VyoOps Runner] Cloning repository {project.repo_url} on branch {project.branch}..."
        git clone -b {project.branch} {project.repo_url} .
    else
        echo "[VyoOps Runner] Pulling latest changes from branch {project.branch}..."
        git fetch origin {project.branch}
        git reset --hard origin/{project.branch}
    fi

    echo "[VyoOps Runner] Commit: $(git log -1 --pretty=format:'%h - %s (%an)')"

    if [ "{project.build_type}" = "dockerfile" ]; then
        echo "[VyoOps Runner] Building Docker image {project_slug}:latest..."
        docker build -f {project.dockerfile_path} -t {project_slug}:latest .
        
        echo "[VyoOps Runner] Restarting container..."
        docker stop {project.container_name} 2>/dev/null || true
        docker rm {project.container_name} 2>/dev/null || true
        docker run -d --name {project.container_name} --restart always {port_mapping} {project_slug}:latest
    elif [ "{project.build_type}" = "docker-compose" ]; then
        echo "[VyoOps Runner] Deploying via docker-compose..."
        docker compose -f {project.compose_path} pull || true
        docker compose -f {project.compose_path} up -d --build --remove-orphans
    fi

    echo "[VyoOps Runner] Deployment finished successfully! 🚀"
    """

    exit_code, stdout, stderr = await SSHManager.run_command(server, credential, deploy_script)
    
    full_log = stdout + ("\nErrors:\n" + stderr if stderr else "")
    status_result = "success" if exit_code == 0 else "failed"

    project.status = ProjectStatus.RUNNING.value if exit_code == 0 else ProjectStatus.FAILED.value
    project.last_deployed_at = datetime.utcnow()
    
    log_entry = DeploymentLog(
        project_id=project.id,
        status=status_result,
        logs=full_log,
        triggered_by="manual"
    )
    db.add(log_entry)
    db.commit()

    return {
        "status": status_result,
        "exit_code": exit_code,
        "logs": full_log
    }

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

    server = db.query(Server).filter(Server.id == project.server_id).first()
    credential = db.query(Credential).filter(Credential.id == server.credential_id).first() if server.credential_id else None

    project.status = ProjectStatus.BUILDING.value
    db.commit()

    # Trigger deployment in background
    project_slug = project.name.lower().replace(" ", "-")
    deploy_dir = f"/var/vyoops/apps/{project_slug}"
    port_mapping = f"-p {project.published_port}:{project.published_port}" if project.published_port else ""

    deploy_script = f"""
    set -e
    mkdir -p {deploy_dir} && cd {deploy_dir}
    if [ ! -d ".git" ]; then
        git clone -b {project.branch} {project.repo_url} .
    else
        git fetch origin {project.branch} && git reset --hard origin/{project.branch}
    fi
    docker build -f {project.dockerfile_path} -t {project_slug}:latest .
    docker stop {project.container_name} 2>/dev/null || true
    docker rm {project.container_name} 2>/dev/null || true
    docker run -d --name {project.container_name} --restart always {port_mapping} {project_slug}:latest
    """

    exit_code, stdout, stderr = await SSHManager.run_command(server, credential, deploy_script)
    full_log = stdout + ("\nErrors:\n" + stderr if stderr else "")
    status_result = "success" if exit_code == 0 else "failed"

    project.status = ProjectStatus.RUNNING.value if exit_code == 0 else ProjectStatus.FAILED.value
    project.last_deployed_at = datetime.utcnow()

    log_entry = DeploymentLog(
        project_id=project.id,
        status=status_result,
        logs=full_log,
        triggered_by="webhook",
        commit_hash=str(commit_hash)[:10],
        commit_message=str(commit_msg)[:200]
    )
    db.add(log_entry)
    db.commit()

    return {"status": "ok", "result": status_result}
