# VyoOps production setup on the existing AWS Ubuntu host

This guide deploys VyoOps beside the current Jontroshop site. Port 80, existing Docker containers, and the current nginx/site config stay unchanged.

## Port plan

| Service | Bind | Public access |
|---|---|---|
| Jontroshop / existing site | `0.0.0.0:80` | unchanged |
| VyoOps API | `127.0.0.1:8100` | through nginx `:8088` or SSH tunnel |
| VyoOps UI | `127.0.0.1:3100` | through nginx `:8088` |
| Optional VyoOps nginx | `0.0.0.0:8088` | open 8088 in the AWS security group |

Do not start VyoOps on port 80 or 443.

## Root cause of the failed start

The backend process did start:

```text
INFO: Application startup complete.
ERROR: [Errno -2] Name or service not known
```

The crash happened while binding the socket. `--host 127.0.0.0.1` is not a valid IPv4 address. The correct localhost address is `127.0.0.1`.

Two earlier import failures came from the working directory:

- From `~/vyoops`: `uvicorn backend.main:app` failed with `No module named 'app'`
- From `~/vyoops/backend`: `uvicorn backend.main:app` failed with `No module named 'backend'`

Start the API with:

```bash
cd ~/vyoops/backend
source ../.venv/bin/activate
python run_server.py
```

To start the backend and frontend together in one terminal:

```bash
cd ~/vyoops
python3 run.py --prod
```

## Root cause of `unable to open database file`

SQLite raises this when `DATABASE_URL` points at a file whose parent directory does not exist or is not writable. The production example uses:

```text
DATABASE_URL=sqlite:////opt/vyoops/data/vyoops.db
```

A checkout in `~/vyoops` does not create `/opt/vyoops/data`. For that home-directory install, set:

```text
DATABASE_URL=sqlite:////home/ubuntu/vyoops/backend/vyoops.db
```

Or create the dedicated directory first:

```bash
sudo mkdir -p /opt/vyoops/data
sudo chown ubuntu:ubuntu /opt/vyoops/data
```

These commands only inspect the current database path:

```bash
grep '^DATABASE_URL=' ~/vyoops/backend/.env
ls -ld /opt/vyoops/data ~/vyoops/backend/vyoops.db
```

## Safe inspection commands

These commands only read state:

```bash
ss -ltnp
pgrep -a uvicorn
sudo ss -ltnp | grep -E ':80|:3100|:8000|:8088|:8100'
curl -I http://127.0.0.1
```

`pgrep` previously showed an older process:

```text
/usr/local/bin/python3.11 /usr/local/bin/uvicorn main:app --host 0.0.0.0 --port 8000
```

`ss` did not show port 8000, and `curl 127.0.0.1:8000` failed. Inspect that PID before stopping it. Do not stop nginx, Docker, or anything listening on port 80.

## Install on the server

Copy or pull the updated repository to `/opt/vyoops` or keep `~/vyoops`. The systemd units below assume `/opt/vyoops`. Adjust paths if the checkout stays in the home directory.

```bash
sudo mkdir -p /opt/vyoops /opt/vyoops/data
sudo rsync -a --exclude .venv --exclude node_modules --exclude .next ~/vyoops/ /opt/vyoops/
sudo chown -R ubuntu:ubuntu /opt/vyoops

sudo apt-get update
sudo apt-get install -y python3.12-venv python3-pip nginx

cd /opt/vyoops/backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
nano .env
```

Set strong `SECRET_KEY` and `VAULT_MASTER_KEY`. Keep:

```text
BACKEND_HOST=127.0.0.1
BACKEND_PORT=8100
DATABASE_URL=sqlite:////opt/vyoops/data/vyoops.db
# If the checkout stays in ~/vyoops, use:
# DATABASE_URL=sqlite:////home/ubuntu/vyoops/backend/vyoops.db
FRONTEND_URL=http://YOUR_EC2_PUBLIC_IP:8088
BACKEND_PUBLIC_URL=http://YOUR_EC2_PUBLIC_IP:8088
CORS_ORIGINS=http://YOUR_EC2_PUBLIC_IP:8088,http://YOUR_EC2_PUBLIC_IP:3100
```

Build the frontend with the public API URL that browsers will call:

```bash
cd /opt/vyoops/frontend
cp .env.example .env.production
nano .env.production
```

For the nginx path:

```text
NEXT_PUBLIC_API_URL=http://YOUR_EC2_PUBLIC_IP:8088
NEXT_PUBLIC_WS_URL=ws://YOUR_EC2_PUBLIC_IP:8088
```

Then:

```bash
npm install
npm run build
```

After the build, start both processes from the repo root:

```bash
cd ~/vyoops
python3 run.py --prod
```

Install process units:

```bash
sudo cp /opt/vyoops/deploy/vyoops-backend.service /etc/systemd/system/
sudo cp /opt/vyoops/deploy/vyoops-frontend.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now vyoops-backend vyoops-frontend
sudo systemctl status vyoops-backend vyoops-frontend --no-pager
curl -s http://127.0.0.1:8100/health
```

Enable the optional VyoOps nginx site on 8088 only:

```bash
sudo cp /opt/vyoops/deploy/nginx-vyoops.conf /etc/nginx/sites-available/vyoops
sudo ln -sfn /etc/nginx/sites-available/vyoops /etc/nginx/sites-enabled/vyoops
sudo nginx -t
sudo systemctl reload nginx
```

`nginx -t` must succeed before reload. Reload does not change the existing port 80 site unless that site file is edited.

Open TCP 8088 in the EC2 security group. Leave 80 as it is.

## GitHub login and one-click deploy

1. Create a GitHub OAuth App.
2. Homepage: `http://YOUR_EC2_PUBLIC_IP:8088`
3. Callback: `http://YOUR_EC2_PUBLIC_IP:8088/api/v1/auth/github/callback`
4. Put the client ID/secret and matching `GITHUB_REDIRECT_URI` in `backend/.env`.
5. Restart `vyoops-backend`.
6. Sign in with GitHub, add the target server, then create a OneDeploy project. The repository list appears after GitHub login. Build strategy `Auto-detect` looks for Compose, Dockerfile, Node, or Python files on the target server.

The web terminal remains available from the Servers page for advanced SSH work.

## Rollback

```bash
sudo systemctl disable --now vyoops-frontend vyoops-backend
sudo rm -f /etc/nginx/sites-enabled/vyoops
sudo nginx -t && sudo systemctl reload nginx
```

This stops VyoOps only. Port 80 stays with the existing site.
