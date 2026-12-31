import re
import shlex


def _q(value: str | None) -> str:
    return shlex.quote(value or "")


def build_deploy_script(project) -> str:
    project_slug = re.sub(r"[^a-z0-9-]+", "-", project.name.lower()).strip("-") or "app"
    deploy_dir = f"/var/vyoops/apps/{project_slug}"
    published = project.published_port
    port_mapping = f"-p {int(published)}:{int(published)}" if published else ""
    container_name = project.container_name or project_slug
    build_type = (project.build_type or "auto").strip().lower()
    dockerfile_path = project.dockerfile_path or "./Dockerfile"
    compose_path = project.compose_path or "./docker-compose.yml"
    container_port = int(published) if published else 3000

    return f"""
set -e
echo "[VyoOps Runner] Initializing deployment for {_q(project.name)}..."
mkdir -p {_q(deploy_dir)}
cd {_q(deploy_dir)}

BRANCH={_q(project.branch or "main")}
if [ ! -d ".git" ]; then
    echo "[VyoOps Runner] Cloning repository..."
    git clone -b "$BRANCH" {_q(project.repo_url)} .
else
    echo "[VyoOps Runner] Pulling latest changes..."
    git fetch origin "$BRANCH"
    git reset --hard "origin/$BRANCH"
fi

echo "[VyoOps Runner] Commit: $(git log -1 --pretty=format:'%h - %s (%an)')"

BUILD_TYPE={_q(build_type)}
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
        exit 1
    fi
    echo "[VyoOps Runner] Detected build strategy: $BUILD_TYPE"
fi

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

if [ "$BUILD_TYPE" = "dockerfile" ]; then
    echo "[VyoOps Runner] Building Docker image {project_slug}:latest..."
    docker build -f {_q(dockerfile_path)} -t {project_slug}:latest .
    echo "[VyoOps Runner] Restarting container..."
    docker stop {_q(container_name)} 2>/dev/null || true
    docker rm {_q(container_name)} 2>/dev/null || true
    docker run -d --name {_q(container_name)} --restart always {port_mapping} {project_slug}:latest
elif [ "$BUILD_TYPE" = "docker-compose" ]; then
    echo "[VyoOps Runner] Deploying via docker-compose..."
    COMPOSE_FILE={_q(compose_path)}
    if [ ! -f "$COMPOSE_FILE" ]; then
        if [ -f docker-compose.yml ]; then COMPOSE_FILE=docker-compose.yml; fi
        if [ -f compose.yml ]; then COMPOSE_FILE=compose.yml; fi
    fi
    docker compose -f "$COMPOSE_FILE" pull || true
    docker compose -f "$COMPOSE_FILE" up -d --build --remove-orphans
else
    echo "[VyoOps Runner] Unsupported build type: $BUILD_TYPE"
    exit 1
fi

echo "[VyoOps Runner] Deployment finished successfully!"
"""
