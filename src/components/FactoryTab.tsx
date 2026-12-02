"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  Factory,
  FolderPlus,
  FolderOpen,
  RefreshCw,
  Upload,
  Globe,
  Scissors,
  Music,
  Video,
  Image as ImageIcon,
  FileText,
  Trash2,
  Eye,
  Save,
  ArrowRight,
  Loader2,
  Sparkles,
  Settings,
  QrCode,
  FolderCheck,
} from "lucide-react";
import { useRootPath, joinLocalPath, sanitizeFolderOrFileBase } from "@/lib/rootPathSettings";
import { isVideoFile, isAudioFile, formatBytes } from "@/lib/clientMediaTrimmer";
import { cleanWatermarks } from "@/lib/srt-utils";
import { MediaTrimmerDialog } from "./MediaTrimmerDialog";
import { RootPathSettingsDialog } from "./RootPathSettingsDialog";

export interface FactoryFolderInfo {
  name: string;
  fullPath: string;
  fileCount: number;
  qrCount?: number;
  totalBytes: number;
  updatedAtMs: number;
  createdAtMs: number;
}

export interface FactoryFileInfo {
  name: string;
  displayName?: string;
  subFolder?: string;
  inQrFolder?: boolean;
  fullPath: string;
  size: number;
  kind: "video" | "audio" | "image" | "srt" | "qr" | "other";
  mimeType: string;
  ext: string;
  updatedAtMs: number;
}

export interface FactoryTransferPayload {
  contentName: string;
  folderPath: string;
  mediaFile?: File | null;
  audioFile?: File | null;
  srtFile?: File | null;
  srtContent?: string | null;
}

interface FactoryTabProps {
  onSendToCreate?: (payload: FactoryTransferPayload) => void;
}

function extractDraggedUrlFromDataTransfer(dt: DataTransfer): string | null {
  const uriList = dt.getData("text/uri-list");
  if (uriList) {
    const first = uriList
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith("#") && /^https?:\/\//i.test(l));
    if (first) return first;
  }

  const html = dt.getData("text/html");
  if (html) {
    const srcMatch = html.match(/(?:src|href)=["'](https?:\/\/[^"']+)["']/i);
    if (srcMatch?.[1]) return srcMatch[1].replace(/&amp;/g, "&");
  }

  const plain = dt.getData("text/plain")?.trim();
  if (plain && /^https?:\/\/\S+$/i.test(plain)) {
    return plain;
  }
  return null;
}

function base64ToFile(base64: string, fileName: string, mimeType = "application/octet-stream"): File {
  const byteChars = atob(base64);
  const bytes = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    bytes[i] = byteChars.charCodeAt(i);
  }
  return new File([bytes], fileName, { type: mimeType });
}

