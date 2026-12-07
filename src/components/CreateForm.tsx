"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { ref as dbRef, set, child } from "firebase/database";
import { ref as storageRef, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import { db, storage } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Copy, QrCode, FolderOpen, RefreshCw, Sparkles } from "lucide-react";
import { LoadingOverlay } from "./LoadingOverlay";
import { FileUploader } from "./FileUploader";
import { MediaLivePreview } from "./MediaLivePreview";
import { MediaTrimmerDialog } from "./MediaTrimmerDialog";
import { SrtStudio, type SrtStudioHandle } from "./SrtStudio";
import { TemplateCustomizerDialog, type TemplateFontConfig } from "./TemplateCustomizerDialog";
import { cleanWatermarks } from "@/lib/srt-utils";
import { isVideoFile, isAudioFile, formatBytes } from "@/lib/clientMediaTrimmer";
import { useGeneratedBaseUrl } from "@/lib/baseUrlSettings";
import { useRootPath, joinLocalPath } from "@/lib/rootPathSettings";
import type { FactoryFolderInfo, FactoryFileInfo, FactoryTransferPayload } from "./FactoryTab";
import { Progress } from "@/components/ui/progress";
import templates from '@/lib/templates.json';
import type { StorageProvider } from "@/app/page";

const formSchema = z.object({
  name: z.string().optional(),
  template: z.string().optional(),
  enabled: z.boolean().default(false),
  mute: z.boolean().default(false),
});

const generateUniqueId = () => {
  const timestamp = Date.now().toString(36);
  const randomPart = Math.random().toString(36).substring(2, 5);
  return (timestamp + randomPart).slice(0, 9);
};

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

