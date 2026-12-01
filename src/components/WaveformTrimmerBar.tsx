"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Play,
  Pause,
  RotateCcw,
  Rewind,
  FastForward,
  Repeat,
  Loader2,
} from "lucide-react";

interface WaveformTrimmerBarProps {
  file: File | null;
  duration: number;
  currentTime: number;
  startTime: number;
  endTime: number;
  isPlaying: boolean;
  loopSelection: boolean;
  onToggleLoop: () => void;
  onStartChange: (time: number) => void;
  onEndChange: (time: number) => void;
  onSeek: (time: number) => void;
  onPlayPause: () => void;
  onStepBackward: () => void;
  onStepForward: () => void;
  onReset: () => void;
  formatTime: (sec: number) => string;
}

const BAR_COUNT = 88;
const MIN_GAP_SECONDS = 0.2;

function buildFallbackBars(count: number): number[] {
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    const wave =
      0.42 +
      0.28 * Math.sin(i * 0.37) +
      0.16 * Math.cos(i * 0.91) +
      0.1 * Math.sin(i * 1.7);
    bars.push(Math.max(0.16, Math.min(0.96, wave)));
  }
  return bars;
}

async function decodeWaveformPeaks(file: File, barCount: number): Promise<number[]> {
  if (file.size > 120 * 1024 * 1024) {
    return buildFallbackBars(barCount);
  }

  const AudioCtx =
    typeof window !== "undefined"
      ? window.AudioContext || (window as any).webkitAudioContext
      : null;
  if (!AudioCtx) {
    return buildFallbackBars(barCount);
  }

  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const channelData = audioBuffer.getChannelData(0);
    const totalSamples = channelData.length;
    if (!totalSamples) {
      return buildFallbackBars(barCount);
    }

    const blockSize = Math.max(1, Math.floor(totalSamples / barCount));
    const rawPeaks: number[] = [];
    let maxPeak = 0.001;

    for (let b = 0; b < barCount; b++) {
      const startIdx = b * blockSize;
      const endIdx = Math.min(totalSamples, startIdx + blockSize);
      // Sample evenly inside block for ultra-fast decoding on long files
      const step = Math.max(1, Math.floor((endIdx - startIdx) / 160));
      let peak = 0;
      for (let j = startIdx; j < endIdx; j += step) {
        const amp = Math.abs(channelData[j]);
        if (amp > peak) peak = amp;
      }
      if (peak > maxPeak) maxPeak = peak;
      rawPeaks.push(peak);
    }

    return rawPeaks.map((p) => Math.max(0.14, Math.min(1, p / maxPeak)));
  } catch {
    return buildFallbackBars(barCount);
  } finally {
    ctx.close().catch(() => {});
  }
}

type DragTarget = "start" | "end" | "playhead" | null;

