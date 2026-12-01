"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Scissors,
  Play,
  Pause,
  Check,
  Loader2,
  Video,
  Music,
  Sparkles,
  FileCheck2,
  Minimize2,
  HardDrive,
} from "lucide-react";
import { WaveformTrimmerBar } from "./WaveformTrimmerBar";
import {
  prepareMediaForWeb,
  processMediaFile,
  estimateOutputSize,
  formatBytes,
  isVideoFile,
  isAudioFile,
  type CompressionPreset,
  type MediaInspectMetadata,
} from "@/lib/clientMediaTrimmer";

interface MediaTrimmerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  file: File | null;
  onSave: (processedFile: File) => void;
  onSkip: () => void;
}

export function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return "00:00.0";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 10);
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}.${ms}`;
}

export function MediaTrimmerDialog({
  open,
  onOpenChange,
  file,
  onSave,
  onSkip,
}: MediaTrimmerDialogProps) {
  const [workingFile, setWorkingFile] = useState<File | null>(null);
  const [wasAutoConverted, setWasAutoConverted] = useState<boolean>(false);
  const [originalSize, setOriginalSize] = useState<number>(0);
  const [metadata, setMetadata] = useState<MediaInspectMetadata | null>(null);
  const [isPreparing, setIsPreparing] = useState<boolean>(false);
  const [prepareStatus, setPrepareStatus] = useState<string>("");

  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState<number>(0);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [startTime, setStartTime] = useState<number>(0);
  const [endTime, setEndTime] = useState<number>(0);
  const [loopSelection, setLoopSelection] = useState<boolean>(false);

  // Compression controls
  const [compressEnabled, setCompressEnabled] = useState<boolean>(false);
  const [preset, setPreset] = useState<CompressionPreset>("balanced");

  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [processStatus, setProcessStatus] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const activeFile = workingFile || file;
  const isVideo = isVideoFile(activeFile);
  const isAudio = isAudioFile(activeFile) && !isVideo;

  // Step 1: Inspect & auto-format file for cross-browser playback BEFORE showing trim player
  useEffect(() => {
    if (!open || !file) {
      return;
    }

    let cancelled = false;
    setWorkingFile(null);
    setWasAutoConverted(false);
    setOriginalSize(file.size);
    setMetadata(null);
    setCompressEnabled(false);
    setPreset("balanced");
    setErrorMsg(null);
    setIsPreparing(true);
    setPrepareStatus("Checking browser compatibility & stream format...");

    prepareMediaForWeb(file, (msg) => {
      if (!cancelled) setPrepareStatus(msg);
    })
      .then((res) => {
        if (cancelled) return;
        setWorkingFile(res.file);
        setWasAutoConverted(res.converted);
        setOriginalSize(res.originalSize);
        setMetadata(res.metadata);
        if (res.metadata?.duration && !isNaN(res.metadata.duration)) {
          setDuration(res.metadata.duration);
          setStartTime(0);
          setEndTime(res.metadata.duration);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn("Pre-trim format check failed, loading raw file:", err);
        setWorkingFile(file);
        setWasAutoConverted(false);
        setOriginalSize(file.size);
      })
      .finally(() => {
        if (!cancelled) {
          setIsPreparing(false);
          setPrepareStatus("");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, file]);

  // Create Object URL when prepared workingFile changes
  useEffect(() => {
    if (!workingFile) {
      setMediaUrl(null);
      return;
    }

    const url = URL.createObjectURL(workingFile);
    setMediaUrl(url);
    setIsPlaying(false);
    setCurrentTime(0);

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [workingFile]);

  // Enforce strict bounded playback strictly inside [startTime, endTime] with smooth 60fps needle sync
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;

    const tick = () => {
      const el = isVideo ? videoRef.current : audioRef.current;
      if (el) {
        const t = el.currentTime;
        if (t < startTime) {
          el.currentTime = startTime;
          setCurrentTime(startTime);
        } else if (t >= endTime) {
          if (loopSelection) {
            el.currentTime = startTime;
            setCurrentTime(startTime);
          } else {
            el.pause();
            el.currentTime = endTime;
            setCurrentTime(endTime);
            setIsPlaying(false);
            return;
          }
        } else {
          setCurrentTime(t);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, isVideo, startTime, endTime, loopSelection]);

  const handleLoadedMetadata = (e: React.SyntheticEvent<HTMLMediaElement>) => {
    const d = e.currentTarget.duration;
    if (d && !isNaN(d) && isFinite(d)) {
      setDuration(d);
      setStartTime(0);
      setEndTime(d);
      setCurrentTime(0);
    }
  };

  const handleTimeUpdate = (e: React.SyntheticEvent<HTMLMediaElement>) => {
    const el = e.currentTarget;
    const t = el.currentTime;
    if (isPlaying && t >= endTime) {
      if (loopSelection) {
        el.currentTime = startTime;
        setCurrentTime(startTime);
      } else {
        el.pause();
        el.currentTime = endTime;
        setCurrentTime(endTime);
        setIsPlaying(false);
      }
      return;
    }
    setCurrentTime(Math.max(startTime, Math.min(endTime, t)));
  };

  const handlePlayPause = () => {
    const el = isVideo ? videoRef.current : audioRef.current;
    if (!el) return;

    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      if (el.currentTime >= endTime - 0.05 || el.currentTime < startTime) {
        el.currentTime = startTime;
        setCurrentTime(startTime);
      }
      el.play().catch(console.error);
      setIsPlaying(true);
    }
  };

  const handleSeekInsideBounds = (targetTime: number) => {
    const bounded = Math.max(startTime, Math.min(endTime, targetTime));
    setCurrentTime(bounded);
    const el = isVideo ? videoRef.current : audioRef.current;
    if (el) el.currentTime = bounded;
  };

  const handleStartLineChange = (newStart: number) => {
    setStartTime(newStart);
    const el = isVideo ? videoRef.current : audioRef.current;
    if (currentTime < newStart) {
      setCurrentTime(newStart);
      if (el) el.currentTime = newStart;
    }
  };

  const handleEndLineChange = (newEnd: number) => {
    setEndTime(newEnd);
    const el = isVideo ? videoRef.current : audioRef.current;
    if (currentTime > newEnd) {
      setCurrentTime(newEnd);
      if (el) el.currentTime = newEnd;
    }
  };

  const handleStepBackward = () => {
    handleSeekInsideBounds(Math.max(startTime, currentTime - 2));
  };

  const handleStepForward = () => {
    handleSeekInsideBounds(Math.min(endTime, currentTime + 2));
  };

  const handleReset = () => {
    setStartTime(0);
    setEndTime(duration);
    setCurrentTime(0);
    const el = isVideo ? videoRef.current : audioRef.current;
    if (el) el.currentTime = 0;
  };

  const trimmedDuration = useMemo(() => {
    return Math.max(0, endTime - startTime);
  }, [startTime, endTime]);

  const isTrimmed = useMemo(() => {
    if (!duration || duration <= 0) return false;
    return startTime > 0.05 || Math.abs(endTime - duration) > 0.05;
  }, [startTime, endTime, duration]);

  const currentBytes = workingFile?.size || file?.size || 0;

  const sizeEstimate = useMemo(() => {
    return estimateOutputSize({
      fileSize: currentBytes,
      duration,
      trimmedDuration,
      compress: compressEnabled,
      preset,
      isVideo,
      metadata,
    });
  }, [currentBytes, duration, trimmedDuration, compressEnabled, preset, isVideo, metadata]);

  const handleApply = async () => {
    const source = workingFile || file;
    if (!source) return;

    if (!isTrimmed && !compressEnabled) {
      onSave(source);
      onOpenChange(false);
      return;
    }

    setIsProcessing(true);
    setErrorMsg(null);

    try {
      const processedFile = await processMediaFile(
        source,
        {
          trimEnabled: isTrimmed,
          startTime,
          endTime,
          compress: compressEnabled,
          preset,
        },
        (status) => setProcessStatus(status)
      );
      onSave(processedFile);
      onOpenChange(false);
    } catch (err: any) {
      console.error("Media processing failed:", err);
      setErrorMsg(
        err?.message || "Failed to process media. You can still keep the prepared file."
      );
    } finally {
      setIsProcessing(false);
      setProcessStatus("");
    }
  };

  const handleSkipTrimming = () => {
    if (wasAutoConverted && workingFile) {
      onSave(workingFile);
      onOpenChange(false);
      return;
    }
    onSkip();
    onOpenChange(false);
  };

  const getPrimaryActionLabel = () => {
    if (isTrimmed && compressEnabled) {
      return `Trim & Compress (${formatTime(trimmedDuration)})`;
    }
    if (compressEnabled) {
      return "Compress & Apply";
    }
    if (isTrimmed) {
      return `Trim & Apply (${formatTime(trimmedDuration)})`;
    }
    return wasAutoConverted ? "Use Web-Ready File" : "Keep Full File";
  };

  const presetOptions: {
    id: CompressionPreset;
    label: string;
    badge?: string;
    detail: string;
  }[] = isVideo
    ? [
        {
          id: "balanced",
          label: "Balanced HD",
          badge: "Recommended",
          detail: "H.264 CRF 23 • Max 1080p • 128k AAC • Crisp quality + high savings",
        },
        {
          id: "high",
          label: "High Fidelity",
          detail: "H.264 CRF 20 • Keep HD detail • 160k AAC • Minimal compression",
        },
        {
          id: "compact",
          label: "Compact Web",
          detail: "H.264 CRF 26 • Max 720p • 96k AAC • Fastest mobile load & smallest storage",
        },
      ]
    : [
        {
          id: "balanced",
          label: "Balanced MP3",
          badge: "Recommended",
          detail: "128 kbps Stereo • Clear audio + ~40-70% smaller storage",
        },
        {
          id: "high",
          label: "High Fidelity",
          detail: "192 kbps Stereo • Studio music quality",
        },
        {
          id: "compact",
          label: "Compact Voice",
          detail: "96 kbps • Smallest footprint for greetings & voiceovers",
        },
      ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl bg-card border-border max-h-[94vh] overflow-y-auto">
        <DialogHeader className="pb-2 border-b border-border">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Scissors className="h-5 w-5 text-primary" />
              <DialogTitle className="text-lg font-bold">
                Prepare, Trim &amp; Compress {isVideo ? "Video" : "Audio"}
              </DialogTitle>
            </div>
            <Badge variant="outline" className="text-xs font-mono shrink-0">
              {isVideo ? (
                <span className="flex items-center gap-1">
                  <Video className="h-3 w-3" /> Video
                </span>
              ) : (
                <span className="flex items-center gap-1">
                  <Music className="h-3 w-3" /> Audio
                </span>
              )}
            </Badge>
          </div>
          <DialogDescription className="text-xs">
            Ensures universal browser compatibility before trimming, plus optional high-quality compression for fast playback and storage efficiency.
          </DialogDescription>
        </DialogHeader>

        {isPreparing ? (
          <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
            <div className="h-12 w-12 rounded-full bg-primary/15 flex items-center justify-center text-primary">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                Formatting for Cross-Browser Playback...
              </p>
              <p className="text-xs text-muted-foreground max-w-md">
                {prepareStatus ||
                  "Checking codecs and preparing universal MP4/MP3 so all web & mobile browsers play smoothly."}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4 pt-2">
            {/* AUTO-FORMAT / COMPATIBILITY BANNER */}
            <div
              className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                wasAutoConverted
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                  : "bg-primary/5 border-primary/20 text-muted-foreground"
              }`}
            >
              <span className="flex items-center gap-1.5 font-medium">
                {wasAutoConverted ? (
                  <Sparkles className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <FileCheck2 className="h-3.5 w-3.5 text-primary shrink-0" />
                )}
                <span>
                  {metadata?.compatibilityReason ||
                    (isVideo ? "Web-Ready MP4 (H.264 + AAC)" : "Web-Ready MP3")}
                </span>
              </span>
              {wasAutoConverted && originalSize > 0 && (
                <span className="font-mono text-[11px]">
                  {formatBytes(originalSize)} → {formatBytes(currentBytes)}
                </span>
              )}
            </div>

            {/* MEDIA PLAYER DISPLAY */}
            <div className="relative rounded-xl overflow-hidden bg-black border border-border shadow-inner flex flex-col items-center justify-center min-h-[160px] max-h-[290px]">
              {mediaUrl && isVideo && (
                <video
                  ref={videoRef}
                  src={mediaUrl}
                  onLoadedMetadata={handleLoadedMetadata}
                  onTimeUpdate={handleTimeUpdate}
                  onEnded={() => setIsPlaying(false)}
                  className="max-h-[270px] w-auto mx-auto object-contain"
                  playsInline
                />
              )}

              {mediaUrl && isAudio && (
                <div className="w-full p-6 flex flex-col items-center justify-center space-y-3">
                  <div className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center text-primary">
                    <Music className="h-8 w-8 animate-pulse" />
                  </div>
                  <p className="text-xs font-mono text-muted-foreground truncate max-w-sm">
                    {activeFile?.name}
                  </p>
                  <audio
                    ref={audioRef}
                    src={mediaUrl}
                    onLoadedMetadata={handleLoadedMetadata}
                    onTimeUpdate={handleTimeUpdate}
                    onEnded={() => setIsPlaying(false)}
                    className="hidden"
                  />
                </div>
              )}

              {/* Play / Pause Overlay */}
              <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={handlePlayPause}
                    aria-label={isPlaying ? "Pause media preview" : "Play inside selected bounds"}
                    className="h-8 w-8 rounded-full bg-white/20 text-white hover:bg-white/30"
                  >
                    {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
                  </Button>
                  <span className="text-xs font-mono text-white/90">
                    {formatTime(currentTime)} / {formatTime(duration)}
                  </span>
                </div>

                <span className="text-[11px] font-mono text-white/80 bg-black/50 px-2 py-0.5 rounded border border-white/15">
                  Playing Inside: {formatTime(startTime)} – {formatTime(endTime)}
                </span>
              </div>
            </div>

            {/* DURATION SUMMARY BADGES */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="p-2 rounded-md bg-muted/30 border border-border">
                <p className="text-[10px] text-emerald-400 uppercase font-mono">Start Line</p>
                <p className="font-mono font-bold text-foreground">{formatTime(startTime)}</p>
              </div>
              <div className="p-2 rounded-md bg-primary/10 border border-primary/30">
                <p className="text-[10px] text-primary uppercase font-mono font-semibold">
                  Trimmed Length
                </p>
                <p className="font-mono font-bold text-primary">{formatTime(trimmedDuration)}</p>
              </div>
              <div className="p-2 rounded-md bg-muted/30 border border-border">
                <p className="text-[10px] text-rose-400 uppercase font-mono">End Line</p>
                <p className="font-mono font-bold text-foreground">{formatTime(endTime)}</p>
              </div>
            </div>

            {/* INTERACTIVE MUSIC BAR VISUALIZER & 3-LINE TIMELINE */}
            <WaveformTrimmerBar
              file={workingFile || file}
              duration={duration}
              currentTime={currentTime}
              startTime={startTime}
              endTime={endTime}
              isPlaying={isPlaying}
              loopSelection={loopSelection}
              onToggleLoop={() => setLoopSelection((prev) => !prev)}
              onStartChange={handleStartLineChange}
              onEndChange={handleEndLineChange}
              onSeek={handleSeekInsideBounds}
              onPlayPause={handlePlayPause}
              onStepBackward={handleStepBackward}
              onStepForward={handleStepForward}
              onReset={handleReset}
              formatTime={formatTime}
            />

            {/* STORAGE COMPRESSION & SIZE ESTIMATOR PANEL */}
            <div className="p-4 rounded-lg border border-border bg-muted/20 space-y-3">
              {/* Size Readout Bar */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-2.5 rounded-md bg-background/60 border border-border flex items-center justify-between">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <HardDrive className="h-3.5 w-3.5 text-muted-foreground" />
                    Current Size
                  </span>
                  <span className="font-mono font-bold text-foreground">
                    {formatBytes(currentBytes)}
                  </span>
                </div>

                <div className="p-2.5 rounded-md bg-primary/10 border border-primary/30 flex items-center justify-between gap-2">
                  <span className="text-primary font-medium">Estimated Final</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold text-foreground">
                      ~{formatBytes(sizeEstimate.estimatedBytes)}
                    </span>
                    {sizeEstimate.savingsPercent > 0 && (
                      <Badge
                        variant="secondary"
                        className="text-[10px] px-1.5 py-0 h-4 bg-emerald-500/15 text-emerald-400 border-emerald-500/30 font-mono"
                      >
                        -{sizeEstimate.savingsPercent}%
                      </Badge>
                    )}
                  </div>
                </div>
              </div>

              {/* Optional Compress Switch */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="space-y-0.5">
                  <Label
                    htmlFor="compress-toggle"
                    className="text-sm font-semibold flex items-center gap-2 cursor-pointer"
                  >
                    <Minimize2 className="h-4 w-4 text-primary" />
                    Compress File (Keep Quality, Save Storage)
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    {isVideo
                      ? "Re-encodes to fast-start MP4 (H.264 + AAC) optimized for web & mobile players."
                      : "Optimizes MP3 bitrate cleanly without noticeable quality loss."}
                  </p>
                </div>
                <Switch
                  id="compress-toggle"
                  checked={compressEnabled}
                  onCheckedChange={setCompressEnabled}
                />
              </div>

              {/* Quality Presets when Compress is Enabled */}
              {compressEnabled && (
                <fieldset className="space-y-2 pt-2 border-t border-border/50">
                  <legend className="text-[11px] font-medium text-muted-foreground mb-1">
                    Compression Quality Profile
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {presetOptions.map((opt) => {
                      const active = preset === opt.id;
                      return (
                        <label
                          key={opt.id}
                          className={`cursor-pointer rounded-md border p-2.5 text-left transition-all flex flex-col gap-1 ${
                            active
                              ? "border-primary bg-primary/10 ring-1 ring-primary"
                              : "border-border bg-background/40 hover:bg-muted/50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                              <input
                                type="radio"
                                name="compression-preset"
                                value={opt.id}
                                checked={active}
                                onChange={() => setPreset(opt.id)}
                                className="accent-primary"
                              />
                              {opt.label}
                            </span>
                            {opt.badge && (
                              <Badge
                                variant="secondary"
                                className="text-[9px] px-1 py-0 h-4 bg-primary/20 text-primary"
                              >
                                {opt.badge}
                              </Badge>
                            )}
                          </div>
                          <span className="text-[10px] leading-snug text-muted-foreground">
                            {opt.detail}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {sizeEstimate.isAlreadyOptimal && (
                    <p className="text-[11px] text-amber-400">
                      Note: This file is already compact; compression will automatically keep the smaller version.
                    </p>
                  )}
                </fieldset>
              )}
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-xs">
                {errorMsg}
              </div>
            )}

            {isProcessing && (
              <div className="flex items-center justify-center gap-2 p-3 rounded-lg bg-primary/10 border border-primary/20 text-xs text-primary font-medium">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{processStatus || "Processing media..."}</span>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="pt-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleSkipTrimming}
            disabled={isPreparing || isProcessing}
            className="text-xs text-muted-foreground hover:text-foreground w-full sm:w-auto"
          >
            {wasAutoConverted
              ? "Skip Trim (Use Web-Ready File)"
              : "Skip Trimming (Keep Original File)"}
          </Button>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSkipTrimming}
              disabled={isPreparing || isProcessing}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleApply}
              disabled={isPreparing || isProcessing}
              className="text-xs gap-1.5 bg-primary text-primary-foreground font-semibold"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  {getPrimaryActionLabel()}
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
