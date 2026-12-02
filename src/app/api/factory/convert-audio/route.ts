import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import os from "os";
import { execFileAsync, resolveMediaBinary } from "@/lib/mediaServerUtils";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  let tempDir = "";
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const bitrate = (formData.get("bitrate") as string) || "192k";

    if (!file) {
      return NextResponse.json({ error: "No video file provided." }, { status: 400 });
    }

    const safeBitrate = bitrate === "128k" || bitrate === "96k" ? bitrate : "192k";
    const randomId = Math.random().toString(36).substring(2, 10);
    tempDir = path.join(os.tmpdir(), `saywith_v2a_${Date.now()}_${randomId}`);
    await fs.promises.mkdir(tempDir, { recursive: true });

    const originalName = file.name || "video.mp4";
    const ext = path.extname(originalName) || ".mp4";
    const inputPath = path.join(tempDir, `input${ext}`);
    const outputPath = path.join(tempDir, "audio.mp3");

    await fs.promises.writeFile(inputPath, Buffer.from(await file.arrayBuffer()));

    await execFileAsync(
      resolveMediaBinary("ffmpeg"),
      [
        "-y",
        "-i", inputPath,
        "-vn",
        "-c:a", "libmp3lame",
        "-b:a", safeBitrate,
        "-ac", "2",
        "-ar", "44100",
        outputPath,
      ],
      { timeout: 180000 }
    );

    if (!fs.existsSync(outputPath)) {
      throw new Error("FFmpeg failed to extract MP3 audio (video may have no audio track).");
    }

    const mp3Buffer = await fs.promises.readFile(outputPath);
    const baseName = path.basename(originalName, ext);

    return new NextResponse(mp3Buffer, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Disposition": `attachment; filename="${baseName}.mp3"`,
        "Content-Length": mp3Buffer.length.toString(),
      },
    });
  } catch (error: any) {
    console.error("Video to audio conversion failed:", error);
    return NextResponse.json(
      { error: error?.message || "Could not convert video to audio. Ensure video contains an audio stream." },
      { status: 500 }
    );
  } finally {
    if (tempDir && fs.existsSync(tempDir)) {
      await fs.promises.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
