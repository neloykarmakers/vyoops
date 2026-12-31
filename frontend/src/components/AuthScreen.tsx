"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import { api, API_BASE_URL, AuthUser } from "@/lib/api";
import { Shield, GitBranch, Mail, Lock, User, ArrowRight, Loader2, Sparkles } from "lucide-react";

interface AuthScreenProps {
  onSuccess: (token: string, user: AuthUser) => void;
}

export default function AuthScreen({ onSuccess }: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res =
        mode === "register"
          ? await api.register({ name, email, password })
          : await api.login({ email, password });
      onSuccess(res.access_token, res.user);
    } catch (err: any) {
      setError(err.message || "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#05070c] relative flex items-center justify-center p-4 overflow-hidden">
      {/* Ambient Sci-Fi Glows */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-cyan-500/15 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-violet-600/15 rounded-full blur-[120px] pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="w-full max-w-md glass-card neon-border rounded-2xl p-7 relative z-10"
      >
        {/* Brand Header */}
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-cyan-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/25">
            <Shield className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
              VyoOps <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-mono">ENTERPRISE</span>
            </h1>
            <p className="text-xs text-zinc-400">Unified Server &amp; Automated CI/CD Hub</p>
          </div>
        </div>

        {/* OAuth Priority Buttons */}
        <div className="space-y-2.5 mb-5">
          <a
            href={`${API_BASE_URL}/api/v1/auth/github`}
            className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 font-semibold text-xs transition-all shadow-lg"
          >
            <GitBranch className="w-4 h-4" />
            Continue with GitHub
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-900 text-cyan-300 font-mono ml-1">Priority</span>
          </a>

          <a
            href={`${API_BASE_URL}/api/v1/auth/google`}
            className="w-full flex items-center justify-center gap-2.5 py-2.5 px-4 rounded-xl bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-100 font-medium text-xs transition-all"
          >
            <Sparkles className="w-4 h-4 text-cyan-400" />
            Continue with Google
          </a>
        </div>

        <div className="relative flex items-center justify-center my-5">
          <div className="border-t border-zinc-800 w-full" />
          <span className="bg-[#0b0f18] px-3 text-[11px] text-zinc-500 uppercase tracking-wider font-mono">
            or with email
          </span>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-950/40 border border-red-500/30 text-red-300 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === "register" && (
            <div>
              <label className="text-xs font-medium text-zinc-300 block mb-1">Full Name</label>
              <div className="relative">
                <User className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  required
                  placeholder="Neloy Karmaker"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-zinc-950/70 border border-zinc-800 focus:border-cyan-500 rounded-xl pl-9 pr-3 py-2 text-sm text-zinc-100 focus:outline-none transition-colors"
                />
              </div>
            </div>
          )}

          <div>
            <label className="text-xs font-medium text-zinc-300 block mb-1">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
              <input
                type="email"
                required
                placeholder="you@domain.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-zinc-950/70 border border-zinc-800 focus:border-cyan-500 rounded-xl pl-9 pr-3 py-2 text-sm text-zinc-100 focus:outline-none transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-zinc-300 block mb-1">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
              <input
                type="password"
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-zinc-950/70 border border-zinc-800 focus:border-cyan-500 rounded-xl pl-9 pr-3 py-2 text-sm text-zinc-100 focus:outline-none transition-colors"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white font-semibold text-xs shadow-lg shadow-cyan-500/20 transition-all disabled:opacity-50 mt-2"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
            {mode === "login" ? "Sign In to VyoOps" : "Create Enterprise Account"}
          </button>
        </form>

        <div className="mt-5 text-center text-xs text-zinc-400">
          {mode === "login" ? (
            <>
              Don&apos;t have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className="text-cyan-400 hover:text-cyan-300 font-medium"
              >
                Sign Up
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className="text-cyan-400 hover:text-cyan-300 font-medium"
              >
                Sign In
              </button>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