export function WaveformTrimmerBar({
  file,
  duration,
  currentTime,
  startTime,
  endTime,
  isPlaying,
  loopSelection,
  onToggleLoop,
  onStartChange,
  onEndChange,
  onSeek,
  onPlayPause,
  onStepBackward,
  onStepForward,
  onReset,
  formatTime,
}: WaveformTrimmerBarProps) {
  const [bars, setBars] = useState<number[]>(() => buildFallbackBars(BAR_COUNT));
  const [isAnalyzingWaveform, setIsAnalyzingWaveform] = useState(false);
  const [activeDrag, setActiveDrag] = useState<DragTarget>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!file) {
      setBars(buildFallbackBars(BAR_COUNT));
      return;
    }

    let cancelled = false;
    setIsAnalyzingWaveform(true);
    decodeWaveformPeaks(file, BAR_COUNT)
      .then((peaks) => {
        if (!cancelled) setBars(peaks);
      })
      .finally(() => {
        if (!cancelled) setIsAnalyzingWaveform(false);
      });

    return () => {
      cancelled = true;
    };
  }, [file]);

  const safeDuration = duration > 0 ? duration : 1;
  const clampedStart = Math.max(0, Math.min(startTime, safeDuration));
  const clampedEnd = Math.max(clampedStart, Math.min(endTime, safeDuration));
  const clampedPlayhead = Math.max(clampedStart, Math.min(currentTime, clampedEnd));

  const startPct = (clampedStart / safeDuration) * 100;
  const endPct = (clampedEnd / safeDuration) * 100;
  const playPct = (clampedPlayhead / safeDuration) * 100;

  const clientXToTime = useCallback(
    (clientX: number): number => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || duration <= 0) return 0;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return parseFloat((ratio * duration).toFixed(2));
    },
    [duration]
  );

  const applyDragTime = useCallback(
    (target: DragTarget, timeVal: number) => {
      if (!target || duration <= 0) return;

      if (target === "start") {
        const minGap = Math.min(MIN_GAP_SECONDS, duration * 0.25);
        const bounded = Math.max(0, Math.min(timeVal, endTime - minGap));
        const rounded = parseFloat(bounded.toFixed(2));
        onStartChange(rounded);
      } else if (target === "end") {
        const minGap = Math.min(MIN_GAP_SECONDS, duration * 0.25);
        const bounded = Math.min(duration, Math.max(timeVal, startTime + minGap));
        const rounded = parseFloat(bounded.toFixed(2));
        onEndChange(rounded);
      } else if (target === "playhead") {
        const bounded = Math.max(startTime, Math.min(endTime, timeVal));
        onSeek(parseFloat(bounded.toFixed(2)));
      }
    },
    [duration, startTime, endTime, onStartChange, onEndChange, onSeek]
  );

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    // Direct click on waveform bar scrubs middle playhead strictly inside the 2 lines
    const clickedTime = clientXToTime(e.clientX);
    const bounded = Math.max(startTime, Math.min(endTime, clickedTime));
    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveDrag("playhead");
    onSeek(parseFloat(bounded.toFixed(2)));
  };

  const handleHandlePointerDown =
    (target: Exclude<DragTarget, null>) => (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (duration <= 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      setActiveDrag(target);
    };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeDrag) return;
    const t = clientXToTime(e.clientX);
    applyDragTime(activeDrag, t);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeDrag) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}
    setActiveDrag(null);
  };

  const handleKeyAdjust =
    (target: Exclude<DragTarget, null>) => (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (duration <= 0) return;
      const step = e.shiftKey ? 1 : 0.2;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") {
        return;
      }
      e.preventDefault();
      let base = target === "start" ? startTime : target === "end" ? endTime : currentTime;
      if (e.key === "ArrowLeft") base -= step;
      if (e.key === "ArrowRight") base += step;
      if (e.key === "Home") base = target === "start" ? 0 : startTime;
      if (e.key === "End") base = target === "end" ? duration : endTime;
      applyDragTime(target, base);
    };

  return (
    <div className="rounded-xl border border-border bg-zinc-950/90 p-3.5 space-y-3 select-none">
      {/* Header Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex items-center gap-3 text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 text-emerald-400">
            <span className="h-2.5 w-1 rounded-full bg-emerald-400" />
            Start Line
          </span>
          <span className="inline-flex items-center gap-1.5 text-white">
            <span className="h-2.5 w-1 rounded-full bg-white" />
            Playhead (Inside Bounds)
          </span>
          <span className="inline-flex items-center gap-1.5 text-rose-400">
            <span className="h-2.5 w-1 rounded-full bg-rose-400" />
            End Line
          </span>
        </div>

        {isAnalyzingWaveform ? (
          <span className="inline-flex items-center gap-1 text-primary text-[10px]">
            <Loader2 className="h-3 w-3 animate-spin" />
            Mapping waveform...
          </span>
        ) : (
          <span className="text-[10px] text-muted-foreground">
            Drag left/right lines to trim • Drag white center line to scrub
          </span>
        )}
      </div>

      {/* MUSIC BAR VISUAL & 3 INTERACTIVE VERTICAL LINES */}
      <div className="pt-5 pb-2 px-1">
        <div
          ref={trackRef}
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative h-24 w-full rounded-lg bg-zinc-900/90 border border-zinc-800 cursor-pointer touch-none overflow-visible flex items-center px-1.5"
        >
          {/* Dimmed Outside Left Region */}
          <div
            className="absolute inset-y-0 left-0 bg-black/65 rounded-l-lg pointer-events-none z-10"
            style={{ width: `${startPct}%` }}
          />

          {/* Dimmed Outside Right Region */}
          <div
            className="absolute inset-y-0 right-0 bg-black/65 rounded-r-lg pointer-events-none z-10"
            style={{ width: `${Math.max(0, 100 - endPct)}%` }}
          />

          {/* Active Selected Zone Highlight */}
          <div
            className="absolute inset-y-0 bg-primary/10 border-y-2 border-primary/60 pointer-events-none z-10"
            style={{
              left: `${startPct}%`,
              width: `${Math.max(0, endPct - startPct)}%`,
            }}
          />

          {/* Music Visual Bars */}
          <div className="relative z-0 flex items-center justify-between gap-[2px] w-full h-16 pointer-events-none">
            {bars.map((heightRatio, idx) => {
              const barPct = ((idx + 0.5) / bars.length) * 100;
              const isInsideSelection = barPct >= startPct && barPct <= endPct;
              const isPlayed = isInsideSelection && barPct <= playPct;

              return (
                <div
                  key={idx}
                  style={{ height: `${Math.round(heightRatio * 100)}%` }}
                  className={`flex-1 rounded-full transition-colors duration-75 ${
                    !isInsideSelection
                      ? "bg-zinc-700/50"
                      : isPlayed
                      ? "bg-primary shadow-[0_0_6px_rgba(245,158,11,0.45)]"
                      : "bg-amber-200/55"
                  }`}
                />
              );
            })}
          </div>

          {/* LEFT BOUNDARY LINE (START) */}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Start trim boundary"
            aria-valuemin={0}
            aria-valuemax={Number(Math.max(0, endTime - MIN_GAP_SECONDS).toFixed(2))}
            aria-valuenow={Number(clampedStart.toFixed(2))}
            aria-valuetext={formatTime(clampedStart)}
            onPointerDown={handleHandlePointerDown("start")}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={handleKeyAdjust("start")}
            style={{ left: `${startPct}%` }}
            className="absolute inset-y-0 -translate-x-1/2 z-30 w-7 flex flex-col items-center justify-center cursor-ew-resize group focus-visible:outline-none"
          >
            {/* Floating Timestamp Pill */}
            <span
              className={`absolute -top-6 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold whitespace-nowrap shadow transition-transform ${
                activeDrag === "start"
                  ? "bg-emerald-400 text-zinc-950 scale-110"
                  : "bg-emerald-500/90 text-zinc-950"
              }`}
            >
              {formatTime(clampedStart)}
            </span>

            {/* Vertical Line */}
            <div className="w-[3px] h-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] rounded-full group-focus-visible:ring-2 group-focus-visible:ring-white" />

            {/* Center Grip Handle */}
            <div className="absolute top-1/2 -translate-y-1/2 w-3.5 h-8 rounded-md bg-emerald-400 border border-emerald-950 shadow-md flex flex-col items-center justify-center gap-0.5 group-hover:scale-110 transition-transform">
              <span className="w-1.5 h-[1.5px] bg-emerald-950 rounded-full" />
              <span className="w-1.5 h-[1.5px] bg-emerald-950 rounded-full" />
              <span className="w-1.5 h-[1.5px] bg-emerald-950 rounded-full" />
            </div>
          </div>

          {/* RIGHT BOUNDARY LINE (END) */}
          <div
            role="slider"
            tabIndex={0}
            aria-label="End trim boundary"
            aria-valuemin={Number(Math.min(duration, startTime + MIN_GAP_SECONDS).toFixed(2))}
            aria-valuemax={Number(duration.toFixed(2))}
            aria-valuenow={Number(clampedEnd.toFixed(2))}
            aria-valuetext={formatTime(clampedEnd)}
            onPointerDown={handleHandlePointerDown("end")}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={handleKeyAdjust("end")}
            style={{ left: `${endPct}%` }}
            className="absolute inset-y-0 -translate-x-1/2 z-30 w-7 flex flex-col items-center justify-center cursor-ew-resize group focus-visible:outline-none"
          >
            {/* Floating Timestamp Pill */}
            <span
              className={`absolute -top-6 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold whitespace-nowrap shadow transition-transform ${
                activeDrag === "end"
                  ? "bg-rose-400 text-zinc-950 scale-110"
                  : "bg-rose-500/90 text-white"
              }`}
            >
              {formatTime(clampedEnd)}
            </span>

            {/* Vertical Line */}
            <div className="w-[3px] h-full bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.8)] rounded-full group-focus-visible:ring-2 group-focus-visible:ring-white" />

            {/* Center Grip Handle */}
            <div className="absolute top-1/2 -translate-y-1/2 w-3.5 h-8 rounded-md bg-rose-400 border border-rose-950 shadow-md flex flex-col items-center justify-center gap-0.5 group-hover:scale-110 transition-transform">
              <span className="w-1.5 h-[1.5px] bg-rose-950 rounded-full" />
              <span className="w-1.5 h-[1.5px] bg-rose-950 rounded-full" />
              <span className="w-1.5 h-[1.5px] bg-rose-950 rounded-full" />
            </div>
          </div>

          {/* MIDDLE LINE (SCRUBBABLE PLAYHEAD INSIDE THE 2 LINES) */}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Playhead scrub position inside trimmed bounds"
            aria-valuemin={Number(clampedStart.toFixed(2))}
            aria-valuemax={Number(clampedEnd.toFixed(2))}
            aria-valuenow={Number(clampedPlayhead.toFixed(2))}
            aria-valuetext={formatTime(clampedPlayhead)}
            onPointerDown={handleHandlePointerDown("playhead")}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={handleKeyAdjust("playhead")}
            style={{ left: `${playPct}%` }}
            className="absolute -top-1.5 -bottom-1.5 -translate-x-1/2 z-40 w-6 flex flex-col items-center justify-between cursor-grab active:cursor-grabbing group focus-visible:outline-none"
          >
            {/* Top Needle Knob */}
            <div className="w-3.5 h-3.5 rounded-full bg-white border-2 border-primary shadow-[0_0_10px_rgba(255,255,255,0.95)] group-hover:scale-125 transition-transform" />

            {/* Middle Line */}
            <div className="w-[2.5px] flex-1 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)] group-focus-visible:ring-2 group-focus-visible:ring-primary" />

            {/* Bottom Time Pill on active scrub */}
            <span
              className={`px-1 py-0.5 rounded bg-zinc-900/95 border border-white/30 text-[9px] font-mono text-white shadow transition-opacity ${
                activeDrag === "playhead" || isPlaying
                  ? "opacity-100"
                  : "opacity-80 group-hover:opacity-100"
              }`}
            >
              {formatTime(clampedPlayhead)}
            </span>
          </div>
        </div>
      </div>

      {/* TRANSPORT CONTROLS (ONLY PLAYS INSIDE THE 2 LINES) */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onStepBackward}
            aria-label="Step backward 2 seconds inside selection"
            className="h-8 px-2.5 text-xs gap-1"
          >
            <Rewind className="h-3.5 w-3.5" aria-hidden="true" />
            -2s
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={onPlayPause}
            className="h-8 px-3.5 text-xs gap-1.5 bg-primary text-primary-foreground font-semibold"
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Pause Cut
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                Play Inside Lines
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onStepForward}
            aria-label="Step forward 2 seconds inside selection"
            className="h-8 px-2.5 text-xs gap-1"
          >
            +2s
            <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>

          <Button
            type="button"
            variant={loopSelection ? "secondary" : "ghost"}
            size="sm"
            onClick={onToggleLoop}
            aria-pressed={loopSelection}
            title="Repeat playback inside the 2 boundary lines"
            className={`h-8 px-2.5 text-xs gap-1 ${
              loopSelection ? "border border-primary/50 text-primary bg-primary/15" : "text-muted-foreground"
            }`}
          >
            <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
            Loop
          </Button>
        </div>

        {/* Fine-tune exact numeric inputs & Reset */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1 text-muted-foreground">
            <span className="text-[11px] font-mono text-emerald-400">Start:</span>
            <Input
              type="number"
              step="0.1"
              min="0"
              max={Math.max(0, endTime - MIN_GAP_SECONDS)}
              value={Number(clampedStart.toFixed(1))}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                if (!isNaN(val) && val >= 0 && val <= endTime - MIN_GAP_SECONDS) {
                  onStartChange(val);
                }
              }}
              aria-label="Exact start time in seconds"
              className="w-16 h-7 text-xs font-mono text-center p-1"
            />
          </label>

          <label className="flex items-center gap-1 text-muted-foreground">
            <span className="text-[11px] font-mono text-rose-400">End:</span>
            <Input
              type="number"
              step="0.1"
              min={clampedStart + MIN_GAP_SECONDS}
              max={duration || 1}
              value={Number(clampedEnd.toFixed(1))}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                if (!isNaN(val) && val >= clampedStart + MIN_GAP_SECONDS && val <= duration) {
                  onEndChange(val);
                }
              }}
              aria-label="Exact end time in seconds"
              className="w-16 h-7 text-xs font-mono text-center p-1"
            />
          </label>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onReset}
            className="h-7 text-xs text-muted-foreground hover:text-foreground gap-1 px-2"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset
          </Button>
        </div>
      </div>
    </div>
  );
}
