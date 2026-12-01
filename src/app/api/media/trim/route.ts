import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import os from "os";
import {
  execFileAsync,
  probeMediaFile,
  computeScaledDimensions,
  resolveMediaBinary,
  type CompressionPreset,
} from "@/lib/mediaServerUtils";

export const runtime = "nodejs";

const VIDEO_EXT_RE = /\.(mp4|mov|avi|webm|mkv|m4v|3gp|wmv|flv|mpeg|mpg|ts)$/i;

function getVideoPresetSettings(preset: CompressionPreset) {
  switch (preset) {
    case "high":
      return { crf: "20", audioBitrate: "160k", maxEdge: 1920, presetSpeed: "fast" };
    case "compact":
      return { crf: "26", audioBitrate: "96k", maxEdge: 1280, presetSpeed: "fast" };
    case "balanced":
    default:
      return { crf: "23", audioBitrate: "128k", maxEdge: 1920, presetSpeed: "fast" };
  }
}

function getAudioPresetBitrate(preset: CompressionPreset) {
  switch (preset) {
    case "high":
      return "192k";
    case "compact":
      return "96k";
    case "balanced":
    default:
      return "128k";
  }
}

export async function POST(req: NextRequest) {
  let tempDir = "";
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const startStr = formData.get("start") as string | null;
    const endStr = formData.get("end") as string | null;
    const trimEnabled = formData.get("trimEnabled") !== "false";
    const compress = formData.get("compress") === "true";
    const rawPreset = (formData.get("preset") as string | null) || "balanced";
    const preset: CompressionPreset =
      rawPreset === "high" || rawPreset === "compact" ? rawPreset : "balanced";

    if (!file) {
      return NextResponse.json({ error: "No media file provided." }, { status: 400 });
    }

    const startTime = parseFloat(startStr || "0");
    const endTime = parseFloat(endStr || "0");

    if (trimEnabled && (isNaN(startTime) || isNaN(endTime) || endTime <= startTime || startTime < 0)) {
      return NextResponse.json(
        { error: "Invalid start or end time specified." },
        { status: 400 }
      );
    }

    const randomId = Math.random().toString(36).substring(2, 10);
    tempDir = path.join(os.tmpdir(), `saywith_trim_${Date.now()}_${randomId}`);
    await fs.promises.mkdir(tempDir, { recursive: true });

    const originalName = file.name || "media";
    const ext = path.extname(originalName) || (file.type.startsWith("video/") ? ".mp4" : ".mp3");
    const inputPath = path.join(tempDir, `input${ext}`);

    const inputBuffer = Buffer.from(await file.arrayBuffer());
    await fs.promises.writeFile(inputPath, inputBuffer);

    const metadata = await probeMediaFile(inputPath, originalName, file.type).catch(() => null);
    const isVideo = metadata
      ? metadata.kind === "video"
      : file.type.startsWith("video/") || VIDEO_EXT_RE.test(originalName);

    const outputExt = isVideo ? ".mp4" : ".mp3";
    const outputPath = path.join(tempDir, `output${outputExt}`);

    const args: string[] = ["-y"];
    if (trimEnabled) {
      const duration = endTime - startTime;
      args.push("-ss", startTime.toString(), "-i", inputPath, "-t", duration.toString());
    } else {
      args.push("-i", inputPath);
    }

    if (isVideo) {
      if (compress) {
        const cfg = getVideoPresetSettings(preset);
        args.push(
          "-c:v", "libx264",
          "-profile:v", "high",
          "-level:v", "4.1",
          "-pix_fmt", "yuv420p",
          "-preset", cfg.presetSpeed,
          "-crf", cfg.crf
        );
        if (metadata?.width && metadata?.height) {
          const scaled = computeScaledDimensions(metadata.width, metadata.height, cfg.maxEdge);
          if (scaled) {
            args.push("-vf", `scale=${scaled.w}:${scaled.h}`);
          }
        }
        args.push("-c:a", "aac", "-b:a", cfg.audioBitrate, "-ac", "2", "-ar", "44100", "-movflags", "+faststart", outputPath);
      } else {
        args.push(
          "-c:v", "libx264",
          "-profile:v", "high",
          "-level:v", "4.1",
          "-pix_fmt", "yuv420p",
          "-preset", "veryfast",
          "-crf", "20"
        );
        if (metadata?.width && metadata?.height) {
          const scaled = computeScaledDimensions(metadata.width, metadata.height, null);
          if (scaled) {
            args.push("-vf", `scale=${scaled.w}:${scaled.h}`);
          }
        }
        args.push("-c:a", "aac", "-b:a", "192k", "-ac", "2", "-ar", "44100", "-movflags", "+faststart", outputPath);
      }
    } else {
      if (compress) {
        args.push(
          "-vn",
          "-c:a", "libmp3lame",
          "-b:a", getAudioPresetBitrate(preset),
          "-ac", "2",
          "-ar", "44100",
          outputPath
        );
      } else {
        args.push("-vn", "-c:a", "libmp3lame", "-q:a", "2", "-ar", "44100", outputPath);
      }
    }

    await execFileAsync(resolveMediaBinary("ffmpeg"), args, { timeout: 180000 });

    if (!fs.existsSync(outputPath)) {
      throw new Error("FFmpeg failed to produce processed output.");
    }

    let finalBuffer = await fs.promises.readFile(outputPath);
    let skippedCompressionIncrease = false;

    // Guard: if full-length compatible media compressed to >= input size, preserve smaller input
    if (!trimEnabled && compress && metadata?.isWebCompatible && finalBuffer.length >= inputBuffer.length) {
      finalBuffer = inputBuffer;
      skippedCompressionIncrease = true;
    }

    const contentType = isVideo ? "video/mp4" : "audio/mpeg";
    const baseName = path.basename(originalName, path.extname(originalName));
    const suffix = trimEnabled && compress ? "_trimmed_compressed" : trimEnabled ? "_trimmed" : "_compressed";
    const outputFileName = `${baseName}${suffix}${outputExt}`;

    return new NextResponse(finalBuffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${outputFileName}"`,
        "Content-Length": finalBuffer.length.toString(),
        "X-Compression-Skipped": skippedCompressionIncrease ? "true" : "false",
      },
    });
  } catch (error: any) {
    console.error("Error processing media:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to process media." },
      { status: 500 }
    );
  } finally {
    if (tempDir && fs.existsSync(tempDir)) {
      try {
        await fs.promises.rm(tempDir, { recursive: true, force: true });
      } catch (cleanupErr) {
        console.warn("Failed to clean up temp dir:", cleanupErr);
      }
    }
  }
}
