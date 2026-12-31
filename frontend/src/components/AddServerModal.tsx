"use client";

import React, { useState, useEffect } from "react";
import { api, CredentialItem, ServerItem } from "@/lib/api";
import { Server, KeyRound, Lock, X, Loader2, Info, ShieldOff, AlertTriangle, ChevronDown } from "lucide-react";

interface AddServerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  credentials: CredentialItem[];
  editingServer?: ServerItem | null;
}

const SERVER_PRESETS = [
  { id: "aws_ubuntu", label: "AWS EC2 (Ubuntu)", username: "ubuntu", auth_type: "key", group: "AWS" },
  { id: "aws_amazon", label: "AWS EC2 (Amazon Linux)", username: "ec2-user", auth_type: "key", group: "AWS" },
  { id: "aws_debian", label: "AWS EC2 (Debian)", username: "admin", auth_type: "key", group: "AWS" },
  { id: "gcp", label: "Google Cloud (GCP)", username: "ubuntu", auth_type: "key", group: "GCP" },
  { id: "digitalocean", label: "DigitalOcean / Vultr / Hetzner", username: "root", auth_type: "key", group: "Cloud VPS" },
  { id: "custom", label: "Custom / Local Linux VPS", username: "root", auth_type: "password", group: "Default" },
];

