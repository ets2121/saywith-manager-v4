import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import os from "os";
import {
  execFileAsync,
  probeMediaFile,
  computeScaledDimensions,
  resolveMediaBinary,
} from "@/lib/mediaServerUtils";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  let tempDir = "";
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No media file provided." }, { status: 400 });
    }

    const randomId = Math.random().toString(36).substring(2, 10);
    tempDir = path.join(os.tmpdir(), `saywith_prepare_${Date.now()}_${randomId}`);
    await fs.promises.mkdir(tempDir, { recursive: true });

    const originalName = file.name || "media";
    const ext = path.extname(originalName) || (file.type.startsWith("video/") ? ".mp4" : ".mp3");
    const inputPath = path.join(tempDir, `input${ext}`);

    const arrayBuffer = await file.arrayBuffer();
    await fs.promises.writeFile(inputPath, Buffer.from(arrayBuffer));

    const metadata = await probeMediaFile(inputPath, originalName, file.type);

    if (metadata.isWebCompatible) {
      return NextResponse.json({
        converted: false,
        metadata,
      });
    }

    // Auto-convert non-universal format into universal cross-browser MP4 or MP3
    const outExt = metadata.kind === "video" ? ".mp4" : ".mp3";
    const outputPath = path.join(tempDir, `prepared${outExt}`);

    if (metadata.kind === "video") {
      const scaled = computeScaledDimensions(metadata.width, metadata.height, 1920);
      const args: string[] = [
        "-y",
        "-i", inputPath,
        "-c:v", "libx264",
        "-profile:v", "high",
        "-level:v", "4.1",
        "-pix_fmt", "yuv420p",
        "-preset", "veryfast",
        "-crf", "21",
      ];
      if (scaled) {
        args.push("-vf", `scale=${scaled.w}:${scaled.h}`);
      }
      args.push(
        "-c:a", "aac",
        "-b:a", "160k",
        "-ac", "2",
        "-ar", "44100",
        "-movflags", "+faststart",
        outputPath
      );
      await execFileAsync(resolveMediaBinary("ffmpeg"), args, { timeout: 180000 });
    } else {
      await execFileAsync(
        resolveMediaBinary("ffmpeg"),
        [
          "-y",
          "-i", inputPath,
          "-vn",
          "-c:a", "libmp3lame",
          "-b:a", "192k",
          "-ac", "2",
          "-ar", "44100",
          outputPath,
        ],
        { timeout: 120000 }
      );
    }

    if (!fs.existsSync(outputPath)) {
      throw new Error("FFmpeg failed to produce web-compatible media.");
    }

    const preparedBuffer = await fs.promises.readFile(outputPath);
    const updatedMeta = await probeMediaFile(
      outputPath,
      `${path.basename(originalName, path.extname(originalName))}${outExt}`,
      metadata.kind === "video" ? "video/mp4" : "audio/mpeg"
    );

    updatedMeta.compatibilityReason = metadata.compatibilityReason;

    const contentType = metadata.kind === "video" ? "video/mp4" : "audio/mpeg";
    const baseName = path.basename(originalName, path.extname(originalName));
    const outputFileName = `${baseName}_web${outExt}`;

    return new NextResponse(preparedBuffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${outputFileName}"`,
        "Content-Length": preparedBuffer.length.toString(),
        "X-Media-Converted": "true",
        "X-Media-Metadata": Buffer.from(JSON.stringify(updatedMeta)).toString("base64"),
      },
    });
  } catch (error: any) {
    console.error("Error preparing media:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to inspect/prepare media." },
      { status: 500 }
    );
  } finally {
    if (tempDir && fs.existsSync(tempDir)) {
      try {
        await fs.promises.rm(tempDir, { recursive: true, force: true });
      } catch (cleanupErr) {
        console.warn("Failed to clean up prepare temp dir:", cleanupErr);
      }
    }
  }
}
