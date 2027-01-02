from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Optional

from app.models.models import Credential, Server
from app.services.ssh_service import SSHManager


MONITOR_COMMAND = r"""
export LC_ALL=C
echo '---CPU---'
top -bn1 | grep 'Cpu(s)' | awk '{print $2 + $4}' || echo 0
echo '---MEM---'
free -m | awk 'NR==2{print $3, $2}'
echo '---DISK---'
df -BG / | awk 'NR==2{print $3, $2}' | tr -d 'G'
echo '---LOAD---'
cat /proc/loadavg
echo '---UPTIME---'
uptime -p || uptime
echo '---DOCKER---'
docker ps --format '{{.Names}}|{{.Image}}|{{.Status}}|{{.Ports}}|{{.State}}' 2>/dev/null || true
echo '---DOCKERSTATS---'
docker stats --no-stream --format '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.NetIO}}|{{.PIDs}}' 2>/dev/null || true
echo '---LISTEN---'
(ss -lntup 2>/dev/null || netstat -lntup 2>/dev/null || true) | head -n 50
echo '---CONN---'
ss -s 2>/dev/null || true
echo '---ESTAB---'
ss -tan state established 2>/dev/null | awk 'NR>1{print $4, $5}' | head -n 40 || true
echo '---NETDEV---'
cat /proc/net/dev
echo '---TRAFFIC---'
for f in /var/log/nginx/access.log /var/log/nginx/access.log.1 /var/log/caddy/access.log; do
  if [ -f "$f" ]; then
    echo "FILE:$f"
    tail -n 80 "$f"
  fi
done
for c in $(docker ps --format '{{.Names}}' 2>/dev/null); do
  echo "DOCKERLOG:$c"
  docker logs --tail 20 "$c" 2>/dev/null | tail -n 8
done
echo '---WHO---'
who | wc -l
"""


ACCESS_RE = re.compile(
    r'^(?P<ip>\S+) \S+ \S+ \[(?P<time>[^\]]+)\] "(?P<method>\S+) (?P<path>\S+)[^"]*" (?P<status>\d{3}) (?P<size>\S+)'
)


def _section_map(output: str) -> dict[str, list[str]]:
    sections: dict[str, list[str]] = {}
    current = "PRE"
    sections[current] = []
    for raw in (output or "").splitlines():
        line = raw.rstrip("\n")
        if line.startswith("---") and line.endswith("---") and len(line) > 6:
            current = line.strip("-")
            sections[current] = []
            continue
        sections.setdefault(current, []).append(line)
    return sections


def _first_number(lines: list[str], default: float = 0.0) -> float:
    for line in lines:
        text = line.strip().replace("%", "")
        try:
            return float(text.split()[0])
        except (ValueError, IndexError):
            continue
    return default


def _parse_netdev(lines: list[str]) -> tuple[int, int]:
    rx_total = 0
    tx_total = 0
    for line in lines:
        if ":" not in line:
            continue
        name, rest = line.split(":", 1)
        iface = name.strip()
        if iface == "lo":
            continue
        parts = rest.split()
        if len(parts) >= 9:
            try:
                rx_total += int(parts[0])
                tx_total += int(parts[8])
            except ValueError:
                continue
    return rx_total, tx_total


def _parse_access_time(value: str) -> Optional[datetime]:
    try:
        return datetime.strptime(value, "%d/%b/%Y:%H:%M:%S %z")
    except ValueError:
        return None


