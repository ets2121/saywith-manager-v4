import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";

export const execFileAsync = promisify(execFile);

export type CompressionPreset = "high" | "balanced" | "compact";

export interface MediaInspectMetadata {
  kind: "video" | "audio";
  formatName: string;
  extension: string;
  videoCodec: string | null;
  pixFmt: string | null;
  audioCodec: string | null;
  width: number;
  height: number;
  duration: number;
  bitrate: number;
  videoBitrate: number;
  audioBitrate: number;
  size: number;
  isWebCompatible: boolean;
  compatibilityReason: string;
}

const VIDEO_EXT_RE = /\.(mp4|mov|avi|webm|mkv|m4v|3gp|wmv|flv|mpeg|mpg|ts)$/i;

export async function probeMediaFile(
  filePath: string,
  originalName: string,
  mimeType: string
): Promise<MediaInspectMetadata> {
  const { stdout } = await execFileAsync(
    "ffprobe",
    ["-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", filePath],
    { timeout: 30000 }
  );

  const info = JSON.parse(stdout || "{}");
  const streams: any[] = Array.isArray(info.streams) ? info.streams : [];
  const format = info.format || {};

  const videoStream = streams.find((s) => s.codec_type === "video");
  const audioStream = streams.find((s) => s.codec_type === "audio");

  const ext = path.extname(originalName).toLowerCase();
  const isVideo =
    Boolean(videoStream) &&
    (mimeType.startsWith("video/") ||
      VIDEO_EXT_RE.test(originalName) ||
      videoStream.codec_name !== "mjpeg");
  const kind: "video" | "audio" = isVideo ? "video" : "audio";

  const formatName = String(format.format_name || "").toLowerCase();
  const videoCodec = videoStream ? String(videoStream.codec_name || "").toLowerCase() : null;
  const pixFmt = videoStream ? String(videoStream.pix_fmt || "").toLowerCase() : null;
  const audioCodec = audioStream ? String(audioStream.codec_name || "").toLowerCase() : null;

  const width = videoStream ? Number(videoStream.width || 0) : 0;
  const height = videoStream ? Number(videoStream.height || 0) : 0;
  const duration = Number(format.duration || videoStream?.duration || audioStream?.duration || 0);
  const size = Number(format.size || fs.statSync(filePath).size || 0);
  const bitrate = Number(
    format.bit_rate || (duration > 0 ? Math.round((size * 8) / duration) : 0)
  );
  const videoBitrate =
    Number(videoStream?.bit_rate || 0) || (kind === "video" ? Math.max(0, bitrate - 128000) : 0);
  const audioBitrate = Number(audioStream?.bit_rate || 0) || (audioStream ? 128000 : 0);

  let isWebCompatible = false;
  let compatibilityReason = "";

  if (kind === "video") {
    const isMp4Container = formatName.includes("mp4") && ext === ".mp4";
    const isH264 = videoCodec === "h264";
    const isYuv420p = pixFmt === "yuv420p";
    const isAudioOk = !audioCodec || audioCodec === "aac" || audioCodec === "mp3";

    if (isMp4Container && isH264 && isYuv420p && isAudioOk) {
      isWebCompatible = true;
      compatibilityReason = `Universal Web MP4 (H.264${width && height ? ` • ${width}×${height}` : ""})`;
    } else {
      const reasons: string[] = [];
      if (!isMp4Container) reasons.push(ext || formatName || "container");
      if (!isH264) reasons.push(videoCodec || "video codec");
      if (!isYuv420p) reasons.push(pixFmt || "pixel format");
      if (!isAudioOk) reasons.push(audioCodec || "audio codec");
      compatibilityReason = `Auto-converted (${reasons.join(", ")}) → Universal Web MP4`;
    }
  } else {
    const isMp3 = ext === ".mp3" && audioCodec === "mp3";
    if (isMp3) {
      isWebCompatible = true;
      compatibilityReason = "Universal Web MP3";
    } else {
      isWebCompatible = false;
      compatibilityReason = `Auto-converted (${ext || audioCodec || "audio"}) → Universal Web MP3`;
    }
  }

  return {
    kind,
    formatName,
    extension: ext,
    videoCodec,
    pixFmt,
    audioCodec,
    width,
    height,
    duration,
    bitrate,
    videoBitrate,
    audioBitrate,
    size,
    isWebCompatible,
    compatibilityReason,
  };
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxLongEdge: number | null
): { w: number; h: number } | null {
  if (!width || !height) return null;
  let w = width;
  let h = height;

  if (maxLongEdge && Math.max(w, h) > maxLongEdge) {
    if (w >= h) {
      h = Math.round((h * maxLongEdge) / w);
      w = maxLongEdge;
    } else {
      w = Math.round((w * maxLongEdge) / h);
      h = maxLongEdge;
    }
  }

  // Ensure even dimensions required by libx264 yuv420p
  w = Math.max(2, Math.floor(w / 2) * 2);
  h = Math.max(2, Math.floor(h / 2) * 2);

  if (w === width && h === height) return null;
  return { w, h };
}
