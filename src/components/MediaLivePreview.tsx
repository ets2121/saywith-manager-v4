"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { Play, Pause, Volume2, VolumeX, Video, Music, Image as ImageIcon, X, Subtitles, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { parseSrt, secondsToTime } from "@/lib/srt-utils";
import { isVideoFile } from "@/lib/clientMediaTrimmer";

interface MediaPreviewProps {
  file?: File | null;
  url?: string | null;
  onClear?: () => void;
  onTrim?: () => void;
  type: "media" | "audio";
  srtContent?: string;
}

export function MediaLivePreview({ file, url, onClear, onTrim, type, srtContent }: MediaPreviewProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setCurrentTime(0);
    setIsPlaying(false);
    if (file) {
      const u = URL.createObjectURL(file);
      setObjectUrl(u);
      return () => {
        URL.revokeObjectURL(u);
      };
    } else if (url) {
      setObjectUrl(url);
    } else {
      setObjectUrl(null);
    }
  }, [file, url]);

  // Smooth frame-rate subtitle sync while video or audio is playing
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const syncTime = () => {
      const el = videoRef.current || audioRef.current;
      if (el) {
        setCurrentTime(el.currentTime);
      }
      rafId = requestAnimationFrame(syncTime);
    };
    rafId = requestAnimationFrame(syncTime);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  // Parse cues for live subtitle overlay
  const cues = useMemo(() => {
    if (!srtContent) return [];
    return parseSrt(srtContent);
  }, [srtContent]);

  // Find active cue at current playback time
  const activeCue = useMemo(() => {
    if (cues.length === 0) return null;
    return cues.find((c) => currentTime >= c.start && currentTime <= c.end) || null;
  }, [cues, currentTime]);

  if (!objectUrl) return null;

  const isVideo = file ? isVideoFile(file) : (url?.match(/\.(mp4|webm|ogg|mov|mkv|avi)$/i) || false);
  const isImage = file ? file.type.startsWith("image/") : (url?.match(/\.(jpg|jpeg|png|webp|gif|svg)$/i) || false);

  if (type === "media") {
    return (
      <div className="relative rounded-lg border border-border bg-muted/40 p-3 mt-2 overflow-hidden space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground pb-1">
          <span className="flex items-center gap-1.5">
            {isVideo ? <Video className="h-4 w-4 text-primary" /> : <ImageIcon className="h-4 w-4 text-emerald-400" />}
            {isVideo ? "Video Preview" : "Image Preview"}
            {file && <span className="font-normal">({(file.size / (1024 * 1024)).toFixed(2)} MB)</span>}
          </span>
          <div className="flex items-center gap-2">
            {cues.length > 0 && isVideo && (
              <span className="flex items-center gap-1 text-[11px] text-primary bg-primary/10 px-2 py-0.5 rounded-full border border-primary/20">
                <Subtitles className="h-3 w-3" />
                Live Subtitles Sync
              </span>
            )}
            {isVideo && onTrim && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onTrim}
                className="h-6 text-[11px] px-2 gap-1 border-primary/40 text-primary hover:bg-primary/10"
              >
                <Scissors className="h-3 w-3" />
                Trim / Compress
              </Button>
            )}
            {onClear && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-muted-foreground hover:text-destructive"
                onClick={onClear}
                title="Remove file"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>

        <div className="relative rounded-md overflow-hidden bg-black/80 flex items-center justify-center max-h-72 aspect-video">
          {isVideo ? (
            <>
              <video
                ref={videoRef}
                src={objectUrl}
                controls
                playsInline
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                onSeeked={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                className="max-h-72 w-full object-contain"
              />
              {/* Subtitle Overlay for Video */}
              {activeCue && (
                <div className="absolute bottom-12 left-4 right-4 pointer-events-none text-center transition-all animate-in fade-in-50">
                  <span className="inline-block bg-black/85 text-white font-medium text-xs sm:text-sm px-3 py-1.5 rounded-md shadow-lg border border-white/10 max-w-[90%] break-words">
                    {activeCue.text}
                  </span>
                </div>
              )}
            </>
          ) : (
            <img src={objectUrl} alt="Preview" className="max-h-72 w-full object-contain" />
          )}
        </div>
      </div>
    );
  }

  // Audio preview
  const togglePlayAudio = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play();
      setIsPlaying(true);
    }
  };

  const toggleMuteAudio = () => {
    if (!audioRef.current) return;
    audioRef.current.muted = !isMuted;
    setIsMuted(!isMuted);
  };

  return (
    <div className="relative rounded-lg border border-border bg-muted/40 p-3 mt-2 space-y-2">
      <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground pb-1">
        <span className="flex items-center gap-1.5">
          <Music className="h-4 w-4 text-sky-400" />
          Audio Track Preview
          {file && <span className="font-normal">({(file.size / (1024 * 1024)).toFixed(2)} MB)</span>}
        </span>
        <div className="flex items-center gap-2">
          {cues.length > 0 && (
            <span className="flex items-center gap-1 text-[11px] text-sky-400 bg-sky-500/10 px-2 py-0.5 rounded-full border border-sky-500/20">
              <Subtitles className="h-3 w-3" />
              Subtitles Sync
            </span>
          )}
          {onTrim && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onTrim}
              className="h-6 text-[11px] px-2 gap-1 border-primary/40 text-primary hover:bg-primary/10"
            >
              <Scissors className="h-3 w-3" />
              Trim / Compress
            </Button>
          )}
          {onClear && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-destructive"
              onClick={onClear}
              title="Remove file"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 bg-background/60 p-2.5 rounded-md border border-border">
        <Button
          type="button"
          size="icon"
          variant="secondary"
          className="h-8 w-8 shrink-0 text-foreground"
          onClick={togglePlayAudio}
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current ml-0.5" />}
        </Button>

        <audio
          ref={audioRef}
          src={objectUrl}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onSeeked={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onEnded={() => setIsPlaying(false)}
          className="w-full h-8 accent-primary"
          controls
        />

        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-8 w-8 shrink-0 text-muted-foreground"
          onClick={toggleMuteAudio}
        >
          {isMuted ? <VolumeX className="h-4 w-4 text-destructive" /> : <Volume2 className="h-4 w-4" />}
        </Button>
      </div>

      {/* Active Subtitle Cue Box for Audio */}
      {activeCue ? (
        <div className="flex items-center gap-2 bg-black/60 p-2 rounded border border-primary/40 text-xs transition-all">
          <span className="font-mono text-[10px] text-primary shrink-0">
            [{secondsToTime(currentTime)}]
          </span>
          <span className="font-medium text-foreground break-words">{activeCue.text}</span>
        </div>
      ) : cues.length > 0 ? (
        <div className="text-[11px] text-muted-foreground/75 italic text-center py-1 bg-black/25 rounded border border-border/50">
          {isPlaying
            ? `(No subtitle dialogue at ${secondsToTime(currentTime)})`
            : `${cues.length} subtitle cue${cues.length === 1 ? "" : "s"} synced — press Play to preview live SRT`}
        </div>
      ) : null}
    </div>
  );
}
