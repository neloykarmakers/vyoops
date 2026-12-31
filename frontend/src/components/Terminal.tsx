"use client";

import React, { useEffect, useRef, useState } from "react";
import { WS_BASE_URL } from "@/lib/api";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import "@xterm/xterm/css/xterm.css";
import { RotateCw, Trash2, Maximize2, Minimize2, TerminalSquare, AlertCircle } from "lucide-react";

interface TerminalProps {
  serverId: number;
  serverName: string;
  host: string;
  username: string;
}

export default function Terminal({ serverId, serverName, host, username }: TerminalProps) {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermInstance = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  
  const [connectionStatus, setConnectionStatus] = useState<"connecting" | "connected" | "disconnected">("connecting");
  const [isFullscreen, setIsFullscreen] = useState(false);

  const initTerminal = () => {
    if (!terminalRef.current) return;

    // Clean up previous instances if any
    if (xtermInstance.current) {
      xtermInstance.current.dispose();
    }
    if (wsRef.current) {
      wsRef.current.close();
    }

    setConnectionStatus("connecting");

    // Initialize xterm.js
    const term = new XTerm({
      cursorBlink: true,
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Courier New', monospace",
      fontSize: 14,
      lineHeight: 1.25,
      theme: {
        background: "#0d1117",
        foreground: "#c9d1d9",
        cursor: "#58a6ff",
        selectionBackground: "#388bfd33",
        black: "#484f58",
        red: "#ff7b72",
        green: "#3fb950",
        yellow: "#d29922",
        blue: "#58a6ff",
        magenta: "#bc8cff",
        cyan: "#39c5cf",
        white: "#b1bac4",
      },
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(new WebLinksAddon());

    term.open(terminalRef.current);
    fitAddon.fit();

    xtermInstance.current = term;
    fitAddonRef.current = fitAddon;

    // Connect WebSocket
    const wsUrl = `${WS_BASE_URL}/ws/terminal/${serverId}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnectionStatus("connected");
      // Notify backend of terminal dimensions
      const dims = { type: "resize", cols: term.cols, rows: term.rows };
      ws.send(JSON.stringify(dims));
    };

    ws.onmessage = (event) => {
      term.write(event.data);
    };

    ws.onclose = () => {
      setConnectionStatus("disconnected");
      term.write("\r\n\x1b[90m[Session terminated]\x1b[0m\r\n");
    };

    ws.onerror = () => {
      setConnectionStatus("disconnected");
    };

    // Forward user keystrokes to WebSocket
    term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    });

    // Handle window resize
    const handleResize = () => {
      if (fitAddonRef.current && term) {
        fitAddonRef.current.fit();
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "resize", cols: term.cols, rows: term.rows }));
        }
      }
    };

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      term.dispose();
      ws.close();
    };
  };

  useEffect(() => {
    const cleanup = initTerminal();
    return () => {
      if (cleanup) cleanup();
    };
  }, [serverId]);

  const handleClear = () => {
    if (xtermInstance.current) {
      xtermInstance.current.clear();
    }
  };

  const handleReconnect = () => {
    initTerminal();
  };

  return (
    <div className={`flex flex-col rounded-xl overflow-hidden border border-zinc-800 bg-[#0d1117] shadow-2xl transition-all ${isFullscreen ? "fixed inset-2 z-50 h-[calc(100vh-16px)]" : "h-[620px] w-full"}`}>
      {/* Terminal Title Bar */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-[#161b22] border-b border-zinc-800">
        <div className="flex items-center gap-3">
          <TerminalSquare className="w-5 h-5 text-indigo-400" />
          <div className="flex items-center gap-2">
            <span className="font-semibold text-zinc-200 text-sm">{serverName}</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 font-mono">
              {username}@{host}
            </span>
          </div>

          {/* Connection Status Badge */}
          <div className="flex items-center gap-1.5 ml-2">
            <span className={`w-2.5 h-2.5 rounded-full ${
              connectionStatus === "connected" ? "bg-emerald-500 animate-pulse" :
              connectionStatus === "connecting" ? "bg-amber-500 animate-ping" : "bg-red-500"
            }`} />
            <span className="text-xs text-zinc-400 capitalize">{connectionStatus}</span>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1">
          <button
            onClick={handleReconnect}
            title="Reconnect"
            className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <button
            onClick={handleClear}
            title="Clear Terminal"
            className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              setIsFullscreen(!isFullscreen);
              setTimeout(() => fitAddonRef.current?.fit(), 100);
            }}
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
            className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Terminal Viewport */}
      <div className="relative flex-1 p-2 bg-[#0d1117] overflow-hidden" ref={terminalRef}>
        {connectionStatus === "disconnected" && (
          <div className="absolute top-4 right-4 bg-red-950/80 border border-red-800 text-red-200 px-3 py-1.5 rounded-lg flex items-center gap-2 text-xs shadow-lg backdrop-blur">
            <AlertCircle className="w-4 h-4 text-red-400" />
            Disconnected from SSH stream
            <button
              onClick={handleReconnect}
              className="ml-2 underline font-medium text-red-300 hover:text-white"
            >
              Reconnect
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
