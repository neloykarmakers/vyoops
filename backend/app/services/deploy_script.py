import re
import shlex

from app.services.env_template import parse_env_text, render_env_file


def _q(value: str | None) -> str:
    return shlex.quote(value or "")


def _project_paths(project) -> tuple[str, str]:
    project_slug = re.sub(r"[^a-z0-9-]+", "-", project.name.lower()).strip("-") or "app"
    deploy_dir = f"/var/vyoops/apps/{project_slug}"
    return project_slug, deploy_dir


def _step(step_id: str, status: str, message: str) -> str:
    safe_message = (message or "").replace("|", "/").replace("\n", " ")
    return f'echo "[VYOOPS_STEP] {step_id}|{status}|{safe_message}"\n'


def _git_auth_setup(github_token: str | None) -> str:
    lines = ["export GIT_TERMINAL_PROMPT=0"]
    if github_token:
        header = "AUTHORIZATION: bearer " + github_token
        lines.extend(
            [
                "export GIT_CONFIG_COUNT=1",
                "export GIT_CONFIG_KEY_0=http.https://github.com/.extraheader",
                f"export GIT_CONFIG_VALUE_0={_q(header)}",
            ]
        )
    return "\n".join(lines) + "\n"


def build_repo_sync_script(project, github_token: str | None = None) -> str:
    _, deploy_dir = _project_paths(project)
    return f"""
set -e
{_git_auth_setup(github_token)}mkdir -p {_q(deploy_dir)}
cd {_q(deploy_dir)}

BRANCH={_q(project.branch or "main")}
{_step("clone", "running", "Syncing repository from GitHub")}if [ ! -d ".git" ]; then
    echo "[VyoOps Runner] Cloning repository..."
    git clone -b "$BRANCH" {_q(project.repo_url)} .
else
    echo "[VyoOps Runner] Pulling latest changes..."
    git fetch origin "$BRANCH"
    git reset --hard "origin/$BRANCH"
fi
unset GIT_CONFIG_COUNT GIT_CONFIG_KEY_0 GIT_CONFIG_VALUE_0
{_step("clone", "success", "Repository is ready")}"""


def build_env_inspect_script(project, github_token: str | None = None) -> str:
    return (
        build_repo_sync_script(project, github_token)
        + """
if [ -f .env.example ]; then
    echo "__VYOOPS_ENV_EXAMPLE_START__"
    cat .env.example
    echo "__VYOOPS_ENV_EXAMPLE_END__"
else
    echo "__VYOOPS_ENV_EXAMPLE_MISSING__"
fi
"""
    )


def extract_env_example(output: str) -> str:
    start = "__VYOOPS_ENV_EXAMPLE_START__"
    end = "__VYOOPS_ENV_EXAMPLE_END__"
    if start not in output or end not in output:
        return ""
    return output.split(start, 1)[1].split(end, 1)[0].strip()


