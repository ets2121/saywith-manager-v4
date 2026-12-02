import path from "path";
import fs from "fs";
import os from "os";
import mime from "mime-types";

export type FactoryAssetRole = "video" | "audio" | "image" | "srt" | "other";

const VIDEO_EXT = new Set([".mp4", ".mov", ".avi", ".webm", ".mkv", ".m4v", ".3gp", ".wmv", ".flv"]);
const AUDIO_EXT = new Set([".mp3", ".wav", ".ogg", ".m4a", ".aac", ".flac", ".wma", ".opus"]);
const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".svg", ".avif"]);
const SRT_EXT = new Set([".srt", ".txt", ".vtt"]);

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
  const base = path.basename(fileName);
  if (!base || base !== fileName || base === "." || base === "..") {
    throw new Error("Invalid filename.");
  }
  const resolved = path.resolve(folderDir, base);
  const rel = path.relative(folderDir, resolved);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error("Access denied: invalid file path.");
  }
  return resolved;
}

export function classifyFileKind(fileName: string): FactoryAssetRole {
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
  originalFileName: string
): string {
  const safeBase = sanitizeNameForFs(contentName);
  let ext = path.extname(originalFileName).toLowerCase();

  if (role === "video" && !ext) ext = ".mp4";
  if (role === "audio" && !ext) ext = ".mp3";
  if (role === "image" && !ext) ext = ".jpg";
  if (role === "srt") ext = ext === ".txt" ? ".srt" : ext || ".srt";

  switch (role) {
    case "video":
      return `${safeBase}_video${ext}`;
    case "audio":
      return `${safeBase}_audio${ext}`;
    case "image":
      return `${safeBase}_image${ext}`;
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
