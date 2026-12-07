"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { ref as dbRef, get, update, remove } from "firebase/database";
import { ref as storageRef, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import { db, storage } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Search, QrCode, Trash2, Edit3, RefreshCw, HardDrive, Database, Cloud, Server, ChevronDown, ChevronUp, Copy } from "lucide-react";
import { LoadingOverlay } from "./LoadingOverlay";
import { FileUploader } from "./FileUploader";
import { MediaLivePreview } from "./MediaLivePreview";
import { MediaTrimmerDialog } from "./MediaTrimmerDialog";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import templates from '@/lib/templates.json';
import type { StorageProvider } from "@/app/page";
import { SrtStudio, type SrtStudioHandle } from "./SrtStudio";
import { TemplateCustomizerDialog, type TemplateFontConfig } from "./TemplateCustomizerDialog";
import { cleanWatermarks } from "@/lib/srt-utils";
import { deleteStorageFile, deleteStorageEntry } from "@/lib/storageCleanup";
import { isVideoFile, isVideoUrl, isAudioFile, formatBytes } from "@/lib/clientMediaTrimmer";
import { useGeneratedBaseUrl } from "@/lib/baseUrlSettings";
import { StorageUsageDialog, type StorageUsageRecord } from "./StorageUsageDialog";

const formSchema = z.object({
  name: z.string().optional(),
  template: z.string().optional(),
  enabled: z.boolean().optional(),
  mute: z.boolean().optional(),
});

type EditFormValues = z.infer<typeof formSchema>;

interface DbData extends EditFormValues {
  id?: string;
  mediaUrl: string;
  audioUrl: string;
  srtContent: string;
  name: string;
  template: string;
  enabled: boolean;
  mute: boolean;
  storageProvider: StorageProvider;
  R2mediaPath?: string;
  R2audioPath?: string;
  R2mediaEXP?: string;
  R2audioEXP?: string;
  fontConfig?: TemplateFontConfig | null;
  titleFont?: string | null;
  titleSize?: string | null;
  titleColor?: string | null;
  subtitleFont?: string | null;
  subtitleSize?: string | null;
  subtitleColor?: string | null;
  subtitleMaxWords?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

const readFileAsText = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsText(file);
  });
};

const getFileExtension = (filename: string) => {
  return filename.slice(((filename.lastIndexOf(".") - 1) >>> 0) + 2);
};

const uploadWithProgress = (url: string, formData: FormData, onProgress: (pct: number) => void): Promise<any> => {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const percent = Math.round((event.loaded / event.total) * 100);
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(json);
        } else {
          reject(new Error(json.error || `Upload failed with status ${xhr.status}`));
        }
      } catch {
        reject(new Error("Invalid server response"));
      }
    };

    xhr.onerror = () => reject(new Error("Network connection error during upload"));
    xhr.send(formData);
  });
};

