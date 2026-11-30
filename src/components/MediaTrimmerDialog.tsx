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
import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Scissors,
  Play,
  Pause,
  RotateCcw,
  Check,
  FastForward,
  Loader2,
  Video,
  Music,
  ArrowRight,
} from "lucide-react";
import { trimMediaFile } from "@/lib/clientMediaTrimmer";

interface MediaTrimmerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  file: File | null;
  onSave: (trimmedFile: File) => void;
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
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState<number>(0);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [startTime, setStartTime] = useState<number>(0);
  const [endTime, setEndTime] = useState<number>(0);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [processStatus, setProcessStatus] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewTimerRef = useRef<number | null>(null);

  const isVideo = file?.type.startsWith("video/") || /\.(mp4|mov|avi|webm|mkv)$/i.test(file?.name || "");
  const isAudio = file?.type.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|aac)$/i.test(file?.name || "");

  // Create Object URL when file changes
  useEffect(() => {
    if (!file) {
      setMediaUrl(null);
      setDuration(0);
      return;
    }

    const url = URL.createObjectURL(file);
    setMediaUrl(url);
    setIsPlaying(false);
    setCurrentTime(0);
    setErrorMsg(null);

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const handleLoadedMetadata = (e: React.SyntheticEvent<HTMLMediaElement>) => {
    const d = e.currentTarget.duration;
    if (d && !isNaN(d) && isFinite(d)) {
      setDuration(d);
      setStartTime(0);
      setEndTime(d);
    }
  };

  const handleTimeUpdate = (e: React.SyntheticEvent<HTMLMediaElement>) => {
    const t = e.currentTarget.currentTime;
    setCurrentTime(t);

    // If currently previewing trimmed segment and hit endTime, pause
    if (previewTimerRef.current !== null && t >= endTime) {
      e.currentTarget.pause();
      setIsPlaying(false);
      previewTimerRef.current = null;
    }
  };

  const handlePlayPause = () => {
    const el = isVideo ? videoRef.current : audioRef.current;
    if (!el) return;

    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
      if (previewTimerRef.current !== null) previewTimerRef.current = null;
    } else {
      if (el.currentTime >= endTime || el.currentTime < startTime) {
        el.currentTime = startTime;
      }
      el.play().catch(console.error);
      setIsPlaying(true);
    }
  };

  const handlePlayTrimmedSegment = () => {
    const el = isVideo ? videoRef.current : audioRef.current;
    if (!el) return;

    el.currentTime = startTime;
    previewTimerRef.current = 1;
    el.play().catch(console.error);
    setIsPlaying(true);
  };

  const handleSetStartToCurrent = () => {
    const newStart = Math.min(currentTime, Math.max(0, endTime - 0.2));
    setStartTime(parseFloat(newStart.toFixed(2)));
  };

  const handleSetEndToCurrent = () => {
    const newEnd = Math.max(currentTime, Math.min(duration, startTime + 0.2));
    setEndTime(parseFloat(newEnd.toFixed(2)));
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

  const handleTrimAndApply = async () => {
    if (!file) return;

    // If no meaningful trim was made (e.g. within 0.1s of full file), keep original
    if (startTime <= 0.05 && Math.abs(endTime - duration) <= 0.05) {
      onSave(file);
      onOpenChange(false);
      return;
    }

    setIsProcessing(true);
    setErrorMsg(null);

    try {
      const trimmedFile = await trimMediaFile(
        file,
        startTime,
        endTime,
        (status) => setProcessStatus(status)
      );
      onSave(trimmedFile);
      onOpenChange(false);
    } catch (err: any) {
      console.error("Trim failed:", err);
      setErrorMsg(err?.message || "Failed to trim media. You can still use the original file.");
    } finally {
      setIsProcessing(false);
      setProcessStatus("");
    }
  };

  const handleSkipTrimming = () => {
    onSkip();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl bg-card border-border max-h-[94vh] overflow-y-auto">
        <DialogHeader className="pb-2 border-b border-border">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Scissors className="h-5 w-5 text-primary" />
              <DialogTitle className="text-lg font-bold">
                Trim {isVideo ? "Video" : "Audio"} (Optional)
              </DialogTitle>
            </div>
            <Badge variant="outline" className="text-xs font-mono">
              {isVideo ? (
                <span className="flex items-center gap-1">
                  <Video className="h-3 w-3" /> Video File
                </span>
              ) : (
                <span className="flex items-center gap-1">
                  <Music className="h-3 w-3" /> Audio Track
                </span>
              )}
            </Badge>
          </div>
          <DialogDescription className="text-xs">
            Select the start and end points to cut your media, or skip to keep the original full file.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {/* MEDIA PLAYER DISPLAY */}
          <div className="relative rounded-xl overflow-hidden bg-black border border-border shadow-inner flex flex-col items-center justify-center min-h-[160px] max-h-[300px]">
            {mediaUrl && isVideo && (
              <video
                ref={videoRef}
                src={mediaUrl}
                onLoadedMetadata={handleLoadedMetadata}
                onTimeUpdate={handleTimeUpdate}
                onEnded={() => setIsPlaying(false)}
                className="max-h-[280px] w-auto mx-auto object-contain"
                playsInline
              />
            )}

            {mediaUrl && isAudio && (
              <div className="w-full p-6 flex flex-col items-center justify-center space-y-3">
                <div className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center text-primary">
                  <Music className="h-8 w-8 animate-pulse" />
                </div>
                <p className="text-xs font-mono text-muted-foreground truncate max-w-sm">
                  {file?.name}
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

            {/* Play / Pause Overlay Button */}
            <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={handlePlayPause}
                  className="h-8 w-8 rounded-full bg-white/20 text-white hover:bg-white/30"
                >
                  {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
                </Button>
                <span className="text-xs font-mono text-white/90">
                  {formatTime(currentTime)} / {formatTime(duration)}
                </span>
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handlePlayTrimmedSegment}
                className="h-7 text-xs bg-primary/20 border-primary/40 text-primary-foreground hover:bg-primary/30 gap-1.5"
              >
                <FastForward className="h-3 w-3" />
                Preview Cut ({formatTime(trimmedDuration)})
              </Button>
            </div>
          </div>

          {/* DURATION SUMMARY BADGES */}
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="p-2 rounded-md bg-muted/30 border border-border">
              <p className="text-[10px] text-muted-foreground uppercase font-mono">Start Point</p>
              <p className="font-mono font-bold text-foreground">{formatTime(startTime)}</p>
            </div>
            <div className="p-2 rounded-md bg-primary/10 border border-primary/30">
              <p className="text-[10px] text-primary uppercase font-mono font-semibold">Trimmed Length</p>
              <p className="font-mono font-bold text-primary">{formatTime(trimmedDuration)}</p>
            </div>
            <div className="p-2 rounded-md bg-muted/30 border border-border">
              <p className="text-[10px] text-muted-foreground uppercase font-mono">End Point</p>
              <p className="font-mono font-bold text-foreground">{formatTime(endTime)}</p>
            </div>
          </div>

          {/* TRIM CONTROLS BOX */}
          <div className="p-4 rounded-lg border border-border bg-muted/20 space-y-4">
            {/* Start Time Slider & Controls */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <Label className="text-xs font-medium flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-green-500" /> Start Time (sec)
                </Label>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleSetStartToCurrent}
                    className="h-6 text-[11px] px-1.5 text-muted-foreground hover:text-foreground"
                  >
                    Set to Playhead ({formatTime(currentTime)})
                  </Button>
                  <Input
                    type="number"
                    step="0.1"
                    min="0"
                    max={Math.max(0, endTime - 0.1)}
                    value={startTime}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!isNaN(val) && val >= 0 && val < endTime) setStartTime(val);
                    }}
                    className="w-16 h-7 text-xs font-mono text-center p-1"
                  />
                </div>
              </div>
              <Slider
                value={[startTime]}
                min={0}
                max={Math.max(0.1, duration)}
                step={0.1}
                onValueChange={(val) => {
                  const s = val[0];
                  if (s < endTime) {
                    setStartTime(s);
                    const el = isVideo ? videoRef.current : audioRef.current;
                    if (el) el.currentTime = s;
                  }
                }}
              />
            </div>

            {/* End Time Slider & Controls */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <Label className="text-xs font-medium flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-red-500" /> End Time (sec)
                </Label>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleSetEndToCurrent}
                    className="h-6 text-[11px] px-1.5 text-muted-foreground hover:text-foreground"
                  >
                    Set to Playhead ({formatTime(currentTime)})
                  </Button>
                  <Input
                    type="number"
                    step="0.1"
                    min={startTime + 0.1}
                    max={duration || 1}
                    value={endTime}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!isNaN(val) && val > startTime && val <= duration) setEndTime(val);
                    }}
                    className="w-16 h-7 text-xs font-mono text-center p-1"
                  />
                </div>
              </div>
              <Slider
                value={[endTime]}
                min={0}
                max={Math.max(0.1, duration)}
                step={0.1}
                onValueChange={(val) => {
                  const e = val[0];
                  if (e > startTime) {
                    setEndTime(e);
                    const el = isVideo ? videoRef.current : audioRef.current;
                    if (el) el.currentTime = e;
                  }
                }}
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleReset}
                className="h-7 text-xs text-muted-foreground hover:text-foreground gap-1 px-2"
              >
                <RotateCcw className="h-3 w-3" /> Reset Full Length
              </Button>
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-xs">
              {errorMsg}
            </div>
          )}

          {isProcessing && (
            <div className="flex items-center justify-center gap-2 p-3 rounded-lg bg-primary/10 border border-primary/20 text-xs text-primary font-medium">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{processStatus || "Trimming media..."}</span>
            </div>
          )}
        </div>

        <DialogFooter className="pt-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleSkipTrimming}
            disabled={isProcessing}
            className="text-xs text-muted-foreground hover:text-foreground w-full sm:w-auto"
          >
            Skip Trimming (Keep Original File)
          </Button>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSkipTrimming}
              disabled={isProcessing}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleTrimAndApply}
              disabled={isProcessing}
              className="text-xs gap-1.5 bg-primary text-primary-foreground font-semibold"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Processing Trim...
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Trim & Apply ({formatTime(trimmedDuration)})
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
