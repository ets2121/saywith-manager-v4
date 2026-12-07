"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { ref as dbRef, onValue, set, update, remove } from "firebase/database";
import { db } from "@/lib/firebase";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { IncomeAnalyticsTab } from "./IncomeAnalyticsTab";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import {
  Wrench,
  Plus,
  ExternalLink,
  Copy,
  Check,
  AlertCircle,
  Trash2,
  Edit3,
  Pin,
  Search,
  Globe,
  Terminal,
  FileText,
  FolderOpen,
  Cloud,
  HardDrive,
  X,
  TrendingUp,
} from "lucide-react";

export type ToolResourceKind = "link" | "path" | "note";

export interface ToolResourceItem {
  id: string;
  name: string;
  content: string;
  category?: string;
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
}

const STORAGE_CACHE_KEY = "saywith_manager_tools_cache_v1";
const URL_SPLIT_RE = /(https?:\/\/[^\s<>"']+)/gi;
const WINDOWS_OR_UNIX_PATH_RE =
  /^(?:[A-Za-z]:\\|\\\\[^\\]+\\|\/(?:Applications|Users|opt|usr|home|var|etc)\/|~\/)/i;
const EXECUTABLE_EXT_RE = /\.(exe|msi|bat|cmd|ps1|lnk|app|sh|py)$/i;

function sanitizeSafeUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function detectResourceKind(content: string): ToolResourceKind {
  const trimmed = content.trim();
  if (!trimmed) return "note";

  // Pure URL or starts with URL
  if (/^https?:\/\/\S+$/i.test(trimmed)) return "link";

  // Application / local path check (supports quoted paths)
  const unquoted = trimmed.replace(/^["']|["']$/g, "");
  if (WINDOWS_OR_UNIX_PATH_RE.test(unquoted) || EXECUTABLE_EXT_RE.test(unquoted.split(/\r?\n/)[0])) {
    return "path";
  }

  // Contains URL inside text
  if (/https?:\/\/[^\s]+/i.test(trimmed)) return "link";

  return "note";
}

function extractFirstUrl(content: string): string | null {
  const match = content.match(/https?:\/\/[^\s<>"']+/i);
  return match ? sanitizeSafeUrl(match[0]) : null;
}

function extractAppPath(content: string): string | null {
  const firstLine = content.trim().split(/\r?\n/)[0]?.trim() || "";
  const unquoted = firstLine.replace(/^["']|["']$/g, "");
  if (WINDOWS_OR_UNIX_PATH_RE.test(unquoted) || EXECUTABLE_EXT_RE.test(unquoted)) {
    return unquoted;
  }
  return null;
}

function legacyCopyFallback(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } finally {
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

/**
 * Accessible Copy Button following Modern Web Guidance:
 * - Never disabled during feedback
 * - Disambiguated aria-label
 * - Sibling role="status" live region (outside button) + non-color icon swap
 */
function ToolCopyButton({ text, toolName }: { text: string; toolName: string }) {
  const [statusState, setStatusState] = useState<"idle" | "copied" | "failed">("idle");
  const [liveMessage, setLiveMessage] = useState("");
  const timerRef = useRef<number | null>(null);
  const lastMsgRef = useRef("");

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const announce = (ok: boolean) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    let msg = ok ? "Copied" : "Copy failed";
    if (msg === lastMsgRef.current) msg += "\u00A0";
    lastMsgRef.current = msg;

    setStatusState(ok ? "copied" : "failed");
    setLiveMessage("");
    requestAnimationFrame(() => setLiveMessage(msg));

    timerRef.current = window.setTimeout(() => {
      setStatusState("idle");
      setLiveMessage("");
    }, 2000);
  };

  const handleCopy = async () => {
    const clean = text.trim();
    if (!clean) return;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(clean);
        announce(true);
      } else if (legacyCopyFallback(clean)) {
        announce(true);
      } else {
        announce(false);
      }
    } catch {
      if (legacyCopyFallback(clean)) {
        announce(true);
      } else {
        announce(false);
      }
    }
  };

  return (
    <span className="inline-flex items-center gap-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleCopy}
        data-copied={statusState === "copied" ? "" : undefined}
        data-failed={statusState === "failed" ? "" : undefined}
        aria-label={`Copy resource content for ${toolName}`}
        className={`h-8 min-w-[2rem] px-2.5 text-xs gap-1.5 transition-colors ${
          statusState === "copied"
            ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
            : statusState === "failed"
            ? "border-destructive/50 bg-destructive/15 text-destructive"
            : "border-border text-foreground hover:bg-muted"
        }`}
      >
        {statusState === "copied" ? (
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        ) : statusState === "failed" ? (
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>{statusState === "copied" ? "Copied" : statusState === "failed" ? "Failed" : "Copy"}</span>
      </Button>
      <span className="sr-only" role="status" aria-live="polite">
        {liveMessage}
      </span>
    </span>
  );
}

/**
 * Renders text with clickable sanitized http(s) links without injecting raw HTML.
 */
function RichResourceContent({ content, kind }: { content: string; kind: ToolResourceKind }) {
  const lines = content.split(/\r?\n/);

  return (
    <div
      className={`text-sm leading-relaxed break-all rounded-md border border-border/70 bg-background/60 p-3 space-y-1 ${
        kind === "path" ? "font-mono text-xs text-sky-200" : "text-foreground/95"
      }`}
    >
      {lines.map((line, lineIdx) => {
        if (!line.trim()) return <div key={lineIdx} className="h-2" />;
        const segments = line.split(URL_SPLIT_RE);
        return (
          <p key={lineIdx} className="whitespace-pre-wrap">
            {segments.map((part, idx) => {
              if (/^https?:\/\//i.test(part)) {
                const safeHref = sanitizeSafeUrl(part);
                if (safeHref) {
                  return (
                    <a
                      key={idx}
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary underline decoration-primary/50 underline-offset-4 hover:decoration-primary font-medium break-all"
                    >
                      <span>{part}</span>
                      <ExternalLink className="h-3 w-3 inline shrink-0" aria-hidden="true" />
                    </a>
                  );
                }
              }
              return <React.Fragment key={idx}>{part}</React.Fragment>;
            })}
          </p>
        );
      })}
    </div>
  );
}

export function ToolsResourcesTab() {
  const [tools, setTools] = useState<ToolResourceItem[]>([]);
  const [cloudSynced, setCloudSynced] = useState<boolean>(false);
  const [isElectron, setIsElectron] = useState<boolean>(false);

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState("");
  const [contentInput, setContentInput] = useState("");
  const [categoryInput, setCategoryInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Filter / search state
  const [searchQuery, setSearchQuery] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | ToolResourceKind>("all");
  const [itemToDelete, setItemToDelete] = useState<ToolResourceItem | null>(null);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const formHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    setIsElectron(Boolean(typeof window !== "undefined" && window.electronAPI?.isElectron));

    // Hydrate cache immediately
    try {
      const rawCache = localStorage.getItem(STORAGE_CACHE_KEY);
      if (rawCache) {
        const parsed = JSON.parse(rawCache);
        if (Array.isArray(parsed)) setTools(parsed);
      }
    } catch {}

    // Live sync with Firebase RTDB
    const toolsRef = dbRef(db, "ManagerTools");
    const unsubscribe = onValue(
      toolsRef,
      (snapshot) => {
        setCloudSynced(true);
        if (snapshot.exists()) {
          const data = snapshot.val() as Record<string, any>;
          const list: ToolResourceItem[] = Object.entries(data).map(([id, item]) => ({
            id,
            name: String(item?.name || "Untitled Tool"),
            content: String(item?.content || ""),
            category: item?.category ? String(item.category) : "",
            pinned: Boolean(item?.pinned),
            createdAt: String(item?.createdAt || new Date().toISOString()),
            updatedAt: String(item?.updatedAt || new Date().toISOString()),
          }));
          setTools(list);
          try {
            localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(list));
          } catch {}
        } else {
          setTools([]);
          try {
            localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify([]));
          } catch {}
        }
      },
      (err) => {
        console.warn("ManagerTools cloud sync unavailable, using local storage cache:", err);
        setCloudSynced(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const persistLocalCache = (nextList: ToolResourceItem[]) => {
    setTools(nextList);
    try {
      localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(nextList));
    } catch {}
  };

  const resetForm = () => {
    setEditingId(null);
    setNameInput("");
    setContentInput("");
    setCategoryInput("");
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleanName = nameInput.trim();
    const cleanContent = contentInput.trim();
    const cleanCategory = categoryInput.trim();

    if (!cleanName) {
      setFormError("Please enter a tool or resource name.");
      nameInputRef.current?.focus();
      return;
    }
    if (!cleanContent) {
      setFormError("Please enter content (link URL, application path, or note).");
      return;
    }

    setFormError(null);
    setIsSaving(true);
    const now = new Date().toISOString();

    try {
      const id =
        editingId ||
        `tool_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 6)}`;

      const existing = editingId ? tools.find((t) => t.id === editingId) : undefined;
      const itemPayload: ToolResourceItem = {
        id,
        name: cleanName,
        content: cleanContent,
        ...(cleanCategory ? { category: cleanCategory } : {}),
        pinned: existing?.pinned || false,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };

      // Update local state optimistically
      const nextList = editingId
        ? tools.map((t) => (t.id === id ? itemPayload : t))
        : [itemPayload, ...tools];
      persistLocalCache(nextList);

      // Persist to Firebase RTDB
      await set(dbRef(db, `ManagerTools/${id}`), {
        name: itemPayload.name,
        content: itemPayload.content,
        category: itemPayload.category || null,
        pinned: Boolean(itemPayload.pinned),
        createdAt: itemPayload.createdAt,
        updatedAt: itemPayload.updatedAt,
      }).catch((fbErr) => {
        console.warn("Firebase write failed, kept in local cache:", fbErr);
      });

      toast({
        title: editingId ? "Tool Updated" : "Tool Saved",
        description: `"${cleanName}" saved to your Tools resources.`,
      });
      resetForm();
    } finally {
      setIsSaving(false);
    }
  };

  const handleStartEdit = (item: ToolResourceItem) => {
    setEditingId(item.id);
    setNameInput(item.name);
    setContentInput(item.content);
    setCategoryInput(item.category || "");
    setFormError(null);
    formHeadingRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    setTimeout(() => nameInputRef.current?.focus(), 60);
  };

  const handleTogglePin = async (item: ToolResourceItem) => {
    const nextPinned = !item.pinned;
    const now = new Date().toISOString();
    const nextList = tools.map((t) =>
      t.id === item.id ? { ...t, pinned: nextPinned, updatedAt: now } : t
    );
    persistLocalCache(nextList);

    await update(dbRef(db, `ManagerTools/${item.id}`), {
      pinned: nextPinned,
      updatedAt: now,
    }).catch((err) => console.warn("Failed to update pin in Firebase:", err));
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    const target = itemToDelete;
    setItemToDelete(null);

    if (editingId === target.id) {
      resetForm();
    }

    const nextList = tools.filter((t) => t.id !== target.id);
    persistLocalCache(nextList);

    await remove(dbRef(db, `ManagerTools/${target.id}`)).catch((err) =>
      console.warn("Failed to delete tool from Firebase:", err)
    );

    toast({
      title: "Resource Removed",
      description: `Deleted "${target.name}".`,
    });
  };

  const handleLaunchPath = async (targetPath: string, toolName: string) => {
    if (typeof window !== "undefined" && window.electronAPI?.openPath) {
      const res = await window.electronAPI.openPath(targetPath);
      if (!res?.ok) {
        toast({
          variant: "destructive",
          title: `Could not open ${toolName}`,
          description: res?.error || "Verify the local path exists on this computer.",
        });
      }
      return;
    }

    // Browser fallback: copy path cleanly and explain browser sandbox behavior
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(targetPath);
      } else {
        legacyCopyFallback(targetPath);
      }
      toast({
        title: "Path Copied to Clipboard",
        description:
          "Web browsers restrict launching local .exe paths directly. Paste into Win+R or Explorer, or run SayWith Studio Desktop for one-click launch.",
      });
    } catch {
      toast({
        variant: "destructive",
        title: "Unable to Copy Path",
        description: "Please copy the path manually using the Copy button.",
      });
    }
  };

  const sortedAndFilteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tools
      .filter((item) => {
        const kind = detectResourceKind(item.content);
        if (kindFilter !== "all" && kind !== kindFilter) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.content.toLowerCase().includes(q) ||
          (item.category || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [tools, searchQuery, kindFilter]);

  const detectedDraftKind = detectResourceKind(contentInput);

  const renderKindBadge = (kind: ToolResourceKind) => {
    switch (kind) {
      case "link":
        return (
          <Badge
            variant="secondary"
            className="text-[10px] gap-1 bg-sky-500/15 text-sky-300 border-sky-500/30"
          >
            <Globe className="h-3 w-3" aria-hidden="true" />
            Web Link
          </Badge>
        );
      case "path":
        return (
          <Badge
            variant="secondary"
            className="text-[10px] gap-1 bg-amber-500/15 text-amber-300 border-amber-500/30"
          >
            <Terminal className="h-3 w-3" aria-hidden="true" />
            App / Path
          </Badge>
        );
      default:
        return (
          <Badge
            variant="secondary"
            className="text-[10px] gap-1 bg-muted text-muted-foreground border-border"
          >
            <FileText className="h-3 w-3" aria-hidden="true" />
            Note
          </Badge>
        );
    }
  };

  return (
    <Tabs defaultValue="resources" className="w-full space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList className="bg-muted/60 p-1">
          <TabsTrigger value="resources" className="gap-2 text-xs sm:text-sm">
            <Wrench className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Tools &amp; Resources</span>
          </TabsTrigger>
          <TabsTrigger value="analytics" className="gap-2 text-xs sm:text-sm">
            <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Income Analytics &amp; NFC Stock</span>
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="resources" className="mt-0">
        <section aria-labelledby="tools-section-heading" className="space-y-6">
      {/* Header & Add/Edit Form Card */}
      <Card className="border-border">
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="tools-section-heading"
                ref={formHeadingRef}
                tabIndex={-1}
                className="text-xl font-bold leading-none tracking-tight flex items-center gap-2 focus:outline-none"
              >
                <Wrench className="h-5 w-5 text-primary" aria-hidden="true" />
                {editingId ? "Edit Resource Note" : "External Tools & Resource Notes"}
              </h2>
              <CardDescription className="mt-1">
                Save quick bookmarks for external links, desktop application paths, or workflow notes.
              </CardDescription>
            </div>

            <Badge
              variant="outline"
              className={`text-xs gap-1.5 ${
                cloudSynced
                  ? "border-emerald-500/30 text-emerald-300 bg-emerald-500/10"
                  : "border-border text-muted-foreground"
              }`}
            >
              {cloudSynced ? (
                <>
                  <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                  Synced with Cloud DB
                </>
              ) : (
                <>
                  <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                  Local Storage Mode
                </>
              )}
            </Badge>
          </div>
        </CardHeader>

        <CardContent>
          <form
            method="POST"
            onSubmit={handleSubmit}
            aria-labelledby="tools-section-heading"
            className="space-y-4"
            noValidate
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2 space-y-1.5">
                <label
                  htmlFor="tool-name-input"
                  className="text-sm font-medium leading-none block text-foreground"
                >
                  Tool Name <span className="text-destructive" aria-hidden="true">*</span>
                </label>
                <Input
                  ref={nameInputRef}
                  id="tool-name-input"
                  name="toolName"
                  type="text"
                  required
                  aria-invalid={Boolean(formError && !nameInput.trim())}
                  aria-describedby="tool-name-help"
                  placeholder="e.g. CapCut Desktop, Subtitle Edit, Cloudflare Dashboard"
                  value={nameInput}
                  onChange={(e) => {
                    setNameInput(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  className="min-h-[44px]"
                />
                <p id="tool-name-help" className="text-xs text-muted-foreground">
                  Short label so you can quickly recognize this tool or link.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="tool-category-input"
                  className="text-sm font-medium leading-none block text-foreground"
                >
                  Category (Optional)
                </label>
                <Input
                  id="tool-category-input"
                  name="toolCategory"
                  type="text"
                  list="tool-category-suggestions"
                  placeholder="e.g. Video, Audio, Cloud"
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                  className="min-h-[44px]"
                />
                <datalist id="tool-category-suggestions">
                  <option value="Video Editor" />
                  <option value="Audio Tool" />
                  <option value="Subtitles / SRT" />
                  <option value="Cloud Storage" />
                  <option value="Converter" />
                  <option value="Reference" />
                </datalist>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="tool-content-input"
                  className="text-sm font-medium leading-none block text-foreground"
                >
                  Content (Clickable URL, App Path, or Note){" "}
                  <span className="text-destructive" aria-hidden="true">*</span>
                </label>
                {contentInput.trim() && renderKindBadge(detectedDraftKind)}
              </div>
              <Textarea
                id="tool-content-input"
                name="toolContent"
                required
                rows={3}
                aria-invalid={Boolean(formError && !contentInput.trim())}
                aria-describedby="tool-content-help"
                placeholder={`https://example.com/tool\nor C:\\Program Files\\MyApp\\app.exe\nor multi-line workflow notes & links...`}
                value={contentInput}
                onChange={(e) => {
                  setContentInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                className="font-mono text-sm min-h-[88px] resize-y"
              />
              <p id="tool-content-help" className="text-xs text-muted-foreground">
                URLs starting with <code className="text-foreground">https://</code> automatically become clickable links. Desktop paths (<code className="text-foreground">C:\...</code>) support quick copy &amp; desktop launch.
              </p>
            </div>

            {formError && (
              <div
                role="alert"
                aria-live="polite"
                className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {editingId && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={resetForm}
                  className="gap-1.5 min-h-[40px]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  Cancel Edit
                </Button>
              )}
              <Button
                type="submit"
                disabled={isSaving}
                className="gap-2 bg-primary text-primary-foreground hover:bg-primary/90 min-h-[40px] px-5 font-semibold"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {editingId ? "Update Resource Note" : "Add Tool Resource"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Saved Resources Directory Card */}
      <Card className="border-border">
        <CardHeader className="pb-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold leading-none tracking-tight">
                Saved Tools &amp; Resources ({tools.length})
              </h3>
              <CardDescription className="mt-1">
                Quickly open links, launch desktop paths, or copy notes to clipboard.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by resource type">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "link", label: "Links" },
                  { id: "path", label: "App Paths" },
                  { id: "note", label: "Notes" },
                ] as const
              ).map((filterOpt) => (
                <Button
                  key={filterOpt.id}
                  type="button"
                  size="sm"
                  variant={kindFilter === filterOpt.id ? "default" : "outline"}
                  aria-pressed={kindFilter === filterOpt.id}
                  onClick={() => setKindFilter(filterOpt.id)}
                  className="h-8 text-xs px-3"
                >
                  {filterOpt.label}
                </Button>
              ))}
            </div>
          </div>

          <search aria-label="Filter saved tools">
            <div className="relative">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <label htmlFor="tools-search-input" className="sr-only">
                Search saved tools by name, URL, path, or category
              </label>
              <Input
                id="tools-search-input"
                type="search"
                placeholder="Search tools by name, link, path, or category..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 min-h-[42px]"
              />
            </div>
          </search>
        </CardHeader>

        <CardContent>
          {sortedAndFilteredTools.length === 0 ? (
            <div className="text-center py-10 px-4 border border-dashed border-border rounded-lg space-y-2">
              <Wrench className="h-8 w-8 text-muted-foreground/60 mx-auto" aria-hidden="true" />
              <p className="text-sm font-medium text-foreground">
                {tools.length === 0
                  ? "No tool notes saved yet"
                  : "No saved tools matched your filter"}
              </p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                {tools.length === 0
                  ? "Add your favorite web converters, R2 links, video editors, or application paths above to keep everything one click away."
                  : "Try clearing your search or switching resource type filter."}
              </p>
            </div>
          ) : (
            <ul className="space-y-3" aria-label="Saved tools and resource notes">
              {sortedAndFilteredTools.map((item) => {
                const kind = detectResourceKind(item.content);
                const firstUrl = extractFirstUrl(item.content);
                const appPath = extractAppPath(item.content);

                return (
                  <li
                    key={item.id}
                    className={`rounded-lg border p-4 space-y-3 transition-colors ${
                      item.pinned
                        ? "border-primary/40 bg-primary/5"
                        : "border-border bg-muted/20 hover:bg-muted/30"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-bold text-base text-foreground truncate">
                            {item.name}
                          </h4>
                          {renderKindBadge(kind)}
                          {item.category && (
                            <Badge variant="outline" className="text-[10px] font-normal">
                              {item.category}
                            </Badge>
                          )}
                          {item.pinned && (
                            <Badge className="text-[10px] bg-primary/20 text-primary border border-primary/30">
                              Pinned
                            </Badge>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {firstUrl && (
                          <Button
                            asChild
                            size="sm"
                            variant="default"
                            className="h-8 px-3 text-xs gap-1.5"
                          >
                            <a
                              href={firstUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Open link for ${item.name} in new tab`}
                            >
                              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              Open Link
                            </a>
                          </Button>
                        )}

                        {appPath && (
                          <Button
                            type="button"
                            size="sm"
                            variant={isElectron ? "default" : "secondary"}
                            onClick={() => handleLaunchPath(appPath, item.name)}
                            aria-label={
                              isElectron
                                ? `Launch application path for ${item.name}`
                                : `Copy application path for ${item.name}`
                            }
                            className="h-8 px-3 text-xs gap-1.5"
                          >
                            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                            {isElectron ? "Open App / Path" : "Use Path"}
                          </Button>
                        )}

                        <ToolCopyButton text={item.content} toolName={item.name} />

                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleTogglePin(item)}
                          aria-pressed={Boolean(item.pinned)}
                          aria-label={item.pinned ? `Unpin ${item.name}` : `Pin ${item.name}`}
                          className={`h-8 w-8 p-0 ${
                            item.pinned ? "text-primary" : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => handleStartEdit(item)}
                          aria-label={`Edit ${item.name}`}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setItemToDelete(item)}
                          aria-label={`Delete ${item.name}`}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>

                    <RichResourceContent content={item.content} kind={kind} />
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <AlertDialog
        open={Boolean(itemToDelete)}
        onOpenChange={(open) => !open && setItemToDelete(null)}
      >
        <AlertDialogContent className="border-border bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete saved tool note?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove{" "}
              <strong className="text-foreground">{itemToDelete?.name}</strong> from your Tools list?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
        </section>
      </TabsContent>

      <TabsContent value="analytics" className="mt-0">
        <IncomeAnalyticsTab />
      </TabsContent>
    </Tabs>
  );
}
