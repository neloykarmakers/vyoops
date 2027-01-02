from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from datetime import datetime
from typing import List

from app.core.database import get_db
from app.models.models import Server, Credential, ServerStatus
from app.schemas.schemas import ServerCreate, ServerUpdate, ServerResponse, SystemStats, ServerMonitorResponse
from app.services.ssh_service import SSHManager
from app.services.monitor_service import collect_server_monitor
from app.core.security import encrypt_secret

router = APIRouter(prefix="/servers", tags=["Servers"])

@router.get("/", response_model=List[ServerResponse])
def get_servers(db: Session = Depends(get_db)):
    return db.query(Server).all()

@router.post("/", response_model=ServerResponse, status_code=status.HTTP_201_CREATED)
def create_server(server_in: ServerCreate, db: Session = Depends(get_db)):
    credential_id = server_in.credential_id
    
    # If raw credentials are provided in payload, create and encrypt them automatically
    if not credential_id:
        if server_in.auth_type == "password" and server_in.password:
            cred = Credential(
                name=f"{server_in.name} Password",
                type="password",
                encrypted_secret=encrypt_secret(server_in.password)
            )
            db.add(cred)
            db.commit()
            db.refresh(cred)
            credential_id = cred.id
        elif server_in.auth_type == "key" and server_in.private_key:
            cred = Credential(
                name=f"{server_in.name} SSH Key",
                type="ssh_key",
                encrypted_secret=encrypt_secret(server_in.private_key)
            )
            db.add(cred)
            db.commit()
            db.refresh(cred)
            credential_id = cred.id

    server = Server(
        name=server_in.name,
        host=server_in.host,
        port=server_in.port,
        username=server_in.username,
        auth_type=server_in.auth_type,
        credential_id=credential_id,
        group=server_in.group or "Default",
        status=ServerStatus.UNKNOWN.value
    )
    db.add(server)
    db.commit()
    db.refresh(server)
    return server

@router.get("/{server_id}", response_model=ServerResponse)
def get_server(server_id: int, db: Session = Depends(get_db)):
    server = db.query(Server).filter(Server.id == server_id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")
    return server

@router.put("/{server_id}", response_model=ServerResponse)
def update_server(server_id: int, server_in: ServerUpdate, db: Session = Depends(get_db)):
    server = db.query(Server).filter(Server.id == server_id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")
    
    update_data = server_in.model_dump(exclude_unset=True) if hasattr(server_in, "model_dump") else server_in.dict(exclude_unset=True)
    password = update_data.pop("password", None)
    private_key = update_data.pop("private_key", None)

    if password:
        cred = Credential(
            name=f"{update_data.get('name', server.name)} Password",
            type="password",
            encrypted_secret=encrypt_secret(password)
        )
        db.add(cred)
        db.commit()
        db.refresh(cred)
        server.credential_id = cred.id
    elif private_key:
        cred = Credential(
            name=f"{update_data.get('name', server.name)} SSH Key",
            type="ssh_key",
            encrypted_secret=encrypt_secret(private_key)
        )
        db.add(cred)
        db.commit()
        db.refresh(cred)
        server.credential_id = cred.id

    for field, value in update_data.items():
        setattr(server, field, value)
    
    db.commit()
    db.refresh(server)
    return server

@router.delete("/{server_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_server(server_id: int, db: Session = Depends(get_db)):
    server = db.query(Server).filter(Server.id == server_id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")
    db.delete(server)
    db.commit()
    return None

@router.post("/{server_id}/test")
async def test_server_connection(server_id: int, db: Session = Depends(get_db)):
    server = db.query(Server).filter(Server.id == server_id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")
    
    credential = db.query(Credential).filter(Credential.id == server.credential_id).first() if server.credential_id else None
    success, info = await SSHManager.test_connection(server, credential)
    
    server.status = ServerStatus.ONLINE.value if success else ServerStatus.OFFLINE.value
    server.last_checked_at = datetime.utcnow()
    if success:
        server.os_info = info
    db.commit()
    
    return {"success": success, "message": info, "status": server.status}

@router.get("/{server_id}/stats", response_model=SystemStats)
async def get_server_stats(server_id: int, db: Session = Depends(get_db)):
    server = db.query(Server).filter(Server.id == server_id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")
    
    credential = db.query(Credential).filter(Credential.id == server.credential_id).first() if server.credential_id else None
    try:
        stats = await SSHManager.get_system_stats(server, credential)
        server.status = ServerStatus.ONLINE.value
        server.last_checked_at = datetime.utcnow()
        db.commit()
        return stats
    except Exception as e:
        server.status = ServerStatus.OFFLINE.value
        db.commit()
        raise HTTPException(status_code=500, detail=f"Failed to fetch stats: {str(e)}")

@router.get("/{server_id}/monitor", response_model=ServerMonitorResponse)
async def get_server_monitor(server_id: int, db: Session = Depends(get_db)):
    server = db.query(Server).filter(Server.id == server_id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    credential = db.query(Credential).filter(Credential.id == server.credential_id).first() if server.credential_id else None
    try:
        payload = await collect_server_monitor(server, credential)
        server.status = ServerStatus.ONLINE.value
        server.last_checked_at = datetime.utcnow()
        db.commit()
        return payload
    except Exception as e:
        server.status = ServerStatus.OFFLINE.value
        db.commit()
        message = str(e)
        if "Decryption failed" in message:
            message = "Saved SSH credentials could not be decrypted. Check VAULT_MASTER_KEY and the stored server credential."
        raise HTTPException(status_code=500, detail=f"Failed to fetch live monitoring: {message}")
