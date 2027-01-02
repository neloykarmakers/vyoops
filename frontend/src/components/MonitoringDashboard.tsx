"use client";

import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  Boxes,
  Cpu,
  Globe,
  HardDrive,
  Network,
  Radio,
  RefreshCw,
  Server,
  Users,
} from "lucide-react";
import { api, ServerItem, ServerMonitor } from "@/lib/api";

interface MonitoringDashboardProps {
  servers: ServerItem[];
}

interface HistoryPoint {
  cpu: number;
  memory: number;
  rx: number;
  tx: number;
  requests: number;
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(...values, 1);
  const points = values
    .map((value, index) => {
      const x = values.length === 1 ? 0 : (index / (values.length - 1)) * 100;
      const y = 36 - (value / max) * 32;
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <svg viewBox="0 0 100 40" className="w-full h-12 overflow-visible">
      <polyline fill="none" stroke={color} strokeWidth="2" points={points} />
    </svg>
  );
}

export default function MonitoringDashboard({ servers }: MonitoringDashboardProps) {
  const [serverId, setServerId] = useState<number>(servers[0]?.id || 0);
  const [data, setData] = useState<ServerMonitor | null>(null);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const previousNet = React.useRef<{ rx: number; tx: number; at: number } | null>(null);
  const inFlight = React.useRef(false);
  const [rates, setRates] = useState({ rx: 0, tx: 0 });

  const selected = servers.find((server) => server.id === serverId) || servers[0];

  const load = async (id: number) => {
    if (!id || inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    try {
      const snapshot = await api.getServerMonitor(id);
      const now = Date.now();
      if (previousNet.current) {
        const elapsed = Math.max((now - previousNet.current.at) / 1000, 1);
        setRates({
          rx: Math.max(0, (snapshot.rx_bytes - previousNet.current.rx) / elapsed),
          tx: Math.max(0, (snapshot.tx_bytes - previousNet.current.tx) / elapsed),
        });
      }
      previousNet.current = { rx: snapshot.rx_bytes, tx: snapshot.tx_bytes, at: now };
      setData(snapshot);
      setHistory((current) => [
        ...current.slice(-23),
        {
          cpu: snapshot.cpu_percent,
          memory: snapshot.memory_percent,
          rx: snapshot.rx_bytes,
          tx: snapshot.tx_bytes,
          requests: snapshot.requests_last_minute,
        },
      ]);
      setError(null);
    } catch (err: any) {
      setError(err.message || "Live monitoring is unavailable");
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!serverId && servers[0]) setServerId(servers[0].id);
  }, [servers, serverId]);

  useEffect(() => {
    if (!serverId) return;
    previousNet.current = null;
    setHistory([]);
    load(serverId);
    const timer = setInterval(() => load(serverId), 3000);
    return () => clearInterval(timer);
  }, [serverId]);

  const liveLine = useMemo(() => {
    if (error) return error;
    if (!data) return "Collecting live telemetry from the selected server...";
    return `${data.apps.length} apps running · ${data.requests_last_minute} req/min · ${data.unique_clients} clients · ${formatBytes(rates.rx)}/s in · ${formatBytes(rates.tx)}/s out`;
  }, [data, error, rates]);

  if (servers.length === 0) {
    return (
      <div className="p-12 text-center glass-card rounded-2xl">
        <Server className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
        <h4 className="text-zinc-300 font-semibold text-base">Add a server to start live monitoring</h4>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Activity className="w-5 h-5 text-cyan-400" /> Live server monitoring
          </h3>
          <p className="text-xs text-zinc-400 mt-1">Apps, traffic, users, and network are read from the selected node every few seconds.</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selected?.id || ""}
            onChange={(e) => setServerId(parseInt(e.target.value))}
            className="bg-zinc-950 border border-white/10 rounded-lg px-3 py-2 text-xs text-zinc-200"
          >
            {servers.map((server) => (
              <option key={server.id} value={server.id}>
                {server.name} ({server.host})
              </option>
            ))}
          </select>
          <button
            onClick={() => selected && load(selected.id)}
            className="p-2 rounded-lg bg-white/5 border border-white/10 text-zinc-300"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-cyan-400" : ""}`} />
          </button>
        </div>
      </div>

      <div className="glass-card rounded-2xl px-4 py-3 flex items-center gap-3 overflow-hidden">
        <span className="relative flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-60" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-cyan-400" />
        </span>
        <motion.div
          key={liveLine}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-xs font-mono text-cyan-200 truncate"
        >
          {liveLine}
        </motion.div>
      </div>

      {error && (
        <div className="p-3 text-xs text-amber-300 bg-amber-950/20 border border-amber-800/40 rounded-lg">{error}</div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "CPU", value: `${data?.cpu_percent ?? 0}%`, icon: Cpu, hint: `Load ${data?.load_1 ?? 0}` },
          { label: "Memory", value: `${data?.memory_percent ?? 0}%`, icon: Activity, hint: `${data?.memory_used_mb ?? 0} MB` },
          { label: "Requests", value: `${data?.requests_last_minute ?? 0}/min`, icon: Globe, hint: `${data?.unique_clients ?? 0} clients` },
          { label: "Network", value: `${formatBytes(rates.rx)}/s`, icon: Network, hint: `${formatBytes(rates.tx)}/s out` },
        ].map((card) => (
          <div key={card.label} className="glass-card neon-border rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>{card.label}</span>
              <card.icon className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="text-2xl font-bold text-white mt-2">{card.value}</div>
            <div className="text-[11px] text-zinc-500 mt-1">{card.hint}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs text-zinc-400 mb-2">CPU history</div>
          <Sparkline values={history.map((item) => item.cpu)} color="#22d3ee" />
        </div>
        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs text-zinc-400 mb-2">Memory history</div>
          <Sparkline values={history.map((item) => item.memory)} color="#a78bfa" />
        </div>
        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs text-zinc-400 mb-2">Request history</div>
          <Sparkline values={history.map((item) => item.requests)} color="#34d399" />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <Boxes className="w-4 h-4 text-cyan-400" />
            <h4 className="text-sm font-semibold text-white">Running apps</h4>
          </div>
          {!data?.apps.length ? (
            <div className="text-xs text-zinc-500">No running Docker apps were reported by this server.</div>
          ) : (
            <div className="space-y-2">
              {data.apps.map((app) => (
                <div key={app.name} className="bg-black/30 border border-white/10 rounded-xl px-3 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm text-zinc-100 font-medium truncate">{app.name}</div>
                      <div className="text-[11px] text-zinc-500 font-mono truncate">{app.image}</div>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                      {app.state || "running"}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-zinc-400 font-mono">
                    <span>CPU {app.cpu || "n/a"}</span>
                    <span>RAM {app.memory || "n/a"}</span>
                    <span className="truncate">Net {app.net_io || "n/a"}</span>
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1 truncate">{app.ports || app.status}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <Radio className="w-4 h-4 text-cyan-400" />
            <h4 className="text-sm font-semibold text-white">Live traffic</h4>
          </div>
          <div className="grid grid-cols-4 gap-2 mb-3 text-center">
            {["2xx", "3xx", "4xx", "5xx"].map((bucket) => (
              <div key={bucket} className="bg-black/30 border border-white/10 rounded-lg py-2">
                <div className="text-[10px] text-zinc-500">{bucket}</div>
                <div className="text-sm text-zinc-100 font-mono">{data?.status_counts?.[bucket] ?? 0}</div>
              </div>
            ))}
          </div>
          {!data?.requests.length ? (
            <div className="text-xs text-zinc-500">
              No web access log lines were found yet. After nginx or app traffic is logged, requests will appear here.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {data.requests
                .slice()
                .reverse()
                .map((request, index) => (
                  <div key={`${request.time}-${index}`} className="flex items-center gap-2 text-[11px] font-mono bg-black/20 rounded-lg px-2 py-1.5">
                    <span className={request.status >= 500 ? "text-red-400" : request.status >= 400 ? "text-amber-300" : "text-emerald-300"}>
                      {request.status}
                    </span>
                    <span className="text-zinc-500">{request.method}</span>
                    <span className="text-zinc-200 truncate flex-1">{request.path}</span>
                    <span className="text-zinc-500">{request.ip}</span>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <Users className="w-4 h-4 text-cyan-400" />
            <h4 className="text-sm font-semibold text-white">Users and sessions</h4>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="bg-black/30 border border-white/10 rounded-xl py-3">
              <div className="text-[10px] text-zinc-500">Recent clients</div>
              <div className="text-lg font-bold text-white">{data?.unique_clients ?? 0}</div>
            </div>
            <div className="bg-black/30 border border-white/10 rounded-xl py-3">
              <div className="text-[10px] text-zinc-500">SSH sessions</div>
              <div className="text-lg font-bold text-white">{data?.ssh_sessions ?? 0}</div>
            </div>
            <div className="bg-black/30 border border-white/10 rounded-xl py-3">
              <div className="text-[10px] text-zinc-500">Uptime</div>
              <div className="text-[11px] font-mono text-zinc-200 mt-1 px-2">{data?.uptime || "n/a"}</div>
            </div>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <HardDrive className="w-4 h-4 text-cyan-400" />
            <h4 className="text-sm font-semibold text-white">Network connections</h4>
          </div>
          <div className="text-[11px] text-zinc-400 mb-2 font-mono truncate">{data?.connection_summary || "Waiting for socket summary"}</div>
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {(data?.connections || []).map((item, index) => (
              <div key={`${item}-${index}`} className="text-[11px] font-mono text-zinc-300 bg-black/20 rounded px-2 py-1 truncate">
                {item}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
