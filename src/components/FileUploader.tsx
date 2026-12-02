"use client";

import { useRef, useState, useEffect, type ChangeEvent, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Upload, FileText, Music, Video, Image as ImageIcon } from "lucide-react";
import mime from "mime-types";

type FileUploaderProps = {
  onFileSelect: (file: File | null) => void;
  accept: string;
  label: string;
  file: File | null;
  className?: string;
  id: string;
  baseDirectory?: string;
};

const getIcon = (type: string, name?: string) => {
  if (type.startsWith("image/") || /\.(jpg|jpeg|png|webp|gif|svg|avif)$/i.test(name || "")) {
    return <ImageIcon className="h-5 w-5 text-muted-foreground" />;
  }
  if (type.startsWith("video/") || /\.(mp4|mov|avi|webm|mkv|m4v)$/i.test(name || "")) {
    return <Video className="h-5 w-5 text-muted-foreground" />;
  }
  if (type.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(name || "")) {
    return <Music className="h-5 w-5 text-muted-foreground" />;
  }
  return <FileText className="h-5 w-5 text-muted-foreground" />;
};

function acceptToElectronFilters(accept: string): { name: string; extensions: string[] }[] | undefined {
  if (accept.includes("image") && accept.includes("video")) {
    return [
      {
        name: "Images & Videos",
        extensions: ["jpg", "jpeg", "png", "webp", "gif", "avif", "mp4", "mov", "mkv", "avi", "webm", "m4v"],
      },
    ];
  }
  if (accept.includes("audio")) {
    return [{ name: "Audio Files", extensions: ["mp3", "wav", "m4a", "aac", "ogg", "flac", "opus"] }];
  }
  if (accept.includes(".srt")) {
    return [{ name: "Subtitle Files", extensions: ["srt", "txt", "vtt"] }];
  }
  return undefined;
}

export function FileUploader({
  onFileSelect,
  accept,
  label,
  file,
  className,
  id,
  baseDirectory,
}: FileUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isElectron, setIsElectron] = useState(false);

  useEffect(() => {
    setIsElectron(Boolean(typeof window !== "undefined" && window.electronAPI?.isElectron));
  }, []);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    onFileSelect(selectedFile || null);
    e.target.value = "";
  };

  const handleButtonClick = async () => {
    if (isElectron && baseDirectory && window.electronAPI?.pickFileInDir) {
      const res = await window.electronAPI.pickFileInDir({
        defaultPath: baseDirectory,
        title: `Select ${label}`,
        filters: acceptToElectronFilters(accept),
      });
      if (!res.canceled && res.bytes && res.fileName) {
        const byteChars = atob(res.bytes);
        const bytes = new Uint8Array(byteChars.length);
        for (let i = 0; i < byteChars.length; i++) {
          bytes[i] = byteChars.charCodeAt(i);
        }
        const detectedMime = mime.lookup(res.fileName) || "application/octet-stream";
        const pickedFile = new File([bytes], res.fileName, { type: detectedMime });
        onFileSelect(pickedFile);
        return;
      }
      if (res.canceled && !res.error) {
        return;
      }
    }
    inputRef.current?.click();
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      onFileSelect(dropped);
    }
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {baseDirectory && (
          <span className="text-[11px] font-mono text-muted-foreground truncate max-w-[260px]" title={baseDirectory}>
            Dir: {baseDirectory}
          </span>
        )}
      </div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
      >
        <Button type="button" variant="outline" onClick={handleButtonClick} className="shrink-0">
          <Upload className="mr-2 h-4 w-4" />
          Choose File
        </Button>
        <div
          className={cn(
            "flex-1 p-2 border border-dashed rounded-md min-h-[40px] flex items-center min-w-0 transition-colors",
            isDragOver ? "border-primary bg-primary/10" : "border-border"
          )}
        >
          {file ? (
            <div className="flex items-center gap-2 text-sm text-foreground w-full">
              {getIcon(file.type, file.name)}
              <span className="truncate flex-1">{file.name}</span>
              <span className="text-muted-foreground text-xs ml-auto whitespace-nowrap pl-2">
                {(file.size / 1024 / 1024).toFixed(2)} MB
              </span>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No file selected (or drag &amp; drop here)
            </p>
          )}
        </div>
      </div>
      <Input
        id={id}
        type="file"
        ref={inputRef}
        accept={accept}
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  );
}