export function FactoryTab({ onSendToCreate }: FactoryTabProps) {
  const { rootPath } = useRootPath();
  const [rootDialogOpen, setRootDialogOpen] = useState(false);
  const [isElectron, setIsElectron] = useState(false);

  const [folders, setFolders] = useState<FactoryFolderInfo[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string>("");
  const [newFolderName, setNewFolderName] = useState("");
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);

  const [folderFiles, setFolderFiles] = useState<FactoryFileInfo[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [previewFileName, setPreviewFileName] = useState<string | null>(null);
  const [previewSrtText, setPreviewSrtText] = useState<string>("");
  const [fileToDelete, setFileToDelete] = useState<FactoryFileInfo | null>(null);

  // Staged media workbench state
  const [stagedMedia, setStagedMedia] = useState<File | null>(null);
  const [stagedConvertedAudio, setStagedConvertedAudio] = useState<File | null>(null);
  const [stagedImage, setStagedImage] = useState<File | null>(null);
  const [stagedSrt, setStagedSrt] = useState<File | null>(null);
  const [autoOpenTrimmer, setAutoOpenTrimmer] = useState(true);

  const [isDragOver, setIsDragOver] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [isFetchingUrl, setIsFetchingUrl] = useState(false);
  const [isConvertingAudio, setIsConvertingAudio] = useState(false);
  const [isSavingRole, setIsSavingRole] = useState<string | null>(null);
  const [isSendingToCreate, setIsSendingToCreate] = useState(false);
  const [isOrganizingQr, setIsOrganizingQr] = useState(false);
  const [stagedQr, setStagedQr] = useState<File | null>(null);

  // Inherited MediaTrimmerDialog state
  const [trimmerOpen, setTrimmerOpen] = useState(false);
  const [pendingTrimFile, setPendingTrimFile] = useState<File | null>(null);
  const [pendingTrimTarget, setPendingTrimTarget] = useState<"media" | "convertedAudio">("media");

  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);

  const { toast } = useToast();

  useEffect(() => {
    setIsElectron(Boolean(typeof window !== "undefined" && window.electronAPI?.isElectron));
  }, []);

  const fetchFolders = useCallback(async () => {
    if (!rootPath) {
      setFolders([]);
      setSelectedFolder("");
      return;
    }
    setLoadingFolders(true);
    try {
      const res = await fetch(
        `/api/factory/folders?rootPath=${encodeURIComponent(rootPath)}`
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data.folders)) {
        setFolders(data.folders);
        setSelectedFolder((prev) => {
          if (prev && data.folders.some((f: FactoryFolderInfo) => f.name === prev)) return prev;
          return data.folders[0]?.name || "";
        });
      } else {
        setFolders([]);
      }
    } catch (err) {
      console.warn("Failed to load factory folders:", err);
    } finally {
      setLoadingFolders(false);
    }
  }, [rootPath]);

  const fetchFolderFiles = useCallback(async () => {
    if (!rootPath || !selectedFolder) {
      setFolderFiles([]);
      return;
    }
    setLoadingFiles(true);
    try {
      const res = await fetch(
        `/api/factory/folders?rootPath=${encodeURIComponent(rootPath)}&folder=${encodeURIComponent(selectedFolder)}`
      );
      const data = await res.json();
      if (res.ok && Array.isArray(data.files)) {
        setFolderFiles(data.files);
      } else {
        setFolderFiles([]);
      }
    } catch (err) {
      console.warn("Failed to list folder files:", err);
    } finally {
      setLoadingFiles(false);
    }
  }, [rootPath, selectedFolder]);

  useEffect(() => {
    fetchFolders();
  }, [fetchFolders]);

  useEffect(() => {
    setPreviewFileName(null);
    setPreviewSrtText("");
    fetchFolderFiles();
  }, [fetchFolderFiles]);

  const activeFolderPath = selectedFolder && rootPath ? joinLocalPath(rootPath, selectedFolder) : rootPath;

  const handleCreateFolder = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!rootPath) {
      setRootDialogOpen(true);
      return;
    }
    const clean = newFolderName.trim();
    if (!clean) return;

    setCreatingFolder(true);
    try {
      const res = await fetch("/api/factory/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rootPath, folderName: clean }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Could not create folder.");

      setNewFolderName("");
      await fetchFolders();
      if (json.folder?.name) setSelectedFolder(json.folder.name);
      toast({
        title: "Content Folder Created",
        description: `Folder "${json.folder?.name || clean}" is ready.`,
      });
    } catch (err: any) {
      toast({ variant: "destructive", title: "Folder Error", description: err.message });
    } finally {
      setCreatingFolder(false);
    }
  };

  const routeFileIntoWorkbench = (file: File) => {
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    const baseLower = file.name.replace(/\.[^.]+$/, "").toLowerCase();
    const looksLikeQr =
      /^(png|svg|webp|jpg|jpeg|zip)$/i.test(ext) &&
      (/(^|[_-])qr([_-]|$)/i.test(baseLower) || baseLower.includes("saywithqr"));
    if (looksLikeQr) {
      setStagedQr(file);
      toast({ title: "QR File Detected & Staged", description: `${file.name} ready to organize into QR/` });
      return;
    }
    if (file.type.startsWith("image/") || /^(jpg|jpeg|png|webp|gif|svg|avif|bmp)$/i.test(ext)) {
      setStagedImage(file);
      toast({ title: "Image Staged", description: `${file.name} (${formatBytes(file.size)})` });
      return;
    }
    if (ext === "srt" || ext === "txt" || ext === "vtt") {
      setStagedSrt(file);
      toast({ title: "Subtitle File Staged", description: file.name });
      return;
    }
    if (isVideoFile(file) || isAudioFile(file)) {
      setStagedMedia(file);
      setStagedConvertedAudio(null);
      if (autoOpenTrimmer) {
        setPendingTrimTarget("media");
        setPendingTrimFile(file);
        setTrimmerOpen(true);
      } else {
        toast({ title: "Media Staged", description: `${file.name} (${formatBytes(file.size)})` });
      }
      return;
    }
    toast({
      variant: "destructive",
      title: "Unsupported File Type",
      description: `Could not classify "${file.name}".`,
    });
  };

  const handleFetchBrowserUrl = async (targetUrl: string) => {
    const cleanUrl = targetUrl.trim();
    if (!cleanUrl) return;
    setIsFetchingUrl(true);
    try {
      const res = await fetch("/api/factory/fetch-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: cleanUrl }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error || `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const ct = res.headers.get("content-type") || blob.type || "application/octet-stream";
      const fileName = res.headers.get("x-downloaded-filename") || `browser_media_${Date.now()}.mp4`;
      const fetchedFile = new File([blob], fileName, { type: ct });
      setUrlInput("");
      routeFileIntoWorkbench(fetchedFile);
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Browser Media Fetch Failed",
        description: err?.message || "Could not fetch media URL.",
      });
    } finally {
      setIsFetchingUrl(false);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const files = Array.from(e.dataTransfer.files);
      for (const f of files) {
        routeFileIntoWorkbench(f);
      }
      return;
    }

    const draggedUrl = extractDraggedUrlFromDataTransfer(e.dataTransfer);
    if (draggedUrl) {
      setUrlInput(draggedUrl);
      await handleFetchBrowserUrl(draggedUrl);
    }
  };

  const handlePickFileSmart = async (
    kind: "media" | "image" | "srt",
    fallbackRef: React.RefObject<HTMLInputElement | null>
  ) => {
    if (isElectron && window.electronAPI?.pickFileInDir) {
      const filters =
        kind === "image"
          ? [{ name: "Images", extensions: ["jpg", "jpeg", "png", "webp", "gif", "avif"] }]
          : kind === "srt"
          ? [{ name: "Subtitles", extensions: ["srt", "txt", "vtt"] }]
          : [
              {
                name: "Video & Audio",
                extensions: ["mp4", "mov", "mkv", "avi", "webm", "mp3", "wav", "m4a", "aac", "ogg", "flac"],
              },
            ];
      const res = await window.electronAPI.pickFileInDir({
        defaultPath: activeFolderPath || undefined,
        filters,
      });
      if (!res.canceled && res.bytes && res.fileName) {
        const mimeGuess =
          kind === "image"
            ? "image/jpeg"
            : kind === "srt"
            ? "text/plain"
            : /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(res.fileName)
            ? "audio/mpeg"
            : "video/mp4";
        const file = base64ToFile(res.bytes, res.fileName, mimeGuess);
        routeFileIntoWorkbench(file);
      }
      return;
    }
    fallbackRef.current?.click();
  };

  const handleConvertStagedVideoToAudio = async (sourceFile?: File) => {
    const target = sourceFile || stagedMedia;
    if (!target) return;
    setIsConvertingAudio(true);
    try {
      const fd = new FormData();
      fd.append("file", target);
      fd.append("bitrate", "192k");

      const res = await fetch("/api/factory/convert-audio", {
        method: "POST",
        body: fd,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error || "Conversion failed.");
      }
      const blob = await res.blob();
      const base = target.name.replace(/\.[^.]+$/, "");
      const mp3File = new File([blob], `${base}.mp3`, { type: "audio/mpeg" });
      if (sourceFile) {
        setStagedMedia(sourceFile);
      }
      setStagedConvertedAudio(mp3File);
      toast({
        title: "Converted Video → MP3 Audio",
        description: `${mp3File.name} (${formatBytes(mp3File.size)}) staged alongside video. Save Video, Audio, or Both.`,
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Audio Extraction Failed",
        description: err?.message || "Failed to extract audio.",
      });
    } finally {
      setIsConvertingAudio(false);
    }
  };

  const uploadRoleFileToFolder = async (
    file: File,
    role: "video" | "audio" | "image" | "srt" | "qr"
  ) => {
    let uploadFile = file;
    if (role === "srt") {
      const rawText = await file.text();
      const cleanedText = cleanWatermarks(rawText);
      uploadFile = new File([cleanedText], file.name, { type: "text/plain;charset=utf-8" });
    }

    const fd = new FormData();
    fd.append("rootPath", rootPath);
    fd.append("folder", selectedFolder);
    fd.append("contentName", selectedFolder);
    fd.append("role", role);
    if (role === "qr") {
      const variant = file.name
        .replace(/\.[^.]+$/, "")
        .replace(/^saywithqr[_-]?/i, "")
        .trim();
      if (variant) fd.append("variantName", variant);
      fd.append("replaceExisting", "false");
    } else {
      fd.append("replaceExisting", "true");
    }
    fd.append("file", uploadFile);

    const res = await fetch("/api/factory/file", {
      method: "POST",
      body: fd,
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error || "Failed to save file.");
    return json;
  };

  const saveStagedFileToFolder = async (
    file: File,
    role: "video" | "audio" | "image" | "srt" | "qr",
    sourceSlot: "media" | "convertedAudio" | "image" | "srt" | "qr" = role === "video" || role === "audio"
      ? "media"
      : role
  ) => {
    if (!rootPath || !selectedFolder) {
      toast({
        variant: "destructive",
        title: "Select a Content Folder First",
        description: "Set a Default Root Path and select or create a content folder before saving.",
      });
      return;
    }

    setIsSavingRole(sourceSlot === "convertedAudio" ? "convertedAudio" : role);
    try {
      const json = await uploadRoleFileToFolder(file, role);

      const removedInfo =
        Array.isArray(json.removedFiles) && json.removedFiles.length > 0
          ? ` (removed old: ${json.removedFiles.join(", ")})`
          : "";

      toast({
        title: role === "qr" ? "QR Saved & Organized" : "Saved & Auto-Renamed",
        description: `Saved "${json.savedFile?.name}"${removedInfo}`,
      });

      if (sourceSlot === "media") setStagedMedia(null);
      if (sourceSlot === "convertedAudio") setStagedConvertedAudio(null);
      if (sourceSlot === "image") setStagedImage(null);
      if (sourceSlot === "srt") setStagedSrt(null);
      if (sourceSlot === "qr") setStagedQr(null);

      await Promise.all([fetchFolderFiles(), fetchFolders()]);
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Save Failed",
        description: err?.message || "Could not write file to folder.",
      });
    } finally {
      setIsSavingRole(null);
    }
  };

  const saveBothVideoAndAudio = async () => {
    if (!rootPath || !selectedFolder || !stagedMedia || !stagedConvertedAudio) return;
    setIsSavingRole("both");
    try {
      const videoRes = await uploadRoleFileToFolder(stagedMedia, "video");
      const audioRes = await uploadRoleFileToFolder(stagedConvertedAudio, "audio");

      toast({
        title: "Saved Both Video & Audio",
        description: `Saved "${videoRes.savedFile?.name}" & "${audioRes.savedFile?.name}" into "${selectedFolder}".`,
      });

      setStagedMedia(null);
      setStagedConvertedAudio(null);
      await Promise.all([fetchFolderFiles(), fetchFolders()]);
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Save Both Failed",
        description: err?.message || "Could not write both files to folder.",
      });
    } finally {
      setIsSavingRole(null);
    }
  };

  const handleOrganizeQrFiles = async () => {
    if (!rootPath || !selectedFolder) return;
    setIsOrganizingQr(true);
    try {
      const res = await fetch("/api/factory/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "organize-qr",
          rootPath,
          folderName: selectedFolder,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to organize QR files.");
      toast({
        title: "QR Codes Organized",
        description:
          json.movedCount > 0
            ? `Moved & renamed ${json.movedCount} QR file(s) into "${selectedFolder}/QR".`
            : `All detected QR files are already organized inside "${selectedFolder}/QR".`,
      });
      await Promise.all([fetchFolderFiles(), fetchFolders()]);
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Organize Failed",
        description: err?.message || "Could not organize QR files.",
      });
    } finally {
      setIsOrganizingQr(false);
    }
  };

  const loadFolderFileAsBlobFile = async (f: FactoryFileInfo): Promise<File> => {
    const res = await fetch(
      `/api/factory/file?rootPath=${encodeURIComponent(rootPath)}&folder=${encodeURIComponent(
        selectedFolder
      )}&fileName=${encodeURIComponent(f.name)}`
    );
    if (!res.ok) throw new Error(`Could not read ${f.name}`);
    const blob = await res.blob();
    return new File([blob], f.name, { type: f.mimeType || blob.type || "application/octet-stream" });
  };

  const handleTogglePreviewFile = async (f: FactoryFileInfo) => {
    if (previewFileName === f.name) {
      setPreviewFileName(null);
      setPreviewSrtText("");
      return;
    }
    setPreviewFileName(f.name);
    if (f.kind === "srt") {
      try {
        const res = await fetch(
          `/api/factory/file?rootPath=${encodeURIComponent(rootPath)}&folder=${encodeURIComponent(
            selectedFolder
          )}&fileName=${encodeURIComponent(f.name)}`
        );
        const txt = await res.text();
        setPreviewSrtText(cleanWatermarks(txt));
      } catch {
        setPreviewSrtText("(Failed to load text preview)");
      }
    }
  };

  const handleTrimFolderMedia = async (f: FactoryFileInfo) => {
    try {
      const fileObj = await loadFolderFileAsBlobFile(f);
      setStagedMedia(fileObj);
      setPendingTrimTarget("media");
      setPendingTrimFile(fileObj);
      setTrimmerOpen(true);
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error", description: err.message });
    }
  };

  const handleConvertFolderVideoToAudio = async (f: FactoryFileInfo) => {
    try {
      const fileObj = await loadFolderFileAsBlobFile(f);
      await handleConvertStagedVideoToAudio(fileObj);
    } catch (err: any) {
      toast({ variant: "destructive", title: "Error", description: err.message });
    }
  };

  const handleDeleteFolderFile = async () => {
    if (!fileToDelete || !rootPath || !selectedFolder) return;
    const target = fileToDelete;
    setFileToDelete(null);
    try {
      const res = await fetch("/api/factory/folders", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rootPath,
          folder: selectedFolder,
          fileName: target.name,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to delete file.");
      toast({ title: "File Deleted", description: `Removed "${target.name}"` });
      if (previewFileName === target.name) setPreviewFileName(null);
      await Promise.all([fetchFolderFiles(), fetchFolders()]);
    } catch (err: any) {
      toast({ variant: "destructive", title: "Delete Failed", description: err.message });
    }
  };

  const handleSendFolderToCreate = async () => {
    if (!onSendToCreate || !selectedFolder || !rootPath) return;
    setIsSendingToCreate(true);
    try {
      const latestVideo = folderFiles.find((f) => f.kind === "video");
      const latestImage = folderFiles.find((f) => f.kind === "image");
      const latestAudio = folderFiles.find((f) => f.kind === "audio");
      const latestSrt = folderFiles.find((f) => f.kind === "srt");

      const primaryMediaInfo = latestVideo || latestImage;
      const mediaFile = primaryMediaInfo ? await loadFolderFileAsBlobFile(primaryMediaInfo) : null;
      const audioFile = latestAudio ? await loadFolderFileAsBlobFile(latestAudio) : null;
      const srtFile = latestSrt ? await loadFolderFileAsBlobFile(latestSrt) : null;
      const srtContent = srtFile ? cleanWatermarks(await srtFile.text()) : null;

      onSendToCreate({
        contentName: selectedFolder,
        folderPath: activeFolderPath,
        mediaFile,
        audioFile,
        srtFile,
        srtContent,
      });

      toast({
        title: "Sent to Create Tab",
        description: `Loaded "${selectedFolder}" (${[
          mediaFile ? "Media" : null,
          audioFile ? "Audio" : null,
          srtFile ? "SRT" : null,
        ]
          .filter(Boolean)
          .join(", ") || "No files yet"}).`,
      });
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Transfer Failed",
        description: err?.message || "Could not load folder assets.",
      });
    } finally {
      setIsSendingToCreate(false);
    }
  };

  const safeContentSlug = selectedFolder ? sanitizeFolderOrFileBase(selectedFolder) : "ContentName";
  const stagedMediaIsVideo = isVideoFile(stagedMedia);
  const stagedMediaRole: "video" | "audio" = stagedMediaIsVideo ? "video" : "audio";

  return (
    <div className="space-y-6">
      {/* 1. ROOT PATH & CONTENT FOLDER BAR */}
      <Card className="border-border">
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold leading-none tracking-tight flex items-center gap-2">
                <Factory className="h-5 w-5 text-primary" />
                Media Factory Workspace
              </h2>
              <CardDescription className="mt-1">
                Create a content folder, drop local or browser media, convert video to MP3, trim/compress, and auto-rename into your folder.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRootDialogOpen(true)}
                className="gap-1.5 text-xs"
              >
                <Settings className="h-3.5 w-3.5 text-primary" />
                {rootPath ? "Change Root Path" : "Set Root Path"}
              </Button>

              {isElectron && activeFolderPath && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => window.electronAPI?.openPath?.(activeFolderPath)}
                  className="gap-1.5 text-xs"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Open Folder
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {!rootPath ? (
            <div className="rounded-lg border border-dashed border-primary/40 bg-primary/5 p-6 text-center space-y-3">
              <FolderOpen className="h-9 w-9 text-primary mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  No Default Root Path Set
                </p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Choose a parent folder where all your content folders (named by Content Name) will be created and accessed automatically.
                </p>
              </div>
              <Button type="button" size="sm" onClick={() => setRootDialogOpen(true)} className="gap-1.5">
                <FolderOpen className="h-4 w-4" />
                Configure Default Root Path
              </Button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-muted-foreground shrink-0">Root Directory:</span>
                  <code className="font-mono text-foreground truncate">{rootPath}</code>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={fetchFolders}
                  disabled={loadingFolders}
                  className="h-7 px-2 text-xs gap-1"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingFolders ? "animate-spin" : ""}`} />
                  Refresh
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Select Folder (Latest -> Old) */}
                <div className="space-y-1.5">
                  <Label htmlFor="factory-folder-select" className="text-xs font-medium">
                    Select Existing Content Folder (Latest → Old)
                  </Label>
                  <Select value={selectedFolder} onValueChange={setSelectedFolder}>
                    <SelectTrigger id="factory-folder-select" className="min-h-[40px]">
                      <SelectValue
                        placeholder={
                          folders.length === 0 ? "No folders yet — create one →" : "Select folder"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent className="max-h-72">
                      {folders.map((f) => (
                        <SelectItem key={f.name} value={f.name}>
                          <span className="flex items-center gap-2">
                            <span className="font-medium">{f.name}</span>
                            <span className="text-xs text-muted-foreground font-mono">
                              ({f.fileCount} files{f.qrCount ? ` • ${f.qrCount} QR` : ""} &bull;{" "}
                              {formatBytes(f.totalBytes)})
                            </span>
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Create New Content Folder */}
                <form onSubmit={handleCreateFolder} className="space-y-1.5">
                  <Label htmlFor="factory-new-folder" className="text-xs font-medium">
                    Create New Folder (Saved as Content Name)
                  </Label>
                  <div className="flex gap-2">
                    <Input
                      id="factory-new-folder"
                      placeholder="e.g. Sarah Birthday"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      className="min-h-[40px]"
                    />
                    <Button
                      type="submit"
                      disabled={creatingFolder || !newFolderName.trim()}
                      className="gap-1.5 shrink-0"
                    >
                      {creatingFolder ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <FolderPlus className="h-4 w-4" />
                      )}
                      Create
                    </Button>
                  </div>
                </form>
              </div>

              {selectedFolder && onSendToCreate && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
                  <div className="text-xs text-muted-foreground">
                    Active Content Name:{" "}
                    <strong className="text-primary font-mono">{selectedFolder}</strong>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleSendFolderToCreate}
                    disabled={isSendingToCreate}
                    className="gap-1.5 text-xs border border-primary/40 text-primary hover:bg-primary/10"
                  >
                    {isSendingToCreate ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ArrowRight className="h-3.5 w-3.5" />
                    )}
                    Use Folder in Create Tab
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* 2. DRAG & DROP / BROWSER MEDIA WORKBENCH */}
      {rootPath && (
        <Card className="border-border">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold">Prepare &amp; Process Media</h3>
                <CardDescription className="text-xs">
                  Drop local files or drag images/videos from your browser (FB, web), optionally convert video to MP3, trim/compress, and auto-save renamed with Content Name.
                </CardDescription>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <Label htmlFor="auto-trim-switch" className="text-xs text-muted-foreground cursor-pointer">
                  Auto-open Trimmer
                </Label>
                <Switch
                  id="auto-trim-switch"
                  checked={autoOpenTrimmer}
                  onCheckedChange={setAutoOpenTrimmer}
                />
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            {/* Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={handleDrop}
              className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors space-y-4 ${
                isDragOver
                  ? "border-primary bg-primary/10"
                  : "border-border bg-muted/20 hover:border-primary/50"
              }`}
            >
              <div className="space-y-1">
                <Upload className="h-8 w-8 text-primary mx-auto" />
                <p className="text-sm font-semibold text-foreground">
                  Drag &amp; Drop Video, Audio, Image, or .SRT here
                </p>
                <p className="text-xs text-muted-foreground">
                  Also supports dragging images, videos, or media links directly from a browser tab (Facebook, web pages, CDN links).
                </p>
              </div>

              {/* Hidden file inputs for standard browser picker fallback */}
              <input
                ref={mediaInputRef}
                type="file"
                accept="video/*,audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) routeFileIntoWorkbench(f);
                  e.target.value = "";
                }}
              />
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) routeFileIntoWorkbench(f);
                  e.target.value = "";
                }}
              />
              <input
                ref={srtInputRef}
                type="file"
                accept=".srt,.txt,.vtt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) routeFileIntoWorkbench(f);
                  e.target.value = "";
                }}
              />

              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handlePickFileSmart("media", mediaInputRef)}
                  className="gap-1.5 text-xs"
                >
                  <Video className="h-3.5 w-3.5 text-primary" />
                  Pick Video / Audio
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handlePickFileSmart("image", imageInputRef)}
                  className="gap-1.5 text-xs"
                >
                  <ImageIcon className="h-3.5 w-3.5 text-emerald-400" />
                  Pick Image
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => handlePickFileSmart("srt", srtInputRef)}
                  className="gap-1.5 text-xs"
                >
                  <FileText className="h-3.5 w-3.5 text-sky-400" />
                  Pick .SRT
                </Button>
              </div>

              {/* Paste Browser Media URL Bar */}
              <div className="flex flex-col sm:flex-row gap-2 max-w-xl mx-auto pt-1">
                <div className="relative flex-1">
                  <Globe className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    type="url"
                    placeholder="Or paste browser media URL (FB video/image link, direct .mp4/.mp3/.jpg)..."
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    className="pl-8 h-9 text-xs"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={isFetchingUrl || !urlInput.trim()}
                  onClick={() => handleFetchBrowserUrl(urlInput)}
                  className="gap-1.5 h-9 text-xs shrink-0"
                >
                  {isFetchingUrl ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                  )}
                  Fetch Media
                </Button>
              </div>
            </div>

            {/* Staged Video / Audio Processing Card */}
            {(stagedMedia || stagedConvertedAudio) && (
              <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-3">
                {stagedMedia && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {stagedMediaIsVideo ? (
                          <Video className="h-4 w-4 text-primary shrink-0" />
                        ) : (
                          <Music className="h-4 w-4 text-sky-400 shrink-0" />
                        )}
                        <span className="font-semibold text-sm truncate">{stagedMedia.name}</span>
                        <Badge variant="outline" className="text-[11px] font-mono">
                          {formatBytes(stagedMedia.size)}
                        </Badge>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setStagedMedia(null)}
                        className="h-7 text-xs text-muted-foreground"
                      >
                        Clear
                      </Button>
                    </div>

                    <div className="text-xs text-muted-foreground font-mono">
                      Target Filename on Save:{" "}
                      <strong className="text-foreground">
                        {safeContentSlug}_{stagedMediaRole}
                        {stagedMediaIsVideo ? ".mp4" : ".mp3"}
                      </strong>{" "}
                      (replaces existing {stagedMediaRole})
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {stagedMediaIsVideo && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isConvertingAudio}
                          onClick={() => handleConvertStagedVideoToAudio()}
                          className="gap-1.5 text-xs border-sky-500/40 text-sky-300 hover:bg-sky-500/10"
                        >
                          {isConvertingAudio ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Music className="h-3.5 w-3.5" />
                          )}
                          {stagedConvertedAudio ? "Re-Extract MP3 Audio" : "Convert Video → Audio (MP3)"}
                        </Button>
                      )}

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setPendingTrimTarget("media");
                          setPendingTrimFile(stagedMedia);
                          setTrimmerOpen(true);
                        }}
                        className="gap-1.5 text-xs border-primary/40 text-primary hover:bg-primary/10"
                      >
                        <Scissors className="h-3.5 w-3.5" />
                        Trim &amp; Compress
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant={stagedConvertedAudio ? "outline" : "default"}
                        disabled={!selectedFolder || Boolean(isSavingRole)}
                        onClick={() => saveStagedFileToFolder(stagedMedia, stagedMediaRole, "media")}
                        className={`gap-1.5 text-xs ml-auto font-semibold ${
                          stagedConvertedAudio
                            ? "border-primary/40 text-primary hover:bg-primary/10"
                            : "bg-primary text-primary-foreground"
                        }`}
                      >
                        {isSavingRole === stagedMediaRole ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        {stagedConvertedAudio ? "Save Video Only" : "Save & Replace in Folder"}
                      </Button>
                    </div>
                  </>
                )}

                {stagedConvertedAudio && (
                  <div className="rounded-md border border-sky-500/35 bg-sky-500/10 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Music className="h-4 w-4 text-sky-400 shrink-0" />
                        <span className="font-semibold text-xs truncate">
                          Extracted Audio: {stagedConvertedAudio.name}
                        </span>
                        <Badge variant="outline" className="text-[10px] font-mono border-sky-500/40 text-sky-300">
                          {formatBytes(stagedConvertedAudio.size)}
                        </Badge>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setStagedConvertedAudio(null)}
                        className="h-6 text-[11px] text-muted-foreground"
                      >
                        Clear Audio
                      </Button>
                    </div>

                    <div className="text-[11px] text-muted-foreground font-mono">
                      Target Audio Filename:{" "}
                      <strong className="text-foreground">{safeContentSlug}_audio.mp3</strong>{" "}
                      (replaces existing audio)
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setPendingTrimTarget("convertedAudio");
                          setPendingTrimFile(stagedConvertedAudio);
                          setTrimmerOpen(true);
                        }}
                        className="h-8 gap-1.5 text-xs border-sky-500/40 text-sky-300 hover:bg-sky-500/10"
                      >
                        <Scissors className="h-3.5 w-3.5" />
                        Trim Audio
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!selectedFolder || Boolean(isSavingRole)}
                        onClick={() => saveStagedFileToFolder(stagedConvertedAudio, "audio", "convertedAudio")}
                        className="h-8 gap-1.5 text-xs border-sky-500/40 text-sky-300 hover:bg-sky-500/10"
                      >
                        {isSavingRole === "convertedAudio" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        Save Audio Only
                      </Button>

                      {stagedMedia && stagedMediaIsVideo && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={!selectedFolder || Boolean(isSavingRole)}
                          onClick={saveBothVideoAndAudio}
                          className="h-8 gap-1.5 text-xs bg-primary text-primary-foreground font-semibold ml-auto"
                        >
                          {isSavingRole === "both" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Save className="h-3.5 w-3.5" />
                          )}
                          Save Both Video &amp; Audio
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Staged Image & SRT Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {stagedImage && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-semibold truncate">
                      <ImageIcon className="h-4 w-4 text-emerald-400 shrink-0" />
                      {stagedImage.name} ({formatBytes(stagedImage.size)})
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setStagedImage(null)}
                      className="h-6 text-[11px]"
                    >
                      Clear
                    </Button>
                  </div>
                  <p className="text-[11px] font-mono text-muted-foreground">
                    Will save as: {safeContentSlug}_image.{stagedImage.name.split(".").pop() || "jpg"}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!selectedFolder || isSavingRole === "image"}
                    onClick={() => saveStagedFileToFolder(stagedImage, "image")}
                    className="w-full h-8 text-xs gap-1.5"
                  >
                    {isSavingRole === "image" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Save &amp; Auto-Rename Image
                  </Button>
                </div>
              )}

              {stagedSrt && (
                <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-semibold truncate">
                      <FileText className="h-4 w-4 text-sky-400 shrink-0" />
                      {stagedSrt.name} ({formatBytes(stagedSrt.size)})
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setStagedSrt(null)}
                      className="h-6 text-[11px]"
                    >
                      Clear
                    </Button>
                  </div>
                  <p className="text-[11px] font-mono text-muted-foreground">
                    Will save as: {safeContentSlug}.srt
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!selectedFolder || isSavingRole === "srt"}
                    onClick={() => saveStagedFileToFolder(stagedSrt, "srt")}
                    className="w-full h-8 text-xs gap-1.5"
                  >
                    {isSavingRole === "srt" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Save &amp; Auto-Rename SRT
                  </Button>
                </div>
              )}

              {stagedQr && (
                <div className="rounded-lg border border-primary/40 bg-primary/5 p-3 space-y-2 md:col-span-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-semibold truncate">
                      <QrCode className="h-4 w-4 text-primary shrink-0" />
                      Detected QR: {stagedQr.name} ({formatBytes(stagedQr.size)})
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setStagedQr(null)}
                      className="h-6 text-[11px]"
                    >
                      Clear
                    </Button>
                  </div>
                  <p className="text-[11px] font-mono text-muted-foreground">
                    Will organize into: QR/{safeContentSlug}_qr_...
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!selectedFolder || isSavingRole === "qr"}
                    onClick={() => saveStagedFileToFolder(stagedQr, "qr")}
                    className="w-full h-8 text-xs gap-1.5"
                  >
                    {isSavingRole === "qr" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FolderCheck className="h-3.5 w-3.5" />
                    )}
                    Save &amp; Organize into QR/ Folder
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 3. FOLDER CONTENTS VIEWER */}
      {rootPath && selectedFolder && (
        <Card className="border-border">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold">
                  Folder Contents: <span className="text-primary">{selectedFolder}</span>
                </h3>
                <CardDescription className="text-xs font-mono">
                  {activeFolderPath}
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={fetchFolderFiles}
                disabled={loadingFiles}
                className="gap-1.5 text-xs"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingFiles ? "animate-spin" : ""}`} />
                Refresh Files
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            {loadingFiles ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                Reading folder contents...
              </div>
            ) : folderFiles.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8 border border-dashed border-border rounded-lg">
                This folder is empty. Drop or pick files above and save them here.
              </p>
            ) : (
              <>
                {/* Media, Image & Subtitle Assets */}
                {(() => {
                  const mediaAssets = folderFiles.filter((f) => f.kind !== "qr");
                  if (mediaAssets.length === 0) return null;
                  return (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
                        <span>Content Media &amp; Subtitles ({mediaAssets.length})</span>
                      </div>
                      <ul className="space-y-2.5">
                        {mediaAssets.map((f) => {
                          const streamUrl = `/api/factory/file?rootPath=${encodeURIComponent(
                            rootPath
                          )}&folder=${encodeURIComponent(selectedFolder)}&fileName=${encodeURIComponent(
                            f.name
                          )}&t=${Math.round(f.updatedAtMs)}`;
                          const isPreviewing = previewFileName === f.name;

                          return (
                            <li
                              key={f.name}
                              className="rounded-lg border border-border bg-muted/20 p-3 space-y-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                  {f.kind === "video" ? (
                                    <Video className="h-4 w-4 text-primary shrink-0" />
                                  ) : f.kind === "audio" ? (
                                    <Music className="h-4 w-4 text-sky-400 shrink-0" />
                                  ) : f.kind === "image" ? (
                                    <ImageIcon className="h-4 w-4 text-emerald-400 shrink-0" />
                                  ) : (
                                    <FileText className="h-4 w-4 text-amber-400 shrink-0" />
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="text-sm font-mono font-semibold text-foreground truncate">
                                      {f.name}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground font-mono">
                                      {f.kind.toUpperCase()} &bull; {formatBytes(f.size)} &bull;{" "}
                                      {new Date(f.updatedAtMs).toLocaleString()}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={isPreviewing ? "secondary" : "outline"}
                                    onClick={() => handleTogglePreviewFile(f)}
                                    className="h-7 px-2.5 text-xs gap-1"
                                  >
                                    <Eye className="h-3 w-3" />
                                    {isPreviewing ? "Hide" : "View"}
                                  </Button>

                                  {f.kind === "video" && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => handleConvertFolderVideoToAudio(f)}
                                      className="h-7 px-2.5 text-xs gap-1"
                                    >
                                      <Music className="h-3 w-3 text-sky-400" />
                                      To MP3
                                    </Button>
                                  )}

                                  {(f.kind === "video" || f.kind === "audio") && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => handleTrimFolderMedia(f)}
                                      className="h-7 px-2.5 text-xs gap-1 border-primary/40 text-primary"
                                    >
                                      <Scissors className="h-3 w-3" />
                                      Trim
                                    </Button>
                                  )}

                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setFileToDelete(f)}
                                    aria-label={`Delete ${f.name}`}
                                    className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </div>

                              {isPreviewing && (
                                <div className="rounded-md bg-black/70 border border-border p-3">
                                  {f.kind === "image" && (
                                    <img
                                      src={streamUrl}
                                      alt={f.name}
                                      className="max-h-64 mx-auto object-contain rounded"
                                    />
                                  )}
                                  {f.kind === "video" && (
                                    <video
                                      src={streamUrl}
                                      controls
                                      playsInline
                                      className="max-h-72 w-full rounded"
                                    />
                                  )}
                                  {f.kind === "audio" && (
                                    <audio src={streamUrl} controls className="w-full" />
                                  )}
                                  {f.kind === "srt" && (
                                    <pre className="text-xs font-mono text-zinc-200 whitespace-pre-wrap max-h-48 overflow-y-auto">
                                      {previewSrtText || "(empty)"}
                                    </pre>
                                  )}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })()}

                {/* Detected & Organized QR Codes */}
                {(() => {
                  const qrFiles = folderFiles.filter((f) => f.kind === "qr");
                  if (qrFiles.length === 0) return null;
                  const looseQrCount = qrFiles.filter((f) => !f.inQrFolder).length;

                  return (
                    <div className="space-y-2.5 pt-2 border-t border-border/60">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                          <QrCode className="h-4 w-4" />
                          <span>Detected QR Codes ({qrFiles.length})</span>
                          {looseQrCount === 0 ? (
                            <Badge variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-400">
                              Organized in QR/
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-400">
                              {looseQrCount} unorganized in root
                            </Badge>
                          )}
                        </div>

                        {looseQrCount > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={handleOrganizeQrFiles}
                            disabled={isOrganizingQr}
                            className="h-7 px-2.5 text-xs gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                          >
                            {isOrganizingQr ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <FolderCheck className="h-3 w-3" />
                            )}
                            Organize into QR/ Folder
                          </Button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {qrFiles.map((f) => {
                          const streamUrl = `/api/factory/file?rootPath=${encodeURIComponent(
                            rootPath
                          )}&folder=${encodeURIComponent(selectedFolder)}&fileName=${encodeURIComponent(
                            f.name
                          )}&t=${Math.round(f.updatedAtMs)}`;
                          const isRenderableQrImg = /\.(png|svg|webp|jpg|jpeg)$/i.test(f.ext || f.name);
                          const isPreviewing = previewFileName === f.name;

                          return (
                            <div
                              key={f.name}
                              className="rounded-lg border border-primary/25 bg-primary/5 p-3 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                  <QrCode className="h-4 w-4 text-primary shrink-0" />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-mono font-semibold text-foreground truncate" title={f.name}>
                                      {f.displayName || f.name}
                                    </p>
                                    <p className="text-[10px] text-muted-foreground font-mono">
                                      {f.inQrFolder ? "QR/" : "ROOT"} &bull; {formatBytes(f.size)} &bull;{" "}
                                      {(f.ext || "").replace(".", "").toUpperCase()}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  {isRenderableQrImg && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant={isPreviewing ? "secondary" : "outline"}
                                      onClick={() => handleTogglePreviewFile(f)}
                                      className="h-7 px-2 text-[11px] gap-1"
                                    >
                                      <Eye className="h-3 w-3" />
                                      {isPreviewing ? "Hide" : "View"}
                                    </Button>
                                  )}
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => setFileToDelete(f)}
                                    aria-label={`Delete ${f.name}`}
                                    className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </div>

                              {isPreviewing && isRenderableQrImg && (
                                <div className="rounded-md bg-white/95 border border-border p-3 flex justify-center">
                                  <img
                                    src={streamUrl}
                                    alt={f.name}
                                    className="max-h-56 object-contain rounded"
                                  />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Modals */}
      <RootPathSettingsDialog open={rootDialogOpen} onOpenChange={setRootDialogOpen} />

      <MediaTrimmerDialog
        open={trimmerOpen}
        onOpenChange={setTrimmerOpen}
        file={pendingTrimFile}
        onSave={(processedFile) => {
          if (pendingTrimTarget === "convertedAudio") {
            setStagedConvertedAudio(processedFile);
          } else {
            setStagedMedia(processedFile);
          }
          setPendingTrimFile(null);
          toast({
            title: "Media Processed",
            description: `${processedFile.name} (${formatBytes(processedFile.size)}) ready to save to folder.`,
          });
        }}
        onSkip={() => {
          setPendingTrimFile(null);
        }}
      />

      <AlertDialog open={Boolean(fileToDelete)} onOpenChange={(o) => !o && setFileToDelete(null)}>
        <AlertDialogContent className="border-border bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete file from folder?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete <code className="font-mono">{fileToDelete?.name}</code> from{" "}
              <strong>{selectedFolder}</strong>?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteFolderFile}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