def build_deploy_script(project, github_token: str | None = None) -> str:
    project_slug, deploy_dir = _project_paths(project)
    published = project.published_port
    container_name = project.container_name or project_slug
    build_type = (project.build_type or "auto").strip().lower()
    dockerfile_path = project.dockerfile_path or "./Dockerfile"
    compose_path = project.compose_path or "./docker-compose.yml"
    env_values = parse_env_text(project.env_vars)
    try:
        container_port = int(env_values.get("PORT") or 3000)
    except ValueError:
        container_port = 3000
    host_port = int(published) if published else container_port
    port_mapping = f"-p {host_port}:{container_port}"
    env_file_body = render_env_file(env_values)
    data_dir = f"{deploy_dir}-data"
    env_write = ""
    if env_file_body.strip():
        if "\nVYOOPS_ENV_EOF" in f"\n{env_file_body}":
            raise ValueError("Environment values contain a reserved marker")
        env_write = (
            _step("configure", "running", "Writing environment file")
            + 'echo "[VyoOps Runner] Writing environment file..."\n'
            "cat > .env <<'VYOOPS_ENV_EOF'\n"
            f"{env_file_body}"
            "VYOOPS_ENV_EOF\n"
            "chmod 600 .env\n"
            + _step("configure", "success", "Environment file saved")
        )
    else:
        env_write = _step("configure", "success", "No extra environment file needed")

    return f"""
set -e
trap 'echo "[VYOOPS_STEP] error|error|Command failed on the server"' ERR
echo "[VyoOps Runner] Initializing deployment for {_q(project.name)}..."
{_step("connect", "success", "Connected to the target server")}{build_repo_sync_script(project, github_token)}
echo "[VyoOps Runner] Commit: $(git log -1 --pretty=format:'%h - %s (%an)')"

{env_write}
{_step("detect", "running", "Detecting build strategy")}BUILD_TYPE={_q(build_type)}
if [ "$BUILD_TYPE" = "auto" ]; then
    if [ -f {_q(compose_path)} ] || [ -f docker-compose.yml ] || [ -f compose.yml ]; then
        BUILD_TYPE="docker-compose"
    elif [ -f {_q(dockerfile_path)} ] || [ -f Dockerfile ]; then
        BUILD_TYPE="dockerfile"
    elif [ -f package.json ]; then
        BUILD_TYPE="nodejs"
    elif [ -f requirements.txt ] || [ -f pyproject.toml ]; then
        BUILD_TYPE="python"
    else
        echo "[VyoOps Runner] Could not detect Dockerfile, Compose, Node, or Python project files."
        echo "[VYOOPS_STEP] detect|error|Could not detect a Dockerfile, Compose, Node, or Python project"
        exit 1
    fi
    echo "[VyoOps Runner] Detected build strategy: $BUILD_TYPE"
fi
{_step("detect", "success", "Build strategy selected")}
if [ "$BUILD_TYPE" = "nodejs" ] && [ ! -f Dockerfile ]; then
    echo "[VyoOps Runner] Generating Dockerfile for Node.js..."
    cat > Dockerfile <<'EOF'
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY . .
RUN npm run build --if-present
ENV HOSTNAME=0.0.0.0
ENV PORT={container_port}
EXPOSE {container_port}
CMD ["npm", "start"]
EOF
    BUILD_TYPE="dockerfile"
fi

if [ "$BUILD_TYPE" = "python" ] && [ ! -f Dockerfile ]; then
    echo "[VyoOps Runner] Generating Dockerfile for Python..."
    cat > Dockerfile <<'EOF'
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt* pyproject.toml* ./
RUN if [ -f requirements.txt ]; then pip install --no-cache-dir -r requirements.txt; fi
COPY . .
ENV PORT={container_port}
EXPOSE {container_port}
CMD ["python", "-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "{container_port}"]
EOF
    BUILD_TYPE="dockerfile"
fi

{_step("build", "running", "Building application image")}if [ "$BUILD_TYPE" = "dockerfile" ]; then
    echo "[VyoOps Runner] Building Docker image {project_slug}:latest..."
    docker build -f {_q(dockerfile_path)} -t {project_slug}:latest .
    {_step("build", "success", "Image build finished")}{_step("start", "running", "Starting container")}    echo "[VyoOps Runner] Restarting container..."
    docker stop {_q(container_name)} 2>/dev/null || true
    docker rm {_q(container_name)} 2>/dev/null || true
    mkdir -p {_q(data_dir)}
    ENV_FILE_ARGS=""
    if [ -f .env ]; then
        ENV_FILE_ARGS="--env-file .env"
    fi
    docker run -d --name {_q(container_name)} --restart always {port_mapping} -v {_q(data_dir)}:/data $ENV_FILE_ARGS {project_slug}:latest
elif [ "$BUILD_TYPE" = "docker-compose" ]; then
    echo "[VyoOps Runner] Deploying via docker-compose..."
    COMPOSE_FILE={_q(compose_path)}
    if [ ! -f "$COMPOSE_FILE" ]; then
        if [ -f docker-compose.yml ]; then COMPOSE_FILE=docker-compose.yml; fi
        if [ -f compose.yml ]; then COMPOSE_FILE=compose.yml; fi
    fi
    docker compose -f "$COMPOSE_FILE" pull || true
    docker compose -f "$COMPOSE_FILE" up -d --build --remove-orphans
    {_step("build", "success", "Compose build finished")}{_step("start", "running", "Starting compose services")}else
    echo "[VyoOps Runner] Unsupported build type: $BUILD_TYPE"
    echo "[VYOOPS_STEP] detect|error|Unsupported build type"
    exit 1
fi
{_step("start", "success", "Application process started")}
{_step("verify", "running", "Checking that the app is responding")}
HEALTH_OK=0
for i in 1 2 3 4 5 6 7 8; do
    if command -v curl >/dev/null 2>&1 && curl -fsS --max-time 3 "http://127.0.0.1:{host_port}/" >/dev/null 2>&1; then
        HEALTH_OK=1
        break
    fi
    if docker ps --format '{{{{.Names}}}}' | grep -qx {_q(container_name)}; then
        HEALTH_OK=1
    fi
    if docker ps --format '{{{{.Ports}}}}' | grep -q ":{host_port}->"; then
        HEALTH_OK=1
    fi
    sleep 2
done
if [ "$HEALTH_OK" != "1" ]; then
    echo "[VYOOPS_STEP] verify|error|Container did not stay running after start"
    docker ps -a --filter name={_q(container_name)} || true
    docker logs --tail 40 {_q(container_name)} || true
    exit 1
fi
{_step("verify", "success", "Application is running")}
echo "[VyoOps Runner] Deployment finished successfully!"
"""
