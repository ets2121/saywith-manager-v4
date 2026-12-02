import path from "path";
import fs from "fs";
import os from "os";
import mime from "mime-types";

export type FactoryAssetRole = "video" | "audio" | "image" | "srt" | "qr" | "other";

const VIDEO_EXT = new Set([".mp4", ".mov", ".avi", ".webm", ".mkv", ".m4v", ".3gp", ".wmv", ".flv"]);
const AUDIO_EXT = new Set([".mp3", ".wav", ".ogg", ".m4a", ".aac", ".flac", ".wma", ".opus"]);
const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".svg", ".avif"]);
const SRT_EXT = new Set([".srt", ".txt", ".vtt"]);
const QR_EXT = new Set([".png", ".svg", ".webp", ".jpg", ".jpeg", ".zip"]);

export function getSuggestedDefaultRootPath(): string {
  return path.join(os.homedir(), "Desktop", "SayWith_Projects");
}

export function sanitizeNameForFs(name: string): string {
  const cleaned = (name || "")
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/^\.+/, "")
    .replace(/\.+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new Error("Invalid folder or content name.");
  }
  return cleaned;
}

export function resolveRootDir(rootPath: string): string {
  const trimmed = (rootPath || "").trim();
  if (!trimmed) {
    throw new Error("Default Root Path is not configured.");
  }
  const resolved = path.resolve(trimmed);
  if (fs.existsSync(resolved) && !fs.statSync(resolved).isDirectory()) {
    throw new Error("Configured Root Path is not a directory.");
  }
  return resolved;
}

export function resolveFolderInsideRoot(rootPath: string, folderName: string): string {
  const rootDir = resolveRootDir(rootPath);
  const safeFolder = sanitizeNameForFs(folderName);
  const resolved = path.resolve(rootDir, safeFolder);

  const rel = path.relative(rootDir, resolved);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("Access denied: invalid folder path.");
  }
  return resolved;
}

export function resolveFileInsideFolder(
  rootPath: string,
  folderName: string,
  fileName: string
): string {
  const folderDir = resolveFolderInsideRoot(rootPath, folderName);
  const cleanedRel = (fileName || "").replace(/\\/g, "/").replace(/^\/+/, "");
  if (!cleanedRel || cleanedRel === "." || cleanedRel === ".." || cleanedRel.includes("\0")) {
    throw new Error("Invalid filename.");
  }
  const parts = cleanedRel.split("/").filter(Boolean);
  if (parts.length === 0 || parts.length > 2 || parts.some((p) => p === "." || p === "..")) {
    throw new Error("Invalid filename.");
  }
  const resolved = path.resolve(folderDir, ...parts);
  const rel = path.relative(folderDir, resolved);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("Access denied: invalid file path.");
  }
  return resolved;
}

export function isLikelyQrFileName(fileName: string): boolean {
  const normalized = (fileName || "").replace(/\\/g, "/");
  const ext = path.extname(normalized).toLowerCase();
  if (!QR_EXT.has(ext)) return false;
  if (normalized.toLowerCase().startsWith("qr/")) return true;
  const base = path.basename(normalized, ext).toLowerCase();
  return (
    /(^|[_-])qr([_-]|$)/i.test(base) ||
    base.includes("saywithqr") ||
    base.endsWith("_qr") ||
    base.startsWith("qr_")
  );
}

export function classifyFileKind(fileName: string): FactoryAssetRole {
  if (isLikelyQrFileName(fileName)) return "qr";
  const ext = path.extname(fileName).toLowerCase();
  if (VIDEO_EXT.has(ext)) return "video";
  if (AUDIO_EXT.has(ext)) return "audio";
  if (IMAGE_EXT.has(ext)) return "image";
  if (SRT_EXT.has(ext)) return "srt";
  return "other";
}

export function buildCanonicalRoleFileName(
  contentName: string,
  role: FactoryAssetRole,
  originalFileName: string,
  variantName?: string
): string {
  const safeBase = sanitizeNameForFs(contentName);
  let ext = path.extname(originalFileName).toLowerCase();

  if (role === "video" && !ext) ext = ".mp4";
  if (role === "audio" && !ext) ext = ".mp3";
  if (role === "image" && !ext) ext = ".jpg";
  if (role === "qr" && !ext) ext = ".png";
  if (role === "srt") ext = ext === ".txt" ? ".srt" : ext || ".srt";

  switch (role) {
    case "video":
      return `${safeBase}_video${ext}`;
    case "audio":
      return `${safeBase}_audio${ext}`;
    case "image":
      return `${safeBase}_image${ext}`;
    case "qr": {
      const cleanVariant = (variantName || "")
        .trim()
        .replace(/[^a-z0-9_-]+/gi, "_")
        .replace(/^_+|_+$/g, "");
      if (cleanVariant) {
        return `${safeBase}_qr_${cleanVariant}${ext}`;
      }
      return `${safeBase}_qr${ext}`;
    }
    case "srt":
      return `${safeBase}${ext}`;
    default:
      return `${safeBase}_${path.basename(originalFileName)}`;
  }
}

export function lookupMimeType(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === ".srt") return "text/plain; charset=utf-8";
  return mime.lookup(fileName) || "application/octet-stream";
}
