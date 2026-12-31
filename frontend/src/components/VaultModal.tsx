"use client";

import React, { useState } from "react";
import { api, CredentialItem } from "@/lib/api";
import { ShieldCheck, KeyRound, Lock, Trash2, Plus, X, Loader2 } from "lucide-react";

interface VaultModalProps {
  isOpen: boolean;
  onClose: () => void;
  credentials: CredentialItem[];
  onRefresh: () => void;
}

export default function VaultModal({ isOpen, onClose, credentials, onRefresh }: VaultModalProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState<"password" | "ssh_key">("ssh_key");
  const [secret, setSecret] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await api.createCredential({
        name,
        type,
        secret,
        passphrase: passphrase || undefined,
      });
      setName("");
      setSecret("");
      setPassphrase("");
      setShowAddForm(false);
      onRefresh();
    } catch (err: any) {
      alert("Failed to save secret: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to delete this secret from the vault?")) return;
    try {
      await api.deleteCredential(id);
      onRefresh();
    } catch (err: any) {
      alert("Delete failed: " + err.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-zinc-900 border border-zinc-700 w-full max-w-xl rounded-xl shadow-2xl p-6 overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-indigo-400" />
            <div>
              <h3 className="font-bold text-white text-base">AES-256 Credentials Vault</h3>
              <p className="text-[11px] text-zinc-400">Encrypted on rest using AES-GCM 256-bit cryptography</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-zinc-400 hover:text-zinc-200 rounded-md">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto my-4 space-y-4">
          {!showAddForm ? (
            <div>
              <div className="flex justify-between items-center mb-3">
                <span className="text-xs text-zinc-400 uppercase tracking-wider font-semibold">
                  Stored Secrets ({credentials.length})
                </span>
                <button
                  onClick={() => setShowAddForm(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-medium transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Secret
                </button>
              </div>

              {credentials.length === 0 ? (
                <div className="py-12 text-center text-sm text-zinc-500">
                  No credentials stored in vault yet.
                </div>
              ) : (
                <div className="divide-y divide-zinc-800/60 border border-zinc-800 rounded-lg overflow-hidden">
                  {credentials.map((cred) => (
                    <div
                      key={cred.id}
                      className="flex items-center justify-between p-3 bg-zinc-950/40 hover:bg-zinc-800/40 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        {cred.type === "ssh_key" ? (
                          <KeyRound className="w-4 h-4 text-amber-400" />
                        ) : (
                          <Lock className="w-4 h-4 text-indigo-400" />
                        )}
                        <div>
                          <div className="text-sm font-medium text-zinc-200">{cred.name}</div>
                          <div className="text-xs text-zinc-500 capitalize">{cred.type.replace("_", " ")}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[11px] text-zinc-500">
                          {new Date(cred.created_at).toLocaleDateString()}
                        </span>
                        <button
                          onClick={() => handleDelete(cred.id)}
                          className="p-1 text-zinc-500 hover:text-red-400 rounded transition-colors"
                          title="Delete secret"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleCreate} className="space-y-4 bg-zinc-950/60 p-4 rounded-xl border border-zinc-800">
              <h4 className="text-sm font-semibold text-zinc-200">New Vault Secret</h4>
              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1">Secret Label</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Production Keypair"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1">Secret Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setType("ssh_key")}
                    className={`py-1.5 px-3 rounded-lg text-xs font-medium border flex items-center justify-center gap-2 ${
                      type === "ssh_key"
                        ? "bg-indigo-600/20 border-indigo-500 text-indigo-300"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    <KeyRound className="w-3.5 h-3.5" /> SSH Private Key
                  </button>
                  <button
                    type="button"
                    onClick={() => setType("password")}
                    className={`py-1.5 px-3 rounded-lg text-xs font-medium border flex items-center justify-center gap-2 ${
                      type === "password"
                        ? "bg-indigo-600/20 border-indigo-500 text-indigo-300"
                        : "bg-zinc-900 border-zinc-800 text-zinc-400"
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" /> Root / SSH Password
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1">
                  {type === "ssh_key" ? "Private Key Content (PEM / RSA / ED25519)" : "Password"}
                </label>
                {type === "ssh_key" ? (
                  <textarea
                    rows={5}
                    required
                    placeholder="-----BEGIN OPENSSH PRIVATE KEY-----..."
                    value={secret}
                    onChange={(e) => setSecret(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg p-3 text-xs text-zinc-200 font-mono focus:outline-none focus:border-indigo-500"
                  />
                ) : (
                  <input
                    type="password"
                    required
                    value={secret}
                    onChange={(e) => setSecret(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500"
                  />
                )}
              </div>

              {type === "ssh_key" && (
                <div>
                  <label className="text-xs font-medium text-zinc-300 block mb-1">Key Passphrase (If encrypted)</label>
                  <input
                    type="password"
                    placeholder="Optional passphrase"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-300 text-xs font-medium"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium shadow-lg disabled:opacity-50"
                >
                  {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Encrypt & Save
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
