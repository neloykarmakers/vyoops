from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from datetime import datetime, timedelta
from typing import List

from app.core.database import get_db
from app.models.models import Credential, Server
from app.schemas.schemas import CredentialCreate, CredentialResponse
from app.core.security import encrypt_secret

router = APIRouter(prefix="/vault", tags=["Vault"])

@router.get("/credentials", response_model=List[CredentialResponse])
def get_credentials(db: Session = Depends(get_db)):
    # Auto-remove credentials revoked more than 30 days ago
    cutoff = datetime.utcnow() - timedelta(days=30)
    expired = db.query(Credential).filter(Credential.revoked_at != None, Credential.revoked_at <= cutoff).all()
    if expired:
        for cred in expired:
            db.delete(cred)
        db.commit()

    return db.query(Credential).filter(Credential.revoked_at == None).all()

@router.post("/credentials", response_model=CredentialResponse, status_code=status.HTTP_201_CREATED)
def create_credential(cred_in: CredentialCreate, db: Session = Depends(get_db)):
    encrypted_secret = encrypt_secret(cred_in.secret)
    encrypted_passphrase = encrypt_secret(cred_in.passphrase) if cred_in.passphrase else None

    credential = Credential(
        name=cred_in.name,
        type=cred_in.type,
        encrypted_secret=encrypted_secret,
        passphrase_encrypted=encrypted_passphrase
    )
    db.add(credential)
    db.commit()
    db.refresh(credential)
    return credential

@router.post("/credentials/{cred_id}/revoke")
def revoke_credential(cred_id: int, db: Session = Depends(get_db)):
    cred = db.query(Credential).filter(Credential.id == cred_id).first()
    if not cred:
        raise HTTPException(status_code=404, detail="Credential not found")
    cred.revoked_at = datetime.utcnow()
    # Detach from any servers using this credential
    db.query(Server).filter(Server.credential_id == cred_id).update({"credential_id": None})
    db.commit()
    return {"success": True, "message": "Credential revoked. It will be permanently deleted after 30 days."}

@router.delete("/credentials/{cred_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_credential(cred_id: int, db: Session = Depends(get_db)):
    cred = db.query(Credential).filter(Credential.id == cred_id).first()
    if not cred:
        raise HTTPException(status_code=404, detail="Credential not found")
    db.delete(cred)
    db.commit()
    return None
