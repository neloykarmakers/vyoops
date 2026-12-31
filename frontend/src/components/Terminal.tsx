"use client";

import React, { useEffect, useRef, useState } from "react";
import { WS_BASE_URL } from "@/lib/api";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import "@xterm/xterm/css/xterm.css";
import {
  RotateCw,
  Trash2,
  Maximize2,
  Minimize2,
  TerminalSquare,
  AlertCircle,
  Copy,
  ClipboardPaste,
} from "lucide-react";

interface TerminalProps {
  serverId: number;
  serverName: string;
  host: string;
  username: string;
}

interface ContextMenuState {
  x: number;
  y: number;
}

async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path when clipboard permission is denied.
  }

  try {
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "true");
    helper.style.position = "fixed";
    helper.style.left = "-9999px";
    document.body.appendChild(helper);
    helper.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(helper);
    return ok;
  } catch {
    return false;
  }
}

async function readClipboard(): Promise<string> {
  try {
    if (navigator.clipboard?.readText) {
      return await navigator.clipboard.readText();
    }
  } catch {
    return "";
  }
  return "";
}

function isMacPlatform() {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform);
}

function isCopyShortcut(event: KeyboardEvent, term: XTerm | null) {
  if (event.altKey) return false;

  const key = event.key.toLowerCase();
  const isC = event.code === "KeyC" || key === "c";

  // Classic terminal copy. Browsers do not reserve this shortcut.
  if (event.ctrlKey && !event.shiftKey && !event.metaKey && event.code === "Insert") {
    return true;
  }

  // Windows/Linux terminal copy. Chrome/Edge also bind this to Inspect.
  if (event.ctrlKey && event.shiftKey && !event.metaKey && isC) {
    return true;
  }

  // Ctrl+C copies when text is selected; otherwise it stays SIGINT.
  if (!isMacPlatform() && event.ctrlKey && !event.shiftKey && !event.metaKey && isC) {
    return Boolean(term?.hasSelection());
  }

  return false;
}

function isPasteShortcut(event: KeyboardEvent) {
  if (event.altKey) return false;
  const key = event.key.toLowerCase();
  const isV = event.code === "KeyV" || key === "v";

  if (event.shiftKey && !event.ctrlKey && !event.metaKey && event.code === "Insert") {
    return true;
  }

  if (event.ctrlKey && event.shiftKey && !event.metaKey && isV) {
    return true;
  }

  if (!isMacPlatform() && event.ctrlKey && !event.shiftKey && !event.metaKey && isV) {
    return true;
  }

  return false;
}

