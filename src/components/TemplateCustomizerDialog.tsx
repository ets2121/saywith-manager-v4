"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  AVAILABLE_FONTS,
  FONT_SIZE_PRESETS_TITLE,
  FONT_SIZE_PRESETS_SUBTITLE,
  getGoogleFontHref,
  getFontFamilyCss,
} from "@/lib/fontCatalog";
import {
  getTemplateDefault,
  useTemplateDefaults,
} from "@/lib/templateDefaults";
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
  X,
  Info,
  WrapText,
} from "lucide-react";

export interface TemplateFontConfig {
  titleFont?: string;
  titleSize?: string;
  titleColor?: string;
  subtitleFont?: string;
  subtitleSize?: string;
  subtitleColor?: string;
  subtitleMaxWords?: number;
}

export const COLOR_PRESETS = [
  { label: "Default", value: "default", bg: "transparent" },
  { label: "Pure White", value: "#ffffff", bg: "#ffffff" },
  { label: "Dark Slate", value: "#0f172a", bg: "#0f172a" },
  { label: "Rose Pink", value: "#f43f5e", bg: "#f43f5e" },
  { label: "Ruby Red", value: "#e11d48", bg: "#e11d48" },
  { label: "Amber Gold", value: "#f59e0b", bg: "#f59e0b" },
  { label: "Warm Yellow", value: "#eab308", bg: "#eab308" },
  { label: "Lime Neon", value: "#84cc16", bg: "#84cc16" },
  { label: "Emerald Green", value: "#10b981", bg: "#10b981" },
  { label: "Cyan Glow", value: "#06b6d4", bg: "#06b6d4" },
  { label: "Sky Blue", value: "#0ea5e9", bg: "#0ea5e9" },
  { label: "Violet Purple", value: "#8b5cf6", bg: "#8b5cf6" },
  { label: "Warm Cream", value: "#fef3c7", bg: "#fef3c7" },
];

interface TemplateCustomizerDialogProps {
  templateValue: string;
  contentName?: string;
  sampleSubtitle?: string;
  fontConfig: TemplateFontConfig | null;
  onSave: (config: TemplateFontConfig | null) => void;
  disabled?: boolean;
}

const formatPreviewSubtitle = (text: string, maxWords: number = 4): string => {
  if (!text) return "";
  const words = text.split(/\s+/).filter(Boolean);
  if (maxWords <= 0) return words.join(" ");
  let formatted = "";
  for (let i = 0; i < words.length; i++) {
    formatted += words[i] + " ";
    if ((i + 1) % maxWords === 0 && i < words.length - 1) {
      formatted += "\n";
    }
  }
  return formatted.trim();
};

const isColorDark = (color: string): boolean => {
  if (!color || color === "default") return false;
  let hex = color.trim().replace("#", "");
  if (hex.length === 3) {
    hex = hex.split("").map((c) => c + c).join("");
  }
  if (hex.length === 6) {
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    return brightness < 155;
  }
  return false;
};

