"use client";

import React, { useState, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  HardDrive,
  RefreshCw,
  Loader2,
  Cloud,
  Database,
  Server,
  Search,
} from "lucide-react";
import { formatBytes } from "@/lib/clientMediaTrimmer";

export interface StorageUsageRecord {
  id: string;
  name: string;
  provider: string;
  mediaBytes: number;
  audioBytes: number;
  srtBytes: number;
  totalBytes: number;
}

export interface StorageUsageSummary {
  totalBytes: number;
  rawR2BucketBytes: number;
  totalRecords: number;
  byProvider: Record<
    string,
    { records: number; mediaBytes: number; audioBytes: number; srtBytes: number; totalBytes: number }
  >;
  records: StorageUsageRecord[];
}

interface StorageUsageDialogProps {
  entries: {
    id: string;
    data: {
      name?: string;
      storageProvider?: string;
      mediaUrl?: string;
      audioUrl?: string;
      R2mediaPath?: string;
      R2audioPath?: string;
      srtContent?: string;
    };
  }[];
  onUsageLoaded?: (map: Record<string, StorageUsageRecord>) => void;
}

export function StorageUsageDialog({ entries, onUsageLoaded }: StorageUsageDialogProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<StorageUsageSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filterText, setFilterText] = useState("");

  const fetchUsage = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const payload = entries.map((e) => ({
        id: e.id,
        name: e.data.name,
        storageProvider: e.data.storageProvider || "firebase",
        mediaUrl: e.data.mediaUrl,
        audioUrl: e.data.audioUrl,
        R2mediaPath: e.data.R2mediaPath,
        R2audioPath: e.data.R2audioPath,
        srtContent: e.data.srtContent,
      }));

      const res = await fetch("/api/storage/usage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries: payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to calculate storage usage.");
      }

      setSummary(data);
      if (onUsageLoaded && Array.isArray(data.records)) {
        const map: Record<string, StorageUsageRecord> = {};
        for (const r of data.records) map[r.id] = r;
        onUsageLoaded(map);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to inspect storage usage.");
    } finally {
      setLoading(false);
    }
  };

  const handleOpenChange = (isOpen: boolean) => {
    setOpen(isOpen);
    if (isOpen) {
      fetchUsage();
    }
  };

  const filteredRecords = useMemo(() => {
    if (!summary?.records) return [];
    const q = filterText.trim().toLowerCase();
    if (!q) return summary.records;
    return summary.records.filter(
      (r) => r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q)
    );
  }, [summary, filterText]);

  const getProviderBadge = (p: string) => {
    switch (p) {
      case "r2":
        return (
          <Badge variant="outline" className="text-[10px] gap-1 border-sky-500/40 text-sky-300">
            <Cloud className="h-3 w-3" /> R2
          </Badge>
        );
      case "local":
        return (
          <Badge variant="outline" className="text-[10px] gap-1 border-purple-500/40 text-purple-300">
            <HardDrive className="h-3 w-3" /> Local
          </Badge>
        );
      case "github":
        return (
          <Badge variant="outline" className="text-[10px] gap-1 border-emerald-500/40 text-emerald-300">
            <Server className="h-3 w-3" /> GitHub
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-[10px] gap-1 border-amber-500/40 text-amber-300">
            <Database className="h-3 w-3" /> Firebase
          </Badge>
        );
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="gap-1.5">
          <HardDrive className="h-3.5 w-3.5 text-primary" />
          Storage Usage
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-2xl bg-card border-border max-h-[90vh] flex flex-col">
        <DialogHeader className="pb-2 border-b border-border">
          <div className="flex items-center justify-between pr-6 gap-2">
            <div className="flex items-center gap-2">
              <HardDrive className="h-5 w-5 text-primary" />
              <DialogTitle className="text-lg font-bold">Record Storage Usage</DialogTitle>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={fetchUsage}
              disabled={loading}
              className="h-7 text-xs gap-1"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
              Recalculate
            </Button>
          </div>
          <DialogDescription className="text-xs">
            Measures actual file sizes for uploaded media, audio tracks, and subtitles across all saved records.
          </DialogDescription>
        </DialogHeader>

        {loading && !summary ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <span>Scanning record storage sizes...</span>
          </div>
        ) : errorMsg ? (
          <div className="p-4 rounded-lg border border-destructive/40 bg-destructive/10 text-destructive text-xs">
            {errorMsg}
          </div>
        ) : summary ? (
          <div className="space-y-4 overflow-hidden flex flex-col flex-1 pt-2">
            {/* Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-3 rounded-lg bg-primary/10 border border-primary/30">
                <p className="text-[10px] uppercase font-mono text-primary font-semibold">
                  Records Total
                </p>
                <p className="text-base font-bold font-mono text-foreground mt-0.5">
                  {formatBytes(summary.totalBytes)}
                </p>
                <p className="text-[10px] text-muted-foreground">{summary.totalRecords} records</p>
              </div>

              <div className="p-3 rounded-lg bg-muted/30 border border-border">
                <p className="text-[10px] uppercase font-mono text-sky-400">Cloudflare R2</p>
                <p className="text-base font-bold font-mono text-foreground mt-0.5">
                  {formatBytes(summary.byProvider.r2?.totalBytes || 0)}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  {summary.byProvider.r2?.records || 0} rec
                  {summary.rawR2BucketBytes > (summary.byProvider.r2?.totalBytes || 0)
                    ? ` (bucket: ${formatBytes(summary.rawR2BucketBytes)})`
                    : ""}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-muted/30 border border-border">
                <p className="text-[10px] uppercase font-mono text-amber-400">Firebase</p>
                <p className="text-base font-bold font-mono text-foreground mt-0.5">
                  {formatBytes(summary.byProvider.firebase?.totalBytes || 0)}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  {summary.byProvider.firebase?.records || 0} records
                </p>
              </div>

              <div className="p-3 rounded-lg bg-muted/30 border border-border">
                <p className="text-[10px] uppercase font-mono text-purple-400">Local / GitHub</p>
                <p className="text-base font-bold font-mono text-foreground mt-0.5">
                  {formatBytes(
                    (summary.byProvider.local?.totalBytes || 0) +
                      (summary.byProvider.github?.totalBytes || 0)
                  )}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  {(summary.byProvider.local?.records || 0) +
                    (summary.byProvider.github?.records || 0)}{" "}
                  records
                </p>
              </div>
            </div>

            {/* Filter */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                type="search"
                placeholder="Filter records by name or ID..."
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                className="pl-8 h-8 text-xs"
              />
            </div>

            {/* Per-record table list */}
            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 max-h-[340px]">
              {filteredRecords.map((rec) => {
                const sharePct =
                  summary.totalBytes > 0
                    ? Math.round((rec.totalBytes / summary.totalBytes) * 100)
                    : 0;
                return (
                  <div
                    key={rec.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-md border border-border bg-muted/20 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground truncate">{rec.name}</span>
                        {getProviderBadge(rec.provider)}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-muted-foreground">
                        <span>{rec.id}</span>
                        <span>&bull;</span>
                        <span>Media: {formatBytes(rec.mediaBytes)}</span>
                        <span>&bull;</span>
                        <span>Audio: {formatBytes(rec.audioBytes)}</span>
                        <span>&bull;</span>
                        <span>SRT: {formatBytes(rec.srtBytes)}</span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="font-mono font-bold text-primary">
                        {formatBytes(rec.totalBytes)}
                      </p>
                      <p className="text-[10px] font-mono text-muted-foreground">{sharePct}% of total</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