export function CreateForm({
  storageProvider,
  onOpenQr,
  prefillData,
  onPrefillConsumed,
}: {
  storageProvider: StorageProvider;
  onOpenQr?: (id: string, contentName?: string) => void;
  prefillData?: FactoryTransferPayload | null;
  onPrefillConsumed?: () => void;
}) {
  const { rootPath } = useRootPath();
  const [rootFolders, setRootFolders] = useState<FactoryFolderInfo[]>([]);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [selectedFolder, setSelectedFolder] = useState<string>(prefillData?.contentName || "");
  const [loadingFolderAssets, setLoadingFolderAssets] = useState(false);

  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [srtFile, setSrtFile] = useState<File | null>(null);
  const [srtContent, setSrtContent] = useState<string>("1\n00:00:00,000 --> 00:00:05,000\nSayWith");
  const [originalSrtContent, setOriginalSrtContent] = useState<string>("1\n00:00:00,000 --> 00:00:05,000\nSayWith");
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
  const [isLoading, setIsLoading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadStatus, setUploadStatus] = useState<string>("");
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);
  const [newId, setNewId] = useState("");
  const [createdContentName, setCreatedContentName] = useState("");
  const { toast } = useToast();
  const { baseUrl } = useGeneratedBaseUrl();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: prefillData?.contentName || "",
      template: "",
      enabled: false,
      mute: false,
    },
  });

  const fetchRootFolders = useCallback(async () => {
    if (!rootPath) {
      setRootFolders([]);
      return;
    }
    setLoadingFolders(true);
    try {
      const res = await fetch(`/api/factory/folders?rootPath=${encodeURIComponent(rootPath)}`);
      const data = await res.json();
      if (res.ok && Array.isArray(data.folders)) {
        setRootFolders(data.folders);
      } else {
        setRootFolders([]);
      }
    } catch {
      setRootFolders([]);
    } finally {
      setLoadingFolders(false);
    }
  }, [rootPath]);

  useEffect(() => {
    fetchRootFolders();
  }, [fetchRootFolders]);

  useEffect(() => {
    if (!prefillData) return;
    if (prefillData.contentName) {
      form.setValue("name", prefillData.contentName, {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: true,
      });
      setSelectedFolder(prefillData.contentName);
      fetchRootFolders();
    }
    if (prefillData.mediaFile) setMediaFile(prefillData.mediaFile);
    if (prefillData.audioFile) setAudioFile(prefillData.audioFile);
    if (prefillData.srtFile) setSrtFile(prefillData.srtFile);
    if (prefillData.srtContent) {
      const cleanedPrefill = cleanWatermarks(prefillData.srtContent);
      setSrtContent(cleanedPrefill);
      setOriginalSrtContent(cleanedPrefill);
    }
    onPrefillConsumed?.();
  }, [prefillData, form, onPrefillConsumed, fetchRootFolders]);

  const activeFolderDir = selectedFolder && rootPath ? joinLocalPath(rootPath, selectedFolder) : rootPath || undefined;

  const handleSelectFolderAsContentName = (folderName: string) => {
    if (!folderName) return;
    setSelectedFolder(folderName);
    form.setValue("name", folderName, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: true,
    });
  };

  const handleAutoLoadFolderFiles = async (targetFolderName?: string) => {
    const folder = targetFolderName || selectedFolder || form.getValues("name");
    if (!rootPath || !folder) return;

    setLoadingFolderAssets(true);
    try {
      const res = await fetch(
        `/api/factory/folders?rootPath=${encodeURIComponent(rootPath)}&folder=${encodeURIComponent(folder)}`
      );
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.files)) {
        throw new Error(data?.error || "Folder could not be read.");
      }

      const files: FactoryFileInfo[] = data.files;
      const latestVideo = files.find((f) => f.kind === "video");
      const latestImage = files.find((f) => f.kind === "image");
      const latestAudio = files.find((f) => f.kind === "audio");
      const latestSrt = files.find((f) => f.kind === "srt");

      const loadBlobFile = async (f: FactoryFileInfo) => {
        const r = await fetch(
          `/api/factory/file?rootPath=${encodeURIComponent(rootPath)}&folder=${encodeURIComponent(
            folder
          )}&fileName=${encodeURIComponent(f.name)}`
        );
        const b = await r.blob();
        return new File([b], f.name, { type: f.mimeType || b.type || "application/octet-stream" });
      };

      const loadedLabels: string[] = [];
      const primaryMedia = latestVideo || latestImage;
      if (primaryMedia) {
        setMediaFile(await loadBlobFile(primaryMedia));
        loadedLabels.push(primaryMedia.name);
      }
      if (latestAudio) {
        setAudioFile(await loadBlobFile(latestAudio));
        loadedLabels.push(latestAudio.name);
      }
      if (latestSrt) {
        const sFile = await loadBlobFile(latestSrt);
        setSrtFile(sFile);
        const cleanedFolderSrt = cleanWatermarks(await sFile.text());
        setSrtContent(cleanedFolderSrt);
        setOriginalSrtContent(cleanedFolderSrt);
        loadedLabels.push(latestSrt.name);
      }

      if (loadedLabels.length > 0) {
        toast({
          title: "Folder Files Loaded",
          description: `Loaded: ${loadedLabels.join(", ")}`,
        });
      } else {
        toast({
          title: "Folder Empty",
          description: `No prepared media/audio/srt files found inside "${folder}".`,
        });
      }
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Failed to Load Folder Files",
        description: err?.message || "Could not inspect folder.",
      });
    } finally {
      setLoadingFolderAssets(false);
    }
  };

  const copyToClipboard = (text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      toast({ title: "Copied!", description: "The URL has been copied to your clipboard." });
    }
  };

  const onSubmit = async (values: z.infer<typeof formSchema>) => {
    setIsLoading(true);
    setUploadProgress(0);
    setUploadStatus("Initializing upload...");

    try {
      const saywithRef = dbRef(db, 'Saywith');
      const uniqueId = generateUniqueId();
      const newSaywithRef = child(saywithRef, uniqueId);
      setNewId(uniqueId);

      const dataToSave: any = {
        ...values,
        name: (values.name ?? "").trim(),
        template: (manualTemplate || values.template || "").trim(),
        enabled: Boolean(values.enabled),
        mute: Boolean(values.mute),
      };

      if (!audioFile) {
        dataToSave.audioUrl = '/default-audio.mp3';
      }

      const now = new Date().toISOString();
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

      if (storageProvider === "firebase") {
        setUploadStatus("Uploading to Firebase Storage...");
        if (mediaFile) {
          const mediaExtension = getFileExtension(mediaFile.name);
          const fileRef = storageRef(storage, `messages/${uniqueId}/media_${timestamp}.${mediaExtension}`);
          const task = uploadBytesResumable(fileRef, mediaFile);

          await new Promise<void>((resolve, reject) => {
            task.on('state_changed',
              (snapshot) => {
                const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
                setUploadProgress(pct);
              },
              (error) => reject(error),
              async () => {
                dataToSave.mediaUrl = await getDownloadURL(task.snapshot.ref);
                resolve();
              }
            );
          });
        }

        if (audioFile) {
          setUploadStatus("Uploading audio track...");
          const audioExtension = getFileExtension(audioFile.name);
          const fileRef = storageRef(storage, `messages/${uniqueId}/audio_${timestamp}.${audioExtension}`);
          const task = uploadBytesResumable(fileRef, audioFile);

          await new Promise<void>((resolve, reject) => {
            task.on('state_changed',
              (snapshot) => {
                const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
                setUploadProgress(pct);
              },
              (error) => reject(error),
              async () => {
                dataToSave.audioUrl = await getDownloadURL(task.snapshot.ref);
                resolve();
              }
            );
          });
        }
      } else {
        // github, r2, or local
        let uploadUrl = '/api/storage/local';
        if (storageProvider === 'github') uploadUrl = '/api/storage/github';
        else if (storageProvider === 'r2') uploadUrl = '/api/storage/r2';

        const providerLabel = storageProvider === 'r2' ? 'Cloudflare R2' : storageProvider === 'github' ? 'GitHub' : 'Local Disk';
        setUploadStatus(`Uploading to ${providerLabel}...`);

        const formData = new FormData();
        formData.append('folder', uniqueId);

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
          const responseData = await uploadWithProgress(uploadUrl, formData, (pct) => {
            setUploadProgress(pct);
          });

          if (responseData.file1URL) dataToSave.mediaUrl = responseData.file1URL;
          if (responseData.file2URL) dataToSave.audioUrl = responseData.file2URL;
          if (responseData.R2mediaPath) dataToSave.R2mediaPath = responseData.R2mediaPath;
          if (responseData.R2audioPath) dataToSave.R2audioPath = responseData.R2audioPath;
          if (responseData.R2mediaEXP) dataToSave.R2mediaEXP = responseData.R2mediaEXP;
          if (responseData.R2audioEXP) dataToSave.R2audioEXP = responseData.R2audioEXP;
        }
      }

      setUploadStatus("Saving subtitles & database entry...");
      const configuredSrt = srtStudioRef.current ? srtStudioRef.current.getProcessedSrt() : srtContent;
      let finalSrt = configuredSrt && configuredSrt.trim() ? configuredSrt : "1\n00:00:00,000 --> 00:00:05,000\nSayWith";
      finalSrt = cleanWatermarks(finalSrt);
      dataToSave.srtContent = finalSrt;

      dataToSave.storageProvider = storageProvider;
      if (fontConfig) {
        const cleanFontConfig: Record<string, any> = {};
        if (fontConfig.titleFont && fontConfig.titleFont !== "default") cleanFontConfig.titleFont = fontConfig.titleFont;
        if (fontConfig.titleSize) cleanFontConfig.titleSize = fontConfig.titleSize;
        if (fontConfig.titleColor && fontConfig.titleColor !== "default") cleanFontConfig.titleColor = fontConfig.titleColor;
        if (fontConfig.subtitleFont && fontConfig.subtitleFont !== "default") cleanFontConfig.subtitleFont = fontConfig.subtitleFont;
        if (fontConfig.subtitleSize) cleanFontConfig.subtitleSize = fontConfig.subtitleSize;
        if (fontConfig.subtitleColor && fontConfig.subtitleColor !== "default") cleanFontConfig.subtitleColor = fontConfig.subtitleColor;
        if (typeof fontConfig.subtitleMaxWords === "number" && fontConfig.subtitleMaxWords > 0) {
          cleanFontConfig.subtitleMaxWords = fontConfig.subtitleMaxWords;
        }

        if (Object.keys(cleanFontConfig).length > 0) {
          dataToSave.fontConfig = cleanFontConfig;
          if (cleanFontConfig.titleFont) dataToSave.titleFont = cleanFontConfig.titleFont;
          if (cleanFontConfig.titleSize) dataToSave.titleSize = cleanFontConfig.titleSize;
          if (cleanFontConfig.titleColor) dataToSave.titleColor = cleanFontConfig.titleColor;
          if (cleanFontConfig.subtitleFont) dataToSave.subtitleFont = cleanFontConfig.subtitleFont;
          if (cleanFontConfig.subtitleSize) dataToSave.subtitleSize = cleanFontConfig.subtitleSize;
          if (cleanFontConfig.subtitleColor) dataToSave.subtitleColor = cleanFontConfig.subtitleColor;
          if (typeof cleanFontConfig.subtitleMaxWords === "number") dataToSave.subtitleMaxWords = cleanFontConfig.subtitleMaxWords;
        }
      }
      dataToSave.createdAt = now;
      dataToSave.updatedAt = now;

      // Deep-sanitize dataToSave to guarantee no undefined values reach Firebase RTDB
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

      await set(newSaywithRef, sanitizeForFirebase(dataToSave));

      const submittedFolderOrName = (values.name || selectedFolder || "").trim();
      setCreatedContentName(submittedFolderOrName);
      setShowSuccessDialog(true);
      copyToClipboard(`${baseUrl}${uniqueId}`);
      form.reset({ name: "", template: "", enabled: false, mute: false });
      setManualTemplate("");
      setFontConfig(null);
      setMediaFile(null);
      setAudioFile(null);
      setSrtFile(null);
      setSrtContent("1\n00:00:00,000 --> 00:00:05,000\nSayWith");
      setOriginalSrtContent("1\n00:00:00,000 --> 00:00:05,000\nSayWith");
    } catch (error: any) {
      console.error("Error creating entry:", error);
      toast({
        variant: "destructive",
        title: "Creation Failed",
        description: error.message || "There was a problem with your request. Please try again.",
      });
    } finally {
      setIsLoading(false);
      setUploadProgress(null);
      setUploadStatus("");
    }
  };

  const openQrGenerator = () => {
    setShowSuccessDialog(false);
    if (onOpenQr) {
      onOpenQr(newId, createdContentName || undefined);
    } else {
      window.open(`/qr/${newId}`, '_blank');
    }
  };

  const isVideo = isVideoFile(mediaFile);

  return (
    <>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 pb-24">
          <Card className="border-border">
            <CardHeader>
              <CardTitle>Create New Content</CardTitle>
              <CardDescription>Fill out the form below to add a new multimedia entry to the database.</CardDescription>
            </CardHeader>
            <CardContent className="p-4 sm:p-6 pt-4">
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* Column 1 (Wider): Forms, Asset Uploaders, Switches & SRT Editor */}
                <div className="xl:col-span-8 space-y-5 min-w-0">
                  <div className="space-y-3">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Content Name / Title</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g. Birthday greeting for Sarah" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {rootPath && (
                  <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium flex items-center gap-1.5 text-muted-foreground">
                        <FolderOpen className="h-3.5 w-3.5 text-primary" />
                        Select Folder as Content Name &amp; Upload Directory (Latest → Old)
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={fetchRootFolders}
                        disabled={loadingFolders}
                        className="h-6 px-2 text-[11px] gap-1"
                      >
                        <RefreshCw className={`h-3 w-3 ${loadingFolders ? "animate-spin" : ""}`} />
                        Refresh
                      </Button>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <Select value={selectedFolder} onValueChange={handleSelectFolderAsContentName}>
                        <SelectTrigger className="h-9 text-xs flex-1">
                          <SelectValue
                            placeholder={
                              rootFolders.length === 0
                                ? "No folders found in Root Path"
                                : "Pick folder from Root Path (Latest → Old)..."
                            }
                          />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {selectedFolder && !rootFolders.some((f) => f.name === selectedFolder) && (
                            <SelectItem key={selectedFolder} value={selectedFolder} className="text-xs">
                              {selectedFolder}
                            </SelectItem>
                          )}
                          {rootFolders.map((f) => (
                            <SelectItem key={f.name} value={f.name} className="text-xs">
                              {f.name} ({f.fileCount} files &bull; {formatBytes(f.totalBytes)})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={!selectedFolder || loadingFolderAssets}
                        onClick={() => handleAutoLoadFolderFiles()}
                        className="h-9 text-xs gap-1.5 shrink-0 border border-primary/30 text-primary"
                      >
                        {loadingFolderAssets ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        Load Folder Files
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <FormField
                  control={form.control}
                  name="template"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Visual Template</FormLabel>
                      <Select onValueChange={field.onChange} defaultValue={field.value} value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select a template" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent className="max-h-60">
                          {templates.map(template => (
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
                    templateValue={manualTemplate || form.watch("template") || "template1"}
                    contentName={form.watch("name") || "SayWith Content Name"}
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
                  <FormLabel>Manual Template Value (Optional)</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g. custom_template_v1"
                      value={manualTemplate}
                      onChange={(e) => setManualTemplate(e.target.value)}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              </div>

                  <div className="space-y-4 border-t border-border pt-4">
                    <h3 className="font-semibold text-sm text-foreground">Media Assets</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <FileUploader
                        id="media-file"
                        label="Media File (Image or Video)"
                        accept="image/*,video/*"
                        file={mediaFile}
                        baseDirectory={activeFolderDir}
                        onFileSelect={handleMediaFileSelect}
                      />

                      <FileUploader
                        id="audio-file"
                        label="Audio Track (MP3)"
                        accept="audio/mpeg,audio/mp3,audio/*"
                        file={audioFile}
                        baseDirectory={activeFolderDir}
                        onFileSelect={handleAudioFileSelect}
                      />
                    </div>

                    <FileUploader
                      id="srt-file"
                      label="Subtitles File (.srt or .txt)"
                      accept=".srt,.txt"
                      file={srtFile}
                      baseDirectory={activeFolderDir}
                      onFileSelect={async (file) => {
                        setSrtFile(file);
                        if (file) {
                          try {
                            let text = await readFileAsText(file);
                            text = cleanWatermarks(text);
                            setSrtContent(text);
                            setOriginalSrtContent(text);
                            toast({ title: "SRT File Loaded", description: `Loaded "${file.name}" into preview & editor.` });
                          } catch (err: any) {
                            toast({ variant: "destructive", title: "Failed to read SRT file", description: err.message });
                          }
                        }
                      }}
                    />

                    {/* Live SRT Preview & Studio */}
                    <SrtStudio
                      studioRef={srtStudioRef}
                      originalSrt={originalSrtContent}
                      currentSrt={srtContent}
                      onSrtChange={setSrtContent}
                      audioFile={audioFile}
                      mediaFile={mediaFile}
                      title="Subtitles Preview & Studio"
                      description="Live cue stream, inline subtitle editor, and batch timing tools."
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-border pt-4">
                    <FormField
                      control={form.control}
                      name="enabled"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center space-x-3 space-y-0 rounded-md border border-border p-4 bg-background/50">
                          <FormControl>
                            <Checkbox
                              checked={field.value}
                              onCheckedChange={field.onChange}
                            />
                          </FormControl>
                          <div className="space-y-1 leading-none">
                            <FormLabel>Active / Published</FormLabel>
                            <FormDescription>Toggle to enable public access</FormDescription>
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
                              <Checkbox
                                checked={field.value}
                                onCheckedChange={field.onChange}
                              />
                            </FormControl>
                            <div className="space-y-1 leading-none">
                              <FormLabel>Mute Video Audio</FormLabel>
                              <FormDescription>Play only the uploaded audio track</FormDescription>
                            </div>
                          </FormItem>
                        )}
                      />
                    )}
                  </div>
                </div>

                {/* Column 2 (Smaller): Live Media & Audio Preview Only */}
                <aside className="xl:col-span-4 space-y-4 min-w-0 xl:sticky xl:top-20">
                  <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
                      <h3 className="font-semibold text-sm text-foreground">Live Preview</h3>
                      <span className="text-[11px] font-mono text-muted-foreground">Preview Only</span>
                    </div>

                    {!mediaFile && !audioFile ? (
                      <div className="rounded-md border border-dashed border-border bg-background/40 p-6 text-center text-xs text-muted-foreground">
                        Upload an image, video, or audio file in the form to preview it here with synced subtitles.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {mediaFile && (
                          <MediaLivePreview
                            file={mediaFile}
                            type="media"
                            srtContent={srtContent}
                            onClear={() => setMediaFile(null)}
                            onTrim={isVideoFile(mediaFile) ? () => openTrimmerForExisting("media") : undefined}
                          />
                        )}
                        {audioFile && (
                          <MediaLivePreview
                            file={audioFile}
                            type="audio"
                            srtContent={srtContent}
                            onClear={() => setAudioFile(null)}
                            onTrim={() => openTrimmerForExisting("audio")}
                          />
                        )}
                      </div>
                    )}
                  </div>
                </aside>
              </div>

              {/* Inline progress removed — popup overlay used instead */}
            </CardContent>
          </Card>

          <div className="fixed bottom-0 left-0 right-0 z-20 bg-background/95 backdrop-blur-md border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:px-6 lg:px-8">
            <div className="w-full flex justify-end">
              <Button
                type="submit"
                disabled={isLoading}
                className="w-full sm:w-auto sm:min-w-[220px] bg-accent text-accent-foreground hover:bg-accent/90 gap-2 h-10 px-6 text-sm font-semibold shadow-md"
              >
                {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {isLoading ? "Saving Content..." : "Save Content"}
              </Button>
            </div>
          </div>
        </form>
      </Form>

      <AlertDialog open={showSuccessDialog} onOpenChange={setShowSuccessDialog}>
        <AlertDialogContent className="border-border bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl">Content Created Successfully!</AlertDialogTitle>
            <AlertDialogDescription>
              Your multimedia entry has been saved. The public link has been copied to your clipboard.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex items-center space-x-2 bg-muted p-3 rounded-md border border-border">
            <pre className="text-sm text-foreground truncate flex-1 font-mono">{baseUrl}{newId}</pre>
            <Button variant="ghost" size="icon" onClick={() => copyToClipboard(`${baseUrl}${newId}`)}>
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <AlertDialogFooter className="mt-4 sm:justify-between gap-2">
            <Button variant="default" onClick={openQrGenerator} className="gap-2">
              <QrCode className="h-4 w-4" />
              Open in QR Art Studio
            </Button>
            <AlertDialogAction onClick={() => setShowSuccessDialog(false)}>Done</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Popup loading overlay */}
      <LoadingOverlay
        open={isLoading}
        title={uploadProgress !== null && uploadProgress < 100 ? "Uploading File…" : "Saving Content…"}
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
    </>
  );
}
