"use client";

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { api, ServerItem, CredentialItem, AuthUser } from "@/lib/api";
import Terminal from "@/components/Terminal";
import FileManager from "@/components/FileManager";
import ServerMetrics from "@/components/ServerMetrics";
import DeploymentsManager from "@/components/DeploymentsManager";
import MonitoringDashboard from "@/components/MonitoringDashboard";
import AddServerModal from "@/components/AddServerModal";
import VaultModal from "@/components/VaultModal";
import AuthScreen from "@/components/AuthScreen";

import {
  LayoutGrid,
  FolderKanban,
  Server,
  Rocket,
  Globe,
  Activity,
  GitBranch,
  Package,
  Settings,
  BookOpen,
  LogOut,
  TerminalSquare,
  FolderTree,
  Shield,
  Plus,
  RefreshCw,
  Trash2,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Boxes,
  Lock,
  Edit3,
  ArrowLeft,
  Loader2,
  ChevronLeft,
  ChevronRight,
  PanelLeft,
} from "lucide-react";

type NavTab =
  | "overview"
  | "projects"
  | "servers"
  | "terminal"
  | "files"
  | "deployments"
  | "domains"
  | "monitoring"
  | "git"
  | "registries"
  | "settings"
  | "docs";

export default function VyoOpsHome() {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>("servers");
  const [servers, setServers] = useState<ServerItem[]>([]);
  const [credentials, setCredentials] = useState<CredentialItem[]>([]);
  const [selectedServer, setSelectedServer] = useState<ServerItem | null>(null);
  const [loading, setLoading] = useState(true);

  const [isAddServerOpen, setIsAddServerOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<ServerItem | null>(null);
  const [isVaultOpen, setIsVaultOpen] = useState(false);
  const [testingServerId, setTestingServerId] = useState<number | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarLocked, setSidebarLocked] = useState(false);

  useEffect(() => {
    const initAuth = async () => {
      const params = new URLSearchParams(window.location.search);
      const urlToken = params.get("token");
      if (urlToken) {
        localStorage.setItem("vyoops_token", urlToken);
        window.history.replaceState({}, document.title, window.location.pathname);
      }
      const token = localStorage.getItem("vyoops_token");
      if (!token) {
        setAuthLoading(false);
        return;
      }
      try {
        const me = await api.getMe(token);
        setUser(me);
      } catch {
        localStorage.removeItem("vyoops_token");
      } finally {
        setAuthLoading(false);
      }
    };
    initAuth();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [serverList, credList] = await Promise.all([
        api.getServers().catch(() => []),
        api.getCredentials().catch(() => []),
      ]);
      setServers(serverList);
      setCredentials(credList);
      if (serverList.length > 0 && !selectedServer) {
        setSelectedServer(serverList[0]);
      } else if (serverList.length > 0 && selectedServer) {
        const updated = serverList.find((s) => s.id === selectedServer.id);
        if (updated) setSelectedServer(updated);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) loadData();
  }, [user]);

  useEffect(() => {
    const applySidebar = () => {
      if (window.innerWidth < 1024) {
        setSidebarCollapsed(true);
        return;
      }
      if (!sidebarLocked) setSidebarCollapsed(false);
    };
    applySidebar();
    window.addEventListener("resize", applySidebar);
    return () => window.removeEventListener("resize", applySidebar);
  }, [sidebarLocked]);

  const handleLogout = () => {
    localStorage.removeItem("vyoops_token");
    setUser(null);
  };

  const handleTestConnection = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setTestingServerId(id);
    try {
      const res = await api.testConnection(id);
      alert(res.success ? `SSH Connection Successful!\nOS: ${res.message}` : `Connection Failed: ${res.message}`);
      loadData();
    } catch (err: any) {
      alert("Test failed: " + err.message);
    } finally {
      setTestingServerId(null);
    }
  };

  const handleDeleteServer = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Are you sure you want to delete this server?")) return;
    try {
      await api.deleteServer(id);
      if (selectedServer?.id === id) setSelectedServer(null);
      loadData();
    } catch (err: any) {
      alert("Delete failed: " + err.message);
    }
  };

  if (authLoading) {
    return (
      <div className="h-screen w-full bg-[#05070c] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-cyan-400" />
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        onSuccess={(token, authUser) => {
          localStorage.setItem("vyoops_token", token);
          setUser(authUser);
        }}
      />
    );
  }

  const onlineCount = servers.filter((s) => s.status === "online").length;

  const navItemClass = (tab: NavTab) =>
    `w-full flex items-center ${sidebarCollapsed ? "justify-center px-2" : "gap-3 px-3"} py-2 rounded-xl text-xs font-medium transition-all ${
      activeTab === tab
        ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shadow-[0_0_14px_rgba(6,182,212,0.12)]"
        : "text-zinc-400 hover:text-zinc-100 hover:bg-white/5 border border-transparent"
    }`;

  const toggleSidebar = () => {
    setSidebarCollapsed((current) => !current);
    setSidebarLocked(true);
  };

  return (
    <div className="flex h-screen bg-[#05070c] text-zinc-100 font-sans overflow-hidden relative">
      {/* Ambient Sci-Fi Background Glows */}
      <div className="fixed top-0 left-64 w-96 h-96 bg-cyan-500/5 rounded-full blur-[130px] pointer-events-none" />
      <div className="fixed bottom-0 right-0 w-96 h-96 bg-violet-600/5 rounded-full blur-[130px] pointer-events-none" />

      {/* Enterprise Sidebar (Reference 1 Hierarchy + Reference 2 Glass) */}
      <aside className={`${sidebarCollapsed ? "w-[76px]" : "w-64"} glass-panel border-r border-white/10 flex flex-col justify-between shrink-0 z-10 transition-all duration-300`}>
        <div className="overflow-y-auto">
          {/* Brand Logo */}
          <div className={`border-b border-white/10 flex items-center ${sidebarCollapsed ? "justify-center p-4" : "justify-between p-5"}`}>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/25">
                <Shield className="w-4 h-4 text-white" />
              </div>
              {!sidebarCollapsed && (
                <div>
                  <h1 className="font-bold text-sm tracking-tight text-white flex items-center gap-1.5">
                    VyoOps <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-mono">HUB</span>
                  </h1>
                  <p className="text-[10px] text-zinc-500 uppercase tracking-widest font-mono">Enterprise</p>
                </div>
              )}
            </div>
          </div>

          <nav className="p-3 space-y-5">
            <div>
              {!sidebarCollapsed && (
                <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  PLATFORM
                </div>
              )}
              <div className="space-y-0.5">
                <button title="Overview" onClick={() => setActiveTab("overview")} className={navItemClass("overview")}>
                  <LayoutGrid className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Overview</span>}
                </button>
                <button title="Projects" onClick={() => setActiveTab("projects")} className={navItemClass("projects")}>
                  <FolderKanban className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Projects</span>}
                </button>
                <button title="Servers" onClick={() => setActiveTab("servers")} className={navItemClass("servers")}>
                  <Server className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Servers</span>}
                  {!sidebarCollapsed && (
                    <span className="ml-auto text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/5 text-zinc-400">
                      {servers.length}
                    </span>
                  )}
                </button>
                <button title="Deployments" onClick={() => setActiveTab("deployments")} className={navItemClass("deployments")}>
                  <Rocket className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Deployments</span>}
                </button>
                <button title="Domains" onClick={() => setActiveTab("domains")} className={navItemClass("domains")}>
                  <Globe className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Domains</span>}
                </button>
                <button title="Monitoring" onClick={() => setActiveTab("monitoring")} className={navItemClass("monitoring")}>
                  <Activity className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Monitoring</span>}
                </button>
              </div>
            </div>

            <div>
              {!sidebarCollapsed && (
                <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  CONFIGURATION
                </div>
              )}
              <div className="space-y-0.5">
                <button title="Git Integrations" onClick={() => setActiveTab("git")} className={navItemClass("git")}>
                  <GitBranch className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Git Integrations</span>}
                </button>
                <button title="Registries" onClick={() => setActiveTab("registries")} className={navItemClass("registries")}>
                  <Package className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Registries</span>}
                  {!sidebarCollapsed && (
                    <span className="ml-auto text-[9px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 border border-zinc-700">
                      SOON
                    </span>
                  )}
                </button>
                <button title="Settings" onClick={() => setActiveTab("settings")} className={navItemClass("settings")}>
                  <Settings className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Settings</span>}
                </button>
              </div>
            </div>

            <div>
              {!sidebarCollapsed && (
                <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  HELP
                </div>
              )}
              <div className="space-y-0.5">
                <button title="Docs" onClick={() => setActiveTab("docs")} className={navItemClass("docs")}>
                  <BookOpen className="w-4 h-4" />
                  {!sidebarCollapsed && <span>Docs</span>}
                </button>
              </div>
            </div>
          </nav>
        </div>

        <div className="p-3 border-t border-white/10 space-y-2.5">
          <button
            onClick={() => setIsVaultOpen(true)}
            title="AES-256 Vault"
            className={`w-full flex items-center ${sidebarCollapsed ? "justify-center px-2" : "justify-between px-3"} py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 text-xs transition-colors`}
          >
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              {!sidebarCollapsed && <span>AES-256 Vault</span>}
            </div>
            {!sidebarCollapsed && <span className="text-[10px] font-mono text-zinc-400">{credentials.length}</span>}
          </button>

          <div className="pt-2 border-t border-white/10">
            <div className={`flex items-center ${sidebarCollapsed ? "justify-center" : "gap-2.5 px-2"} py-1.5`}>
              <div className="w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 flex items-center justify-center font-bold text-xs shrink-0">
                {user.name.charAt(0).toUpperCase()}
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-zinc-100 truncate">{user.name}</div>
                  <div className="text-[11px] text-zinc-400 truncate">{user.email}</div>
                </div>
              )}
            </div>
            <button
              onClick={handleLogout}
              title="Log out"
              className="w-full mt-1.5 flex items-center justify-center gap-2 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-red-300 hover:bg-red-500/10 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              {!sidebarCollapsed && <span>Log out</span>}
            </button>
            <button
              onClick={toggleSidebar}
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="w-full mt-2 flex items-center justify-center gap-2 py-2 rounded-lg text-xs text-zinc-400 hover:text-cyan-200 hover:bg-white/5 border border-white/10 transition-colors"
            >
              {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
              {!sidebarCollapsed && <span>Collapse</span>}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden z-10">
        {/* Top Header */}
        <header className="h-14 glass-panel border-b border-white/10 px-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-4">
            <button
              onClick={toggleSidebar}
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-400 hover:text-zinc-200 transition-colors lg:hidden"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
            {(activeTab === "terminal" || activeTab === "files") && (
              <button
                onClick={() => setActiveTab("servers")}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 text-xs transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
            )}
            <h2 className="font-semibold text-zinc-100 text-sm capitalize">
              {activeTab === "servers" && "Server Infrastructure"}
              {activeTab === "terminal" && "Web SSH Session"}
              {activeTab === "files" && "SFTP Remote File Explorer"}
              {activeTab === "deployments" && "OneDeploy Git CI/CD Automation"}
              {activeTab === "overview" && "Cluster Overview"}
              {activeTab === "projects" && "Projects Workspace"}
              {activeTab === "domains" && "Domains & SSL Routes"}
              {activeTab === "monitoring" && "Real-Time Monitoring"}
              {activeTab === "git" && "Git Integrations"}
              {activeTab === "registries" && "Container Registries"}
              {activeTab === "settings" && "Platform Settings"}
              {activeTab === "docs" && "Documentation"}
            </h2>

            {(activeTab === "terminal" || activeTab === "files") && servers.length > 0 && (
              <div className="flex items-center gap-2 pl-4 border-l border-white/10 text-xs">
                <span className="text-zinc-500">Target Node:</span>
                <select
                  value={selectedServer?.id || ""}
                  onChange={(e) => {
                    const found = servers.find((s) => s.id === parseInt(e.target.value));
                    if (found) setSelectedServer(found);
                  }}
                  className="bg-zinc-900/80 border border-white/10 rounded-lg px-2.5 py-1 text-zinc-200 text-xs focus:outline-none"
                >
                  {servers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.username}@{s.host})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={loadData}
              title="Refresh All Data"
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-cyan-400" : ""}`} />
            </button>
            <button
              onClick={() => setIsAddServerOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white rounded-lg text-xs font-semibold shadow-lg shadow-cyan-500/20 transition-all"
            >
              <Plus className="w-3.5 h-3.5" /> Add Server
            </button>
          </div>
        </header>

        {/* Tab Viewport */}
        <main className="flex-1 overflow-y-auto p-6">
          <AnimatePresence mode="wait">
            {(activeTab === "servers" || activeTab === "overview") && (
              <motion.div
                key="servers-view"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="space-y-6 max-w-7xl mx-auto"
              >
                {/* Quick Metrics Bar */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="glass-card neon-border p-4 rounded-2xl flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-cyan-500/15 text-cyan-400 flex items-center justify-center shrink-0">
                      <Server className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs text-zinc-400 font-medium">Total Servers</div>
                      <div className="text-xl font-bold text-white mt-0.5">{servers.length}</div>
                    </div>
                  </div>

                  <div className="glass-card neon-border p-4 rounded-2xl flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
                      <Activity className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs text-zinc-400 font-medium">Nodes Online</div>
                      <div className="text-xl font-bold text-white mt-0.5">
                        {onlineCount} <span className="text-xs text-zinc-500 font-normal">/ {servers.length}</span>
                      </div>
                    </div>
                  </div>

                  <div className="glass-card neon-border p-4 rounded-2xl flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-violet-500/15 text-violet-400 flex items-center justify-center shrink-0">
                      <Boxes className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs text-zinc-400 font-medium">Vault Secrets</div>
                      <div className="text-xl font-bold text-white mt-0.5">{credentials.length}</div>
                    </div>
                  </div>

                  <div className="glass-card neon-border p-4 rounded-2xl flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                      <Shield className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs text-zinc-400 font-medium">Security Vault</div>
                      <div className="text-xs font-bold text-emerald-400 mt-1">AES-GCM 256 ACTIVE</div>
                    </div>
                  </div>
                </div>

                {/* Servers Grid */}
                <div>
                  <h3 className="font-semibold text-zinc-200 text-sm mb-4">Managed Servers</h3>

                  {servers.length === 0 ? (
                    <div className="p-12 text-center glass-card rounded-2xl">
                      <Server className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
                      <h4 className="text-zinc-300 font-semibold text-base">No Servers Configured</h4>
                      <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
                        Add your remote VPS or local Linux servers to open interactive SSH terminals, explore remote files, and run CI/CD deployments.
                      </p>
                      <button
                        onClick={() => setIsAddServerOpen(true)}
                        className="mt-4 px-4 py-2 bg-gradient-to-r from-cyan-600 to-indigo-600 text-white rounded-xl text-xs font-semibold shadow-lg"
                      >
                        Add First Server
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                      {servers.map((server) => {
                        const isTesting = testingServerId === server.id;
                        const isSelected = selectedServer?.id === server.id;

                        return (
                          <motion.div
                            key={server.id}
                            whileHover={{ y: -2 }}
                            transition={{ duration: 0.18 }}
                            className={`glass-card rounded-2xl p-5 flex flex-col justify-between transition-all ${
                              isSelected ? "neon-border" : "border border-white/10 hover:border-white/20"
                            }`}
                          >
                            <div>
                              <div className="flex items-start justify-between">
                                <div>
                                  <h4 className="font-bold text-zinc-100 text-base">{server.name}</h4>
                                  <div className="text-xs font-mono text-zinc-400 mt-0.5">
                                    {server.username}@{server.host}:{server.port}
                                  </div>
                                </div>
                                <span
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                                    server.status === "online"
                                      ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                                      : server.status === "offline"
                                      ? "bg-red-500/10 text-red-400 border border-red-500/30"
                                      : "bg-zinc-800 text-zinc-400 border border-zinc-700"
                                  }`}
                                >
                                  {server.status === "online" && <CheckCircle2 className="w-3 h-3" />}
                                  {server.status === "offline" && <XCircle className="w-3 h-3" />}
                                  {server.status === "unknown" && <HelpCircle className="w-3 h-3" />}
                                  <span className="capitalize">{server.status}</span>
                                </span>
                              </div>

                              <div className="mt-4 flex items-center gap-2 text-[11px] text-zinc-400">
                                <span className="px-2 py-0.5 rounded bg-black/40 border border-white/10 font-mono">
                                  Auth: {server.auth_type}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-black/40 border border-white/10">
                                  {server.group || "Default"}
                                </span>
                              </div>

                              {server.os_info && (
                                <div className="mt-3 text-[11px] text-zinc-400 font-mono bg-black/40 p-2 rounded-lg border border-white/10 truncate">
                                  {server.os_info}
                                </div>
                              )}
                            </div>

                            <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => {
                                    setSelectedServer(server);
                                    setActiveTab("terminal");
                                  }}
                                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white text-xs font-medium transition-all"
                                >
                                  <TerminalSquare className="w-3.5 h-3.5" /> SSH Terminal
                                </button>
                                <button
                                  onClick={() => {
                                    setSelectedServer(server);
                                    setActiveTab("files");
                                  }}
                                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-300 text-xs font-medium transition-colors"
                                >
                                  <FolderTree className="w-3.5 h-3.5" /> Files
                                </button>
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  onClick={(e) => handleTestConnection(server.id, e)}
                                  disabled={isTesting}
                                  className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-cyan-300 transition-colors"
                                  title="Test SSH Connection"
                                >
                                  <Activity className={`w-4 h-4 ${isTesting ? "animate-spin text-cyan-400" : ""}`} />
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingServer(server);
                                    setIsAddServerOpen(true);
                                  }}
                                  className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-cyan-300 transition-colors"
                                  title="Edit Server"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={(e) => handleDeleteServer(server.id, e)}
                                  className="p-1.5 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-red-400 transition-colors"
                                  title="Delete Server"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {activeTab === "files" && (
              <motion.div
                key="files-view"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="max-w-7xl mx-auto space-y-4"
              >
                {!selectedServer ? (
                  <div className="p-12 text-center glass-card rounded-2xl">
                    <FolderTree className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
                    <h4 className="text-zinc-300 font-semibold text-base">Select a Server to Explore Files</h4>
                  </div>
                ) : (
                  <FileManager serverId={selectedServer.id} serverName={selectedServer.name} />
                )}
              </motion.div>
            )}

            {(activeTab === "deployments" || activeTab === "projects") && (
              <motion.div
                key="deployments-view"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="max-w-7xl mx-auto"
              >
                <DeploymentsManager servers={servers} />
              </motion.div>
            )}

            {activeTab === "monitoring" && (
              <motion.div
                key="monitoring-view"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
              >
                <MonitoringDashboard servers={servers} />
              </motion.div>
            )}

            {["domains", "git", "registries", "settings", "docs"].includes(activeTab) && (
              <motion.div
                key="placeholder-view"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="max-w-4xl mx-auto glass-card neon-border rounded-2xl p-10 text-center"
              >
                <Shield className="w-10 h-10 text-cyan-400 mx-auto mb-3" />
                <h3 className="text-lg font-bold text-white capitalize">{activeTab} Module</h3>
                <p className="text-xs text-zinc-400 mt-1.5 max-w-md mx-auto">
                  This enterprise module is wired into the navigation hierarchy and will be activated in the upcoming phases.
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Persistent Web SSH Terminal (always mounted when server selected) */}
          <div className={activeTab === "terminal" ? "w-full space-y-4" : "hidden"}>
            {!selectedServer ? (
              <div className="p-12 text-center glass-card rounded-2xl">
                <TerminalSquare className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
                <h4 className="text-zinc-300 font-semibold text-base">Select a Server to Connect</h4>
                <p className="text-xs text-zinc-500 mt-1">Choose a configured server from the Servers tab.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
                <div className="lg:col-span-3">
                  <Terminal
                    serverId={selectedServer.id}
                    serverName={selectedServer.name}
                    host={selectedServer.host}
                    username={selectedServer.username}
                  />
                </div>
                <div className="lg:col-span-1">
                  <ServerMetrics serverId={selectedServer.id} />
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Modals */}
      <AddServerModal
        isOpen={isAddServerOpen}
        onClose={() => {
          setIsAddServerOpen(false);
          setEditingServer(null);
        }}
        onSuccess={loadData}
        credentials={credentials}
        editingServer={editingServer}
      />

      <VaultModal
        isOpen={isVaultOpen}
        onClose={() => setIsVaultOpen(false)}
        credentials={credentials}
        onRefresh={loadData}
      />
    </div>
  );
}
