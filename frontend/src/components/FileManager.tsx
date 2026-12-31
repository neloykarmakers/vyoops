"use client";

import React, { useState, useEffect } from "react";
import { api, FileItem } from "@/lib/api";
import {
  Folder,
  FileText,
  ChevronRight,
  ArrowUp,
  RefreshCw,
  Trash2,
  Edit3,
  X,
  Save,
  Loader2,
  HardDrive
} from "lucide-react";

interface FileManagerProps {
  serverId: number;
  serverName: string;
}

export default function FileManager({ serverId, serverName }: FileManagerProps) {
  const [currentPath, setCurrentPath] = useState("/");
  const [files, setFiles] = useState<FileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Editor modal state
  const [editingFile, setEditingFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [editorLoading, setEditorLoading] = useState(false);

  const loadFiles = async (path: string) => {
    setLoading(true);
    setError(null);
    try {
      const items = await api.listFiles(serverId, path);
      setFiles(items);
      setCurrentPath(path);
    } catch (err: any) {
      setError(err.message || "Failed to load directory");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFiles("/");
  }, [serverId]);

  const handleNavigate = (path: string) => {
    loadFiles(path);
  };

  const handleGoUp = () => {
    if (currentPath === "/" || currentPath === ".") return;
    const parts = currentPath.split("/").filter(Boolean);
    parts.pop();
    const upPath = "/" + parts.join("/");
    loadFiles(upPath || "/");
  };

  const handleOpenFile = async (file: FileItem) => {
    setEditorLoading(true);
    setEditingFile(file.path);
    try {
      const res = await api.readFile(serverId, file.path);
      setFileContent(res.content);
    } catch (err: any) {
      alert("Failed to read file: " + err.message);
      setEditingFile(null);
    } finally {
      setEditorLoading(false);
    }
  };

  const handleSaveFile = async () => {
    if (!editingFile) return;
    setSaving(true);
    try {
      await api.writeFile(serverId, editingFile, fileContent);
      alert("File saved successfully!");
      setEditingFile(null);
      loadFiles(currentPath);
    } catch (err: any) {
      alert("Failed to save file: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (file: FileItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm(`Are you sure you want to delete ${file.name}?`)) return;
    try {
      await api.deleteFile(serverId, file.path, file.is_dir);
      loadFiles(currentPath);
    } catch (err: any) {
      alert("Delete failed: " + err.message);
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
  };

  // Breadcrumbs
  const pathParts = currentPath.split("/").filter(Boolean);

  return (
    <div className="flex flex-col bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden shadow-2xl h-[620px]">
      {/* SFTP Toolbar */}
      <div className="flex items-center justify-between px-4 py-3 bg-zinc-950/70 border-b border-zinc-800">
        <div className="flex items-center gap-2 overflow-x-auto text-sm">
          <HardDrive className="w-4 h-4 text-indigo-400 shrink-0" />
          <button
            onClick={() => handleNavigate("/")}
            className="hover:text-indigo-400 font-mono text-zinc-300 font-medium"
          >
            /root
          </button>
          {pathParts.map((part, index) => {
            const subPath = "/" + pathParts.slice(0, index + 1).join("/");
            return (
              <React.Fragment key={index}>
                <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                <button
                  onClick={() => handleNavigate(subPath)}
                  className="hover:text-indigo-400 font-mono text-zinc-300"
                >
                  {part}
                </button>
              </React.Fragment>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleGoUp}
            disabled={currentPath === "/"}
            className="p-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 disabled:opacity-40 transition-colors"
            title="Go to parent directory"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <button
            onClick={() => loadFiles(currentPath)}
            className="p-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 transition-colors"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* File List */}
      <div className="flex-1 overflow-y-auto p-2">
        {loading && files.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-zinc-500 gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
            <span className="text-sm">Browsing remote filesystem...</span>
          </div>
        ) : error ? (
          <div className="p-4 text-sm text-red-400 bg-red-950/20 rounded-lg border border-red-900/50 m-4">
            {error}
          </div>
        ) : files.length === 0 ? (
          <div className="flex items-center justify-center h-full text-zinc-500 text-sm">
            Empty directory
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/50">
            {files.map((file) => (
              <div
                key={file.path}
                onClick={() => (file.is_dir ? handleNavigate(file.path) : handleOpenFile(file))}
                className="flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-zinc-800/60 cursor-pointer transition-colors group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {file.is_dir ? (
                    <Folder className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <FileText className="w-4 h-4 text-indigo-400 shrink-0" />
                  )}
                  <span className="text-sm text-zinc-200 truncate font-mono">{file.name}</span>
                </div>

                <div className="flex items-center gap-4 text-xs text-zinc-500">
                  <span>{file.is_dir ? "Directory" : formatSize(file.size)}</span>
                  {file.permissions && <span className="font-mono text-zinc-600">{file.permissions}</span>}
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    {!file.is_dir && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenFile(file);
                        }}
                        className="p-1 hover:text-indigo-400 text-zinc-400"
                        title="Edit file"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      onClick={(e) => handleDelete(file, e)}
                      className="p-1 hover:text-red-400 text-zinc-400"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* In-app Remote File Editor Modal */}
      {editingFile && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-700 w-full max-w-4xl h-[75vh] rounded-xl flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-4 py-3 bg-zinc-950 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-400" />
                <span className="text-sm font-mono text-zinc-200">{editingFile}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSaveFile}
                  disabled={saving || editorLoading}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-medium transition-colors disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save Changes
                </button>
                <button
                  onClick={() => setEditingFile(null)}
                  className="p-1 text-zinc-400 hover:text-zinc-200 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 p-2 bg-[#0d1117]">
              {editorLoading ? (
                <div className="flex items-center justify-center h-full text-zinc-500">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
                </div>
              ) : (
                <textarea
                  value={fileContent}
                  onChange={(e) => setFileContent(e.target.value)}
                  className="w-full h-full bg-transparent text-zinc-200 font-mono text-xs sm:text-sm p-3 focus:outline-none resize-none leading-relaxed"
                  spellCheck={false}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