def parse_monitor_output(output: str) -> dict:
    sections = _section_map(output)
    cpu = round(_first_number(sections.get("CPU", [])), 1)
    mem_used, mem_total = 0.0, 1.0
    mem_line = next((line for line in sections.get("MEM", []) if line.strip()), "")
    mem_parts = mem_line.split()
    if len(mem_parts) >= 2:
        mem_used = float(mem_parts[0] or 0)
        mem_total = float(mem_parts[1] or 1) or 1.0
    disk_used, disk_total = 0.0, 1.0
    disk_line = next((line for line in sections.get("DISK", []) if line.strip()), "")
    disk_parts = disk_line.split()
    if len(disk_parts) >= 2:
        disk_used = float(disk_parts[0] or 0)
        disk_total = float(disk_parts[1] or 1) or 1.0

    load_line = next((line for line in sections.get("LOAD", []) if line.strip()), "0 0 0")
    load_parts = load_line.split()
    apps = []
    stats_by_name = {}
    for line in sections.get("DOCKERSTATS", []):
        parts = line.split("|")
        if len(parts) >= 4:
            stats_by_name[parts[0]] = {
                "cpu": parts[1],
                "memory": parts[2],
                "net_io": parts[3],
                "pids": parts[4] if len(parts) > 4 else "",
            }
    for line in sections.get("DOCKER", []):
        parts = line.split("|")
        if len(parts) >= 4 and parts[0]:
            extra = stats_by_name.get(parts[0], {})
            apps.append(
                {
                    "name": parts[0],
                    "image": parts[1],
                    "status": parts[2],
                    "ports": parts[3],
                    "state": parts[4] if len(parts) > 4 else "running",
                    "cpu": extra.get("cpu", ""),
                    "memory": extra.get("memory", ""),
                    "net_io": extra.get("net_io", ""),
                }
            )

    listeners = [line.strip() for line in sections.get("LISTEN", []) if line.strip()][:30]
    connections = [line.strip() for line in sections.get("ESTAB", []) if line.strip()][:30]
    rx_bytes, tx_bytes = _parse_netdev(sections.get("NETDEV", []))

    requests = []
    recent_ips: set[str] = set()
    now = datetime.now(timezone.utc)
    requests_last_minute = 0
    status_counts = {"2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0}
    for line in sections.get("TRAFFIC", []):
        match = ACCESS_RE.match(line.strip())
        if not match:
            continue
        item = {
            "ip": match.group("ip"),
            "time": match.group("time"),
            "method": match.group("method"),
            "path": match.group("path"),
            "status": int(match.group("status")),
            "size": match.group("size"),
        }
        requests.append(item)
        recent_ips.add(item["ip"])
        bucket = f"{str(item['status'])[0]}xx"
        if bucket in status_counts:
            status_counts[bucket] += 1
        parsed_time = _parse_access_time(item["time"])
        if parsed_time and (now - parsed_time.astimezone(timezone.utc)).total_seconds() <= 60:
            requests_last_minute += 1

    conn_summary = " ".join(line.strip() for line in sections.get("CONN", []) if line.strip())
    who_count = int(_first_number(sections.get("WHO", []), 0))

    return {
        "cpu_percent": cpu,
        "memory_used_mb": round(mem_used, 1),
        "memory_total_mb": round(mem_total, 1),
        "memory_percent": round((mem_used / mem_total) * 100, 1),
        "disk_used_gb": round(disk_used, 1),
        "disk_total_gb": round(disk_total, 1),
        "disk_percent": round((disk_used / disk_total) * 100, 1),
        "load_1": float(load_parts[0]) if load_parts else 0.0,
        "load_5": float(load_parts[1]) if len(load_parts) > 1 else 0.0,
        "load_15": float(load_parts[2]) if len(load_parts) > 2 else 0.0,
        "uptime": next((line.strip() for line in sections.get("UPTIME", []) if line.strip()), ""),
        "apps": apps,
        "listeners": listeners,
        "connections": connections,
        "connection_summary": conn_summary,
        "rx_bytes": rx_bytes,
        "tx_bytes": tx_bytes,
        "requests": requests[-40:],
        "requests_last_minute": requests_last_minute,
        "unique_clients": len(recent_ips),
        "status_counts": status_counts,
        "ssh_sessions": who_count,
        "collected_at": datetime.utcnow().isoformat() + "Z",
    }


async def collect_server_monitor(server: Server, credential: Optional[Credential]) -> dict:
    exit_code, stdout, stderr = await SSHManager.run_command(server, credential, MONITOR_COMMAND)
    if exit_code != 0 and not (stdout or "").strip():
        raise RuntimeError(stderr or "Could not collect monitoring data")
    payload = parse_monitor_output(stdout or "")
    payload["server_id"] = server.id
    payload["server_name"] = server.name
    payload["host"] = server.host
    return payload
