"use client";

import React, { useState, useEffect } from "react";
import { api, SystemStats } from "@/lib/api";
import { Cpu, Activity, HardDrive, Clock, Server as ServerIcon, RefreshCw } from "lucide-react";

interface ServerMetricsProps {
  serverId: number;
}

export default function ServerMetrics({ serverId }: ServerMetricsProps) {
  const [stats, setStats] = useState<SystemStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchStats = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getServerStats(serverId);
      setStats(data);
    } catch (err: any) {
      setError(err.message || "Could not fetch server telemetry");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 15000); // 15s poll
    return () => clearInterval(interval);
  }, [serverId]);

  const getMeterColor = (pct: number) => {
    if (pct > 85) return "bg-red-500 text-red-400";
    if (pct > 65) return "bg-amber-500 text-amber-400";
    return "bg-emerald-500 text-emerald-400";
  };

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 shadow-xl h-[620px] flex flex-col justify-between overflow-y-auto">
      <div className="flex items-center justify-between pb-4 border-b border-zinc-800/80 mb-5">
        <div className="flex items-center gap-2.5">
          <Activity className="w-5 h-5 text-indigo-400" />
          <h3 className="font-semibold text-zinc-100 text-base">Live Resource Telemetry</h3>
        </div>
        <button
          onClick={fetchStats}
          className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-indigo-400" : ""}`} />
          Refresh
        </button>
      </div>

      {error ? (
        <div className="p-3 text-xs text-amber-300 bg-amber-950/20 border border-amber-800/40 rounded-lg">
          Telemetry unavailable: {error}
        </div>
      ) : !stats ? (
        <div className="py-8 text-center text-sm text-zinc-500">Querying live metrics from node...</div>
      ) : (
        <div className="space-y-5">
          {/* CPU Meter */}
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="flex items-center gap-1.5 text-zinc-300 font-medium">
                <Cpu className="w-4 h-4 text-sky-400" /> CPU Load
              </span>
              <span className="font-mono font-semibold text-zinc-200">{stats.cpu_percent}%</span>
            </div>
            <div className="h-2 w-full bg-zinc-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${getMeterColor(stats.cpu_percent).split(" ")[0]}`}
                style={{ width: `${Math.min(stats.cpu_percent, 100)}%` }}
              />
            </div>
          </div>

          {/* Memory Meter */}
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="flex items-center gap-1.5 text-zinc-300 font-medium">
                <Activity className="w-4 h-4 text-purple-400" /> Memory (RAM)
              </span>
              <span className="font-mono text-zinc-400">
                <strong className="text-zinc-200">{stats.memory_used_mb} MB</strong> / {stats.memory_total_mb} MB ({stats.memory_percent}%)
              </span>
            </div>
            <div className="h-2 w-full bg-zinc-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${getMeterColor(stats.memory_percent).split(" ")[0]}`}
                style={{ width: `${Math.min(stats.memory_percent, 100)}%` }}
              />
            </div>
          </div>

          {/* Disk Meter */}
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="flex items-center gap-1.5 text-zinc-300 font-medium">
                <HardDrive className="w-4 h-4 text-emerald-400" /> Root Storage (/)
              </span>
              <span className="font-mono text-zinc-400">
                <strong className="text-zinc-200">{stats.disk_used_gb} GB</strong> / {stats.disk_total_gb} GB ({stats.disk_percent}%)
              </span>
            </div>
            <div className="h-2 w-full bg-zinc-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${getMeterColor(stats.disk_percent).split(" ")[0]}`}
                style={{ width: `${Math.min(stats.disk_percent, 100)}%` }}
              />
            </div>
          </div>

          {/* Storage Breakdown */}
          {stats.storage_breakdown && stats.storage_breakdown.length > 0 && (
            <div className="pt-3 border-t border-zinc-800/80">
              <div className="text-xs font-medium text-zinc-300 mb-2 flex items-center justify-between">
                <span>Storage Breakdown</span>
                <span className="text-[10px] text-zinc-500 font-mono">Top Directories</span>
              </div>
              <div className="space-y-1.5">
                {stats.storage_breakdown.map((item) => (
                  <div
                    key={item.path}
                    className="flex items-center justify-between text-xs bg-zinc-950/50 px-2.5 py-1.5 rounded-lg border border-zinc-800/50"
                  >
                    <span className="font-mono text-zinc-300 truncate">{item.path}</span>
                    <span className="font-mono text-emerald-400 font-semibold shrink-0 ml-2">{item.size}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Meta Info Grid */}
          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-zinc-800/80 text-xs">
            <div className="flex items-start gap-2 bg-zinc-950/40 p-2.5 rounded-lg border border-zinc-800/50">
              <Clock className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" />
              <div>
                <div className="text-zinc-500">Uptime</div>
                <div className="text-zinc-300 font-mono text-[11px] font-medium">{stats.uptime}</div>
              </div>
            </div>

            <div className="flex items-start gap-2 bg-zinc-950/40 p-2.5 rounded-lg border border-zinc-800/50">
              <ServerIcon className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5" />
              <div>
                <div className="text-zinc-500">Operating System</div>
                <div className="text-zinc-300 font-mono text-[11px] truncate max-w-[140px]" title={stats.os_version}>
                  {stats.os_version}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
