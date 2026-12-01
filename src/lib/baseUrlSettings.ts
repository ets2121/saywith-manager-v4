"use client";

import { useState, useEffect, useCallback } from "react";

export const DEFAULT_GENERATED_BASE_URL = "https://saywith.vercel.app/fr/";
export const BASE_URL_STORAGE_KEY = "saywith_generated_base_url";
const BASE_URL_CHANGE_EVENT = "saywith-base-url-changed";

export const GENERATED_BASE_URL_PRESETS = [
  {
    label: "Production (Default)",
    value: "https://saywith.vercel.app/fr/",
  },
  {
    label: "Localhost (Next.js /fr/)",
    value: "http://localhost:3000/fr/",
  },
  {
    label: "Localhost Root",
    value: "http://localhost:3000/",
  },
];

/**
 * Normalizes a Base URL prefix so appending `{uid}` cleanly produces `{baseUrl}{uid}`.
 */
export function normalizeGeneratedBaseUrl(raw?: string | null): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return DEFAULT_GENERATED_BASE_URL;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return DEFAULT_GENERATED_BASE_URL;
    }
    let normalized = trimmed;
    if (!normalized.endsWith("/") && !normalized.endsWith("=") && !normalized.endsWith("?")) {
      normalized += "/";
    }
    return normalized;
  } catch {
    return DEFAULT_GENERATED_BASE_URL;
  }
}

export function validateBaseUrlInput(raw: string): { valid: boolean; normalized?: string; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: "Please enter a Base URL." };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { valid: false, error: "URL must start with http:// or https://" };
    }
    let normalized = trimmed;
    if (!normalized.endsWith("/") && !normalized.endsWith("=") && !normalized.endsWith("?")) {
      normalized += "/";
    }
    return { valid: true, normalized };
  } catch {
    return { valid: false, error: "Enter a valid URL (e.g. https://saywith.vercel.app/fr/)." };
  }
}

export function getGeneratedBaseUrl(): string {
  if (typeof window === "undefined") {
    return DEFAULT_GENERATED_BASE_URL;
  }
  try {
    const saved = localStorage.getItem(BASE_URL_STORAGE_KEY);
    return saved ? normalizeGeneratedBaseUrl(saved) : DEFAULT_GENERATED_BASE_URL;
  } catch {
    return DEFAULT_GENERATED_BASE_URL;
  }
}

export function setGeneratedBaseUrl(newUrl: string): string {
  const normalized = normalizeGeneratedBaseUrl(newUrl);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(BASE_URL_STORAGE_KEY, normalized);
      window.dispatchEvent(new CustomEvent(BASE_URL_CHANGE_EVENT, { detail: normalized }));
    } catch {}
  }
  return normalized;
}

export function resetGeneratedBaseUrl(): string {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(BASE_URL_STORAGE_KEY);
      window.dispatchEvent(
        new CustomEvent(BASE_URL_CHANGE_EVENT, { detail: DEFAULT_GENERATED_BASE_URL })
      );
    } catch {}
  }
  return DEFAULT_GENERATED_BASE_URL;
}

export function buildGeneratedUrl(uid: string, customBase?: string): string {
  const base = customBase ? normalizeGeneratedBaseUrl(customBase) : getGeneratedBaseUrl();
  const cleanId = uid.replace(/^\/+/, "");
  return `${base}${cleanId}`;
}

export function useGeneratedBaseUrl() {
  const [baseUrl, setBaseUrlState] = useState<string>(() => getGeneratedBaseUrl());

  useEffect(() => {
    setBaseUrlState(getGeneratedBaseUrl());

    const handleCustomChange = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      setBaseUrlState(detail || getGeneratedBaseUrl());
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === BASE_URL_STORAGE_KEY) {
        setBaseUrlState(getGeneratedBaseUrl());
      }
    };

    window.addEventListener(BASE_URL_CHANGE_EVENT, handleCustomChange);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(BASE_URL_CHANGE_EVENT, handleCustomChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const updateBaseUrl = useCallback((nextUrl: string) => {
    const saved = setGeneratedBaseUrl(nextUrl);
    setBaseUrlState(saved);
    return saved;
  }, []);

  const resetToDefault = useCallback(() => {
    const def = resetGeneratedBaseUrl();
    setBaseUrlState(def);
    return def;
  }, []);

  return {
    baseUrl,
    defaultBaseUrl: DEFAULT_GENERATED_BASE_URL,
    isDefault: baseUrl === DEFAULT_GENERATED_BASE_URL,
    updateBaseUrl,
    resetToDefault,
    buildUrl: useCallback((uid: string) => buildGeneratedUrl(uid, baseUrl), [baseUrl]),
  };
}