export function EditForm({ onOpenQr }: { onOpenQr?: (id: string, contentName?: string) => void }) {
  const [id, setId] = useState("");
  const [loadedData, setLoadedData] = useState<DbData | null>(null);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [srtFile, setSrtFile] = useState<File | null>(null);
  const [srtContent, setSrtContent] = useState("");
  const srtStudioRef = useRef<SrtStudioHandle | null>(null);
  const [manualTemplate, setManualTemplate] = useState("");
  const [fontConfig, setFontConfig] = useState<TemplateFontConfig | null>(null);
  const [trimmerOpen, setTrimmerOpen] = useState(false);
  const [trimTarget, setTrimTarget] = useState<"media" | "audio">("media");
  const [pendingTrimFile, setPendingTrimFile] = useState<File | null>(null);

  const handleMediaFileSelect = (file: File | null) => {
    if (!file) {
      setMediaFile(null);
      return;
    }
    if (isVideoFile(file)) {
      setPendingTrimFile(file);
      setTrimTarget("media");
      setTrimmerOpen(true);
    } else {
      setMediaFile(file);
    }
  };

  const handleAudioFileSelect = (file: File | null) => {
    if (!file) {
      setAudioFile(null);
      return;
    }
    if (isAudioFile(file)) {
      setPendingTrimFile(file);
      setTrimTarget("audio");
      setTrimmerOpen(true);
    } else {
      setAudioFile(file);
    }
  };

  const handleTrimSave = (trimmedFile: File) => {
    if (trimTarget === "media") {
      setMediaFile(trimmedFile);
      toast({
        title: "Video Ready",
        description: `${trimmedFile.name} (${formatBytes(trimmedFile.size)})`,
      });
    } else {
      setAudioFile(trimmedFile);
      toast({
        title: "Audio Ready",
        description: `${trimmedFile.name} (${formatBytes(trimmedFile.size)})`,
      });
    }
    setPendingTrimFile(null);
  };

  const handleTrimSkip = () => {
    if (pendingTrimFile) {
      if (trimTarget === "media") {
        setMediaFile(pendingTrimFile);
      } else {
        setAudioFile(pendingTrimFile);
      }
    }
    setPendingTrimFile(null);
  };

  const openTrimmerForExisting = (target: "media" | "audio") => {
    const f = target === "media" ? mediaFile : audioFile;
    if (f) {
      setPendingTrimFile(f);
      setTrimTarget(target);
      setTrimmerOpen(true);
    }
  };
  const [isFetching, setIsFetching] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string>("");

  // Directory / Browse state with infinite scroll pagination
  const PAGE_SIZE = 15;
  const [entriesList, setEntriesList] = useState<{ id: string; data: DbData }[]>([]);
  const [isLoadingDirectory, setIsLoadingDirectory] = useState(false);
  const [searchFilter, setSearchFilter] = useState("");
  const [showDirectory, setShowDirectory] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [usageMap, setUsageMap] = useState<Record<string, StorageUsageRecord>>({});
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);

  const directoryScrollRef = useRef<HTMLDivElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  const { toast } = useToast();
  const { buildUrl } = useGeneratedBaseUrl();

  const form = useForm<EditFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: "", template: "", enabled: false, mute: false },
  });

  const fetchDirectory = useCallback(async () => {
    setIsLoadingDirectory(true);
    try {
      const snapshot = await get(dbRef(db, "Saywith"));
      if (snapshot.exists()) {
        const val = snapshot.val();
        const items = Object.entries(val).map(([k, v]) => ({
          id: k,
          data: v as DbData,
        }));
        // Sort newest first
        items.sort((a, b) => {
          const tA = new Date(a.data.updatedAt || a.data.createdAt || 0).getTime();
          const tB = new Date(b.data.updatedAt || b.data.createdAt || 0).getTime();
          return tB - tA;
        });
        setEntriesList(items);
      } else {
        setEntriesList([]);
      }
    } catch (err: any) {
      console.error("Directory fetch error:", err);
    } finally {
      setIsLoadingDirectory(false);
    }
  }, []);

  useEffect(() => {
    fetchDirectory();
  }, [fetchDirectory]);

  useEffect(() => {
    if (loadedData) {
      form.reset({
        name: loadedData.name || "",
        template: loadedData.template || "",
        enabled: loadedData.enabled || false,
        mute: loadedData.mute || false,
      });
      setSrtContent(loadedData.srtContent || "");
      setSrtFile(null);
      setManualTemplate(loadedData.template || "");

      // Populate custom fonts if present, otherwise null for native defaults
      if (loadedData.fontConfig) {
        const cleanLoaded: TemplateFontConfig = {};
        if (loadedData.fontConfig.titleFont) cleanLoaded.titleFont = loadedData.fontConfig.titleFont;
        if (loadedData.fontConfig.titleSize) cleanLoaded.titleSize = loadedData.fontConfig.titleSize;
        if (loadedData.fontConfig.titleColor) cleanLoaded.titleColor = loadedData.fontConfig.titleColor;
        if (loadedData.fontConfig.subtitleFont) cleanLoaded.subtitleFont = loadedData.fontConfig.subtitleFont;
        if (loadedData.fontConfig.subtitleSize) cleanLoaded.subtitleSize = loadedData.fontConfig.subtitleSize;
        if (loadedData.fontConfig.subtitleColor) cleanLoaded.subtitleColor = loadedData.fontConfig.subtitleColor;
        if (typeof loadedData.fontConfig.subtitleMaxWords === "number" && loadedData.fontConfig.subtitleMaxWords > 0) {
          cleanLoaded.subtitleMaxWords = loadedData.fontConfig.subtitleMaxWords;
        }
        setFontConfig(Object.keys(cleanLoaded).length > 0 ? cleanLoaded : null);
      } else if (loadedData.titleFont || loadedData.subtitleFont || loadedData.titleSize || loadedData.subtitleSize || loadedData.titleColor || loadedData.subtitleColor || loadedData.subtitleMaxWords) {
        const cleanLoaded: TemplateFontConfig = {};
        if (loadedData.titleFont) cleanLoaded.titleFont = loadedData.titleFont;
        if (loadedData.titleSize) cleanLoaded.titleSize = loadedData.titleSize;
        if (loadedData.titleColor) cleanLoaded.titleColor = loadedData.titleColor;
        if (loadedData.subtitleFont) cleanLoaded.subtitleFont = loadedData.subtitleFont;
        if (loadedData.subtitleSize) cleanLoaded.subtitleSize = loadedData.subtitleSize;
        if (loadedData.subtitleColor) cleanLoaded.subtitleColor = loadedData.subtitleColor;
        if (typeof loadedData.subtitleMaxWords === "number" && loadedData.subtitleMaxWords > 0) {
          cleanLoaded.subtitleMaxWords = loadedData.subtitleMaxWords;
        }
        setFontConfig(Object.keys(cleanLoaded).length > 0 ? cleanLoaded : null);
      } else {
        setFontConfig(null);
      }
    } else {
      form.reset({ name: "", template: "", enabled: false, mute: false });
      setSrtContent("");
      setSrtFile(null);
      setManualTemplate("");
      setFontConfig(null);
    }
  }, [loadedData, form]);

  const handleIdInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    try {
      if (value.includes('/')) {
        const parts = value.split('/');
        const extractedId = parts.filter(Boolean).pop();
        if (extractedId) {
          setId(extractedId);
          return;
        }
      }
    } catch { }
    setId(value);
  };

  const handleLoadItem = async (targetId: string) => {
    if (!targetId) return;
    setId(targetId);
    setIsFetching(true);
    setLoadedData(null);
    setMediaFile(null);
    setAudioFile(null);
    setSrtFile(null);
    try {
      const snapshot = await get(dbRef(db, `Saywith/${targetId}`));
      if (snapshot.exists()) {
        const data = snapshot.val();
        setLoadedData(data);
        toast({ variant: "success", title: "Entry Loaded", description: `Data for '${data.name || targetId}' ready.` });
      } else {
        toast({ variant: "destructive", title: "Not Found", description: "No data found for this ID." });
      }
    } catch (error: any) {
      toast({ variant: "destructive", title: "Error", description: error.message || "Failed to fetch data." });
    } finally {
      setIsFetching(false);
    }
  };

  const handleDeleteItem = async () => {
    if (!itemToDelete) return;
    setIsUpdating(true);
    setUploadStatus(`Deleting entry '${itemToDelete}' and purging storage files...`);
    try {
      // 1. Fetch item to identify storage provider and paths
      const snapshot = await get(dbRef(db, `Saywith/${itemToDelete}`));
      if (snapshot.exists()) {
        const data = snapshot.val();
        const provider = (data.storageProvider || "r2") as any;
        await deleteStorageEntry({
          provider,
          folder: itemToDelete,
          mediaUrl: data.mediaUrl,
          audioUrl: data.audioUrl,
          R2mediaPath: data.R2mediaPath,
          R2audioPath: data.R2audioPath,
        });
      }

      // 2. Remove record from database
      await remove(dbRef(db, `Saywith/${itemToDelete}`));
      toast({ variant: "success", title: "Deleted & Storage Freed", description: `Entry '${itemToDelete}' and its storage files were removed.` });
      if (id === itemToDelete) {
        setLoadedData(null);
        setId("");
      }
      fetchDirectory();
    } catch (err: any) {
      toast({ variant: "destructive", title: "Delete Failed", description: err.message });
    } finally {
      setIsUpdating(false);
      setItemToDelete(null);
    }
  };

  const onUpdate = async (values: EditFormValues) => {
    if (!id || !loadedData) return;
    setIsUpdating(true);
    setUploadProgress(0);
    setUploadStatus("Preparing updates...");

    try {
      const updates: any = {};
      const dirtyFields = form.formState.dirtyFields;
      const finalTemplate = manualTemplate || values.template;

      if (dirtyFields.name) updates.name = values.name;
      if (finalTemplate !== loadedData.template) updates.template = finalTemplate;
      if (dirtyFields.enabled !== undefined) updates.enabled = values.enabled;
      if (dirtyFields.mute !== undefined) updates.mute = values.mute;

      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const currentStorageProvider = loadedData.storageProvider || 'firebase';

      if (currentStorageProvider === 'firebase') {
        if (mediaFile) {
          setUploadStatus("Uploading new media to Firebase...");
          const mediaExtension = getFileExtension(mediaFile.name);
          const fileRef = storageRef(storage, `messages/${id}/media_${timestamp}.${mediaExtension}`);
          const task = uploadBytesResumable(fileRef, mediaFile);
          await new Promise<void>((resolve, reject) => {
            task.on('state_changed',
              (snap) => setUploadProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100)),
              (err) => reject(err),
              async () => {
                updates.mediaUrl = await getDownloadURL(task.snapshot.ref);
                resolve();
              }
            );
          });
        }

        if (audioFile) {
          setUploadStatus("Uploading new audio to Firebase...");
          const audioExtension = getFileExtension(audioFile.name);
          const fileRef = storageRef(storage, `messages/${id}/audio_${timestamp}.${audioExtension}`);
          const task = uploadBytesResumable(fileRef, audioFile);
          await new Promise<void>((resolve, reject) => {
            task.on('state_changed',
              (snap) => setUploadProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100)),
              (err) => reject(err),
              async () => {
                updates.audioUrl = await getDownloadURL(task.snapshot.ref);
                resolve();
              }
            );
          });
        }
      } else {
        let uploadUrl = '/api/storage/local';
        if (currentStorageProvider === 'github') uploadUrl = '/api/storage/github';
        else if (currentStorageProvider === 'r2') uploadUrl = '/api/storage/r2';

        const formData = new FormData();
        formData.append('folder', id);
        if (mediaFile) {
          const mediaExtension = getFileExtension(mediaFile.name);
          const newMediaFile = new File([mediaFile], `media_${timestamp}.${mediaExtension}`, { type: mediaFile.type });
          formData.append('file1', newMediaFile);
        }
        if (audioFile) {
          const audioExtension = getFileExtension(audioFile.name);
          const newAudioFile = new File([audioFile], `audio_${timestamp}.${audioExtension}`, { type: audioFile.type });
          formData.append('file2', newAudioFile);
        }

        if (mediaFile || audioFile) {
          setUploadStatus(`Uploading updated files to ${currentStorageProvider}...`);
          const responseData = await uploadWithProgress(uploadUrl, formData, (pct) => {
            setUploadProgress(pct);
          });

          if (responseData.file1URL) updates.mediaUrl = responseData.file1URL;
          if (responseData.file2URL) updates.audioUrl = responseData.file2URL;
          if (responseData.R2mediaPath) updates.R2mediaPath = responseData.R2mediaPath;
          if (responseData.R2audioPath) updates.R2audioPath = responseData.R2audioPath;
          if (responseData.R2mediaEXP) updates.R2mediaEXP = responseData.R2mediaEXP;
          if (responseData.R2audioEXP) updates.R2audioEXP = responseData.R2audioEXP;
        }
      }

      const configuredSrt = srtStudioRef.current ? srtStudioRef.current.getProcessedSrt() : srtContent;
      let finalSrtContent = configuredSrt.trim() ? configuredSrt : "1\n00:00:00,000 --> 00:00:05,000\nSayWith";
      finalSrtContent = cleanWatermarks(finalSrtContent);
      if (finalSrtContent !== loadedData.srtContent) {
        updates.srtContent = finalSrtContent;
      }

      // Check font customization updates
      const currentConfigStr = JSON.stringify(fontConfig || null);
      const loadedConfigStr = JSON.stringify(
        loadedData.fontConfig ||
        (loadedData.titleFont || loadedData.subtitleFont || loadedData.titleSize || loadedData.subtitleSize || loadedData.titleColor || loadedData.subtitleColor || loadedData.subtitleMaxWords
          ? {
            ...(loadedData.titleFont ? { titleFont: loadedData.titleFont } : {}),
            ...(loadedData.titleSize ? { titleSize: loadedData.titleSize } : {}),
            ...(loadedData.titleColor ? { titleColor: loadedData.titleColor } : {}),
            ...(loadedData.subtitleFont ? { subtitleFont: loadedData.subtitleFont } : {}),
            ...(loadedData.subtitleSize ? { subtitleSize: loadedData.subtitleSize } : {}),
            ...(loadedData.subtitleColor ? { subtitleColor: loadedData.subtitleColor } : {}),
            ...(typeof loadedData.subtitleMaxWords === "number" ? { subtitleMaxWords: loadedData.subtitleMaxWords } : {}),
          }
          : null)
      );

      if (currentConfigStr !== loadedConfigStr) {
        if (fontConfig) {
          const cleanToSave: Record<string, any> = {};
          if (fontConfig.titleFont && fontConfig.titleFont !== "default") cleanToSave.titleFont = fontConfig.titleFont;
          if (fontConfig.titleSize) cleanToSave.titleSize = fontConfig.titleSize;
          if (fontConfig.titleColor && fontConfig.titleColor !== "default") cleanToSave.titleColor = fontConfig.titleColor;
          if (fontConfig.subtitleFont && fontConfig.subtitleFont !== "default") cleanToSave.subtitleFont = fontConfig.subtitleFont;
          if (fontConfig.subtitleSize) cleanToSave.subtitleSize = fontConfig.subtitleSize;
          if (fontConfig.subtitleColor && fontConfig.subtitleColor !== "default") cleanToSave.subtitleColor = fontConfig.subtitleColor;
          if (typeof fontConfig.subtitleMaxWords === "number" && fontConfig.subtitleMaxWords > 0) {
            cleanToSave.subtitleMaxWords = fontConfig.subtitleMaxWords;
          }

          if (Object.keys(cleanToSave).length > 0) {
            updates.fontConfig = cleanToSave;
            updates.titleFont = cleanToSave.titleFont || null;
            updates.titleSize = cleanToSave.titleSize || null;
            updates.titleColor = cleanToSave.titleColor || null;
            updates.subtitleFont = cleanToSave.subtitleFont || null;
            updates.subtitleSize = cleanToSave.subtitleSize || null;
            updates.subtitleColor = cleanToSave.subtitleColor || null;
            updates.subtitleMaxWords = typeof cleanToSave.subtitleMaxWords === "number" ? cleanToSave.subtitleMaxWords : null;
          } else {
            updates.fontConfig = null;
            updates.titleFont = null;
            updates.titleSize = null;
            updates.titleColor = null;
            updates.subtitleFont = null;
            updates.subtitleSize = null;
            updates.subtitleColor = null;
            updates.subtitleMaxWords = null;
          }
        } else {
          updates.fontConfig = null;
          updates.titleFont = null;
          updates.titleSize = null;
          updates.titleColor = null;
          updates.subtitleFont = null;
          updates.subtitleSize = null;
          updates.subtitleColor = null;
          updates.subtitleMaxWords = null;
        }
      }

      if (Object.keys(updates).length > 0) {
        updates.updatedAt = new Date().toISOString();
        setUploadStatus("Updating database record...");

        // Deep-sanitize updates to ensure no undefined values ever reach Firebase RTDB
        const sanitizeForFirebase = (input: any): any => {
          if (input === undefined) return null;
          if (input === null || typeof input !== "object") return input;
          if (Array.isArray(input)) return input.map(sanitizeForFirebase);
          const sanitized: Record<string, any> = {};
          for (const [key, value] of Object.entries(input)) {
            if (value !== undefined) {
              sanitized[key] = sanitizeForFirebase(value);
            }
          }
          return sanitized;
        };

        const safeUpdates = sanitizeForFirebase(updates);
        await update(dbRef(db, `Saywith/${id}`), safeUpdates);

        // Clean up old media file from storage if a replacement was uploaded
        if (mediaFile && loadedData.mediaUrl) {
          deleteStorageFile({
            provider: currentStorageProvider,
            filePath: loadedData.R2mediaPath,
            fileUrl: loadedData.mediaUrl,
          }).catch((e) => console.warn("Failed to delete old media:", e));
        }

        // Clean up old audio file from storage if a replacement was uploaded
        if (audioFile && loadedData.audioUrl && !loadedData.audioUrl.includes("default-audio.mp3")) {
          deleteStorageFile({
            provider: currentStorageProvider,
            filePath: loadedData.R2audioPath,
            fileUrl: loadedData.audioUrl,
          }).catch((e) => console.warn("Failed to delete old audio:", e));
        }

        setLoadedData(prev => prev ? { ...prev, ...updates } : null);
        toast({ variant: "success", title: "Updated!", description: "Content has been successfully updated and old storage files replaced." });
        setMediaFile(null);
        setAudioFile(null);
        setSrtFile(null);
        fetchDirectory();
      } else {
        toast({ title: "No Changes", description: "No changes were made to save." });
      }
    } catch (error: any) {
      console.error("Error updating data:", error);
      toast({ variant: "destructive", title: "Update Failed", description: error.message || "Failed to update content." });
    } finally {
      setIsUpdating(false);
      setUploadProgress(null);
      setUploadStatus("");
    }
  };

  const getProviderIcon = (provider: StorageProvider) => {
    switch (provider) {
      case "r2":
        return <Cloud className="h-3.5 w-3.5 text-sky-400" />;
      case "github":
        return <Server className="h-3.5 w-3.5 text-emerald-400" />;
      case "local":
        return <HardDrive className="h-3.5 w-3.5 text-purple-400" />;
      default:
        return <Database className="h-3.5 w-3.5 text-orange-400" />;
    }
  };

  const filteredEntries = entriesList.filter(item => {
    const term = searchFilter.toLowerCase();
    const name = item.data.name?.toLowerCase() || "";
    const idStr = item.id.toLowerCase();
    return name.includes(term) || idStr.includes(term);
  });

  const visibleEntries = filteredEntries.slice(0, visibleCount);
  const hasMoreEntries = visibleCount < filteredEntries.length;

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [searchFilter, entriesList.length]);

  useEffect(() => {
    if (!showDirectory || !hasMoreEntries) return;
    const rootEl = directoryScrollRef.current;
    const targetEl = loadMoreSentinelRef.current;
    if (!rootEl || !targetEl) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((prev) => Math.min(filteredEntries.length, prev + PAGE_SIZE));
        }
      },
      { root: rootEl, rootMargin: "80px", threshold: 0.01 }
    );

    observer.observe(targetEl);
    return () => observer.disconnect();
  }, [showDirectory, hasMoreEntries, filteredEntries.length, visibleCount]);

  const isVideo = isVideoFile(mediaFile) || isVideoUrl(loadedData?.mediaUrl);

  return (
    <div className="space-y-6">
      {/* Search / Browse Directory Card */}
      <Card className="border-border">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-xl">Saved Media Directory</CardTitle>
              <CardDescription>Browse existing entries or search directly by Unique ID.</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StorageUsageDialog entries={entriesList} onUsageLoaded={setUsageMap} />
              <Button
                variant="outline"
                size="sm"
                onClick={fetchDirectory}
                disabled={isLoadingDirectory}
                className="gap-1.5"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isLoadingDirectory ? "animate-spin" : ""}`} />
                Refresh
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowDirectory(!showDirectory)}
                className="gap-1.5"
              >
                {showDirectory ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                {showDirectory ? "Hide List" : `Browse (${entriesList.length})`}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Enter 9-digit Unique ID (e.g. 1a2b3c4d5)..."
                value={id}
                onChange={handleIdInputChange}
                className="pl-9"
              />
            </div>
            <Button onClick={() => handleLoadItem(id)} disabled={isFetching || !id} className="gap-2">
              {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Fetch
            </Button>
          </div>

          {showDirectory && (
            <div className="space-y-3 pt-2 border-t border-border">
              <div className="flex items-center gap-2">
                <Input
                  placeholder="Filter saved entries by title or ID..."
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  className="h-9 text-sm"
                />
              </div>

              {isLoadingDirectory ? (
                <div className="flex items-center justify-center p-8 text-sm text-muted-foreground gap-2">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  Loading entries...
                </div>
              ) : filteredEntries.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">
                  {entriesList.length === 0 ? "No entries found in database." : "No entries matched your filter."}
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground px-1">
                    <span>
                      Showing <strong className="text-foreground">{visibleEntries.length}</strong> of{" "}
                      <strong className="text-foreground">{filteredEntries.length}</strong> records
                    </span>
                    {hasMoreEntries && <span>Scroll down to load more</span>}
                  </div>

                  <div
                    ref={directoryScrollRef}
                    className="max-h-80 overflow-y-auto space-y-2 pr-1"
                  >
                    {visibleEntries.map(({ id: entryId, data: item }) => {
                      const recUsage = usageMap[entryId];
                      return (
                        <div
                          key={entryId}
                          className={`flex items-center justify-between p-3 rounded-lg border transition-all ${id === entryId ? "border-primary bg-primary/10" : "border-border bg-background/50 hover:bg-muted/40"
                            }`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="relative w-10 h-10 rounded bg-muted flex items-center justify-center overflow-hidden shrink-0 border border-border">
                              {isVideoUrl(item.mediaUrl) ? (
                                <>
                                  <video
                                    src={`${item.mediaUrl}${item.mediaUrl?.includes("#") ? "" : "#t=0.5"}`}
                                    preload="metadata"
                                    muted
                                    playsInline
                                    className="w-full h-full object-cover pointer-events-none"
                                  />
                                  <span className="absolute bottom-0 right-0 rounded-tl bg-black/80 px-1 text-[8px] font-bold text-primary leading-tight">
                                    VID
                                  </span>
                                </>
                              ) : item.mediaUrl ? (
                                <img src={item.mediaUrl} alt="" className="w-full h-full object-cover" />
                              ) : (
                                <span className="text-xs font-bold text-muted-foreground">TXT</span>
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-sm truncate">{item.name || "Untitled"}</span>
                                <Badge variant={item.enabled ? "default" : "secondary"} className="text-[10px] px-1.5 py-0 h-4">
                                  {item.enabled ? "Active" : "Draft"}
                                </Badge>
                                {recUsage && (
                                  <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 font-mono text-primary border-primary/30">
                                    {formatBytes(recUsage.totalBytes)}
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                                <code className="text-foreground/80 font-mono">{entryId}</code>
                                <span>&bull;</span>
                                <span className="flex items-center gap-1">
                                  {getProviderIcon(item.storageProvider)}
                                  {item.storageProvider || "firebase"}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 pl-2">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleLoadItem(entryId)}
                              className="h-8 px-2.5 text-xs gap-1"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Edit
                            </Button>

                            {onOpenQr && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => onOpenQr(entryId, item.name)}
                                className="h-8 px-2 text-xs gap-1"
                                title="Open in QR Art Studio"
                              >
                                <QrCode className="h-3.5 w-3.5" />
                              </Button>
                            )}

                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setItemToDelete(entryId)}
                              className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                              title="Delete entry"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}

                    {hasMoreEntries && (
                      <div
                        ref={loadMoreSentinelRef}
                        className="py-2 flex items-center justify-center"
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setVisibleCount((prev) =>
                              Math.min(filteredEntries.length, prev + PAGE_SIZE)
                            )
                          }
                          className="text-xs text-muted-foreground hover:text-foreground gap-1.5"
                        >
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Load more ({filteredEntries.length - visibleEntries.length} remaining)
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit Record Modal with Fixed Save Footer */}
      <Dialog
        open={Boolean(loadedData)}
        onOpenChange={(open) => {
          if (!open && !isUpdating) {
            setLoadedData(null);
            setId("");
          }
        }}
      >
        <DialogContent className="max-w-[98vw] w-[98vw] h-[92dvh] p-0 flex flex-col overflow-hidden border-border bg-card">
          {loadedData && (
            <>
              <DialogHeader className="shrink-0 p-6 pb-4 border-b border-border bg-muted/20 pr-12 text-left">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <DialogTitle className="text-xl truncate">
                      Edit: {loadedData.name || id}
                    </DialogTitle>
                    <DialogDescription>
                      Unique ID: <code className="text-foreground font-mono">{id}</code> &bull; Storage:{" "}
                      <strong>{loadedData.storageProvider || "firebase"}</strong>
                    </DialogDescription>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground pt-0.5">
                      <span>Public URL:</span>
                      <code className="font-mono text-primary break-all">{buildUrl(id)}</code>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-5 w-5 text-muted-foreground hover:text-foreground shrink-0"
                        title="Copy generated link"
                        aria-label="Copy generated public link"
                        onClick={() => {
                          if (typeof navigator !== "undefined" && navigator.clipboard) {
                            navigator.clipboard.writeText(buildUrl(id));
                            toast({ title: "Copied!", description: "Public link copied to clipboard." });
                          }
                        }}
                      >
                        <Copy className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                  {onOpenQr && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onOpenQr(id, loadedData.name)}
                      className="gap-2 shrink-0"
                    >
                      <QrCode className="h-4 w-4 text-primary" />
                      Open in QR Studio
                    </Button>
                  )}
                </div>
              </DialogHeader>

              <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
                <Form {...form}>
                  <form id="edit-record-form" onSubmit={form.handleSubmit(onUpdate)}>
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                      {/* Column 1 (Wider): Record Fields, Asset Uploaders, SRT Editor & Switches */}
                      <div className="xl:col-span-8 space-y-5 min-w-0">
                        <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Content Name</FormLabel>
                      <FormControl>
                        <Input placeholder="Enter content name" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="space-y-3">
                  <FormField
                    control={form.control}
                    name="template"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Template</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select a template" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent className="max-h-60">
                            {templates.map((template) => (
                              <SelectItem key={template.value} value={template.value}>
                                {template.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* Template Typography & Font Customizer */}
                  <div className="pt-1">
                    <TemplateCustomizerDialog
                      templateValue={manualTemplate || form.watch("template") || loadedData.template || "template1"}
                      contentName={form.watch("name") || loadedData.name || "SayWith Content Name"}
                      sampleSubtitle={
                        srtContent
                          ? srtContent.split(/\r?\n\s*\r?\n/)[0]?.split(/\r?\n/).slice(2).join(" ") ||
                          "Say it with style, make it unforgettable."
                          : "Say it with style, make it unforgettable."
                      }
                      fontConfig={fontConfig}
                      onSave={setFontConfig}
                    />
                  </div>

                  <FormItem>
                    <FormLabel>Manual Template Value</FormLabel>
                    <FormControl>
                      <Input
                        value={manualTemplate}
                        onChange={(e) => setManualTemplate(e.target.value)}
                        placeholder="Manual template identifier"
                      />
                    </FormControl>
                  </FormItem>
                </div>

                <div className="space-y-4 border-t border-border pt-4">
                  <h3 className="font-semibold text-sm">Media, Audio &amp; Subtitle Assets</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <FileUploader
                      id="media-file-edit"
                      label="Replace Media File"
                      accept="image/*,video/*"
                      file={mediaFile}
                      onFileSelect={handleMediaFileSelect}
                    />
                    <FileUploader
                      id="audio-file-edit"
                      label="Replace Audio File"
                      accept="audio/*"
                      file={audioFile}
                      onFileSelect={handleAudioFileSelect}
                    />
                  </div>

                  <FileUploader
                    id="srt-file-edit"
                    label="Upload New SRT File"
                    accept=".srt,.txt"
                    file={srtFile}
                    onFileSelect={async (file) => {
                      setSrtFile(file);
                      if (file) {
                        try {
                          let text = await readFileAsText(file);
                          text = cleanWatermarks(text);
                          setSrtContent(text);
                          toast({ title: "SRT File Loaded", description: `Loaded "${file.name}" into editor and preview.` });
                        } catch (err: any) {
                          toast({ variant: "destructive", title: "Failed to read SRT file", description: err.message });
                        }
                      }
                    }}
                  />

                  <SrtStudio
                    studioRef={srtStudioRef}
                    originalSrt={loadedData.srtContent || ""}
                    currentSrt={srtContent}
                    onSrtChange={setSrtContent}
                    audioFile={audioFile}
                    audioUrl={!audioFile ? loadedData.audioUrl : null}
                    mediaFile={mediaFile}
                    mediaUrl={!mediaFile ? loadedData.mediaUrl : null}
                    title="Subtitles (SRT) Preview & Studio"
                    description="Live cue stream, interactive cue editor, batch timing tools, or raw SRT editing."
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-border pt-4">
                  <FormField
                    control={form.control}
                    name="enabled"
                    render={({ field }) => (
                      <FormItem className="flex flex-row items-center space-x-3 space-y-0 rounded-md border border-border p-4 bg-background/50">
                        <FormControl>
                          <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                        </FormControl>
                        <div className="space-y-1 leading-none">
                          <FormLabel>Active / Published</FormLabel>
                          <FormDescription>Toggle entry visibility</FormDescription>
                        </div>
                      </FormItem>
                    )}
                  />

                  {isVideo && (
                    <FormField
                      control={form.control}
                      name="mute"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border border-border p-4 bg-background/50">
                          <FormControl>
                            <Checkbox checked={field.value} onCheckedChange={field.onChange} />
                          </FormControl>
                          <div className="space-y-1 leading-none">
                            <FormLabel>Mute Video Audio</FormLabel>
                            <FormDescription>Rely on separate audio track</FormDescription>
                          </div>
                        </FormItem>
                      )}
                    />
                  )}
                </div>
                      </div>

                      {/* Column 2 (Smaller): Live Media & Audio Preview Only */}
                      <aside className="xl:col-span-4 space-y-4 min-w-0 xl:sticky xl:top-0">
                        <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
                            <h3 className="font-semibold text-sm text-foreground">Live Preview</h3>
                            <span className="text-[11px] font-mono text-muted-foreground">Preview Only</span>
                          </div>

                          <div className="space-y-3">
                            <MediaLivePreview
                              file={mediaFile}
                              url={!mediaFile ? loadedData.mediaUrl : null}
                              type="media"
                              srtContent={srtContent}
                              onClear={() => setMediaFile(null)}
                              onTrim={isVideoFile(mediaFile) ? () => openTrimmerForExisting("media") : undefined}
                            />
                            <MediaLivePreview
                              file={audioFile}
                              url={!audioFile ? loadedData.audioUrl : null}
                              type="audio"
                              srtContent={srtContent}
                              onClear={() => setAudioFile(null)}
                              onTrim={audioFile ? () => openTrimmerForExisting("audio") : undefined}
                            />
                          </div>
                        </div>
                      </aside>
                    </div>

                {/* Inline progress removed — popup overlay used instead */}
                  </form>
                </Form>
              </div>

              <div className="shrink-0 border-t border-border bg-card/95 backdrop-blur-sm px-6 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] flex items-center justify-end gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isUpdating}
                  onClick={() => {
                    setLoadedData(null);
                    setId("");
                  }}
                >
                  Close
                </Button>
                <Button
                  type="submit"
                  form="edit-record-form"
                  disabled={isUpdating}
                  className="flex-1 sm:flex-none sm:min-w-[200px] bg-accent text-accent-foreground hover:bg-accent/90 gap-2 h-10 text-sm font-semibold"
                >
                  {isUpdating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {isUpdating ? "Saving Changes..." : "Update Content"}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Alert */}
      <AlertDialog open={!!itemToDelete} onOpenChange={(open) => !open && setItemToDelete(null)}>
        <AlertDialogContent className="border-border bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete entry <code className="font-mono text-foreground">{itemToDelete}</code>?
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteItem} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Popup loading overlay */}
      <LoadingOverlay
        open={isUpdating}
        title={uploadProgress !== null && uploadProgress < 100 ? "Uploading File…" : "Saving Changes…"}
        description={uploadStatus}
        progress={uploadProgress}
      />

      {/* Media Trimmer Dialog (Optional) */}
      <MediaTrimmerDialog
        open={trimmerOpen}
        onOpenChange={setTrimmerOpen}
        file={pendingTrimFile}
        onSave={handleTrimSave}
        onSkip={handleTrimSkip}
      />
    </div>
  );
}
