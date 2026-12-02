"use client";

import { useState, useEffect, useCallback } from "react";

export const ROOT_PATH_STORAGE_KEY = "saywith_root_factory_path";
const ROOT_PATH_CHANGE_EVENT = "saywith-root-path-changed";

export function getStoredRootPath(): string {
  if (typeof window === "undefined") return "";
  try {
    return (localStorage.getItem(ROOT_PATH_STORAGE_KEY) || "").trim();
  } catch {
    return "";
  }
}

export function setStoredRootPath(nextPath: string): string {
  const clean = nextPath.trim().replace(/[\\/]+$/, (m, offset, str) => {
    // Keep trailing slash for Windows drive roots like "C:\"
    return offset <= 2 && /^[A-Za-z]:\\?$/.test(str) ? "\\" : "";
  });
  if (typeof window !== "undefined") {
    try {
      if (clean) {
        localStorage.setItem(ROOT_PATH_STORAGE_KEY, clean);
      } else {
        localStorage.removeItem(ROOT_PATH_STORAGE_KEY);
      }
      window.dispatchEvent(new CustomEvent(ROOT_PATH_CHANGE_EVENT, { detail: clean }));
    } catch {}
  }
  return clean;
}

export function joinLocalPath(rootPath: string, childName: string): string {
  if (!rootPath) return childName;
  if (!childName) return rootPath;
  const sep = rootPath.includes("\\") ? "\\" : "/";
  const trimmedRoot = rootPath.replace(/[\\/]+$/, "");
  const trimmedChild = childName.replace(/^[\\/]+/, "");
  return `${trimmedRoot}${sep}${trimmedChild}`;
}

export function sanitizeFolderOrFileBase(name: string): string {
  return name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\.+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function useRootPath() {
  const [rootPath, setRootPathState] = useState<string>(() => getStoredRootPath());

  useEffect(() => {
    setRootPathState(getStoredRootPath());

    const handleCustom = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      setRootPathState(typeof detail === "string" ? detail : getStoredRootPath());
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === ROOT_PATH_STORAGE_KEY) {
        setRootPathState(getStoredRootPath());
      }
    };

    window.addEventListener(ROOT_PATH_CHANGE_EVENT, handleCustom);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(ROOT_PATH_CHANGE_EVENT, handleCustom);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const updateRootPath = useCallback((nextPath: string) => {
    const saved = setStoredRootPath(nextPath);
    setRootPathState(saved);
    return saved;
  }, []);

  return {
    rootPath,
    updateRootPath,
  };
}
