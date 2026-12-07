/**
 * Client-side media preparation, compression estimation, and trimming helpers.
 * - Uses server FFmpeg /api/media/prepare to auto-convert incompatible formats
 *   into universal web-ready MP4 (H.264 yuv420p + AAC + faststart) or MP3
 * - Uses /api/media/trim for frame-accurate trimming and optional high-quality compression
 * - Falls back to Web Audio API for client-side audio slicing when server FFmpeg is unreachable
 */

import type { CompressionPreset, MediaInspectMetadata } from "@/lib/mediaServerUtils";

export type { CompressionPreset, MediaInspectMetadata };

export interface PreparedMediaResult {
  file: File;
  converted: boolean;
  originalSize: number;
  metadata: MediaInspectMetadata | null;
}

export interface ProcessMediaOptions {
  trimEnabled: boolean;
  startTime: number;
  endTime: number;
  compress: boolean;
  preset: CompressionPreset;
}

const VIDEO_EXT_RE = /\.(mp4|mov|avi|webm|mkv|m4v|3gp|wmv|flv|mpeg|mpg|ts)$/i;
const AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|aac|flac|wma|opus|aiff)$/i;

export function isVideoFile(file: File | null | undefined): boolean {
  if (!file) return false;
  return file.type.startsWith("video/") || VIDEO_EXT_RE.test(file.name || "");
}

export function isVideoUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url, "http://localhost");
    const decodedPath = decodeURIComponent(parsed.pathname);
    if (VIDEO_EXT_RE.test(decodedPath)) return true;
  } catch {}
  return /\.(mp4|mov|avi|webm|mkv|m4v|3gp|wmv|flv|mpeg|mpg|ts)(\?|#|$)/i.test(url);
}

