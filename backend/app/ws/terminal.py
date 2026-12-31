import json
import asyncio
import asyncssh
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models.models import Server, Credential
from app.services.ssh_service import SSHManager

ws_router = APIRouter()

class SSHProcessBridge(asyncssh.SSHClientSession):
    def __init__(self, websocket: WebSocket):
        self.websocket = websocket
        self._chan = None

    def connection_made(self, chan):
        self._chan = chan

    def data_received(self, data, datatype):
        # Asynchronously send terminal output chunk to WebSocket
        asyncio.create_task(self._send_to_ws(data))

    async def _send_to_ws(self, data: str):
        try:
            await self.websocket.send_text(data)
        except Exception:
            pass

    def connection_lost(self, exc):
        pass

@ws_router.websocket("/ws/terminal/{server_id}")
async def websocket_terminal_endpoint(websocket: WebSocket, server_id: int):
    await websocket.accept()
    
    # Obtain DB session
    from app.core.database import SessionLocal
    db: Session = SessionLocal()
    
    try:
        server = db.query(Server).filter(Server.id == server_id).first()
        if not server:
            await websocket.send_text("\r\n\x1b[31m[VyoOps] Error: Server not found in vault.\x1b[0m\r\n")
            await websocket.close()
            return
            
        credential = db.query(Credential).filter(Credential.id == server.credential_id).first() if server.credential_id else None
        
        await websocket.send_text(f"\r\n\x1b[36m[VyoOps] Establishing secure encrypted SSH session to {server.username}@{server.host}:{server.port}...\x1b[0m\r\n")
        
        options = SSHManager._get_ssh_client_options(server, credential)
        
        async with asyncssh.connect(**options, connect_timeout=10) as conn:
            # Create interactive PTY session
            stdin_writer, stdout_reader, stderr_reader = await conn.open_session(
                term_type="xterm-256color",
                term_size=(100, 30),
                encoding="utf-8"
            )

            await websocket.send_text("\x1b[32m[VyoOps] Connected! Terminal ready.\x1b[0m\r\n")

            async def read_from_ssh(reader):
                try:
                    while True:
                        chunk = await reader.read(4096)
                        if not chunk:
                            break
                        await websocket.send_text(chunk)
                except asyncio.CancelledError:
                    pass
                except Exception:
                    pass

            stdout_task = asyncio.create_task(read_from_ssh(stdout_reader))
            stderr_task = asyncio.create_task(read_from_ssh(stderr_reader))

            try:
                while True:
                    msg = await websocket.receive_text()
                    try:
                        # Check if message is a JSON control event (like resize)
                        if msg.startswith("{") and msg.endswith("}"):
                            data = json.loads(msg)
                            if data.get("type") == "resize":
                                cols = int(data.get("cols", 100))
                                rows = int(data.get("rows", 30))
                                try:
                                    stdin_writer.channel.change_terminal_size(cols, rows)
                                except Exception:
                                    pass
                                continue
                    except Exception:
                        pass
                    
                    # Normal terminal keystrokes
                    stdin_writer.write(msg)
            except WebSocketDisconnect:
                pass
            finally:
                stdout_task.cancel()
                stderr_task.cancel()
                try:
                    stdin_writer.close()
                except Exception:
                    pass

    except Exception as e:
        try:
            await websocket.send_text(f"\r\n\x1b[31m[VyoOps] SSH Connection error: {str(e)}\x1b[0m\r\n")
            await websocket.close()
        except Exception:
            pass
    finally:
        db.close()
