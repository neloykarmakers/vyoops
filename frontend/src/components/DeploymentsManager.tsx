"use client";

import React, { useMemo, useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { api, DeploymentProject, DeploymentLog, ServerItem, GithubRepoItem, EnvInspectResult, API_BASE_URL, DeployLiveEvent } from "@/lib/api";
import {
  Rocket,
  GitBranch,
  Play,
  Copy,
  Check,
  CheckCircle2,
  XCircle,
  Plus,
  Loader2,
  Terminal,
  Circle,
} from "lucide-react";

interface DeploymentsManagerProps {
  servers: ServerItem[];
}

type StepStatus = "pending" | "running" | "success" | "error" | "waiting";

interface PipelineStep {
  id: string;
  title: string;
  status: StepStatus;
  message: string;
}

const STEP_DEFS: Array<{ id: string; title: string }> = [
  { id: "inspect", title: "Inspect repository" },
  { id: "env", title: "Environment values" },
  { id: "connect", title: "Connect to server" },
  { id: "clone", title: "Clone repository" },
  { id: "configure", title: "Write configuration" },
  { id: "detect", title: "Detect build" },
  { id: "build", title: "Build image" },
  { id: "start", title: "Start application" },
  { id: "verify", title: "Verify health" },
];

function emptySteps(): PipelineStep[] {
  return STEP_DEFS.map((step) => ({ ...step, status: "pending", message: "Waiting" }));
}

function parseEnvText(text: string): Record<string, string> {
  const parsed: Record<string, string> = {};
  text.split(/\r?\n/).forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || !line.includes("=")) return;
    const index = line.indexOf("=");
    const key = line.slice(0, index).trim();
    let value = line.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key) parsed[key] = value;
  });
  return parsed;
}

