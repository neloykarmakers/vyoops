import asyncssh
import asyncio
from typing import Optional, List, Tuple
from app.models.models import Server, Credential
from app.core.security import decrypt_secret
from app.schemas.schemas import SystemStats, FileItem, StorageItem

class SSHManager:
    @staticmethod
    def _get_ssh_client_options(server: Server, credential: Optional[Credential]) -> dict:
        """Constructs asyncssh client connection kwargs."""
        options = {
            "host": server.host,
            "port": server.port,
            "username": server.username,
            "known_hosts": None,  # Accept server keys dynamically
        }

        if credential:
            raw_secret = decrypt_secret(credential.encrypted_secret)
            if credential.type == "password":
                options["password"] = raw_secret
            elif credential.type == "ssh_key":
                passphrase = decrypt_secret(credential.passphrase_encrypted) if credential.passphrase_encrypted else None
                clean_key = raw_secret.replace("\r\n", "\n").strip() + "\n"
                key = asyncssh.import_private_key(clean_key, passphrase=passphrase)
                options["client_keys"] = [key]
        
        return options

    @classmethod
    async def test_connection(cls, server: Server, credential: Optional[Credential]) -> Tuple[bool, str]:
        """Tests SSH connectivity and retrieves kernel/OS info."""
        try:
            options = cls._get_ssh_client_options(server, credential)
            async with asyncssh.connect(**options, connect_timeout=8) as conn:
                result = await conn.run("uname -srm", check=False)
                output = result.stdout.strip() if result.stdout else "Connected successfully"
                return True, output
        except Exception as e:
            return False, str(e)

    @classmethod
    async def run_command(cls, server: Server, credential: Optional[Credential], command: str) -> Tuple[int, str, str]:
        """Runs a command remotely on the server."""
        try:
            options = cls._get_ssh_client_options(server, credential)
            async with asyncssh.connect(**options, connect_timeout=10) as conn:
                result = await conn.run(command)
                return result.exit_status, result.stdout, result.stderr
        except Exception as e:
            return 1, "", str(e)

    @classmethod
    async def run_command_stream(cls, server: Server, credential: Optional[Credential], command: str):
        """Yields live SSH output as (kind, payload) tuples, then ('exit', code)."""
        options = cls._get_ssh_client_options(server, credential)
        try:
            async with asyncssh.connect(**options, connect_timeout=10) as conn:
                process = await conn.create_process(command, stderr=asyncssh.STDOUT)
                while True:
                    line = await process.stdout.readline()
                    if not line:
                        break
                    if isinstance(line, bytes):
                        line = line.decode("utf-8", errors="replace")
                    yield "line", line.rstrip("\n")
                await process.wait()
                yield "exit", process.exit_status if process.exit_status is not None else 1
        except Exception as e:
            yield "line", str(e)
            yield "exit", 1

    @classmethod
    async def get_system_stats(cls, server: Server, credential: Optional[Credential]) -> SystemStats:
        """Collects live CPU, Memory, Disk, and Uptime stats via SSH."""
        options = cls._get_ssh_client_options(server, credential)
        # Shell command to gather all metrics in one trip
        cmd = r"""
        export LC_ALL=C
        # CPU
        top -bn1 | grep 'Cpu(s)' | awk '{print $2 + $4}' || echo 0
        # MEMORY (MB)
        free -m | awk 'NR==2{print $3, $2}' || echo '0 0'
        # DISK (GB)
        df -BG / | awk 'NR==2{print $3, $2}' | tr -d 'G' || echo '0 0'
        # UPTIME
        uptime -p || uptime || echo 'unknown'
        # OS
        cat /etc/os-release | grep '^PRETTY_NAME=' | cut -d'=' -f2 | tr -d '\"' || uname -sr
        # STORAGE BREAKDOWN
        echo "---STORAGE---"
        du -sh /var /usr /home /opt /root /tmp 2>/dev/null | sort -hr | head -n 6 || true
        """
        async with asyncssh.connect(**options, connect_timeout=10) as conn:
            res = await conn.run(cmd)
            raw_lines = res.stdout.strip().splitlines()
            if "---STORAGE---" in raw_lines:
                idx = raw_lines.index("---STORAGE---")
                lines = [l.strip() for l in raw_lines[:idx] if l.strip()]
                storage_lines = [l.strip() for l in raw_lines[idx + 1:] if l.strip()]
            else:
                lines = [l.strip() for l in raw_lines if l.strip()]
                storage_lines = []
            
            cpu_val = float(lines[0]) if len(lines) > 0 and lines[0].replace('.', '', 1).isdigit() else 0.0
            
            mem_used, mem_total = 0.0, 1.0
            if len(lines) > 1:
                parts = lines[1].split()
                if len(parts) >= 2:
                    mem_used = float(parts[0])
                    mem_total = float(parts[1]) if float(parts[1]) > 0 else 1.0
            mem_pct = round((mem_used / mem_total) * 100, 1)

            disk_used, disk_total = 0.0, 1.0
            if len(lines) > 2:
                parts = lines[2].split()
                if len(parts) >= 2:
                    disk_used = float(parts[0])
                    disk_total = float(parts[1]) if float(parts[1]) > 0 else 1.0
            disk_pct = round((disk_used / disk_total) * 100, 1)

            uptime_val = lines[3] if len(lines) > 3 else "Unknown"
            os_val = lines[4] if len(lines) > 4 else "Linux"

            storage_items = []
            for sl in storage_lines:
                parts = sl.split(None, 1)
                if len(parts) == 2:
                    storage_items.append(StorageItem(size=parts[0], path=parts[1]))

            return SystemStats(
                cpu_percent=round(cpu_val, 1),
                memory_used_mb=round(mem_used, 1),
                memory_total_mb=round(mem_total, 1),
                memory_percent=mem_pct,
                disk_used_gb=round(disk_used, 1),
                disk_total_gb=round(disk_total, 1),
                disk_percent=disk_pct,
                uptime=uptime_val,
                os_version=os_val,
                storage_breakdown=storage_items
            )

    @classmethod
    async def list_sftp_files(cls, server: Server, credential: Optional[Credential], remote_path: str = "/") -> List[FileItem]:
        """Lists files and folders via remote SFTP client."""
        options = cls._get_ssh_client_options(server, credential)
        async with asyncssh.connect(**options, connect_timeout=10) as conn:
            async with conn.start_sftp_client() as sftp:
                try:
                    entries = await sftp.readdir(remote_path)
                except Exception:
                    # In case of relative path or empty, try home or root
                    remote_path = "."
                    entries = await sftp.readdir(remote_path)
                
                items = []
                for entry in entries:
                    is_dir = entry.attrs.permissions is not None and (entry.attrs.permissions & 0o40000 != 0)
                    file_path = f"{remote_path.rstrip('/')}/{entry.filename}"
                    items.append(FileItem(
                        name=entry.filename,
                        path=file_path,
                        is_dir=is_dir,
                        size=entry.attrs.size or 0,
                        modified_time=float(entry.attrs.mtime) if entry.attrs.mtime else None,
                        permissions=oct(entry.attrs.permissions)[-4:] if entry.attrs.permissions else None
                    ))
                # Sort: directories first, then alphabetical
                items.sort(key=lambda x: (not x.is_dir, x.name.lower()))
                return items

    @classmethod
    async def read_sftp_file(cls, server: Server, credential: Optional[Credential], file_path: str) -> str:
        """Reads remote file text via SFTP."""
        options = cls._get_ssh_client_options(server, credential)
        async with asyncssh.connect(**options, connect_timeout=10) as conn:
            async with conn.start_sftp_client() as sftp:
                async with sftp.open(file_path, "r", encoding="utf-8") as f:
                    content = await f.read()
                    return content

    @classmethod
    async def write_sftp_file(cls, server: Server, credential: Optional[Credential], file_path: str, content: str) -> bool:
        """Writes or updates remote file via SFTP."""
        options = cls._get_ssh_client_options(server, credential)
        async with asyncssh.connect(**options, connect_timeout=10) as conn:
            async with conn.start_sftp_client() as sftp:
                async with sftp.open(file_path, "w", encoding="utf-8") as f:
                    await f.write(content)
                    return True

    @classmethod
    async def delete_sftp_file(cls, server: Server, credential: Optional[Credential], file_path: str, is_dir: bool = False) -> bool:
        """Deletes file or directory via SFTP."""
        options = cls._get_ssh_client_options(server, credential)
        async with asyncssh.connect(**options, connect_timeout=10) as conn:
            async with conn.start_sftp_client() as sftp:
                if is_dir:
                    await sftp.rmdir(file_path)
                else:
                    await sftp.remove(file_path)
                return True