export default function Terminal({ serverId, serverName, host, username }: TerminalProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermInstance = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  const [connectionStatus, setConnectionStatus] = useState<"connecting" | "connected" | "disconnected">("connecting");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const flashCopied = () => {
    setCopied(true);
    if (copiedTimerRef.current) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => setCopied(false), 1400);
  };

  const copySelection = async () => {
    const term = xtermInstance.current;
    const selection = term?.getSelection() ?? "";
    if (!selection) return false;
    const ok = await writeClipboard(selection);
    if (ok) flashCopied();
    term?.focus();
    return ok;
  };

  const pasteClipboard = async () => {
    const term = xtermInstance.current;
    if (!term) return;
    const text = await readClipboard();
    if (text) term.paste(text);
    term.focus();
  };

  const isTerminalInteractive = () => {
    const shell = shellRef.current;
    if (!shell || shell.getClientRects().length === 0) return false;
    const active = document.activeElement;
    return Boolean(active && (shell.contains(active) || active === shell));
  };

  const initTerminal = () => {
    if (!terminalRef.current) return;

    cleanupRef.current?.();
    cleanupRef.current = null;

    if (xtermInstance.current) {
      xtermInstance.current.dispose();
    }
    if (wsRef.current) {
      wsRef.current.close();
    }

    setConnectionStatus("connecting");
    setContextMenu(null);

    const term = new XTerm({
      cursorBlink: true,
      fontFamily: "'JetBrains Mono', 'Fira Code', 'Courier New', monospace",
      fontSize: 14,
      lineHeight: 1.25,
      theme: {
        background: "#0d1117",
        foreground: "#c9d1d9",
        cursor: "#58a6ff",
        selectionBackground: "#388bfd88",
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

    const wsUrl = `${WS_BASE_URL}/ws/terminal/${serverId}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnectionStatus("connected");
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

    term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    });

    const handleClipboardKeys = (event: KeyboardEvent) => {
      if (event.type !== "keydown" || !isTerminalInteractive()) return;

      if (isCopyShortcut(event, term)) {
        event.preventDefault();
        event.stopPropagation();
        void copySelection();
        return;
      }

      if (isPasteShortcut(event)) {
        event.preventDefault();
        event.stopPropagation();
        void pasteClipboard();
      }
    };

    // Capture phase so Chrome/Edge inspect (Ctrl+Shift+C) can be cancelled
    // before the browser treats it as a DevTools accelerator.
    window.addEventListener("keydown", handleClipboardKeys, true);

    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== "keydown") return true;
      if (isCopyShortcut(event, term) || isPasteShortcut(event)) {
        event.preventDefault();
        return false;
      }
      return true;
    });

    const handleResize = () => {
      if (fitAddonRef.current && term) {
        fitAddonRef.current.fit();
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "resize", cols: term.cols, rows: term.rows }));
        }
      }
    };

    window.addEventListener("resize", handleResize);

    const cleanup = () => {
      window.removeEventListener("keydown", handleClipboardKeys, true);
      window.removeEventListener("resize", handleResize);
      term.dispose();
      ws.close();
    };

    cleanupRef.current = cleanup;
    return cleanup;
  };

  useEffect(() => {
    initTerminal();
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
      if (copiedTimerRef.current) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, [serverId]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener("click", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [contextMenu]);

  const handleClear = () => {
    if (xtermInstance.current) {
      xtermInstance.current.clear();
    }
  };

  const handleReconnect = () => {
    initTerminal();
  };

  return (
    <div
      ref={shellRef}
      className={`flex flex-col rounded-xl overflow-hidden border border-zinc-800 bg-[#0d1117] shadow-2xl transition-all ${isFullscreen ? "fixed inset-2 z-50 h-[calc(100vh-16px)]" : "h-[620px] w-full"}`}
    >
      <div className="flex items-center justify-between px-4 py-2.5 bg-[#161b22] border-b border-zinc-800 gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <TerminalSquare className="w-5 h-5 text-indigo-400 shrink-0" />
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-zinc-200 text-sm truncate">{serverName}</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 font-mono truncate">
              {username}@{host}
            </span>
          </div>

          <div className="flex items-center gap-1.5 ml-2 shrink-0">
            <span className={`w-2.5 h-2.5 rounded-full ${
              connectionStatus === "connected" ? "bg-emerald-500 animate-pulse" :
              connectionStatus === "connecting" ? "bg-amber-500 animate-ping" : "bg-red-500"
            }`} />
            <span className="text-xs text-zinc-400 capitalize">{connectionStatus}</span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="hidden xl:inline text-[10px] text-zinc-500 font-mono mr-2">
            {copied ? "Copied" : "Copy: Ctrl+C / Ctrl+Shift+C · Paste: Ctrl+V"}
          </span>
          <button
            onClick={() => void copySelection()}
            title="Copy selection"
            className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            onClick={() => void pasteClipboard()}
            title="Paste"
            className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            <ClipboardPaste className="w-4 h-4" />
          </button>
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

      <div
        className="relative flex-1 p-2 bg-[#0d1117] overflow-hidden"
        ref={terminalRef}
        onContextMenu={(event) => {
          event.preventDefault();
          setContextMenu({ x: event.clientX, y: event.clientY });
        }}
      >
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

      {contextMenu && (
        <div
          className="fixed z-[80] min-w-[148px] rounded-lg border border-zinc-700 bg-[#161b22] py-1 shadow-xl"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(event) => event.stopPropagation()}
        >
          <button
            className="w-full px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2"
            onClick={() => {
              void copySelection();
              setContextMenu(null);
            }}
          >
            <Copy className="w-3.5 h-3.5" /> Copy
          </button>
          <button
            className="w-full px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800 flex items-center gap-2"
            onClick={() => {
              void pasteClipboard();
              setContextMenu(null);
            }}
          >
            <ClipboardPaste className="w-3.5 h-3.5" /> Paste
          </button>
        </div>
      )}
    </div>
  );
}
