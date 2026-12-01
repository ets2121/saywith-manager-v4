"use client";

import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Link2, RotateCcw, Check, AlertCircle, Globe } from "lucide-react";
import {
  DEFAULT_GENERATED_BASE_URL,
  GENERATED_BASE_URL_PRESETS,
  validateBaseUrlInput,
  useGeneratedBaseUrl,
} from "@/lib/baseUrlSettings";
import { useToast } from "@/hooks/use-toast";

interface GeneratedUrlSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function GeneratedUrlSettingsDialog({
  open,
  onOpenChange,
}: GeneratedUrlSettingsDialogProps) {
  const { baseUrl, updateBaseUrl, resetToDefault } = useGeneratedBaseUrl();
  const [draftUrl, setDraftUrl] = useState(baseUrl);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (open) {
      setDraftUrl(baseUrl);
      setErrorMsg(null);
    }
  }, [open, baseUrl]);

  const previewValidation = validateBaseUrlInput(draftUrl);
  const previewBase = previewValidation.valid && previewValidation.normalized
    ? previewValidation.normalized
    : draftUrl.trim() || DEFAULT_GENERATED_BASE_URL;

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const res = validateBaseUrlInput(draftUrl);
    if (!res.valid || !res.normalized) {
      setErrorMsg(res.error || "Invalid URL.");
      return;
    }

    const saved = updateBaseUrl(res.normalized);
    toast({
      title: "Generated Base URL Updated",
      description: `New generated links will use ${saved}{uid}`,
    });
    onOpenChange(false);
  };

  const handleReset = () => {
    const def = resetToDefault();
    setDraftUrl(def);
    setErrorMsg(null);
    toast({
      title: "Base URL Reset to Default",
      description: `Restored to ${def}{uid}`,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg bg-card border-border">
        <DialogHeader className="pb-2 border-b border-border">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Link2 className="h-5 w-5 text-primary" aria-hidden="true" />
              <DialogTitle className="text-lg font-bold">Generated Link Base URL</DialogTitle>
            </div>
            <Badge variant="outline" className="text-[11px] font-mono">
              {baseUrl === DEFAULT_GENERATED_BASE_URL ? "Default" : "Custom"}
            </Badge>
          </div>
          <DialogDescription className="text-xs">
            Configure the base URL prefix used when copying generated SayWith links and opening QR Art Studio.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2" noValidate>
          <div className="space-y-2">
            <Label htmlFor="generated-base-url-input" className="text-sm font-medium">
              Base URL Prefix
            </Label>
            <Input
              id="generated-base-url-input"
              name="generatedBaseUrl"
              type="url"
              required
              aria-invalid={Boolean(errorMsg)}
              aria-describedby="generated-base-url-help"
              placeholder={DEFAULT_GENERATED_BASE_URL}
              value={draftUrl}
              onChange={(e) => {
                setDraftUrl(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              className="font-mono text-sm min-h-[42px]"
            />
            <p id="generated-base-url-help" className="text-xs text-muted-foreground">
              The unique content ID (<code className="text-foreground">uid</code>) is appended directly to this prefix. Default: <code className="text-primary">{DEFAULT_GENERATED_BASE_URL}</code>
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              aria-live="polite"
              className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Quick Presets */}
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Quick Presets</p>
            <div className="flex flex-wrap gap-1.5">
              {GENERATED_BASE_URL_PRESETS.map((preset) => {
                const isSelected = draftUrl.trim() === preset.value;
                return (
                  <Button
                    key={preset.value}
                    type="button"
                    size="sm"
                    variant={isSelected ? "default" : "outline"}
                    onClick={() => {
                      setDraftUrl(preset.value);
                      setErrorMsg(null);
                    }}
                    className="h-7 text-xs px-2.5 gap-1.5"
                  >
                    <Globe className="h-3 w-3" aria-hidden="true" />
                    {preset.label}
                  </Button>
                );
              })}
            </div>
          </div>

          {/* Live URL Sample Preview */}
          <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-wider text-primary">
              Generated Link Preview
            </p>
            <p className="text-xs font-mono text-foreground break-all">
              {previewBase}
              <span className="text-primary font-bold">mx39fwkqp</span>
            </p>
          </div>

          <DialogFooter className="pt-3 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleReset}
              className="gap-1.5 text-xs text-muted-foreground hover:text-foreground w-full sm:w-auto"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Default
            </Button>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" className="gap-1.5 text-xs font-semibold">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Save Base URL
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
