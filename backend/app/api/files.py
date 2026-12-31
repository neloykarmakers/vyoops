from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from typing import List

from app.core.database import get_db
from app.models.models import Server, Credential
from app.schemas.schemas import FileItem, FileWriteRequest
from app.services.ssh_service import SSHManager

router = APIRouter(prefix="/files", tags=["SFTP Files"])

@router.get("/{server_id}/list", response_model=List[FileItem])
async def list_files(
    server_id: int,
    path: str = Query("/", description="Remote directory path"),
    db: Session = Depends(get_db)
):
    server = db.query(Server).filter(Server.id == server_id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")
    
    credential = db.query(Credential).filter(Credential.id == server.credential_id).first() if server.credential_id else None
    try:
        items = await SSHManager.list_sftp_files(server, credential, path)
        return items
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SFTP List failed: {str(e)}")

@router.get("/{server_id}/read")
async def read_file(
    server_id: int,
    path: str = Query(..., description="Remote file path"),
    db: Session = Depends(get_db)
):
    server = db.query(Server).filter(Server.id == server_id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")
    
    credential = db.query(Credential).filter(Credential.id == server.credential_id).first() if server.credential_id else None
    try:
        content = await SSHManager.read_sftp_file(server, credential, path)
        return {"path": path, "content": content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SFTP Read failed: {str(e)}")

@router.post("/{server_id}/write")
async def write_file(
    server_id: int,
    payload: FileWriteRequest,
    db: Session = Depends(get_db)
):
    server = db.query(Server).filter(Server.id == server_id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")
    
    credential = db.query(Credential).filter(Credential.id == server.credential_id).first() if server.credential_id else None
    try:
        success = await SSHManager.write_sftp_file(server, credential, payload.path, payload.content)
        return {"success": success, "path": payload.path}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SFTP Write failed: {str(e)}")

@router.delete("/{server_id}/delete")
async def delete_file(
    server_id: int,
    path: str = Query(..., description="Remote file/directory path"),
    is_dir: bool = Query(False, description="Is directory"),
    db: Session = Depends(get_db)
):
    server = db.query(Server).filter(Server.id == server_id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")
    
    credential = db.query(Credential).filter(Credential.id == server.credential_id).first() if server.credential_id else None
    try:
        await SSHManager.delete_sftp_file(server, credential, path, is_dir)
        return {"success": True, "path": path}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SFTP Delete failed: {str(e)}")