export function isAudioFile(file: File | null | undefined): boolean {
  if (!file) return false;
  return file.type.startsWith("audio/") || AUDIO_EXT_RE.test(file.name || "");
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

/**
 * Estimates final file size dynamically based on trim range and optional compression preset.
 */
export function estimateOutputSize(params: {
  fileSize: number;
  duration: number;
  trimmedDuration: number;
  compress: boolean;
  preset: CompressionPreset;
  isVideo: boolean;
  metadata?: MediaInspectMetadata | null;
}): {
  estimatedBytes: number;
  savingsPercent: number;
  isAlreadyOptimal: boolean;
} {
  const { fileSize, duration, trimmedDuration, compress, preset, isVideo, metadata } = params;
  if (!fileSize || fileSize <= 0) {
    return { estimatedBytes: 0, savingsPercent: 0, isAlreadyOptimal: false };
  }

  const effectiveDuration = trimmedDuration > 0 ? trimmedDuration : duration;
  const trimRatio =
    duration > 0 && trimmedDuration > 0
      ? Math.max(0.01, Math.min(1, trimmedDuration / duration))
      : 1;
  const linearTrimBytes = Math.round(fileSize * trimRatio);

  if (!compress) {
    const savingsPercent =
      fileSize > 0 ? Math.max(0, Math.round(((fileSize - linearTrimBytes) / fileSize) * 100)) : 0;
    return {
      estimatedBytes: linearTrimBytes,
      savingsPercent,
      isAlreadyOptimal: false,
    };
  }

  if (effectiveDuration <= 0) {
    const fallbackRatio = preset === "high" ? 0.8 : preset === "compact" ? 0.45 : 0.6;
    const est = Math.round(linearTrimBytes * fallbackRatio);
    return {
      estimatedBytes: est,
      savingsPercent: Math.max(0, Math.round(((fileSize - est) / fileSize) * 100)),
      isAlreadyOptimal: false,
    };
  }

  const sourceBps = metadata?.bitrate || Math.round((fileSize * 8) / (duration || effectiveDuration));

  let estimatedBytes = linearTrimBytes;

  if (isVideo) {
    const maxEdge = preset === "compact" ? 1280 : 1920;
    const w = metadata?.width || 1920;
    const h = metadata?.height || 1080;
    let targetW = w;
    let targetH = h;
    if (Math.max(w, h) > maxEdge) {
      const ratio = maxEdge / Math.max(w, h);
      targetW = Math.round(w * ratio);
      targetH = Math.round(h * ratio);
    }
    const pixels = Math.max(320 * 240, targetW * targetH);
    const resFactor = Math.max(0.25, Math.min(1.5, pixels / (1920 * 1080)));

    const refVideoBps =
      preset === "high" ? 2_400_000 : preset === "compact" ? 850_000 : 1_450_000;
    const targetAudioBps =
      preset === "high" ? 160_000 : preset === "compact" ? 96_000 : 128_000;

    const targetTotalBps = Math.round(refVideoBps * resFactor) + targetAudioBps;
    const cappedBps =
      sourceBps > 0
        ? Math.min(
            targetTotalBps,
            Math.round(sourceBps * (preset === "compact" ? 0.68 : preset === "balanced" ? 0.82 : 0.92))
          )
        : targetTotalBps;

    estimatedBytes = Math.round(((cappedBps / 8) * effectiveDuration) * 1.01);
  } else {
    const targetAudioBps =
      preset === "high" ? 192_000 : preset === "compact" ? 96_000 : 128_000;
    const cappedBps = sourceBps > 0 ? Math.min(targetAudioBps, sourceBps) : targetAudioBps;
    estimatedBytes = Math.round((cappedBps / 8) * effectiveDuration);
  }

  // Clamp if source was already ultra-small / compatible
  const isAlreadyOptimal = estimatedBytes >= linearTrimBytes * 0.96;
  const finalEstimated = Math.min(estimatedBytes, linearTrimBytes);
  const savingsPercent =
    fileSize > 0 ? Math.max(0, Math.round(((fileSize - finalEstimated) / fileSize) * 100)) : 0;

  return {
    estimatedBytes: finalEstimated,
    savingsPercent,
    isAlreadyOptimal,
  };
}

/**
 * Inspects media codecs via /api/media/prepare and automatically converts
 * non-universal formats (MOV/MKV/AVI/WEBM/HEVC/WAV/FLAC/M4A/OGG) into
 * cross-browser compatible MP4 (H.264 yuv420p + AAC + faststart) or MP3
 * before the user enters the trim view.
 */
export async function prepareMediaForWeb(
  file: File,
  onProgress?: (status: string) => void
): Promise<PreparedMediaResult> {
  onProgress?.("Checking cross-browser format compatibility...");

  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch("/api/media/prepare", {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const rawText = await response.text().catch(() => "");
    let parsedErr: string | null = null;
    try {
      parsedErr = JSON.parse(rawText)?.error || null;
    } catch {}
    throw new Error(
      parsedErr || `Server failed (${response.status}). Please restart the app server if running a dev build.`
    );
  }

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const data = await response.json();
    return {
      file,
      converted: false,
      originalSize: file.size,
      metadata: data.metadata || null,
    };
  }

  // Server returned an auto-formatted MP4 or MP3
  const blob = await response.blob();
  const isVideoOut = contentType.includes("video/");
  const outExt = isVideoOut ? ".mp4" : ".mp3";
  const baseName = file.name.replace(/\.[^.]+$/, "");
  const preparedFile = new File([blob], `${baseName}_web${outExt}`, {
    type: isVideoOut ? "video/mp4" : "audio/mpeg",
  });

  let metadata: MediaInspectMetadata | null = null;
  const metaHeader = response.headers.get("x-media-metadata");
  if (metaHeader) {
    try {
      metadata = JSON.parse(atob(metaHeader));
    } catch {
      metadata = null;
    }
  }

  return {
    file: preparedFile,
    converted: true,
    originalSize: file.size,
    metadata,
  };
}

// Helper to encode AudioBuffer to standard WAV Blob (offline/browser fallback)
function audioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;

  let result: Float32Array;
  if (numChannels === 2) {
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    result = new Float32Array(left.length + right.length);
    for (let i = 0; i < left.length; i++) {
      result[i * 2] = left[i];
      result[i * 2 + 1] = right[i];
    }
  } else {
    result = buffer.getChannelData(0);
  }

  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = result.length * bytesPerSample;
  const bufferLength = 44 + dataSize;
  const arrayBuffer = new ArrayBuffer(bufferLength);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < result.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, result[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

export async function trimAudioClientSide(
  file: File,
  startTime: number,
  endTime: number
): Promise<File> {
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  const audioCtx = new AudioContextClass();

  try {
    const arrayBuffer = await file.arrayBuffer();
    const decodedBuffer = await audioCtx.decodeAudioData(arrayBuffer);

    const sampleRate = decodedBuffer.sampleRate;
    const channels = decodedBuffer.numberOfChannels;

    const startOffset = Math.max(0, Math.floor(startTime * sampleRate));
    const endOffset = Math.min(decodedBuffer.length, Math.floor(endTime * sampleRate));
    const frameCount = Math.max(1, endOffset - startOffset);

    const trimmedBuffer = audioCtx.createBuffer(channels, frameCount, sampleRate);

    for (let c = 0; c < channels; c++) {
      const srcChannel = decodedBuffer.getChannelData(c);
      const dstChannel = trimmedBuffer.getChannelData(c);
      dstChannel.set(srcChannel.subarray(startOffset, endOffset));
    }

    const wavBlob = audioBufferToWav(trimmedBuffer);
    const baseName = file.name.replace(/\.[^.]+$/, "");
    return new File([wavBlob], `${baseName}_trimmed.wav`, { type: "audio/wav" });
  } finally {
    audioCtx.close();
  }
}

export async function processMediaFile(
  file: File,
  options: ProcessMediaOptions,
  onProgress?: (status: string) => void
): Promise<File> {
  const video = isVideoFile(file);
  const audio = isAudioFile(file);

  const actionLabel =
    options.trimEnabled && options.compress
      ? "Trimming & compressing media for web playback..."
      : options.compress
      ? "Compressing media for web playback & storage..."
      : "Trimming media with FFmpeg...";
  onProgress?.(actionLabel);

  try {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("trimEnabled", options.trimEnabled ? "true" : "false");
    formData.append("start", options.startTime.toString());
    formData.append("end", options.endTime.toString());
    formData.append("compress", options.compress ? "true" : "false");
    formData.append("preset", options.preset);

    const response = await fetch("/api/media/trim", {
      method: "POST",
      body: formData,
    });

    if (response.ok) {
      const blob = await response.blob();
      const ext = video ? ".mp4" : ".mp3";
      const contentType = video ? "video/mp4" : "audio/mpeg";
      const baseName = file.name.replace(/\.[^.]+$/, "");
      const suffix =
        options.trimEnabled && options.compress
          ? "_trimmed_opt"
          : options.trimEnabled
          ? "_trimmed"
          : "_compressed";
      return new File([blob], `${baseName}${suffix}${ext}`, { type: contentType });
    }

    const rawText = await response.text().catch(() => "");
    let errJson: any = null;
    try {
      errJson = JSON.parse(rawText);
    } catch {}
    console.warn("Server FFmpeg processing returned non-ok:", response.status, errJson || rawText);
    if (errJson?.error) {
      throw new Error(errJson.error);
    }
    throw new Error(
      `Media server error (HTTP ${response.status}). Please verify FFmpeg or restart the server.`
    );
  } catch (apiErr: any) {
    console.warn("Server-side FFmpeg endpoint error:", apiErr);
    if (audio && options.trimEnabled && !options.compress) {
      onProgress?.("Applying client-side audio slicing...");
      return await trimAudioClientSide(file, options.startTime, options.endTime);
    }
    throw apiErr;
  }
}

// Backwards-compatible alias
export async function trimMediaFile(
  file: File,
  startTime: number,
  endTime: number,
  onProgress?: (status: string) => void
): Promise<File> {
  return processMediaFile(
    file,
    { trimEnabled: true, startTime, endTime, compress: false, preset: "balanced" },
    onProgress
  );
}
