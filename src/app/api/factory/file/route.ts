import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import {
  resolveFolderInsideRoot,
  resolveFileInsideFolder,
  classifyFileKind,
  buildCanonicalRoleFileName,
  lookupMimeType,
  type FactoryAssetRole,
} from "@/lib/factoryServerUtils";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rootPath = searchParams.get("rootPath") || "";
    const folder = searchParams.get("folder") || "";
    const fileName = searchParams.get("fileName") || "";

    if (!rootPath || !folder || !fileName) {
      return NextResponse.json(
        { error: "rootPath, folder, and fileName are required." },
        { status: 400 }
      );
    }

    const filePath = resolveFileInsideFolder(rootPath, folder, fileName);
    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }

    const buffer = await fs.promises.readFile(filePath);
    const mimeType = lookupMimeType(fileName);

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Length": buffer.length.toString(),
        "Content-Disposition": `inline; filename="${path.basename(filePath)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to read local file." },
      { status: 400 }
    );
  }
}

export async function POST(req: NextRequest) {
  let tempPath = "";
  try {
    const formData = await req.formData();
    const rootPath = (formData.get("rootPath") as string) || "";
    const folder = (formData.get("folder") as string) || "";
    const contentName = (formData.get("contentName") as string) || folder;
    const rawRole = (formData.get("role") as string) || "";
    const variantName = (formData.get("variantName") as string) || "";
    const replaceExisting = formData.get("replaceExisting") !== "false";
    const file = formData.get("file") as File | null;

    if (!rootPath || !folder || !file) {
      return NextResponse.json(
        { error: "rootPath, folder, and file are required." },
        { status: 400 }
      );
    }

    const folderDir = resolveFolderInsideRoot(rootPath, folder);
    await fs.promises.mkdir(folderDir, { recursive: true });

    const detectedRole: FactoryAssetRole =
      rawRole === "video" ||
      rawRole === "audio" ||
      rawRole === "image" ||
      rawRole === "srt" ||
      rawRole === "qr"
        ? rawRole
        : classifyFileKind(file.name);

    const targetDir = detectedRole === "qr" ? path.join(folderDir, "QR") : folderDir;
    if (detectedRole === "qr") {
      await fs.promises.mkdir(targetDir, { recursive: true });
    }

    const targetFileName = buildCanonicalRoleFileName(
      contentName,
      detectedRole,
      file.name,
      variantName
    );
    const finalPath = path.join(targetDir, targetFileName);
    const relativeName = detectedRole === "qr" ? `QR/${targetFileName}` : targetFileName;

    // 1. Write atomically to temp file first so old assets stay safe if write fails
    tempPath = path.join(targetDir, `.__tmp_${Date.now()}_${targetFileName}`);
    const buffer = Buffer.from(await file.arrayBuffer());
    await fs.promises.writeFile(tempPath, buffer);

    const tmpStat = await fs.promises.stat(tempPath);
    if (tmpStat.size === 0 && buffer.length > 0) {
      throw new Error("Written file was empty.");
    }

    // 2. Rename temp -> final canonical filename
    await fs.promises.rename(tempPath, finalPath);
    tempPath = "";

    // 3. Remove any other old file of the same role inside the folder (keep multiple QR designs intact)
    const removedFiles: string[] = [];
    if (replaceExisting && detectedRole !== "other" && detectedRole !== "qr") {
      const existing = await fs.promises.readdir(targetDir, { withFileTypes: true });
      for (const entry of existing) {
        if (!entry.isFile()) continue;
        if (entry.name === targetFileName || entry.name.startsWith(".__tmp_")) continue;
        if (classifyFileKind(entry.name) === detectedRole) {
          await fs.promises.rm(path.join(targetDir, entry.name), { force: true });
          removedFiles.push(entry.name);
        }
      }
    }

    const finalStat = await fs.promises.stat(finalPath);
    return NextResponse.json({
      success: true,
      savedFile: {
        name: relativeName,
        displayName: targetFileName,
        subFolder: detectedRole === "qr" ? "QR" : undefined,
        fullPath: finalPath,
        size: finalStat.size,
        kind: detectedRole,
        mimeType: lookupMimeType(targetFileName),
        ext: path.extname(targetFileName).toLowerCase(),
        updatedAtMs: finalStat.mtimeMs,
      },
      removedFiles,
    });
  } catch (error: any) {
    if (tempPath && fs.existsSync(tempPath)) {
      await fs.promises.rm(tempPath, { force: true }).catch(() => {});
    }
    return NextResponse.json(
      { error: error?.message || "Failed to save file to factory folder." },
      { status: 500 }
    );
  }
}
