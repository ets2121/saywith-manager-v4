"use client";

import React, { useState, useEffect, useMemo, useRef, useImperativeHandle } from "react";
import {
  parseSrt,
  compileSrt,
  shiftSrtTime,
  shiftAllCues,
  redistributeSrt,
  splitSrtCues,
  validateSrt,
  cleanWatermarks,
  secondsToTime,
  timeToSeconds,
  SrtCue,
} from "@/lib/srt-utils";
import { Checkbox } from "./ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { Badge } from "./ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { useToast } from "@/hooks/use-toast";
import {
  FileText,
  Sliders,
  Eye,
  Plus,
  Trash2,
  Clock,
  Search,
  Copy,
  Download,
  Sparkles,
  Undo2,
  Check,
  AlertCircle,
  Play,
  Pause,
  ArrowRight,
  TextCursorInput,
  Pilcrow,
  CheckCircle2,
  RefreshCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { isVideoFile } from "@/lib/clientMediaTrimmer";

function ListOrderedIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M10 12h11" />
      <path d="M10 18h11" />
      <path d="M10 6h11" />
      <path d="M4 10h2" />
      <path d="M4 6h1v4" />
      <path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1" />
    </svg>
  );
}

export interface SrtStudioHandle {
  getProcessedSrt: () => string;
  hasPendingTools: () => boolean;
}

export interface SrtStudioProps {
  originalSrt?: string;
  currentSrt: string;
  onSrtChange: (newSrt: string) => void;
  title?: string;
  description?: string;
  audioFile?: File | null;
  audioUrl?: string | null;
  mediaFile?: File | null;
  mediaUrl?: string | null;
  studioRef?: React.Ref<SrtStudioHandle>;
}

