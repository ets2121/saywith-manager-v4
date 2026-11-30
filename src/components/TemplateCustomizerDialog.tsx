"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  AVAILABLE_FONTS,
  FONT_SIZE_PRESETS_TITLE,
  FONT_SIZE_PRESETS_SUBTITLE,
  getGoogleFontHref,
} from "@/lib/fontCatalog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Type,
  Palette,
  Undo2,
  Check,
  Eye,
  Sliders,
  Sparkles,
  Layers,
  X,
} from "lucide-react";

export interface TemplateFontConfig {
  titleFont?: string;
  titleSize?: string;
  subtitleFont?: string;
  subtitleSize?: string;
}

interface TemplateCustomizerDialogProps {
  templateValue: string;
  contentName?: string;
  sampleSubtitle?: string;
  fontConfig: TemplateFontConfig | null;
  onSave: (config: TemplateFontConfig | null) => void;
  disabled?: boolean;
}

export function TemplateCustomizerDialog({
  templateValue,
  contentName = "SayWith Content Name",
  sampleSubtitle = "Say it with style, make it unforgettable.",
  fontConfig,
  onSave,
  disabled = false,
}: TemplateCustomizerDialogProps) {
  const [open, setOpen] = useState(false);

  // Local editing draft state
  const [titleFont, setTitleFont] = useState<string>("default");
  const [titleSizeNum, setTitleSizeNum] = useState<number>(24);
  const [subtitleFont, setSubtitleFont] = useState<string>("default");
  const [subtitleSizeNum, setSubtitleSizeNum] = useState<number>(18);

  // Sync draft from external prop when dialog opens
  useEffect(() => {
    if (open) {
      if (fontConfig) {
        setTitleFont(fontConfig.titleFont || "default");
        const tSize = parseInt(fontConfig.titleSize || "24", 10);
        setTitleSizeNum(!isNaN(tSize) ? tSize : 24);

        setSubtitleFont(fontConfig.subtitleFont || "default");
        const sSize = parseInt(fontConfig.subtitleSize || "18", 10);
        setSubtitleSizeNum(!isNaN(sSize) ? sSize : 18);
      } else {
        setTitleFont("default");
        setTitleSizeNum(24);
        setSubtitleFont("default");
        setSubtitleSizeNum(18);
      }
    }
  }, [open, fontConfig]);

  // Load Google Fonts for preview dynamically
  const fontUrl = useMemo(() => {
    return getGoogleFontHref([
      titleFont !== "default" ? titleFont : undefined,
      subtitleFont !== "default" ? subtitleFont : undefined,
    ]);
  }, [titleFont, subtitleFont]);

  useEffect(() => {
    if (fontUrl && typeof document !== "undefined") {
      const linkId = "saywith-preview-google-fonts";
      let linkEl = document.getElementById(linkId) as HTMLLinkElement | null;
      if (!linkEl) {
        linkEl = document.createElement("link");
        linkEl.id = linkId;
        linkEl.rel = "stylesheet";
        document.head.appendChild(linkEl);
      }
      linkEl.href = fontUrl;
    }
  }, [fontUrl]);

  const isCustomized = useMemo(() => {
    return Boolean(
      (titleFont && titleFont !== "default") ||
      (subtitleFont && subtitleFont !== "default") ||
      (fontConfig?.titleSize && fontConfig.titleSize !== "default") ||
      (fontConfig?.subtitleSize && fontConfig.subtitleSize !== "default") ||
      titleSizeNum !== 24 ||
      subtitleSizeNum !== 18
    );
  }, [titleFont, subtitleFont, titleSizeNum, subtitleSizeNum, fontConfig]);

  const hasSavedConfig = Boolean(
    fontConfig &&
    ((fontConfig.titleFont && fontConfig.titleFont !== "default") ||
      (fontConfig.subtitleFont && fontConfig.subtitleFont !== "default") ||
      fontConfig.titleSize ||
      fontConfig.subtitleSize)
  );

  const handleApply = () => {
    const isDefaultTitle = titleFont === "default" && titleSizeNum === 24;
    const isDefaultSub = subtitleFont === "default" && subtitleSizeNum === 18;

    if (isDefaultTitle && isDefaultSub) {
      onSave(null);
    } else {
      onSave({
        titleFont: titleFont !== "default" ? titleFont : undefined,
        titleSize: `${titleSizeNum}px`,
        subtitleFont: subtitleFont !== "default" ? subtitleFont : undefined,
        subtitleSize: `${subtitleSizeNum}px`,
      });
    }
    setOpen(false);
  };

  const handleResetToDefault = () => {
    setTitleFont("default");
    setTitleSizeNum(24);
    setSubtitleFont("default");
    setSubtitleSizeNum(18);
    onSave(null);
    setOpen(false);
  };

  // Group fonts by category
  const fontCategories = useMemo(() => {
    const cats: Record<string, typeof AVAILABLE_FONTS> = {};
    AVAILABLE_FONTS.forEach((f) => {
      if (!cats[f.category]) cats[f.category] = [];
      cats[f.category].push(f);
    });
    return cats;
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <div className="flex flex-wrap items-center gap-2">
        <DialogTrigger asChild>
          <Button
            type="button"
            variant={hasSavedConfig ? "secondary" : "outline"}
            size="sm"
            disabled={disabled}
            className={`h-8 px-2.5 text-xs gap-1.5 transition-all ${
              hasSavedConfig
                ? "border-primary/50 bg-primary/10 text-primary hover:bg-primary/20 font-medium"
                : "border-border text-foreground hover:bg-muted"
            }`}
          >
            <Type className="h-3.5 w-3.5 text-primary" />
            <span>{hasSavedConfig ? "Customize Fonts (Active)" : "Customize Fonts & Size"}</span>
            {hasSavedConfig && (
              <span className="flex h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
            )}
          </Button>
        </DialogTrigger>

        {hasSavedConfig && (
          <div className="flex items-center gap-1 bg-muted/60 px-2 py-0.5 rounded-md border border-border text-[11px] text-muted-foreground">
            <span className="font-mono text-foreground font-semibold">
              {fontConfig.titleFont || "Default"} ({fontConfig.titleSize || "24px"})
            </span>
            <span>&bull;</span>
            <span className="font-mono text-foreground font-semibold">
              {fontConfig.subtitleFont || "Default"} ({fontConfig.subtitleSize || "18px"})
            </span>
            <button
              type="button"
              onClick={() => onSave(null)}
              className="ml-1 text-muted-foreground hover:text-destructive"
              title="Reset to template defaults"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>

      <DialogContent className="max-w-2xl bg-card border-border max-h-[92vh] overflow-y-auto">
        <DialogHeader className="pb-2 border-b border-border">
          <div className="flex items-center gap-2">
            <Palette className="h-5 w-5 text-primary" />
            <DialogTitle className="text-lg font-bold">Customize Template Typography</DialogTitle>
          </div>
          <DialogDescription className="text-xs">
            Edit the fonts and sizes for the Content Name and Subtitles. If no changes are made, the template&apos;s native styling will be used.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 pt-2">
          {/* LIVE PREVIEW BOX */}
          <div className="relative rounded-xl border border-primary/30 bg-gradient-to-b from-zinc-950 to-black p-6 overflow-hidden shadow-inner text-center space-y-4">
            <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground border-b border-border/40 pb-2">
              <span className="flex items-center gap-1 text-primary">
                <Eye className="h-3 w-3" /> Live Template Typography Preview
              </span>
              <span>Template: <strong className="text-foreground">{templateValue || "template1"}</strong></span>
            </div>

            {/* Simulated Title */}
            <div className="py-2">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono mb-1">
                Content Name ({titleFont === "default" ? "Template Default" : titleFont} &bull; {titleSizeNum}px)
              </p>
              <h2
                style={{
                  fontFamily: titleFont !== "default" ? `'${titleFont}', sans-serif` : undefined,
                  fontSize: `${titleSizeNum}px`,
                  lineHeight: 1.2,
                }}
                className={`transition-all font-bold tracking-tight text-white drop-shadow-md break-words ${
                  titleFont === "default" ? "font-headline" : ""
                }`}
              >
                {contentName || "Your Content Title"}
              </h2>
            </div>

            {/* Simulated Subtitle */}
            <div className="py-2 border-t border-border/30">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono mb-1">
                Subtitles ({subtitleFont === "default" ? "Template Default" : subtitleFont} &bull; {subtitleSizeNum}px)
              </p>
              <p
                style={{
                  fontFamily: subtitleFont !== "default" ? `'${subtitleFont}', sans-serif` : undefined,
                  fontSize: `${subtitleSizeNum}px`,
                  lineHeight: 1.35,
                }}
                className={`transition-all text-gray-200/90 font-light drop-shadow break-words ${
                  subtitleFont === "default" ? "font-serif italic" : ""
                }`}
              >
                {sampleSubtitle}
              </p>
            </div>
          </div>

          {/* CONTROLS GRID */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* CONTENT NAME (TITLE) CONTROLS */}
            <div className="space-y-3.5 p-4 rounded-lg border border-border bg-background/50">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Type className="h-3.5 w-3.5 text-primary" /> Content Name (Title)
                </Label>
                {titleFont !== "default" && (
                  <Badge variant="outline" className="text-[10px] font-mono text-primary border-primary/30">
                    Custom Font
                  </Badge>
                )}
              </div>

              {/* Font Family Select */}
              <div className="space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">Font Family</Label>
                <Select value={titleFont} onValueChange={setTitleFont}>
                  <SelectTrigger className="h-8 text-xs font-mono">
                    <SelectValue placeholder="Select title font" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64">
                    <SelectItem value="default" className="font-semibold text-primary">
                      &bull; Template Default (Original)
                    </SelectItem>
                    {Object.entries(fontCategories).map(([cat, fonts]) => (
                      <SelectGroup key={cat}>
                        <SelectLabel className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider px-2 py-1">
                          {cat}
                        </SelectLabel>
                        {fonts.map((f) => (
                          <SelectItem key={f.value} value={f.value} className="text-xs">
                            {f.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Font Size Control */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-[11px]">
                  <Label className="text-muted-foreground">Font Size</Label>
                  <span className="font-mono font-bold text-foreground">{titleSizeNum}px</span>
                </div>
                <Slider
                  min={14}
                  max={60}
                  step={1}
                  value={[titleSizeNum]}
                  onValueChange={(val) => setTitleSizeNum(val[0])}
                  className="w-full"
                />
                {/* Size Presets */}
                <div className="flex flex-wrap gap-1 pt-1">
                  {FONT_SIZE_PRESETS_TITLE.map((preset) => {
                    const num = parseInt(preset.value, 10);
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => setTitleSizeNum(num)}
                        className={`text-[10px] px-2 py-0.5 rounded border transition-colors ${
                          titleSizeNum === num
                            ? "border-primary bg-primary text-primary-foreground font-semibold"
                            : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                        }`}
                      >
                        {preset.label.split(" ")[0]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* SUBTITLE CONTROLS */}
            <div className="space-y-3.5 p-4 rounded-lg border border-border bg-background/50">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Sliders className="h-3.5 w-3.5 text-primary" /> Subtitle Lines
                </Label>
                {subtitleFont !== "default" && (
                  <Badge variant="outline" className="text-[10px] font-mono text-primary border-primary/30">
                    Custom Font
                  </Badge>
                )}
              </div>

              {/* Subtitle Font Select */}
              <div className="space-y-1.5">
                <Label className="text-[11px] text-muted-foreground">Font Family</Label>
                <Select value={subtitleFont} onValueChange={setSubtitleFont}>
                  <SelectTrigger className="h-8 text-xs font-mono">
                    <SelectValue placeholder="Select subtitle font" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64">
                    <SelectItem value="default" className="font-semibold text-primary">
                      &bull; Template Default (Original)
                    </SelectItem>
                    {Object.entries(fontCategories).map(([cat, fonts]) => (
                      <SelectGroup key={cat}>
                        <SelectLabel className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider px-2 py-1">
                          {cat}
                        </SelectLabel>
                        {fonts.map((f) => (
                          <SelectItem key={f.value} value={f.value} className="text-xs">
                            {f.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Subtitle Font Size Control */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-[11px]">
                  <Label className="text-muted-foreground">Font Size</Label>
                  <span className="font-mono font-bold text-foreground">{subtitleSizeNum}px</span>
                </div>
                <Slider
                  min={12}
                  max={44}
                  step={1}
                  value={[subtitleSizeNum]}
                  onValueChange={(val) => setSubtitleSizeNum(val[0])}
                  className="w-full"
                />
                {/* Size Presets */}
                <div className="flex flex-wrap gap-1 pt-1">
                  {FONT_SIZE_PRESETS_SUBTITLE.map((preset) => {
                    const num = parseInt(preset.value, 10);
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => setSubtitleSizeNum(num)}
                        className={`text-[10px] px-2 py-0.5 rounded border transition-colors ${
                          subtitleSizeNum === num
                            ? "border-primary bg-primary text-primary-foreground font-semibold"
                            : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                        }`}
                      >
                        {preset.label.split(" ")[0]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="flex flex-col sm:flex-row items-center justify-between gap-2 border-t border-border pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleResetToDefault}
            className="text-xs text-muted-foreground hover:text-foreground gap-1.5"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Reset to Template Defaults
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOpen(false)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleApply}
              className="bg-primary text-primary-foreground hover:bg-primary/90 text-xs gap-1.5"
            >
              <Check className="h-3.5 w-3.5" />
              Save Customization
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
