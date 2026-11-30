import { useState, useEffect } from "react";
import { ref, onValue } from "firebase/database";
import { db } from "./firebase";
import templateDefaultsJson from "@/data/templateDefaults.json";

export interface TemplateDefaultProperties {
  id: string;
  name: string;
  titleFont: string;
  titleSize: string;
  titleWeight: string;
  titleColor?: string;
  subtitleFont: string;
  subtitleSize: string;
  subtitleWeight: string;
  subtitleColor?: string;
  description?: string;
  updatedAt?: number;
}

export type TemplateDefaultsMap = Record<string, TemplateDefaultProperties>;

const STATIC_DEFAULTS: TemplateDefaultsMap = templateDefaultsJson as TemplateDefaultsMap;

// Global memory cache updated by real-time listener
let liveDefaultsCache: TemplateDefaultsMap = { ...STATIC_DEFAULTS };

/**
 * Returns the exact default font family, font size, and weights for a template.
 * Falls back to bundled static defaults if offline or loading.
 */
export function getTemplateDefault(templateId?: string | null): TemplateDefaultProperties {
  if (!templateId) {
    return {
      id: "default",
      name: "Default Template",
      titleFont: "Poppins",
      titleSize: "24px",
      titleWeight: "700",
      titleColor: "#ffffff",
      subtitleFont: "Inter",
      subtitleSize: "18px",
      subtitleWeight: "400",
      subtitleColor: "#e4e4e7",
    };
  }

  const normalizedKey = templateId.toLowerCase().trim();
  const found = liveDefaultsCache[normalizedKey] || STATIC_DEFAULTS[normalizedKey];

  if (found) {
    return found;
  }

  return {
    id: normalizedKey,
    name: `Template ${normalizedKey.replace("template", "")}`,
    titleFont: "Poppins",
    titleSize: "24px",
    titleWeight: "700",
    titleColor: "#ffffff",
    subtitleFont: "Inter",
    subtitleSize: "18px",
    subtitleWeight: "400",
    subtitleColor: "#e4e4e7",
  };
}

/**
 * React hook that subscribes to live `template_defaults` from Firebase RTDB.
 */
export function useTemplateDefaults(): {
  defaults: TemplateDefaultsMap;
  loading: boolean;
  getDefault: (templateId?: string | null) => TemplateDefaultProperties;
} {
  const [defaults, setDefaults] = useState<TemplateDefaultsMap>(liveDefaultsCache);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const defaultsRef = ref(db, "template_defaults");
      const unsubscribe = onValue(
        defaultsRef,
        (snapshot) => {
          if (snapshot.exists()) {
            const data = snapshot.val() as TemplateDefaultsMap;
            liveDefaultsCache = { ...STATIC_DEFAULTS, ...data };
            setDefaults(liveDefaultsCache);
          }
          setLoading(false);
        },
        (error) => {
          console.warn("Could not fetch remote template_defaults, using static fallback:", error);
          setLoading(false);
        }
      );

      return () => unsubscribe();
    } catch (e) {
      console.warn("Error setting up template_defaults listener:", e);
      setLoading(false);
    }
  }, []);

  return {
    defaults,
    loading,
    getDefault: (templateId?: string | null) => getTemplateDefault(templateId),
  };
}