export default function DeploymentsManager({ servers }: DeploymentsManagerProps) {
  const [deployments, setDeployments] = useState<DeploymentProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [deployingId, setDeployingId] = useState<number | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [pipelineProject, setPipelineProject] = useState<DeploymentProject | null>(null);
  const [steps, setSteps] = useState<PipelineStep[]>(emptySteps());
  const [liveLine, setLiveLine] = useState("Ready to deploy");
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [envInspect, setEnvInspect] = useState<EnvInspectResult | null>(null);
  const [envValues, setEnvValues] = useState<Record<string, string>>({});
  const [envPaste, setEnvPaste] = useState("");
  const [savingEnv, setSavingEnv] = useState(false);
  const [pipelineDone, setPipelineDone] = useState(false);

  const [selectedProject, setSelectedProject] = useState<DeploymentProject | null>(null);
  const [logs, setLogs] = useState<DeploymentLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [githubRepos, setGithubRepos] = useState<GithubRepoItem[]>([]);
  const [formData, setFormData] = useState({
    name: "",
    repo_url: "",
    branch: "main",
    build_type: "auto",
    published_port: "",
    server_id: servers[0]?.id || 1,
  });

  const loadDeployments = async () => {
    setLoading(true);
    try {
      const data = await api.getDeployments();
      setDeployments(data);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDeployments();
    api.getGithubRepos().then(setGithubRepos).catch(() => setGithubRepos([]));
  }, []);

  const updateStep = (id: string, status: StepStatus, message: string) => {
    setSteps((current) =>
      current.map((step) => (step.id === id ? { ...step, status, message } : step))
    );
    setLiveLine(message);
  };

  const openEnvForm = (inspect: EnvInspectResult) => {
    const nextValues: Record<string, string> = {};
    [...inspect.fields]
      .sort((a, b) => Number(b.required) - Number(a.required))
      .forEach((field) => {
        nextValues[field.key] = field.filled && field.secret ? "" : field.suggested || "";
      });
    setEnvInspect(inspect);
    setEnvValues(nextValues);
    setEnvPaste("");
    updateStep("env", "waiting", "Enter the required values, then submit to continue");
  };

  const applyLiveEvent = (event: DeployLiveEvent) => {
    if (event.type === "step" && event.id) {
      const status = (event.status || "running") as StepStatus;
      updateStep(event.id, status, event.message || event.id);
      if (status === "error") setPipelineError(event.message || "This step failed");
    } else if (event.type === "log" && event.line) {
      setLiveLine(event.line);
    } else if (event.type === "needs_env" && event.inspect) {
      openEnvForm(event.inspect);
    } else if (event.type === "done") {
      setPipelineDone(true);
      if (event.status === "success") {
        setLiveLine("Deployment finished successfully");
      } else {
        setPipelineError(event.logs?.split("\n").filter(Boolean).slice(-1)[0] || "Deployment failed");
      }
    }
  };

  const runLiveDeploy = async (project: DeploymentProject) => {
    setDeployingId(project.id);
    setPipelineDone(false);
    setPipelineError(null);
    setEnvInspect(null);
    try {
      await api.startLiveDeployment(project.id, applyLiveEvent);
      await loadDeployments();
    } catch (err: any) {
      setPipelineError(err.message || "Deploy failed");
      setLiveLine(err.message || "Deploy failed");
      setPipelineDone(true);
    } finally {
      setDeployingId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createDeployment({
        ...formData,
        published_port: formData.published_port ? parseInt(formData.published_port) : null,
        server_id: parseInt(String(formData.server_id)),
      });
      setShowAddModal(false);
      setFormData({
        name: "",
        repo_url: "",
        branch: "main",
        build_type: "auto",
        published_port: "",
        server_id: servers[0]?.id || 1,
      });
      loadDeployments();
    } catch (err: any) {
      alert("Failed to create project: " + err.message);
    }
  };

  const handleDeploy = async (project: DeploymentProject) => {
    setPipelineProject(project);
    setSteps(
      emptySteps().map((step) =>
        step.id === "inspect" ? { ...step, status: "running", message: "Reading repository and environment" } : step
      )
    );
    setLiveLine("Reading repository and environment");
    setPipelineError(null);
    setPipelineDone(false);
    setEnvInspect(null);
    try {
      const inspect = await api.inspectDeploymentEnv(project.id);
      updateStep("inspect", "success", "Repository environment inspected");
      if (inspect.needs_input) {
        openEnvForm(inspect);
        return;
      }
      updateStep("env", "success", "Saved environment values are ready");
      await runLiveDeploy(project);
    } catch (err: any) {
      updateStep("inspect", "error", err.message || "Could not inspect repository");
      setPipelineError(err.message || "Could not inspect repository");
      setPipelineDone(true);
    }
  };

  const handleSaveEnvAndDeploy = async () => {
    if (!pipelineProject || !envInspect) return;
    const pasted = { ...envValues, ...parseEnvText(envPaste) };
    const missing = envInspect.fields
      .filter((field) => field.required)
      .filter((field) => {
        const value = (pasted[field.key] || "").trim();
        return !value && !field.filled;
      })
      .map((field) => field.key);
    if (missing.length > 0) {
      setPipelineError("Fill these required values first: " + missing.join(", "));
      return;
    }

    setSavingEnv(true);
    try {
      const saved = await api.saveDeploymentEnv(pipelineProject.id, {
        env_text: envPaste,
        values: pasted,
      });
      if (saved.needs_input) {
        openEnvForm(saved);
        setPipelineError("Fill these required values first: " + saved.missing.join(", "));
        return;
      }
      setEnvInspect(null);
      updateStep("env", "success", "Environment values saved");
      await runLiveDeploy(pipelineProject);
    } catch (err: any) {
      updateStep("env", "error", err.message || "Could not save environment values");
      setPipelineError(err.message || "Could not save environment values");
    } finally {
      setSavingEnv(false);
    }
  };

  const handleViewLogs = async (project: DeploymentProject) => {
    setSelectedProject(project);
    setLoadingLogs(true);
    try {
      const data = await api.getDeploymentLogs(project.id);
      setLogs(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingLogs(false);
    }
  };

  const handleCopyWebhook = (token: string) => {
    const url = `${API_BASE_URL}/api/v1/deployments/webhook/${token}`;
    navigator.clipboard.writeText(url);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 2000);
  };

  const activeStep = useMemo(
    () => steps.find((step) => step.status === "running" || step.status === "waiting" || step.status === "error") || steps[steps.length - 1],
    [steps]
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Rocket className="w-5 h-5 text-indigo-400" /> OneDeploy CI/CD Runner
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Deploy shows each step live. If a value is missing, the pipeline pauses for input and then continues.
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-2 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold shadow-lg shadow-indigo-600/20 transition-colors"
        >
          <Plus className="w-4 h-4" /> New Git App
        </button>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center text-zinc-500">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
        </div>
      ) : deployments.length === 0 ? (
        <div className="p-8 text-center bg-zinc-900 border border-zinc-800 rounded-xl">
          <Rocket className="w-8 h-8 text-zinc-600 mx-auto mb-2" />
          <h4 className="text-zinc-300 font-semibold text-sm">No Git Applications Configured</h4>
          <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
            Connect your first repository to automatically build and deploy Docker containers onto your VPS nodes.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {deployments.map((project) => {
            const isDeploying = deployingId === project.id;
            const targetServer = servers.find((s) => s.id === project.server_id);

            return (
              <div
                key={project.id}
                className="bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-xl p-5 shadow-lg flex flex-col justify-between transition-all"
              >
                <div>
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-semibold text-zinc-100 text-base">{project.name}</h3>
                      <div className="flex items-center gap-1.5 text-xs text-zinc-400 mt-1 font-mono">
                        <GitBranch className="w-3.5 h-3.5 text-indigo-400" />
                        <span>{project.branch}</span>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full capitalize ${
                        project.status === "running"
                          ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                          : project.status === "building"
                          ? "bg-amber-500/10 text-amber-400 border border-amber-500/20 animate-pulse"
                          : project.status === "failed"
                          ? "bg-red-500/10 text-red-400 border border-red-500/20"
                          : "bg-zinc-800 text-zinc-400 border border-zinc-700"
                      }`}
                    >
                      {project.status}
                    </span>
                  </div>

                  <div className="mt-4 space-y-2 text-xs text-zinc-400">
                    <div className="truncate font-mono text-[11px] bg-zinc-950/60 px-2.5 py-1.5 rounded border border-zinc-800/80">
                      {project.repo_url}
                    </div>

                    <div className="flex items-center justify-between text-zinc-500 text-[11px] pt-1">
                      <span>Server: <strong className="text-zinc-300 font-medium">{targetServer?.name || "Server #" + project.server_id}</strong></span>
                      <span>
                        {project.env_configured ? "Env: saved" : "Env: needed at deploy"}
                        {project.published_port ? ` · :${project.published_port}` : ""}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-3 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                  <button
                    onClick={() => handleCopyWebhook(project.webhook_token)}
                    className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors"
                    title="Copy Git Webhook URL"
                  >
                    {copiedToken === project.webhook_token ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Webhook
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleViewLogs(project)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs transition-colors"
                    >
                      <Terminal className="w-3.5 h-3.5" /> Logs
                    </button>

                    <button
                      onClick={() => handleDeploy(project)}
                      disabled={isDeploying}
                      className="flex items-center gap-1.5 px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-xs font-medium transition-colors disabled:opacity-50"
                    >
                      {isDeploying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                      Deploy
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-700 w-full max-w-lg rounded-xl shadow-2xl p-6">
            <h3 className="text-lg font-bold text-white mb-4">Connect New Git Application</h3>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1">Application Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. My Next.js Web App"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500"
                />
              </div>

              {githubRepos.length > 0 && (
                <div>
                  <label className="text-xs font-medium text-zinc-300 block mb-1">GitHub Repository</label>
                  <select
                    value={formData.repo_url}
                    onChange={(e) => {
                      const selected = githubRepos.find((repo) => repo.clone_url === e.target.value);
                      setFormData({
                        ...formData,
                        repo_url: e.target.value,
                        branch: selected?.default_branch || formData.branch,
                        name: formData.name || selected?.full_name.split("/")[1] || "",
                      });
                    }}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 font-mono text-xs focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">Select a repository</option>
                    {githubRepos.map((repo) => (
                      <option key={repo.full_name} value={repo.clone_url}>
                        {repo.full_name}{repo.private ? " (private)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1">Git Repository Clone URL</label>
                <input
                  type="text"
                  required
                  placeholder="https://github.com/user/repo.git"
                  value={formData.repo_url}
                  onChange={(e) => setFormData({ ...formData, repo_url: e.target.value })}
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 font-mono text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-zinc-300 block mb-1">Branch</label>
                  <input
                    type="text"
                    value={formData.branch}
                    onChange={(e) => setFormData({ ...formData, branch: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 font-mono text-xs focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-300 block mb-1">Target VPS Server</label>
                  <select
                    value={formData.server_id}
                    onChange={(e) => setFormData({ ...formData, server_id: parseInt(e.target.value) })}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500"
                  >
                    {servers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.host})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-zinc-300 block mb-1">Build Strategy</label>
                  <select
                    value={formData.build_type}
                    onChange={(e) => setFormData({ ...formData, build_type: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="auto">Auto-detect</option>
                    <option value="dockerfile">Dockerfile</option>
                    <option value="docker-compose">docker-compose.yml</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-300 block mb-1">Host Port (Optional)</label>
                  <input
                    type="number"
                    placeholder="e.g. 3200"
                    value={formData.published_port}
                    onChange={(e) => setFormData({ ...formData, published_port: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-200 font-mono text-xs focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-zinc-800">
                <button type="button" onClick={() => setShowAddModal(false)} className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-medium">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium shadow-lg">
                  Save & Setup Runner
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <AnimatePresence>
        {pipelineProject && (
          <motion.div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12 }}
              className="bg-zinc-900 border border-zinc-700 w-full max-w-3xl rounded-2xl shadow-2xl p-6 max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-start justify-between gap-4 mb-4">
                <div>
                  <h3 className="text-lg font-bold text-white">{pipelineProject.name} deploy pipeline</h3>
                  <p className="text-xs text-zinc-400 mt-1">Each step finishes before the next one starts.</p>
                </div>
                <button
                  onClick={() => {
                    if (deployingId || savingEnv) return;
                    setPipelineProject(null);
                  }}
                  className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-300 hover:text-white text-xs"
                >
                  Close
                </button>
              </div>

              <div className="mb-4 glass-card rounded-xl px-3 py-2.5 flex items-center gap-3 overflow-hidden">
                <span className={`h-2.5 w-2.5 rounded-full ${pipelineError ? "bg-red-400" : pipelineDone ? "bg-emerald-400" : "bg-cyan-400 animate-pulse"}`} />
                <motion.div key={liveLine} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} className="text-xs font-mono text-cyan-100 truncate">
                  {activeStep?.title}: {liveLine}
                </motion.div>
              </div>

              <div className="space-y-2">
                {steps.map((step, index) => (
                  <motion.div
                    key={step.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.03 }}
                    className={`flex items-start gap-3 rounded-xl border px-3 py-2.5 ${
                      step.status === "error"
                        ? "border-red-500/40 bg-red-500/10"
                        : step.status === "success"
                        ? "border-emerald-500/30 bg-emerald-500/5"
                        : step.status === "running" || step.status === "waiting"
                        ? "border-cyan-500/40 bg-cyan-500/10"
                        : "border-zinc-800 bg-zinc-950/40"
                    }`}
                  >
                    <div className="mt-0.5">
                      {step.status === "success" ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      ) : step.status === "error" ? (
                        <XCircle className="w-4 h-4 text-red-400" />
                      ) : step.status === "running" || step.status === "waiting" ? (
                        <Loader2 className="w-4 h-4 text-cyan-300 animate-spin" />
                      ) : (
                        <Circle className="w-4 h-4 text-zinc-600" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-zinc-100 font-medium">{step.title}</div>
                      <div className={`text-[11px] mt-0.5 ${step.status === "error" ? "text-red-300" : "text-zinc-400"}`}>{step.message}</div>
                    </div>
                  </motion.div>
                ))}
              </div>

              {pipelineError && (
                <div className="mt-4 p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-200">
                  {pipelineError}
                </div>
              )}

              {envInspect && (
                <div className="mt-5 pt-4 border-t border-zinc-800 space-y-3">
                  <h4 className="text-sm font-semibold text-white">Required values</h4>
                  <textarea
                    value={envPaste}
                    onChange={(e) => setEnvPaste(e.target.value)}
                    placeholder={"AUTH_SECRET=...\nAPP_URL=https://vyosec.com\nSMTP_HOST=..."}
                    className="w-full min-h-[90px] bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-200 font-mono"
                  />
                  {[...envInspect.fields]
                    .sort((a, b) => Number(b.required) - Number(a.required))
                    .map((field) => (
                    <div key={field.key}>
                      <label className="text-xs font-medium text-zinc-300 block mb-1">
                        {field.key}
                        {field.required ? " *" : ""}
                      </label>
                      <input
                        type={field.secret ? "password" : "text"}
                        value={envValues[field.key] || ""}
                        placeholder={field.filled && field.secret ? "Leave blank to keep saved value" : field.placeholder}
                        onChange={(e) => setEnvValues({ ...envValues, [field.key]: e.target.value })}
                        className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-zinc-200 font-mono"
                      />
                    </div>
                  ))}
                  <div className="flex justify-end">
                    <button
                      onClick={handleSaveEnvAndDeploy}
                      disabled={savingEnv}
                      className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium disabled:opacity-50"
                    >
                      {savingEnv ? "Saving..." : "Submit and continue"}
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {selectedProject && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-end">
          <div className="bg-zinc-900 border-l border-zinc-800 w-full max-w-2xl h-full flex flex-col p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
              <div>
                <h3 className="font-bold text-white text-base">{selectedProject.name} — Build History</h3>
                <p className="text-xs text-zinc-400">Streamed container build output & execution logs</p>
              </div>
              <button onClick={() => setSelectedProject(null)} className="px-2.5 py-1 rounded bg-zinc-800 text-zinc-300 hover:text-white text-xs">
                Close
              </button>
            </div>

            <div className="flex-1 overflow-y-auto mt-4 space-y-4">
              {loadingLogs ? (
                <div className="flex items-center justify-center py-12 text-zinc-500">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
                </div>
              ) : logs.length === 0 ? (
                <div className="py-12 text-center text-sm text-zinc-500">No deployment logs recorded yet.</div>
              ) : (
                logs.map((log) => (
                  <div key={log.id} className="bg-zinc-950 border border-zinc-800/80 rounded-xl p-4">
                    <div className="flex items-center justify-between mb-2 text-xs">
                      <div className="flex items-center gap-2">
                        {log.status === "success" ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <XCircle className="w-4 h-4 text-red-400" />}
                        <span className="font-semibold text-zinc-200 uppercase">{log.status}</span>
                        <span className="text-zinc-500">• {log.triggered_by} trigger</span>
                      </div>
                      <span className="text-zinc-500 text-[11px] font-mono">{new Date(log.created_at).toLocaleString()}</span>
                    </div>
                    <pre className="bg-[#0d1117] text-zinc-300 p-3 rounded-lg font-mono text-[11px] overflow-x-auto whitespace-pre-wrap max-h-60 border border-zinc-800/50">
                      {log.logs}
                    </pre>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
