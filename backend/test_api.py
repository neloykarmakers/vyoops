import os
import sys

# Ensure backend root is in python path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from fastapi.testclient import TestClient
from main import app

client = TestClient(app)

def test_root():
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["platform"] == "VyoOps"
    assert data["status"] == "operational"
    print("✓ GET / passed:", data)

def test_servers_api():
    # 1. Create a server
    payload = {
        "name": "Production VPS Demo",
        "host": "192.168.1.50",
        "port": 22,
        "username": "root",
        "auth_type": "password",
        "password": "demo-strong-password",
        "group": "Production"
    }
    create_res = client.post("/api/v1/servers/", json=payload)
    assert create_res.status_code == 201, create_res.text
    server = create_res.json()
    assert server["name"] == "Production VPS Demo"
    assert server["credential_id"] is not None
    print("✓ POST /api/v1/servers/ passed:", server)

    # 2. List servers
    list_res = client.get("/api/v1/servers/")
    assert list_res.status_code == 200
    servers = list_res.json()
    assert len(servers) >= 1
    print(f"✓ GET /api/v1/servers/ passed: {len(servers)} server(s) found")

    # 3. Create Deployment project
    deploy_payload = {
        "name": "Web Storefront App",
        "repo_url": "https://github.com/vyoops/demo-app.git",
        "branch": "main",
        "build_type": "dockerfile",
        "published_port": 3000,
        "server_id": server["id"]
    }
    deploy_res = client.post("/api/v1/deployments/", json=deploy_payload)
    assert deploy_res.status_code == 201, deploy_res.text
    dep = deploy_res.json()
    assert dep["webhook_token"] is not None
    print("✓ POST /api/v1/deployments/ passed (Webhook Token generated):", dep["webhook_token"])

if __name__ == "__main__":
    test_root()
    test_servers_api()
    print("\n🎉 ALL BACKEND API TESTS PASSED SUCCESSFULLY!")
