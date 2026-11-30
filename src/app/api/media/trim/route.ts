import { NextRequest, NextResponse } from "next/server";
import { exec } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";
import os from "os";

const execAsync = promisify(exec);

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  let tempDir = "";
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const startStr = formData.get("start") as string | null;
    const endStr = formData.get("end") as string | null;

    if (!file) {
      return NextResponse.json({ error: "No media file provided." }, { status: 400 });
    }

    const startTime = parseFloat(startStr || "0");
    const endTime = parseFloat(endStr || "0");

    if (isNaN(startTime) || isNaN(endTime) || endTime <= startTime || startTime < 0) {
      return NextResponse.json(
        { error: "Invalid start or end time specified." },
        { status: 400 }
      );
    }

    const duration = endTime - startTime;

    // Create temp directory for processing
    const randomId = Math.random().toString(36).substring(2, 10);
    tempDir = path.join(os.tmpdir(), `saywith_trim_${Date.now()}_${randomId}`);
    await fs.promises.mkdir(tempDir, { recursive: true });

    const originalName = file.name || "media";
    const ext = path.extname(originalName) || (file.type.startsWith("video/") ? ".mp4" : ".mp3");
    const inputPath = path.join(tempDir, `input${ext}`);

    // Determine output extension and format
    const isVideo = file.type.startsWith("video/") || /\.(mp4|mov|avi|webm|mkv)$/i.test(originalName);
    const outputExt = isVideo ? ".mp4" : ".mp3";
    const outputPath = path.join(tempDir, `output${outputExt}`);

    // Write input file to disk
    const arrayBuffer = await file.arrayBuffer();
    await fs.promises.writeFile(inputPath, Buffer.from(arrayBuffer));

    // Construct ffmpeg command
    let ffmpegCmd = "";
    if (isVideo) {
      ffmpegCmd = `ffmpeg -y -ss ${startTime} -i "${inputPath}" -t ${duration} -c:v libx264 -preset veryfast -crf 22 -c:a aac -b:a 192k -movflags +faststart "${outputPath}"`;
    } else {
      ffmpegCmd = `ffmpeg -y -ss ${startTime} -i "${inputPath}" -t ${duration} -c:a libmp3lame -q:a 2 "${outputPath}"`;
    }

    // Execute ffmpeg
    await execAsync(ffmpegCmd, { timeout: 60000 });

    if (!fs.existsSync(outputPath)) {
      throw new Error("FFmpeg failed to produce trimmed output.");
    }

    const trimmedBuffer = await fs.promises.readFile(outputPath);
    const contentType = isVideo ? "video/mp4" : "audio/mpeg";
    const baseName = path.basename(originalName, path.extname(originalName));
    const outputFileName = `${baseName}_trimmed${outputExt}`;

    return new NextResponse(trimmedBuffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${outputFileName}"`,
        "Content-Length": trimmedBuffer.length.toString(),
      },
    });
  } catch (error: any) {
    console.error("Error trimming media:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to trim media." },
      { status: 500 }
    );
  } finally {
    // Clean up temporary files
    if (tempDir && fs.existsSync(tempDir)) {
      try {
        await fs.promises.rm(tempDir, { recursive: true, force: true });
      } catch (cleanupErr) {
        console.warn("Failed to clean up temp dir:", cleanupErr);
      }
    }
  }
}