export function TemplateCustomizerDialog({
  templateValue,
  contentName = "SayWith Content Name",
  sampleSubtitle = "Say it with style, make it unforgettable and cherished forever.",
  fontConfig,
  onSave,
  disabled = false,
}: TemplateCustomizerDialogProps) {
  const [open, setOpen] = useState(false);
  const { getDefault } = useTemplateDefaults();

  // Retrieve exact template defaults
  const templateDefault = useMemo(() => {
    return getDefault(templateValue);
  }, [templateValue, getDefault]);

  const defaultTitleFont = templateDefault.titleFont || "Poppins";
  const defaultTitleSizeNum = parseInt(templateDefault.titleSize || "24", 10) || 24;
  const defaultTitleColor = templateDefault.titleColor || "#ffffff";
  const defaultSubFont = templateDefault.subtitleFont || "Inter";
  const defaultSubSizeNum = parseInt(templateDefault.subtitleSize || "18", 10) || 18;
  const defaultSubColor = templateDefault.subtitleColor || "#e4e4e7";

  // Local editing draft state
  const [titleFont, setTitleFont] = useState<string>("default");
  const [titleSizeNum, setTitleSizeNum] = useState<number>(defaultTitleSizeNum);
  const [titleColor, setTitleColor] = useState<string>("default");
  const [subtitleFont, setSubtitleFont] = useState<string>("default");
  const [subtitleSizeNum, setSubtitleSizeNum] = useState<number>(defaultSubSizeNum);
  const [subtitleColor, setSubtitleColor] = useState<string>("default");
  const [subtitleMaxWordsNum, setSubtitleMaxWordsNum] = useState<number>(4);

  // Sync draft from external prop when dialog opens or template changes
  useEffect(() => {
    if (open) {
      if (fontConfig) {
        setTitleFont(fontConfig.titleFont || "default");
        const tSize = parseInt(fontConfig.titleSize || `${defaultTitleSizeNum}`, 10);
        setTitleSizeNum(!isNaN(tSize) ? tSize : defaultTitleSizeNum);
        setTitleColor(fontConfig.titleColor || "default");

        setSubtitleFont(fontConfig.subtitleFont || "default");
        const sSize = parseInt(fontConfig.subtitleSize || `${defaultSubSizeNum}`, 10);
        setSubtitleSizeNum(!isNaN(sSize) ? sSize : defaultSubSizeNum);
        setSubtitleColor(fontConfig.subtitleColor || "default");

        const words = typeof fontConfig.subtitleMaxWords === "number" && fontConfig.subtitleMaxWords > 0
          ? fontConfig.subtitleMaxWords
          : 4;
        setSubtitleMaxWordsNum(words);
      } else {
        setTitleFont("default");
        setTitleSizeNum(defaultTitleSizeNum);
        setTitleColor("default");
        setSubtitleFont("default");
        setSubtitleSizeNum(defaultSubSizeNum);
        setSubtitleColor("default");
        setSubtitleMaxWordsNum(4);
      }
    }
  }, [open, fontConfig, defaultTitleSizeNum, defaultSubSizeNum]);

  // Compute effective fonts and colors to render accurate preview
  const effectiveTitleFont = titleFont !== "default" ? titleFont : defaultTitleFont;
  const effectiveTitleColor = titleColor !== "default" ? titleColor : defaultTitleColor;
  const effectiveSubFont = subtitleFont !== "default" ? subtitleFont : defaultSubFont;
  const effectiveSubColor = subtitleColor !== "default" ? subtitleColor : defaultSubColor;

  // Determine if canvas contrast should be light (when effective text is dark, e.g. T16, T14, T4)
  const isDarkContent = isColorDark(effectiveTitleColor) || isColorDark(effectiveSubColor);

  // Load Google Fonts for preview dynamically
  const fontUrl = useMemo(() => {
    return getGoogleFontHref([effectiveTitleFont, effectiveSubFont]);
  }, [effectiveTitleFont, effectiveSubFont]);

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
    const isFontChanged =
      (titleFont !== "default" && titleFont !== defaultTitleFont) ||
      (subtitleFont !== "default" && subtitleFont !== defaultSubFont);
    const isSizeChanged =
      titleSizeNum !== defaultTitleSizeNum ||
      subtitleSizeNum !== defaultSubSizeNum;
    const isWordsChanged = subtitleMaxWordsNum !== 4;
    const isColorChanged =
      (titleColor !== "default" && titleColor !== "" && titleColor.toLowerCase() !== defaultTitleColor.toLowerCase()) ||
      (subtitleColor !== "default" && subtitleColor !== "" && subtitleColor.toLowerCase() !== defaultSubColor.toLowerCase());
    return Boolean(isFontChanged || isSizeChanged || isWordsChanged || isColorChanged);
  }, [
    titleFont,
    subtitleFont,
    titleSizeNum,
    subtitleSizeNum,
    subtitleMaxWordsNum,
    titleColor,
    subtitleColor,
    defaultTitleFont,
    defaultSubFont,
    defaultTitleSizeNum,
    defaultSubSizeNum,
    defaultTitleColor,
    defaultSubColor,
  ]);

  const hasSavedConfig = Boolean(
    fontConfig &&
      ((fontConfig.titleFont && fontConfig.titleFont !== "default") ||
        (fontConfig.subtitleFont && fontConfig.subtitleFont !== "default") ||
        fontConfig.titleSize ||
        fontConfig.subtitleSize ||
        (fontConfig.titleColor && fontConfig.titleColor !== "default") ||
        (fontConfig.subtitleColor && fontConfig.subtitleColor !== "default") ||
        (typeof fontConfig.subtitleMaxWords === "number" && fontConfig.subtitleMaxWords !== 4))
  );

  const handleApply = () => {
    const isDefaultTitleFont = titleFont === "default" || titleFont === defaultTitleFont;
    const isDefaultTitleSize = titleSizeNum === defaultTitleSizeNum;
    const isDefaultTitleColor = !titleColor || titleColor === "default" || titleColor.toLowerCase() === defaultTitleColor.toLowerCase();
    const isDefaultSubFont = subtitleFont === "default" || subtitleFont === defaultSubFont;
    const isDefaultSubSize = subtitleSizeNum === defaultSubSizeNum;
    const isDefaultSubColor = !subtitleColor || subtitleColor === "default" || subtitleColor.toLowerCase() === defaultSubColor.toLowerCase();
    const isDefaultMaxWords = subtitleMaxWordsNum === 4;

    if (
      isDefaultTitleFont &&
      isDefaultTitleSize &&
      isDefaultTitleColor &&
      isDefaultSubFont &&
      isDefaultSubSize &&
      isDefaultSubColor &&
      isDefaultMaxWords
    ) {
      onSave(null);
    } else {
      const cleanConfig: TemplateFontConfig = {};
      if (titleFont && titleFont !== "default" && titleFont !== defaultTitleFont) {
        cleanConfig.titleFont = titleFont;
      }
      if (titleSizeNum !== defaultTitleSizeNum) {
        cleanConfig.titleSize = `${titleSizeNum}px`;
      }
      if (titleColor && titleColor !== "default" && titleColor.toLowerCase() !== defaultTitleColor.toLowerCase()) {
        cleanConfig.titleColor = titleColor;
      }
      if (subtitleFont && subtitleFont !== "default" && subtitleFont !== defaultSubFont) {
        cleanConfig.subtitleFont = subtitleFont;
      }
      if (subtitleSizeNum !== defaultSubSizeNum) {
        cleanConfig.subtitleSize = `${subtitleSizeNum}px`;
      }
      if (subtitleColor && subtitleColor !== "default" && subtitleColor.toLowerCase() !== defaultSubColor.toLowerCase()) {
        cleanConfig.subtitleColor = subtitleColor;
      }
      if (subtitleMaxWordsNum && subtitleMaxWordsNum !== 4) {
        cleanConfig.subtitleMaxWords = subtitleMaxWordsNum;
      }

      if (Object.keys(cleanConfig).length > 0) {
        onSave(cleanConfig);
      } else {
        onSave(null);
      }
    }
    setOpen(false);
  };

  const handleResetToDefault = () => {
    setTitleFont("default");
    setTitleSizeNum(defaultTitleSizeNum);
    setTitleColor("default");
    setSubtitleFont("default");
    setSubtitleSizeNum(defaultSubSizeNum);
    setSubtitleColor("default");
    setSubtitleMaxWordsNum(4);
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
          <div className="flex items-center gap-1.5 bg-muted/60 px-2 py-0.5 rounded-md border border-border text-[11px] text-muted-foreground">
            {fontConfig?.titleColor && (
              <span
                className="inline-block h-2.5 w-2.5 rounded-full border border-white/20 shadow-xs"
                style={{ backgroundColor: fontConfig.titleColor }}
                title={`Title color: ${fontConfig.titleColor}`}
              />
            )}
            <span className="font-mono text-foreground font-semibold">
              {fontConfig?.titleFont || defaultTitleFont} ({fontConfig?.titleSize || `${defaultTitleSizeNum}px`})
            </span>
            <span>&bull;</span>
            {fontConfig?.subtitleColor && (
              <span
                className="inline-block h-2.5 w-2.5 rounded-full border border-white/20 shadow-xs"
                style={{ backgroundColor: fontConfig.subtitleColor }}
                title={`Subtitle color: ${fontConfig.subtitleColor}`}
              />
            )}
            <span className="font-mono text-foreground font-semibold">
              {fontConfig?.subtitleFont || defaultSubFont} ({fontConfig?.subtitleSize || `${defaultSubSizeNum}px`})
            </span>
            {typeof fontConfig?.subtitleMaxWords === "number" && (
              <>
                <span>&bull;</span>
                <span className="font-mono text-primary font-semibold">
                  {fontConfig.subtitleMaxWords}w/line
                </span>
              </>
            )}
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
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Palette className="h-5 w-5 text-primary" />
              <DialogTitle className="text-lg font-bold">Customize Template Typography</DialogTitle>
            </div>
            <Badge variant="outline" className="text-xs font-mono font-normal">
              {templateDefault.name || templateValue}
            </Badge>
          </div>
          <DialogDescription className="text-xs">
            Edit fonts, sizes (min 5px), and subtitle word wrapping. Each template has accurate defaults pre-configured from SayWith.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 pt-2">
          {/* TEMPLATE DEFAULT INFO BANNER */}
          <div className="flex items-center gap-2 p-2.5 rounded-lg bg-primary/5 border border-primary/20 text-xs">
            <Info className="h-4 w-4 text-primary shrink-0" />
            <div className="text-muted-foreground text-[11px] leading-tight flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <strong className="text-foreground">{templateDefault.name}</strong> defaults:{" "}
              <span className="font-mono text-primary font-medium inline-flex items-center gap-1">
                <span
                  className="inline-block h-2 w-2 rounded-full border border-border shadow-2xs"
                  style={{ backgroundColor: defaultTitleColor }}
                />
                {defaultTitleFont} ({defaultTitleSizeNum}px)
              </span>{" "}
              for Title,{" "}
              <span className="font-mono text-primary font-medium inline-flex items-center gap-1">
                <span
                  className="inline-block h-2 w-2 rounded-full border border-border shadow-2xs"
                  style={{ backgroundColor: defaultSubColor }}
                />
                {defaultSubFont} ({defaultSubSizeNum}px)
              </span>{" "}
              for Subtitles,{" "}
              <span className="font-mono text-primary font-medium">4 words / line</span> wrap default.
            </div>
          </div>

          {/* LIVE PREVIEW BOX */}
          <div
            className={`relative rounded-xl border p-6 overflow-hidden shadow-inner text-center space-y-4 transition-colors duration-300 ${
              isDarkContent
                ? "bg-gradient-to-b from-stone-100 via-stone-50 to-amber-50/70 border-stone-300/80 text-stone-900"
                : "bg-gradient-to-b from-zinc-950 to-black border-primary/30 text-white"
            }`}
          >
            <div
              className={`flex items-center justify-between text-[11px] font-mono border-b pb-2 ${
                isDarkContent ? "border-stone-200 text-stone-500" : "border-border/40 text-muted-foreground"
              }`}
            >
              <span className={`flex items-center gap-1 font-semibold ${isDarkContent ? "text-stone-700" : "text-primary"}`}>
                <Eye className="h-3 w-3" /> Live Typography Preview
              </span>
              <span className="flex items-center gap-1.5">
                {isDarkContent && (
                  <Badge variant="outline" className="text-[10px] py-0 px-1.5 border-stone-300 text-stone-600 bg-white/70">
                    Light Canvas (Dark Text)
                  </Badge>
                )}
                {isCustomized ? (
                  <Badge
                    variant="secondary"
                    className={`text-[10px] py-0 px-1.5 ${
                      isDarkContent
                        ? "bg-amber-500/20 text-amber-800 border-amber-500/30 font-medium"
                        : "bg-amber-500/10 text-amber-400 border-amber-500/20"
                    }`}
                  >
                    Customized ({subtitleMaxWordsNum}w wrap)
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className={`text-[10px] py-0 px-1.5 ${
                      isDarkContent ? "text-stone-600 border-stone-300 bg-stone-100" : "text-muted-foreground"
                    }`}
                  >
                    Using Defaults
                  </Badge>
                )}
              </span>
            </div>

            {/* Simulated Title */}
            <div className="py-2">
              <p
                className={`text-[10px] uppercase tracking-wider font-mono mb-1 ${
                  isDarkContent ? "text-stone-500" : "text-muted-foreground"
                }`}
              >
                Content Name ({effectiveTitleFont} &bull; {titleSizeNum}px &bull;{" "}
                {titleColor !== "default" ? titleColor : `Default: ${defaultTitleColor}`})
              </p>
              <h2
                style={{
                  fontFamily: getFontFamilyCss(effectiveTitleFont),
                  fontSize: titleSizeNum < 12 ? "12px" : `${titleSizeNum}px`,
                  color: effectiveTitleColor,
                  lineHeight: 1.2,
                  fontWeight: templateDefault.titleWeight || "700",
                  ...(titleSizeNum < 12
                    ? {
                        transform: `scale(${titleSizeNum / 12})`,
                        transformOrigin: "center center",
                        display: "inline-block",
                      }
                    : {}),
                }}
                className={`transition-all font-bold tracking-tight break-words ${
                  isDarkContent ? "drop-shadow-xs" : "drop-shadow-md"
                }`}
              >
                {contentName || "Your Content Title"}
              </h2>
            </div>

            {/* Simulated Subtitle */}
            <div
              className={`py-2 border-t ${
                isDarkContent ? "border-stone-200" : "border-border/30"
              }`}
            >
              <p
                className={`text-[10px] uppercase tracking-wider font-mono mb-1 ${
                  isDarkContent ? "text-stone-500" : "text-muted-foreground"
                }`}
              >
                Subtitle ({effectiveSubFont} &bull; {subtitleSizeNum}px &bull; {subtitleMaxWordsNum} words/line &bull;{" "}
                {subtitleColor !== "default" ? subtitleColor : `Default: ${defaultSubColor}`})
              </p>
              <p
                style={{
                  fontFamily: getFontFamilyCss(effectiveSubFont),
                  fontSize: subtitleSizeNum < 12 ? "12px" : `${subtitleSizeNum}px`,
                  color: effectiveSubColor,
                  lineHeight: 1.35,
                  fontWeight: templateDefault.subtitleWeight || "400",
                  whiteSpace: "pre-wrap",
                  ...(subtitleSizeNum < 12
                    ? {
                        transform: `scale(${subtitleSizeNum / 12})`,
                        transformOrigin: "center center",
                        display: "inline-block",
                      }
                    : {}),
                }}
                className={`transition-all italic break-words max-w-lg mx-auto ${
                  isDarkContent ? "drop-shadow-xs" : "drop-shadow"
                }`}
              >
                &ldquo;{formatPreviewSubtitle(sampleSubtitle, subtitleMaxWordsNum)}&rdquo;
              </p>
            </div>

            <div
              className={`text-[10px] italic ${
                isDarkContent ? "text-stone-500" : "text-muted-foreground"
              }`}
            >
              * Live preview updates font colors, word wrapping ({subtitleMaxWordsNum} words/line), and styling in real time.
            </div>
          </div>

          {/* 1. CONTENT NAME (TITLE) CONTROLS */}
          <div className="p-4 rounded-lg border border-border bg-muted/20 space-y-4">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-semibold flex items-center gap-2">
                <Type className="h-4 w-4 text-primary" />
                Content Name Font & Size
              </Label>
              <span className="text-xs font-mono text-muted-foreground">
                Default: {defaultTitleFont} ({defaultTitleSizeNum}px)
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Font Family Select */}
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Font Family</Label>
                <Select value={titleFont} onValueChange={setTitleFont}>
                  <SelectTrigger className="w-full h-9 bg-card border-border text-xs">
                    <SelectValue placeholder="Select title font" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64 bg-card border-border">
                    <SelectItem value="default" className="text-xs font-semibold text-primary">
                      &bull; Template Default ({defaultTitleFont})
                    </SelectItem>
                    {Object.entries(fontCategories).map(([category, fonts]) => (
                      <SelectGroup key={category}>
                        <SelectLabel className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground pt-2">
                          {category}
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

              {/* Font Size Slider & Number - Minimum 5px */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <Label className="text-muted-foreground">Size (min 5px)</Label>
                  <span className="font-mono font-bold text-foreground text-xs">{titleSizeNum}px</span>
                </div>
                <div className="flex items-center gap-3">
                  <Slider
                    value={[titleSizeNum]}
                    min={5}
                    max={72}
                    step={1}
                    onValueChange={(val) => setTitleSizeNum(val[0])}
                    className="flex-grow"
                  />
                  <Input
                    type="number"
                    min={5}
                    max={100}
                    value={titleSizeNum}
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10);
                      if (!isNaN(v) && v >= 5 && v <= 120) setTitleSizeNum(v);
                    }}
                    className="w-16 h-8 text-xs font-mono text-center p-1"
                  />
                </div>
              </div>
            </div>

            {/* Quick Title Presets */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-muted-foreground mr-1">Presets:</span>
              <button
                type="button"
                onClick={() => setTitleSizeNum(defaultTitleSizeNum)}
                className={`text-[11px] px-2 py-0.5 rounded border transition-all ${
                  titleSizeNum === defaultTitleSizeNum
                    ? "border-primary bg-primary/20 text-primary font-bold"
                    : "border-border/60 hover:bg-muted text-muted-foreground"
                }`}
              >
                Default ({defaultTitleSizeNum}px)
              </button>
              {FONT_SIZE_PRESETS_TITLE.map((p) => {
                const val = parseInt(p.value, 10);
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setTitleSizeNum(val)}
                    className={`text-[11px] px-2 py-0.5 rounded border transition-all ${
                      titleSizeNum === val
                        ? "border-primary bg-primary/20 text-primary font-bold"
                        : "border-border/60 hover:bg-muted text-muted-foreground"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            {/* Title Color Section */}
            <div className="space-y-2 pt-3 border-t border-border/50">
              <div className="flex items-center justify-between text-xs">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <Palette className="h-3.5 w-3.5 text-primary" />
                  Title Text Color
                </Label>
                <div className="flex items-center gap-1.5 font-mono text-xs">
                  {titleColor !== "default" ? (
                    <>
                      <span
                        className="inline-block h-3.5 w-3.5 rounded-full border border-border shadow-xs"
                        style={{ backgroundColor: titleColor }}
                      />
                      <span className="font-bold text-foreground">{titleColor.toUpperCase()}</span>
                    </>
                  ) : (
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span
                        className="inline-block h-3 w-3 rounded-full border border-border shadow-2xs"
                        style={{ backgroundColor: defaultTitleColor }}
                      />
                      <span>Default ({defaultTitleColor.toUpperCase()})</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Color Swatches & Custom Picker */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTitleColor("default")}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-medium border transition-all flex items-center gap-1.5 ${
                    titleColor === "default"
                      ? "border-primary bg-primary/20 text-primary font-bold"
                      : "border-border/60 hover:bg-muted text-muted-foreground"
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-border/80"
                    style={{ backgroundColor: defaultTitleColor }}
                  />
                  Default
                </button>

                {COLOR_PRESETS.filter((p) => p.value !== "default").map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setTitleColor(p.value)}
                    title={p.label}
                    className={`h-6 w-6 rounded-full border transition-all ${
                      titleColor.toLowerCase() === p.value.toLowerCase()
                        ? "ring-2 ring-primary ring-offset-2 ring-offset-background scale-110 border-white"
                        : "border-border/60 hover:scale-105"
                    }`}
                    style={{ backgroundColor: p.bg }}
                  />
                ))}

                <div className="flex items-center gap-1.5 ml-auto">
                  <label className="relative cursor-pointer flex items-center justify-center h-7 w-7 rounded-md border border-border overflow-hidden hover:border-primary transition-all bg-card">
                    <input
                      type="color"
                      value={titleColor !== "default" ? titleColor : defaultTitleColor}
                      onChange={(e) => setTitleColor(e.target.value)}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                    />
                    <span
                      className="h-4 w-4 rounded-full border border-white/20 shadow-xs"
                      style={{ backgroundColor: effectiveTitleColor }}
                    />
                  </label>
                  <Input
                    type="text"
                    placeholder={defaultTitleColor.toUpperCase()}
                    value={titleColor !== "default" ? titleColor : ""}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setTitleColor(v ? v : "default");
                    }}
                    className="w-20 h-7 text-xs font-mono p-1 text-center"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 2. SUBTITLE CONTROLS */}
          <div className="p-4 rounded-lg border border-border bg-muted/20 space-y-4">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-semibold flex items-center gap-2">
                <Sliders className="h-4 w-4 text-primary" />
                Subtitle Font, Size & Line Wrapping
              </Label>
              <span className="text-xs font-mono text-muted-foreground">
                Default: {defaultSubFont} ({defaultSubSizeNum}px)
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Subtitle Font Family Select */}
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Font Family</Label>
                <Select value={subtitleFont} onValueChange={setSubtitleFont}>
                  <SelectTrigger className="w-full h-9 bg-card border-border text-xs">
                    <SelectValue placeholder="Select subtitle font" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64 bg-card border-border">
                    <SelectItem value="default" className="text-xs font-semibold text-primary">
                      &bull; Template Default ({defaultSubFont})
                    </SelectItem>
                    {Object.entries(fontCategories).map(([category, fonts]) => (
                      <SelectGroup key={category}>
                        <SelectLabel className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground pt-2">
                          {category}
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

              {/* Subtitle Size Slider & Number - Minimum 5px */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <Label className="text-muted-foreground">Size (min 5px)</Label>
                  <span className="font-mono font-bold text-foreground text-xs">{subtitleSizeNum}px</span>
                </div>
                <div className="flex items-center gap-3">
                  <Slider
                    value={[subtitleSizeNum]}
                    min={5}
                    max={60}
                    step={1}
                    onValueChange={(val) => setSubtitleSizeNum(val[0])}
                    className="flex-grow"
                  />
                  <Input
                    type="number"
                    min={5}
                    max={100}
                    value={subtitleSizeNum}
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10);
                      if (!isNaN(v) && v >= 5 && v <= 100) setSubtitleSizeNum(v);
                    }}
                    className="w-16 h-8 text-xs font-mono text-center p-1"
                  />
                </div>
              </div>
            </div>

            {/* Quick Subtitle Size Presets */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-muted-foreground mr-1">Size Presets:</span>
              <button
                type="button"
                onClick={() => setSubtitleSizeNum(defaultSubSizeNum)}
                className={`text-[11px] px-2 py-0.5 rounded border transition-all ${
                  subtitleSizeNum === defaultSubSizeNum
                    ? "border-primary bg-primary/20 text-primary font-bold"
                    : "border-border/60 hover:bg-muted text-muted-foreground"
                }`}
              >
                Default ({defaultSubSizeNum}px)
              </button>
              {FONT_SIZE_PRESETS_SUBTITLE.map((p) => {
                const val = parseInt(p.value, 10);
                return (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setSubtitleSizeNum(val)}
                    className={`text-[11px] px-2 py-0.5 rounded border transition-all ${
                      subtitleSizeNum === val
                        ? "border-primary bg-primary/20 text-primary font-bold"
                        : "border-border/60 hover:bg-muted text-muted-foreground"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            {/* Subtitle Max Words before Wrap */}
            <div className="space-y-2 pt-3 border-t border-border/50">
              <div className="flex items-center justify-between text-xs">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <WrapText className="h-3.5 w-3.5 text-primary" />
                  Max Words per Line before Wrap
                </Label>
                <span className="font-mono font-bold text-foreground text-xs">
                  {subtitleMaxWordsNum} {subtitleMaxWordsNum === 1 ? "word" : "words"} / line {subtitleMaxWordsNum === 4 ? "(Default)" : ""}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Controls the maximum number of words before subtitles wrap onto a new line during playback.
              </p>
              <div className="flex items-center gap-3">
                <Slider
                  value={[subtitleMaxWordsNum]}
                  min={1}
                  max={15}
                  step={1}
                  onValueChange={(val) => setSubtitleMaxWordsNum(val[0])}
                  className="flex-grow"
                />
                <Input
                  type="number"
                  min={1}
                  max={30}
                  value={subtitleMaxWordsNum}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (!isNaN(v) && v >= 1 && v <= 50) setSubtitleMaxWordsNum(v);
                  }}
                  className="w-16 h-8 text-xs font-mono text-center p-1"
                />
              </div>

              {/* Quick Word Presets */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-muted-foreground mr-1">Word Presets:</span>
                {[2, 3, 4, 6, 8, 10].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setSubtitleMaxWordsNum(num)}
                    className={`text-[11px] px-2 py-0.5 rounded border transition-all ${
                      subtitleMaxWordsNum === num
                        ? "border-primary bg-primary/20 text-primary font-bold"
                        : "border-border/60 hover:bg-muted text-muted-foreground"
                    }`}
                  >
                    {num} words {num === 4 ? "(Default)" : ""}
                  </button>
                ))}
              </div>
            </div>

            {/* Subtitle Color Section */}
            <div className="space-y-2 pt-3 border-t border-border/50">
              <div className="flex items-center justify-between text-xs">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <Palette className="h-3.5 w-3.5 text-primary" />
                  Subtitle Text Color
                </Label>
                <div className="flex items-center gap-1.5 font-mono text-xs">
                  {subtitleColor !== "default" ? (
                    <>
                      <span
                        className="inline-block h-3.5 w-3.5 rounded-full border border-border shadow-xs"
                        style={{ backgroundColor: subtitleColor }}
                      />
                      <span className="font-bold text-foreground">{subtitleColor.toUpperCase()}</span>
                    </>
                  ) : (
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <span
                        className="inline-block h-3 w-3 rounded-full border border-border shadow-2xs"
                        style={{ backgroundColor: defaultSubColor }}
                      />
                      <span>Default ({defaultSubColor.toUpperCase()})</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Color Swatches & Custom Picker */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubtitleColor("default")}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-medium border transition-all flex items-center gap-1.5 ${
                    subtitleColor === "default"
                      ? "border-primary bg-primary/20 text-primary font-bold"
                      : "border-border/60 hover:bg-muted text-muted-foreground"
                  }`}
                >
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-border/80"
                    style={{ backgroundColor: defaultSubColor }}
                  />
                  Default
                </button>

                {COLOR_PRESETS.filter((p) => p.value !== "default").map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setSubtitleColor(p.value)}
                    title={p.label}
                    className={`h-6 w-6 rounded-full border transition-all ${
                      subtitleColor.toLowerCase() === p.value.toLowerCase()
                        ? "ring-2 ring-primary ring-offset-2 ring-offset-background scale-110 border-white"
                        : "border-border/60 hover:scale-105"
                    }`}
                    style={{ backgroundColor: p.bg }}
                  />
                ))}

                <div className="flex items-center gap-1.5 ml-auto">
                  <label className="relative cursor-pointer flex items-center justify-center h-7 w-7 rounded-md border border-border overflow-hidden hover:border-primary transition-all bg-card">
                    <input
                      type="color"
                      value={subtitleColor !== "default" ? subtitleColor : defaultSubColor}
                      onChange={(e) => setSubtitleColor(e.target.value)}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                    />
                    <span
                      className="h-4 w-4 rounded-full border border-white/20 shadow-xs"
                      style={{ backgroundColor: effectiveSubColor }}
                    />
                  </label>
                  <Input
                    type="text"
                    placeholder={defaultSubColor.toUpperCase()}
                    value={subtitleColor !== "default" ? subtitleColor : ""}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      setSubtitleColor(v ? v : "default");
                    }}
                    className="w-20 h-7 text-xs font-mono p-1 text-center"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="pt-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleResetToDefault}
            className="text-xs text-muted-foreground hover:text-foreground gap-1.5 w-full sm:w-auto"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Reset to Template Defaults
          </Button>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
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
              className="text-xs gap-1.5 bg-primary text-primary-foreground font-semibold"
            >
              <Check className="h-3.5 w-3.5" />
              Apply Customization
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
