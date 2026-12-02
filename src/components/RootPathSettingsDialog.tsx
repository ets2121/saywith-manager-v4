"use client";

import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  FolderOpen,
  Check,
  AlertCircle,
  Sparkles,
  Loader2,
  Trash2,
} from "lucide-react";
import { useRootPath } from "@/lib/rootPathSettings";
import { useToast } from "@/hooks/use-toast";

interface RootPathSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function RootPathSettingsDialog({
  open,
  onOpenChange,
}: RootPathSettingsDialogProps) {
  const { rootPath, updateRootPath } = useRootPath();
  const [draftPath, setDraftPath] = useState(rootPath);
  const [suggestedPath, setSuggestedPath] = useState("");
  const [isElectron, setIsElectron] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    setIsElectron(Boolean(typeof window !== "undefined" && window.electronAPI?.isElectron));
  }, []);

  useEffect(() => {
    if (open) {
      setDraftPath(rootPath);
      setErrorMsg(null);
      fetch("/api/factory/folders?action=suggest")
        .then((r) => r.json())
        .then((d) => {
          if (d?.suggestedRootPath) setSuggestedPath(d.suggestedRootPath);
        })
        .catch(() => {});
    }
  }, [open, rootPath]);

  const handleBrowseNative = async () => {
    if (typeof window === "undefined" || !window.electronAPI?.pickDirectory) return;
    const res = await window.electronAPI.pickDirectory(draftPath || suggestedPath || undefined);
    if (!res.canceled && res.path) {
      setDraftPath(res.path);
      setErrorMsg(null);
    }
  };

  const handleSave = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const clean = draftPath.trim();
    if (!clean) {
      setErrorMsg("Please enter or browse a folder path.");
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      // Ensure directory exists on disk via server endpoint
      const res = await fetch("/api/factory/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rootPath: clean }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || "Failed to initialize root directory.");
      }

      const saved = updateRootPath(json.rootPath || clean);
      toast({
        title: "Default Root Path Saved",
        description: `Factory & upload pickers will use: ${saved}`,
      });
      onOpenChange(false);
    } catch (err: any) {
      setErrorMsg(err?.message || "Invalid directory path.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleClear = () => {
    updateRootPath("");
    setDraftPath("");
    toast({
      title: "Root Path Cleared",
      description: "Default root path setting removed.",
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg bg-card border-border">
        <DialogHeader className="pb-2 border-b border-border">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-5 w-5 text-primary" aria-hidden="true" />
              <DialogTitle className="text-lg font-bold">Default Root Folder Path</DialogTitle>
            </div>
            <Badge variant="outline" className="text-[11px] font-mono">
              {rootPath ? "Configured" : "Unset"}
            </Badge>
          </div>
          <DialogDescription className="text-xs">
            Parent directory containing your content folders. Used by the Factory tab, Create Content Name folder selector, and desktop file dialogs.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-4 pt-2" noValidate>
          <div className="space-y-2">
            <Label htmlFor="root-path-input" className="text-sm font-medium">
              Parent Root Directory
            </Label>
            <div className="flex gap-2">
              <Input
                id="root-path-input"
                name="rootPath"
                type="text"
                required
                aria-invalid={Boolean(errorMsg)}
                aria-describedby="root-path-help"
                placeholder={suggestedPath || "e.g. C:\\Users\\Admin\\Desktop\\SayWith_Projects"}
                value={draftPath}
                onChange={(e) => {
                  setDraftPath(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                className="font-mono text-xs min-h-[40px]"
              />
              {isElectron && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleBrowseNative}
                  className="shrink-0 gap-1.5"
                >
                  <FolderOpen className="h-4 w-4" aria-hidden="true" />
                  Browse
                </Button>
              )}
            </div>
            <p id="root-path-help" className="text-xs text-muted-foreground">
              If the folder doesn&apos;t exist yet, saving will automatically create it on disk.
            </p>
          </div>

          {suggestedPath && draftPath !== suggestedPath && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
              <span className="truncate font-mono text-muted-foreground">
                Suggested: <strong className="text-foreground">{suggestedPath}</strong>
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setDraftPath(suggestedPath)}
                className="h-7 text-[11px] px-2.5 gap-1 shrink-0"
              >
                <Sparkles className="h-3 w-3 text-primary" aria-hidden="true" />
                Use Suggested
              </Button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              aria-live="polite"
              className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <DialogFooter className="pt-3 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClear}
              disabled={!rootPath || isSaving}
              className="gap-1.5 text-xs text-muted-foreground hover:text-destructive w-full sm:w-auto"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear Setting
            </Button>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                disabled={isSaving}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSaving} className="gap-1.5 text-xs font-semibold">
                {isSaving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Save Root Path
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