export function SrtStudio({
  originalSrt = "",
  currentSrt,
  onSrtChange,
  title = "Subtitles (SRT) Preview & Studio",
  description = "Preview, edit individual subtitle cues, shift timings, or edit raw SRT text.",
  audioFile = null,
  audioUrl = null,
  mediaFile = null,
  mediaUrl = null,
  studioRef,
}: SrtStudioProps) {
  const { toast } = useToast();

  // Internal tab state
  const [activeTab, setActiveTab] = useState<"preview" | "visual" | "raw" | "tools">("preview");

  // Search filter in cue list
  const [searchQuery, setSearchQuery] = useState("");

  // Batch tools state
  const [timeShiftMs, setTimeShiftMs] = useState("500");
  const [appliedShiftMs, setAppliedShiftMs] = useState(0);
  const [useMaxChars, setUseMaxChars] = useState(false);
  const [maxCharsPerCue, setMaxCharsPerCue] = useState("42");
  const [useMaxDuration, setUseMaxDuration] = useState(false);
  const [maxDurationSec, setMaxDurationSec] = useState("3.5");
  const [splitDirty, setSplitDirty] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [wordsPerCue, setWordsPerCue] = useState("5");

  // Editing cue inline
  const [editingCueId, setEditingCueId] = useState<string | null>(null);
  const [editStartTime, setEditStartTime] = useState("");
  const [editEndTime, setEditEndTime] = useState("");
  const [editText, setEditText] = useState("");

  // Live playback simulation (with synced audio/video sound when available)
  const [isPlayingSim, setIsPlayingSim] = useState(false);
  const [simCurrentTime, setSimCurrentTime] = useState(0);
  const [isSimMuted, setIsSimMuted] = useState(false);
  const [simAudioDuration, setSimAudioDuration] = useState(0);
  const [simSoundUrl, setSimSoundUrl] = useState<string | null>(null);
  const simIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const simStartTimeRef = useRef<number>(0);
  const simMediaRef = useRef<HTMLVideoElement | null>(null);
  const activeCueItemRef = useRef<HTMLDivElement | null>(null);

  // Resolve playable audio source: uploaded audio -> uploaded video -> remote audioUrl -> remote videoUrl
  useEffect(() => {
    const playableFile = audioFile || (mediaFile && isVideoFile(mediaFile) ? mediaFile : null);
    if (playableFile) {
      const objUrl = URL.createObjectURL(playableFile);
      setSimSoundUrl(objUrl);
      setSimAudioDuration(0);
      return () => URL.revokeObjectURL(objUrl);
    }

    const isRemoteVideo = mediaUrl && /\.(mp4|mov|webm|mkv|avi)$/i.test(mediaUrl);
    const resolvedRemote =
      audioUrl && audioUrl !== "/default-audio.mp3"
        ? audioUrl
        : isRemoteVideo
        ? mediaUrl
        : audioUrl || null;

    setSimSoundUrl(resolvedRemote || null);
    setSimAudioDuration(0);
  }, [audioFile, audioUrl, mediaFile, mediaUrl]);

  // Parse cues from currentSrt
  const cues = useMemo(() => {
    return parseSrt(currentSrt);
  }, [currentSrt]);

  // Validation
  const validation = useMemo(() => {
    return validateSrt(currentSrt);
  }, [currentSrt]);

  const effectiveSimDuration = Math.max(validation.totalDurationSeconds, simAudioDuration, 0);

  // Active cue at current simulation / scrubber time
  const activePreviewCue = useMemo(() => {
    if (cues.length === 0) return null;
    return cues.find((c) => simCurrentTime >= c.start && simCurrentTime <= c.end) || null;
  }, [cues, simCurrentTime]);

  // Keep simulation time within range if SRT changes
  useEffect(() => {
    if (effectiveSimDuration > 0 && simCurrentTime > effectiveSimDuration + 2) {
      setIsPlayingSim(false);
      setSimCurrentTime(0);
      if (simMediaRef.current) {
        simMediaRef.current.pause();
        simMediaRef.current.currentTime = 0;
      }
    }
  }, [effectiveSimDuration, simCurrentTime]);

  // Auto-scroll active cue into view inside the cue list container during playback
  useEffect(() => {
    if (isPlayingSim && activePreviewCue && activeCueItemRef.current) {
      activeCueItemRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [isPlayingSim, activePreviewCue?.id]);

  // Filtered cues for search
  const filteredCues = useMemo(() => {
    if (!searchQuery.trim()) return cues;
    const query = searchQuery.toLowerCase();
    return cues.filter(
      (c) =>
        c.text.toLowerCase().includes(query) ||
        secondsToTime(c.start).includes(query) ||
        secondsToTime(c.end).includes(query) ||
        c.index.toString() === query
    );
  }, [cues, searchQuery]);

  // Handle Playback simulation (driven by real audio/video element when present, or timer fallback)
  useEffect(() => {
    if (!isPlayingSim) {
      if (simIntervalRef.current) clearInterval(simIntervalRef.current);
      if (simMediaRef.current && !simMediaRef.current.paused) {
        simMediaRef.current.pause();
      }
      return;
    }

    if (simSoundUrl && simMediaRef.current) {
      const mediaEl = simMediaRef.current;
      if (Math.abs(mediaEl.currentTime - simCurrentTime) > 0.25) {
        mediaEl.currentTime = simCurrentTime;
      }
      mediaEl.play().catch(() => {});

      let rafId = 0;
      const tickAudio = () => {
        if (simMediaRef.current && !simMediaRef.current.paused) {
          setSimCurrentTime(simMediaRef.current.currentTime);
        }
        rafId = requestAnimationFrame(tickAudio);
      };
      rafId = requestAnimationFrame(tickAudio);

      return () => {
        cancelAnimationFrame(rafId);
      };
    }

    simStartTimeRef.current = Date.now() - simCurrentTime * 1000;
    simIntervalRef.current = setInterval(() => {
      const elapsed = (Date.now() - simStartTimeRef.current) / 1000;
      if (elapsed > effectiveSimDuration + 2) {
        setIsPlayingSim(false);
        setSimCurrentTime(0);
      } else {
        setSimCurrentTime(elapsed);
      }
    }, 60);

    return () => {
      if (simIntervalRef.current) clearInterval(simIntervalRef.current);
    };
  }, [isPlayingSim, simSoundUrl, effectiveSimDuration]);

  const seekSimulation = (timeSec: number) => {
    const clamped = Math.max(0, timeSec);
    simStartTimeRef.current = Date.now() - clamped * 1000;
    if (simMediaRef.current && simSoundUrl) {
      simMediaRef.current.currentTime = clamped;
    }
    setSimCurrentTime(clamped);
  };

  const toggleSimulation = () => {
    if (isPlayingSim) {
      if (simMediaRef.current) simMediaRef.current.pause();
      setIsPlayingSim(false);
    } else {
      if (simCurrentTime >= effectiveSimDuration && effectiveSimDuration > 0) {
        seekSimulation(0);
      }
      setIsPlayingSim(true);
    }
  };

  // Raw editor text change
  const handleRawChange = (text: string) => {
    onSrtChange(text);
  };

  // Format / Normalize raw text
  const handleFormatSrt = () => {
    try {
      const parsed = parseSrt(currentSrt);
      if (parsed.length === 0) {
        toast({ variant: "destructive", title: "Cannot Format", description: "No valid SRT cues found." });
        return;
      }
      const formatted = compileSrt(parsed);
      onSrtChange(formatted);
      toast({ title: "SRT Formatted", description: `Re-indexed ${parsed.length} cues cleanly.` });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Formatting Error", description: e.message });
    }
  };

  // Clean Watermarks
  const handleCleanWatermarks = () => {
    const cleaned = cleanWatermarks(currentSrt);
    onSrtChange(cleaned);
    toast({
      title: "Watermarks Cleaned",
      description: 'Cleaned TurboScribe ("made by SayWith") and removed UniScribe notices.',
    });
  };

  // Copy to clipboard
  const handleCopy = () => {
    if (!currentSrt.trim()) {
      toast({ variant: "destructive", title: "Empty SRT", description: "Nothing to copy." });
      return;
    }
    navigator.clipboard.writeText(currentSrt);
    toast({ title: "Copied!", description: "SRT content copied to clipboard." });
  };

  // Download .srt
  const handleDownload = () => {
    if (!currentSrt.trim()) {
      toast({ variant: "destructive", title: "Empty SRT", description: "Nothing to download." });
      return;
    }
    const blob = new Blob([currentSrt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `subtitles_${Date.now()}.srt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast({ title: "Downloaded", description: "SRT file downloaded." });
  };

  // Reset to original SRT & default timing tool settings
  const handleReset = () => {
    setIsPlayingSim(false);
    seekSimulation(0);
    setTimeShiftMs("500");
    setAppliedShiftMs(0);
    setUseMaxChars(false);
    setMaxCharsPerCue("42");
    setUseMaxDuration(false);
    setMaxDurationSec("3.5");
    setSplitDirty(false);
    setWordsPerCue("5");
    setFindText("");
    setReplaceText("");

    if (originalSrt && originalSrt.trim()) {
      onSrtChange(originalSrt);
      toast({ title: "Reset to Default", description: "Restored original SRT & reset timing tools to defaults." });
    } else {
      onSrtChange("1\n00:00:00,000 --> 00:00:05,000\nSayWith");
      toast({ title: "Reset to Default", description: "Reset to default placeholder cue & default settings." });
    }
  };

  // Shift all cues
  const applyTimeShift = (direction: "add" | "subtract") => {
    const parsedShift = parseFloat(timeShiftMs);
    const shiftMs = Math.abs(parsedShift);
    if (isNaN(shiftMs) || shiftMs === 0) {
      toast({ variant: "destructive", title: "Invalid shift", description: "Please enter a non-zero millisecond number." });
      return;
    }
    const deltaMs = direction === "add" ? shiftMs : -shiftMs;
    const shiftSeconds = deltaMs / 1000;
    try {
      const parsed = parseSrt(currentSrt);
      if (parsed.length === 0) {
        toast({ variant: "destructive", title: "No Cues Found", description: "Add or load valid SRT cues before shifting." });
        return;
      }
      const shifted = shiftAllCues(parsed, shiftSeconds);
      const compiled = compileSrt(shifted);
      onSrtChange(compiled);
      setAppliedShiftMs((prev) => prev + deltaMs);
      toast({
        title: "Timing Shifted",
        description: `${direction === "add" ? "Delayed" : "Pulled earlier"} all ${parsed.length} cue(s) by ${shiftMs}ms.`,
      });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Shift Error", description: e.message });
    }
  };

  const computeSplitSrt = (sourceSrt: string): string => {
    const chars = useMaxChars ? parseInt(maxCharsPerCue, 10) : 0;
    const dur = useMaxDuration ? parseFloat(maxDurationSec) : 0;
    if ((!chars || isNaN(chars) || chars <= 0) && (!dur || isNaN(dur) || dur <= 0)) {
      return sourceSrt;
    }
    return splitSrtCues(sourceSrt, {
      maxCharsPerCue: chars > 0 ? chars : undefined,
      maxDurationSeconds: dur > 0 ? dur : undefined,
    });
  };

  const handleApplyCharDurationSplit = () => {
    const chars = useMaxChars ? parseInt(maxCharsPerCue, 10) : 0;
    const dur = useMaxDuration ? parseFloat(maxDurationSec) : 0;

    if (!useMaxChars && !useMaxDuration) {
      toast({
        variant: "destructive",
        title: "No Split Rule Enabled",
        description: "Enable Max Characters per Cue and/or Max Duration first.",
      });
      return;
    }
    if (useMaxChars && (isNaN(chars) || chars < 5)) {
      toast({ variant: "destructive", title: "Invalid Max Characters", description: "Enter at least 5 characters per cue." });
      return;
    }
    if (useMaxDuration && (isNaN(dur) || dur < 0.3)) {
      toast({ variant: "destructive", title: "Invalid Max Duration", description: "Enter at least 0.3 seconds per cue." });
      return;
    }

    try {
      const updated = computeSplitSrt(currentSrt);
      onSrtChange(updated);
      setSplitDirty(false);
      const nextCount = parseSrt(updated).length;
      toast({
        title: "Subtitles Split & Synced",
        description: `Applied word-aware rules across ${nextCount} cue(s) with synced timestamps.`,
      });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Split Error", description: e.message });
    }
  };

  useImperativeHandle(
    studioRef,
    () => ({
      hasPendingTools: () => splitDirty && (useMaxChars || useMaxDuration),
      getProcessedSrt: () => {
        if (splitDirty && (useMaxChars || useMaxDuration)) {
          const processed = computeSplitSrt(currentSrt);
          if (processed !== currentSrt) {
            onSrtChange(processed);
          }
          setSplitDirty(false);
          return processed;
        }
        return currentSrt;
      },
    }),
    [currentSrt, splitDirty, useMaxChars, maxCharsPerCue, useMaxDuration, maxDurationSec, onSrtChange]
  );

  // Find & Replace
  const handleFindAndReplace = () => {
    if (!findText) {
      toast({ variant: "destructive", title: "Find text empty", description: "Please enter text to find." });
      return;
    }
    try {
      const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(escaped, "gi");
      const updated = currentSrt.replace(regex, replaceText);
      onSrtChange(updated);
      toast({ title: "Replaced", description: `Replaced occurrences of "${findText}" with "${replaceText}".` });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Replace Error", description: e.message });
    }
  };

  // Redistribute words
  const handleRedistribute = () => {
    const words = parseInt(wordsPerCue, 10);
    if (isNaN(words) || words <= 0) {
      toast({ variant: "destructive", title: "Invalid word count", description: "Please enter a positive number." });
      return;
    }
    try {
      const updated = redistributeSrt(currentSrt, words);
      onSrtChange(updated);
      toast({ title: "Redistributed", description: `Re-split subtitles to maximum ${words} words per cue.` });
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error", description: e.message });
    }
  };

  // Start inline editing a cue
  const handleStartEditCue = (cue: SrtCue) => {
    setEditingCueId(cue.id);
    setEditStartTime(secondsToTime(cue.start));
    setEditEndTime(secondsToTime(cue.end));
    setEditText(cue.text);
  };

  // Save inline edit
  const handleSaveCue = (id: string) => {
    const startSec = timeToSeconds(editStartTime);
    const endSec = timeToSeconds(editEndTime);

    if (endSec <= startSec) {
      toast({
        variant: "destructive",
        title: "Invalid Timing",
        description: "End time must be greater than start time.",
      });
      return;
    }

    const updatedCues = cues.map((c) => {
      if (c.id === id) {
        return {
          ...c,
          start: startSec,
          end: endSec,
          text: editText.trim(),
        };
      }
      return c;
    });

    onSrtChange(compileSrt(updatedCues));
    setEditingCueId(null);
    toast({ title: "Cue Updated", description: "Subtitle cue updated successfully." });
  };

  // Cancel inline edit
  const handleCancelEdit = () => {
    setEditingCueId(null);
  };

  // Delete a cue
  const handleDeleteCue = (id: string) => {
    const updatedCues = cues.filter((c) => c.id !== id);
    onSrtChange(compileSrt(updatedCues));
    toast({ title: "Cue Deleted", description: "Cue removed and subsequent cues re-indexed." });
  };

  // Shift single cue
  const handleShiftSingleCue = (id: string, deltaSeconds: number) => {
    const updatedCues = cues.map((c) => {
      if (c.id === id) {
        return shiftSrtTime(c, deltaSeconds);
      }
      return c;
    });
    onSrtChange(compileSrt(updatedCues));
  };

  // Add new cue at the end
  const handleAddNewCue = () => {
    const lastCue = cues[cues.length - 1];
    const newStart = lastCue ? lastCue.end + 0.5 : 0;
    const newEnd = newStart + 3.0;

    const newCue: SrtCue = {
      id: `cue-new-${Date.now()}`,
      index: cues.length + 1,
      start: newStart,
      end: newEnd,
      text: "New subtitle line",
    };

    const updatedCues = [...cues, newCue];
    onSrtChange(compileSrt(updatedCues));
    handleStartEditCue(newCue);
    toast({ title: "Cue Added", description: `Added cue #${newCue.index}. You can edit it now.` });
  };

  return (
    <Card className="border-border bg-card/60 shadow-sm overflow-hidden">
      <CardHeader className="pb-3 border-b border-border bg-muted/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              <CardTitle className="text-lg font-bold">{title}</CardTitle>
            </div>
            <CardDescription className="text-xs sm:text-sm mt-0.5">{description}</CardDescription>
          </div>

          {/* Quick status badges */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <Badge variant="outline" className="text-xs font-mono bg-background">
              {validation.cueCount} {validation.cueCount === 1 ? "Cue" : "Cues"}
            </Badge>
            {validation.totalDurationSeconds > 0 && (
              <Badge variant="secondary" className="text-xs font-mono">
                {secondsToTime(validation.totalDurationSeconds)}
              </Badge>
            )}
            {validation.valid ? (
              <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[11px] gap-1">
                <CheckCircle2 className="h-3 w-3" />
                Valid SRT
              </Badge>
            ) : (
              <Badge variant="destructive" className="text-[11px] gap-1">
                <AlertCircle className="h-3 w-3" />
                Format Notice
              </Badge>
            )}
          </div>
        </div>

        {/* Global Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border/50">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopy}
              className="h-7 px-2.5 text-xs gap-1"
              title="Copy all SRT text to clipboard"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownload}
              className="h-7 px-2.5 text-xs gap-1"
              title="Download as .srt file"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleFormatSrt}
              className="h-7 px-2.5 text-xs gap-1"
              title="Re-index cues 1, 2, 3... and clean formatting"
            >
              <RefreshCw className="h-3.5 w-3.5 text-sky-400" />
              Format
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCleanWatermarks}
              className="h-7 px-2.5 text-xs gap-1"
              title="Replace TurboScribe notice with 'made by SayWith'"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              Clean Watermarks
            </Button>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleReset}
            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
            title="Reset to original content"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Reset
          </Button>
        </div>
      </CardHeader>

      <CardContent className="p-4 space-y-4">
        {/* Navigation Tabs */}
        <Tabs value={activeTab} onValueChange={(val) => setActiveTab(val as any)} className="w-full">
          <TabsList className="grid w-full grid-cols-4 bg-muted/60 p-0.5 text-xs h-9">
            <TabsTrigger value="preview" className="gap-1.5 text-xs">
              <Eye className="h-3.5 w-3.5" />
              <span>Live Preview</span>
            </TabsTrigger>
            <TabsTrigger value="visual" className="gap-1.5 text-xs">
              <ListOrderedIcon className="h-3.5 w-3.5" />
              <span>Cue Editor ({cues.length})</span>
            </TabsTrigger>
            <TabsTrigger value="raw" className="gap-1.5 text-xs">
              <FileText className="h-3.5 w-3.5" />
              <span>Raw SRT</span>
            </TabsTrigger>
            <TabsTrigger value="tools" className="gap-1.5 text-xs">
              <Sliders className="h-3.5 w-3.5" />
              <span>Timing Tools</span>
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: LIVE PREVIEW & TIMELINE */}
          <TabsContent value="preview" className="mt-4 space-y-3">
            {simSoundUrl && (
              <video
                ref={simMediaRef}
                src={simSoundUrl}
                muted={isSimMuted}
                playsInline
                preload="auto"
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) setSimAudioDuration(d);
                }}
                onEnded={() => {
                  setIsPlayingSim(false);
                }}
                className="hidden"
              />
            )}

            {/* Live simulation controls + scrubber */}
            <div className="bg-background/80 p-2.5 rounded-lg border border-border space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={toggleSimulation}
                    disabled={cues.length === 0 && !simSoundUrl}
                    className="h-8 px-3 gap-1.5 text-xs font-semibold"
                  >
                    {isPlayingSim ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                    {isPlayingSim ? "Pause Simulation" : "Play Preview Simulation"}
                  </Button>
                  {simSoundUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setIsSimMuted((m) => !m)}
                      title={isSimMuted ? "Unmute simulation sound" : "Mute simulation sound"}
                      className="h-8 w-8 text-muted-foreground"
                    >
                      {isSimMuted ? <VolumeX className="h-3.5 w-3.5 text-destructive" /> : <Volume2 className="h-3.5 w-3.5 text-primary" />}
                    </Button>
                  )}
                  {simCurrentTime > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setIsPlayingSim(false);
                        seekSimulation(0);
                      }}
                      className="h-8 px-2 text-xs text-muted-foreground"
                    >
                      Reset
                    </Button>
                  )}
                  <div className="text-xs font-mono text-muted-foreground ml-1">
                    Time: <span className="text-foreground font-semibold">{secondsToTime(simCurrentTime)}</span> /{" "}
                    {secondsToTime(effectiveSimDuration)}
                  </div>
                </div>

                {/* Active cue / sound status */}
                <div className="flex items-center gap-1.5">
                  <Badge variant="outline" className="text-[10px] font-mono">
                    {simSoundUrl ? (isSimMuted ? "Audio Muted" : "With Audio") : "Silent Timer"}
                  </Badge>
                  {isPlayingSim ? (
                    <Badge className="bg-primary/20 text-primary border border-primary/40 animate-pulse text-xs">
                      Active Playback
                    </Badge>
                  ) : activePreviewCue ? (
                    <Badge variant="outline" className="text-xs font-mono border-primary/40 text-primary">
                      Cue #{activePreviewCue.index}
                    </Badge>
                  ) : null}
                </div>
              </div>

              {(cues.length > 0 || simSoundUrl) && effectiveSimDuration > 0 && (
                <input
                  type="range"
                  min={0}
                  max={Math.max(effectiveSimDuration, 0.1)}
                  step={0.05}
                  value={Math.min(simCurrentTime, Math.max(effectiveSimDuration, 0.1))}
                  onChange={(e) => seekSimulation(parseFloat(e.target.value) || 0)}
                  aria-label="Subtitle simulation timeline"
                  className="w-full h-1.5 accent-primary cursor-pointer"
                />
              )}
            </div>

            {/* Live Subtitle Stage */}
            <div className="rounded-lg border border-border bg-black/90 px-4 py-5 min-h-[88px] flex flex-col items-center justify-center text-center shadow-inner">
              {cues.length === 0 ? (
                <span className="text-xs text-muted-foreground">
                  No valid subtitle cues loaded. Upload an SRT or edit cues to preview.
                </span>
              ) : activePreviewCue ? (
                <div className="space-y-1 max-w-full">
                  <p className="text-base sm:text-lg font-semibold text-white leading-snug whitespace-pre-wrap break-words">
                    {activePreviewCue.text}
                  </p>
                  <p className="text-[11px] font-mono text-primary/90">
                    Cue #{activePreviewCue.index} &bull; {secondsToTime(activePreviewCue.start)} &rarr;{" "}
                    {secondsToTime(activePreviewCue.end)}
                  </p>
                </div>
              ) : (
                <span className="text-xs text-zinc-400 italic">
                  {isPlayingSim || simCurrentTime > 0
                    ? `(No active subtitle dialogue at ${secondsToTime(simCurrentTime)})`
                    : "Click Play Preview Simulation or click any cue below to preview live subtitles."}
                </span>
              )}
            </div>

            {/* Subtitle Cue Stream Preview */}
            <div className="relative rounded-lg border border-border bg-black/40 overflow-hidden">
              {cues.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground text-sm">
                  <FileText className="h-8 w-8 mx-auto mb-2 opacity-40" />
                  No subtitles found. Upload an SRT file, add a cue, or type into the Raw SRT editor.
                </div>
              ) : (
                <div className="max-h-80 overflow-y-auto divide-y divide-border/40 p-2 space-y-1">
                  {cues.map((cue) => {
                    const isActive =
                      (isPlayingSim || simCurrentTime > 0) &&
                      simCurrentTime >= cue.start &&
                      simCurrentTime <= cue.end;
                    const duration = (cue.end - cue.start).toFixed(1);

                    return (
                      <div
                        key={cue.id}
                        ref={isActive ? activeCueItemRef : undefined}
                        onClick={() => seekSimulation(cue.start + 0.01)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            seekSimulation(cue.start + 0.01);
                          }
                        }}
                        className={`p-2.5 rounded-md transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer ${
                          isActive
                            ? "bg-primary/20 border border-primary text-foreground shadow-md"
                            : "hover:bg-muted/40 text-foreground/90"
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`text-[11px] font-mono px-1.5 py-0.5 rounded font-bold shrink-0 ${
                              isActive ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                            }`}
                          >
                            #{cue.index}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-medium leading-relaxed break-words">{cue.text}</p>
                            <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5 font-mono">
                              <span>{secondsToTime(cue.start)}</span>
                              <ArrowRight className="h-3 w-3 inline text-muted-foreground/60" />
                              <span>{secondsToTime(cue.end)}</span>
                              <span className="text-[10px] text-muted-foreground/60">({duration}s)</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-[11px]"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveTab("visual");
                              handleStartEditCue(cue);
                            }}
                          >
                            Edit
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </TabsContent>

          {/* TAB 2: VISUAL CUE EDITOR */}
          <TabsContent value="visual" className="mt-4 space-y-3">
            {/* Search and Add Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search subtitles..."
                  className="pl-8 h-8 text-xs"
                />
              </div>
              <Button
                type="button"
                size="sm"
                onClick={handleAddNewCue}
                className="h-8 px-3 text-xs gap-1.5 shrink-0 bg-primary text-primary-foreground hover:bg-primary/90"
              >
                <Plus className="h-3.5 w-3.5" />
                Add New Cue
              </Button>
            </div>

            {/* List of Cues */}
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {filteredCues.length === 0 ? (
                <div className="p-6 text-center text-muted-foreground text-xs border border-dashed border-border rounded-lg">
                  {searchQuery ? "No cues match your search." : "No subtitle cues found."}
                </div>
              ) : (
                filteredCues.map((cue) => {
                  const isEditing = editingCueId === cue.id;

                  if (isEditing) {
                    return (
                      <div
                        key={cue.id}
                        className="p-3 rounded-lg border-2 border-primary bg-background/90 space-y-3 shadow-lg"
                      >
                        <div className="flex items-center justify-between text-xs font-semibold text-primary">
                          <span>Editing Cue #{cue.index}</span>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[11px] text-muted-foreground flex items-center gap-1">
                              <Clock className="h-3 w-3" /> Start (HH:MM:SS,mmm)
                            </Label>
                            <Input
                              value={editStartTime}
                              onChange={(e) => setEditStartTime(e.target.value)}
                              className="h-8 font-mono text-xs"
                              placeholder="00:00:00,000"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] text-muted-foreground flex items-center gap-1">
                              <Clock className="h-3 w-3" /> End (HH:MM:SS,mmm)
                            </Label>
                            <Input
                              value={editEndTime}
                              onChange={(e) => setEditEndTime(e.target.value)}
                              className="h-8 font-mono text-xs"
                              placeholder="00:00:05,000"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Subtitle Text</Label>
                          <Textarea
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            rows={2}
                            className="text-xs resize-none"
                            placeholder="Enter subtitle dialogue..."
                          />
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-3 text-xs"
                            onClick={handleCancelEdit}
                          >
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 px-3 text-xs gap-1 bg-primary text-primary-foreground"
                            onClick={() => handleSaveCue(cue.id)}
                          >
                            <Check className="h-3.5 w-3.5" />
                            Save Cue
                          </Button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={cue.id}
                      className="p-2.5 rounded-lg border border-border bg-background/50 hover:bg-muted/30 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="text-[11px] font-mono px-1.5 py-0.5 rounded font-bold bg-muted text-muted-foreground shrink-0">
                          #{cue.index}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-foreground break-words">{cue.text}</p>
                          <div className="flex items-center gap-2 text-[11px] text-muted-foreground font-mono mt-0.5">
                            <span>{secondsToTime(cue.start)}</span>
                            <span>&rarr;</span>
                            <span>{secondsToTime(cue.end)}</span>
                            <span className="text-[10px]">({(cue.end - cue.start).toFixed(1)}s)</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-xs text-muted-foreground hover:text-foreground"
                          title="Shift cue -0.5s"
                          onClick={() => handleShiftSingleCue(cue.id, -0.5)}
                        >
                          -0.5s
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-xs text-muted-foreground hover:text-foreground"
                          title="Shift cue +0.5s"
                          onClick={() => handleShiftSingleCue(cue.id, 0.5)}
                        >
                          +0.5s
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => handleStartEditCue(cue)}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          title="Delete cue"
                          onClick={() => handleDeleteCue(cue.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </TabsContent>

          {/* TAB 3: RAW TEXT EDITOR */}
          <TabsContent value="raw" className="mt-4 space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <Label htmlFor="raw-srt" className="text-xs">
                  Raw SRT Format (Index, Timestamps, Text)
                </Label>
                <span>{currentSrt.length} characters</span>
              </div>
              <Textarea
                id="raw-srt"
                value={currentSrt}
                onChange={(e) => handleRawChange(e.target.value)}
                placeholder={"1\n00:00:00,000 --> 00:00:05,000\nYour subtitle here"}
                rows={12}
                className="font-mono text-xs leading-relaxed bg-background/80 border-border resize-y"
              />
            </div>

            {/* Validation alert */}
            {!validation.valid && (
              <div className="p-3 rounded-md bg-destructive/10 border border-destructive/30 text-destructive text-xs space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertCircle className="h-3.5 w-3.5" />
                  Format Warning:
                </div>
                <ul className="list-disc pl-5 space-y-0.5">
                  {validation.errors.slice(0, 3).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}
          </TabsContent>

          {/* TAB 4: BATCH TIMING & TOOLS */}
          <TabsContent value="tools" className="mt-4 space-y-4">
            {/* Global Time Shift */}
            <div className="p-3.5 rounded-lg border border-border bg-background/50 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-primary" /> Global Time Shift
                </Label>
                <Badge variant="outline" className="text-[10px] font-mono">
                  Applied Shift: {appliedShiftMs > 0 ? `+${appliedShiftMs}ms` : `${appliedShiftMs}ms`}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Shift all subtitle cues later (+ms) or earlier (-ms) while keeping cue durations intact.
              </p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <Input
                  type="number"
                  min={1}
                  step={50}
                  value={timeShiftMs}
                  onChange={(e) => setTimeShiftMs(e.target.value)}
                  placeholder="500"
                  className="h-8 text-xs font-mono sm:w-36"
                />
                <span className="text-xs text-muted-foreground self-center hidden sm:inline">ms</span>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => applyTimeShift("add")}
                    className="h-8 text-xs"
                  >
                    + Delay Later (+{Math.abs(parseFloat(timeShiftMs) || 0)}ms)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => applyTimeShift("subtract")}
                    className="h-8 text-xs"
                  >
                    - Pull Earlier (-{Math.abs(parseFloat(timeShiftMs) || 0)}ms)
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-muted-foreground">Quick ms:</span>
                {["100", "250", "500", "1000"].map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    variant={timeShiftMs === preset ? "secondary" : "ghost"}
                    size="sm"
                    onClick={() => setTimeShiftMs(preset)}
                    className="h-6 px-2 text-[11px] font-mono"
                  >
                    {preset}ms
                  </Button>
                ))}
              </div>
            </div>

            {/* Word-Aware Max Characters & Max Duration Splitter */}
            <div className="p-3.5 rounded-lg border border-primary/30 bg-primary/5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <Sliders className="h-3.5 w-3.5 text-primary" /> Smart Cue Split (Word-Aware &amp; Synced)
                </Label>
                {splitDirty && (useMaxChars || useMaxDuration) ? (
                  <Badge className="bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px]">
                    Pending (Auto-applies on Save)
                  </Badge>
                ) : (useMaxChars || useMaxDuration) ? (
                  <Badge className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px]">
                    Applied
                  </Badge>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">
                Splits long cues into multiple cues without ever breaking words, distributing timestamps proportionally so audio stays 100% synced.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Max Characters per Cue */}
                <div className="rounded-md border border-border bg-background/70 p-2.5 space-y-2">
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="enable-max-chars"
                      checked={useMaxChars}
                      onCheckedChange={(checked) => {
                        setUseMaxChars(Boolean(checked));
                        setSplitDirty(true);
                      }}
                    />
                    <Label htmlFor="enable-max-chars" className="text-xs font-medium cursor-pointer">
                      Max Characters per Cue
                    </Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={5}
                      max={200}
                      value={maxCharsPerCue}
                      onChange={(e) => {
                        setMaxCharsPerCue(e.target.value);
                        setUseMaxChars(true);
                        setSplitDirty(true);
                      }}
                      className="h-8 text-xs font-mono"
                    />
                    <span className="text-[11px] text-muted-foreground shrink-0">chars</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {["24", "32", "42"].map((preset) => (
                      <Button
                        key={preset}
                        type="button"
                        variant={useMaxChars && maxCharsPerCue === preset ? "secondary" : "ghost"}
                        size="sm"
                        onClick={() => {
                          setMaxCharsPerCue(preset);
                          setUseMaxChars(true);
                          setSplitDirty(true);
                        }}
                        className="h-6 px-2 text-[10px] font-mono"
                      >
                        {preset}
                      </Button>
                    ))}
                  </div>
                </div>

                {/* Max Duration per Cue */}
                <div className="rounded-md border border-border bg-background/70 p-2.5 space-y-2">
                  <div className="flex items-center space-x-2">
                    <Checkbox
                      id="enable-max-dur"
                      checked={useMaxDuration}
                      onCheckedChange={(checked) => {
                        setUseMaxDuration(Boolean(checked));
                        setSplitDirty(true);
                      }}
                    />
                    <Label htmlFor="enable-max-dur" className="text-xs font-medium cursor-pointer">
                      Max Duration per Cue
                    </Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      min={0.3}
                      max={30}
                      step={0.1}
                      value={maxDurationSec}
                      onChange={(e) => {
                        setMaxDurationSec(e.target.value);
                        setUseMaxDuration(true);
                        setSplitDirty(true);
                      }}
                      className="h-8 text-xs font-mono"
                    />
                    <span className="text-[11px] text-muted-foreground shrink-0">sec</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {["2.0", "3.0", "4.0"].map((preset) => (
                      <Button
                        key={preset}
                        type="button"
                        variant={useMaxDuration && maxDurationSec === preset ? "secondary" : "ghost"}
                        size="sm"
                        onClick={() => {
                          setMaxDurationSec(preset);
                          setUseMaxDuration(true);
                          setSplitDirty(true);
                        }}
                        className="h-6 px-2 text-[10px] font-mono"
                      >
                        {preset}s
                      </Button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleApplyCharDurationSplit}
                  className="h-8 text-xs gap-1.5 flex-1 bg-primary text-primary-foreground"
                >
                  <Check className="h-3.5 w-3.5" />
                  Apply Split &amp; Sync Rules
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleReset}
                  className="h-8 text-xs gap-1.5"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  Reset to Default
                </Button>
              </div>
            </div>

            {/* Find and Replace */}
            <div className="p-3.5 rounded-lg border border-border bg-background/50 space-y-2.5">
              <Label className="text-xs font-semibold flex items-center gap-1.5">
                <TextCursorInput className="h-3.5 w-3.5 text-primary" /> Global Find &amp; Replace
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  value={findText}
                  onChange={(e) => setFindText(e.target.value)}
                  placeholder="Text to find..."
                  className="h-8 text-xs"
                />
                <Input
                  value={replaceText}
                  onChange={(e) => setReplaceText(e.target.value)}
                  placeholder="Replace with..."
                  className="h-8 text-xs"
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleFindAndReplace}
                className="h-8 text-xs w-full"
              >
                Apply Replacement
              </Button>
            </div>

            {/* Auto Redistribute by Word Count */}
            <div className="p-3.5 rounded-lg border border-border bg-background/50 space-y-2.5">
              <Label className="text-xs font-semibold flex items-center gap-1.5">
                <Pilcrow className="h-3.5 w-3.5 text-primary" /> Redistribute by Word Count
              </Label>
              <p className="text-xs text-muted-foreground">
                Splits dense subtitle cues by maximum words per cue with proportional duration.
              </p>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  value={wordsPerCue}
                  onChange={(e) => setWordsPerCue(e.target.value)}
                  placeholder="5"
                  className="h-8 text-xs font-mono w-28"
                />
                <span className="text-xs text-muted-foreground">max words per cue</span>
                <Button type="button" size="sm" variant="outline" onClick={handleRedistribute} className="h-8 text-xs">
                  Redistribute
                </Button>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

export const SrtAdjuster = SrtStudio;