export default function AddServerModal({ isOpen, onClose, onSuccess, credentials, editingServer }: AddServerModalProps) {
  const [serverPreset, setServerPreset] = useState("custom");
  const [formData, setFormData] = useState({
    name: "",
    host: "",
    port: 22,
    username: "root",
    auth_type: "password",
    credential_id: "",
    password: "",
    private_key: "",
    group: "Default",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revokeConfirmId, setRevokeConfirmId] = useState<number | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [showUserDropdown, setShowUserDropdown] = useState(false);

  useEffect(() => {
    if (editingServer) {
      setFormData({
        name: editingServer.name,
        host: editingServer.host,
        port: editingServer.port,
        username: editingServer.username,
        auth_type: editingServer.auth_type,
        credential_id: editingServer.credential_id ? String(editingServer.credential_id) : "",
        password: "",
        private_key: "",
        group: editingServer.group || "Default",
      });
    } else {
      setFormData({
        name: "",
        host: "",
        port: 22,
        username: "root",
        auth_type: "password",
        credential_id: "",
        password: "",
        private_key: "",
        group: "Default",
      });
    }
    setError(null);
  }, [editingServer, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const payload: any = {
        name: formData.name,
        host: formData.host,
        port: Number(formData.port),
        username: formData.username,
        auth_type: formData.auth_type,
        group: formData.group || "Default",
      };

      if (formData.credential_id) {
        payload.credential_id = Number(formData.credential_id);
      } else {
        if (formData.auth_type === "password" && formData.password) {
          payload.password = formData.password;
        } else if (formData.auth_type === "key" && formData.private_key) {
          payload.private_key = formData.private_key;
        }
      }

      if (editingServer) {
        await api.updateServer(editingServer.id, payload);
      } else {
        await api.createServer(payload);
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err.message || "Failed to add server");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-zinc-900 border border-zinc-700 w-full max-w-lg rounded-xl shadow-2xl p-6 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Server className="w-5 h-5 text-indigo-400" />
            <h3 className="font-bold text-white text-base">
              {editingServer ? "Edit Server Configuration" : "Add Remote VPS / Server"}
            </h3>
          </div>
          <button onClick={onClose} className="p-1 text-zinc-400 hover:text-zinc-200 rounded-md">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 text-xs text-red-300 bg-red-950/30 border border-red-800 rounded-lg">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {!editingServer && (
            <div>
              <label className="text-xs font-medium text-zinc-300 block mb-1">Server Provider / OS Type</label>
              <select
                value={serverPreset}
                onChange={(e) => {
                  const presetId = e.target.value;
                  setServerPreset(presetId);
                  const found = SERVER_PRESETS.find((p) => p.id === presetId);
                  if (found) {
                    setFormData((prev) => ({
                      ...prev,
                      username: found.username,
                      auth_type: found.auth_type,
                      group: found.group,
                    }));
                  }
                }}
                className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500"
              >
                {SERVER_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — (default: {p.username})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-zinc-300 block mb-1">Server Label / Name</label>
            <input
              type="text"
              required
              placeholder="e.g. Production Ubuntu Node 1"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="text-xs font-medium text-zinc-300 block mb-1">Host / IP Address</label>
              <input
                type="text"
                required
                placeholder="192.168.1.100 or vps.example.com"
                value={formData.host}
                onChange={(e) => setFormData({ ...formData, host: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 font-mono text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-300 block mb-1">SSH Port</label>
              <input
                type="number"
                required
                value={formData.port}
                onChange={(e) => setFormData({ ...formData, port: parseInt(e.target.value) || 22 })}
                className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 font-mono text-xs focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="relative">
              <label className="text-xs font-medium text-zinc-300 block mb-1">SSH Username</label>
              <div className="relative flex items-center">
                <input
                  type="text"
                  required
                  value={formData.username}
                  onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                  onFocus={() => setShowUserDropdown(true)}
                  onBlur={() => setTimeout(() => setShowUserDropdown(false), 150)}
                  placeholder="ubuntu or root"
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg pl-3 pr-8 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => setShowUserDropdown((v) => !v)}
                  className="absolute right-2 text-zinc-400 hover:text-zinc-200 p-0.5"
                  tabIndex={-1}
                >
                  <ChevronDown className={`w-4 h-4 transition-transform ${showUserDropdown ? "rotate-180" : ""}`} />
                </button>
              </div>
              {showUserDropdown && (
                <div className="absolute left-0 right-0 mt-1 bg-zinc-950 border border-zinc-700 rounded-lg shadow-xl z-30 overflow-hidden py-1">
                  {[
                    { name: "ubuntu", desc: "AWS / GCP Ubuntu" },
                    { name: "root", desc: "VPS / DigitalOcean" },
                    { name: "ec2-user", desc: "Amazon Linux" },
                    { name: "admin", desc: "Debian" },
                    { name: "centos", desc: "CentOS" },
                  ].map((u) => (
                    <button
                      key={u.name}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setFormData({ ...formData, username: u.name });
                        setShowUserDropdown(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-1.5 text-xs hover:bg-zinc-800/80 transition-colors ${
                        formData.username === u.name ? "text-indigo-400 bg-indigo-500/10" : "text-zinc-200"
                      }`}
                    >
                      <span className="font-mono font-medium">{u.name}</span>
                      <span className="text-[10px] text-zinc-500">{u.desc}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className="text-xs font-medium text-zinc-300 block mb-1">Group / Tag</label>
              <input
                type="text"
                placeholder="Production, Staging, DB"
                value={formData.group}
                onChange={(e) => setFormData({ ...formData, group: e.target.value })}
                className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="pt-2">
            <label className="text-xs font-medium text-zinc-300 block mb-2">Authentication Method</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFormData({ ...formData, auth_type: "password" })}
                className={`py-2 px-3 rounded-lg text-xs font-medium border flex items-center justify-center gap-2 transition-all ${
                  formData.auth_type === "password"
                    ? "bg-indigo-600/20 border-indigo-500 text-indigo-300"
                    : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                }`}
              >
                <Lock className="w-3.5 h-3.5" /> Password
              </button>
              <button
                type="button"
                onClick={() => setFormData({ ...formData, auth_type: "key" })}
                className={`py-2 px-3 rounded-lg text-xs font-medium border flex items-center justify-center gap-2 transition-all ${
                  formData.auth_type === "key"
                    ? "bg-indigo-600/20 border-indigo-500 text-indigo-300"
                    : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" /> SSH Private Key
              </button>
            </div>
          </div>

          {/* Stored Credentials Select or direct entry */}
          {credentials.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 mb-1">
                <label className="text-xs font-medium text-zinc-300">Or Pick From Vault</label>
                <div className="relative group inline-flex items-center">
                  <Info className="w-3.5 h-3.5 text-zinc-400 hover:text-indigo-400 cursor-help" />
                  <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-1.5 w-60 p-2 rounded-lg bg-zinc-950 border border-zinc-700 text-[11px] text-zinc-300 shadow-xl opacity-0 pointer-events-none group-hover:opacity-100 transition-opacity z-50">
                    Revoked keys are immediately detached from servers and permanently auto-removed after 30 days.
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={formData.credential_id}
                  onChange={(e) => setFormData({ ...formData, credential_id: e.target.value })}
                  className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500"
                >
                  <option value="">-- Enter credentials directly below --</option>
                  {credentials.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.type})
                    </option>
                  ))}
                </select>
                {formData.credential_id && (
                  <button
                    type="button"
                    onClick={() => setRevokeConfirmId(Number(formData.credential_id))}
                    className="flex items-center gap-1 px-3 py-2 rounded-lg bg-red-950/60 hover:bg-red-900/70 border border-red-800/60 text-red-300 text-xs font-medium transition-colors shrink-0"
                    title="Revoke selected key"
                  >
                    <ShieldOff className="w-3.5 h-3.5" /> Revoke
                  </button>
                )}
              </div>
            </div>
          )}

          {!formData.credential_id && (
            <>
              {formData.auth_type === "password" ? (
                <div>
                  <label className="text-xs font-medium text-zinc-300 block mb-1">
                    SSH Password {editingServer && <span className="text-zinc-500">(Leave blank to keep existing)</span>}
                  </label>
                  <input
                    type="password"
                    required={!editingServer}
                    placeholder="Encrypted with AES-256 before storage"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              ) : (
                <div>
                  <label className="text-xs font-medium text-zinc-300 block mb-1">
                    SSH Private Key (PEM/OpenSSH) {editingServer && <span className="text-zinc-500">(Leave blank to keep existing)</span>}
                  </label>
                  <textarea
                    rows={4}
                    required={!editingServer}
                    placeholder="-----BEGIN OPENSSH PRIVATE KEY-----..."
                    value={formData.private_key}
                    onChange={(e) => setFormData({ ...formData, private_key: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg p-3 text-xs text-zinc-200 font-mono focus:outline-none focus:border-indigo-500"
                  />
                </div>
              )}
            </>
          )}

          <div className="flex justify-end gap-2 pt-4 border-t border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium shadow-lg disabled:opacity-50"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Server
            </button>
          </div>
        </form>
      </div>

      {/* Custom Revoke Confirmation Popup */}
      {revokeConfirmId !== null && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-red-500/40 w-full max-w-sm rounded-xl shadow-2xl p-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-9 h-9 rounded-full bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-400" />
              </div>
              <div>
                <h4 className="font-bold text-white text-sm">Revoke Vault Key?</h4>
                <p className="text-[11px] text-zinc-400">This action will take effect immediately</p>
              </div>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed bg-zinc-950/70 border border-zinc-800 rounded-lg p-3 mb-4">
              Revoking this key will immediately detach it from any server using it, and it will be permanently auto-removed after <strong className="text-red-300">30 days</strong>.
            </p>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={revoking}
                onClick={() => setRevokeConfirmId(null)}
                className="px-3.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={revoking}
                onClick={async () => {
                  setRevoking(true);
                  try {
                    await api.revokeCredential(revokeConfirmId);
                    setFormData({ ...formData, credential_id: "" });
                    setRevokeConfirmId(null);
                    onSuccess();
                  } catch (err: any) {
                    setError(err.message || "Failed to revoke key");
                    setRevokeConfirmId(null);
                  } finally {
                    setRevoking(false);
                  }
                }}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold shadow-lg shadow-red-600/20 transition-colors disabled:opacity-50"
              >
                {revoking && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                OK, Revoke
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
