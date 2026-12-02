import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import {
  getSuggestedDefaultRootPath,
  resolveRootDir,
  resolveFolderInsideRoot,
  resolveFileInsideFolder,
  classifyFileKind,
  buildCanonicalRoleFileName,
  lookupMimeType,
} from "@/lib/factoryServerUtils";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const action = searchParams.get("action");
    if (action === "suggest") {
      return NextResponse.json({
        suggestedRootPath: getSuggestedDefaultRootPath(),
      });
    }

    const rawRoot = searchParams.get("rootPath") || "";
    const folder = searchParams.get("folder");

    if (!rawRoot.trim()) {
      return NextResponse.json({
        exists: false,
        suggestedRootPath: getSuggestedDefaultRootPath(),
        folders: [],
        files: [],
      });
    }

    const rootDir = resolveRootDir(rawRoot);
    if (!fs.existsSync(rootDir)) {
      return NextResponse.json({
        exists: false,
        rootPath: rootDir,
        suggestedRootPath: getSuggestedDefaultRootPath(),
        folders: [],
        files: [],
      });
    }

    // If a specific folder is requested, list its file contents
    if (folder) {
      const targetFolder = resolveFolderInsideRoot(rootDir, folder);
      if (!fs.existsSync(targetFolder)) {
        return NextResponse.json({
          exists: false,
          folderPath: targetFolder,
          files: [],
        });
      }

      const dirents = await fs.promises.readdir(targetFolder, { withFileTypes: true });
      const files = [];

      for (const entry of dirents) {
        if (entry.isFile() && !entry.name.startsWith(".__tmp_")) {
          const full = path.join(targetFolder, entry.name);
          const stat = await fs.promises.stat(full);
          files.push({
            name: entry.name,
            displayName: entry.name,
            fullPath: full,
            size: stat.size,
            kind: classifyFileKind(entry.name),
            inQrFolder: false,
            mimeType: lookupMimeType(entry.name),
            ext: path.extname(entry.name).toLowerCase(),
            updatedAtMs: stat.mtimeMs,
            createdAtMs: stat.birthtimeMs || stat.mtimeMs,
          });
        } else if (entry.isDirectory() && entry.name.toLowerCase() === "qr") {
          const qrDir = path.join(targetFolder, entry.name);
          const qrEntries = await fs.promises.readdir(qrDir, { withFileTypes: true });
          for (const qEntry of qrEntries) {
            if (!qEntry.isFile() || qEntry.name.startsWith(".__tmp_")) continue;
            const full = path.join(qrDir, qEntry.name);
            const stat = await fs.promises.stat(full);
            const relName = `${entry.name}/${qEntry.name}`;
            files.push({
              name: relName,
              displayName: qEntry.name,
              subFolder: entry.name,
              fullPath: full,
              size: stat.size,
              kind: "qr",
              inQrFolder: true,
              mimeType: lookupMimeType(qEntry.name),
              ext: path.extname(qEntry.name).toLowerCase(),
              updatedAtMs: stat.mtimeMs,
              createdAtMs: stat.birthtimeMs || stat.mtimeMs,
            });
          }
        }
      }

      files.sort((a, b) => b.updatedAtMs - a.updatedAtMs);

      return NextResponse.json({
        exists: true,
        folderName: path.basename(targetFolder),
        folderPath: targetFolder,
        files,
      });
    }

    // Otherwise list all content folders sorted newest-to-oldest
    const dirents = await fs.promises.readdir(rootDir, { withFileTypes: true });
    const folders = [];

    for (const entry of dirents) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const folderPath = path.join(rootDir, entry.name);
      const stat = await fs.promises.stat(folderPath);

      let fileCount = 0;
      let totalBytes = 0;
      let latestFileMtime = stat.mtimeMs;
      let qrCount = 0;
      try {
        const children = await fs.promises.readdir(folderPath, { withFileTypes: true });
        for (const child of children) {
          if (child.isFile() && !child.name.startsWith(".__tmp_")) {
            fileCount++;
            if (classifyFileKind(child.name) === "qr") qrCount++;
            const cStat = await fs.promises.stat(path.join(folderPath, child.name));
            totalBytes += cStat.size;
            if (cStat.mtimeMs > latestFileMtime) latestFileMtime = cStat.mtimeMs;
          } else if (child.isDirectory() && child.name.toLowerCase() === "qr") {
            const qrChildren = await fs.promises.readdir(path.join(folderPath, child.name), {
              withFileTypes: true,
            });
            for (const qChild of qrChildren) {
              if (!qChild.isFile() || qChild.name.startsWith(".__tmp_")) continue;
              fileCount++;
              qrCount++;
              const qStat = await fs.promises.stat(path.join(folderPath, child.name, qChild.name));
              totalBytes += qStat.size;
              if (qStat.mtimeMs > latestFileMtime) latestFileMtime = qStat.mtimeMs;
            }
          }
        }
      } catch {}

      folders.push({
        name: entry.name,
        fullPath: folderPath,
        fileCount,
        qrCount,
        totalBytes,
        updatedAtMs: latestFileMtime,
        createdAtMs: stat.birthtimeMs || stat.mtimeMs,
      });
    }

    folders.sort((a, b) => b.updatedAtMs - a.updatedAtMs);

    return NextResponse.json({
      exists: true,
      rootPath: rootDir,
      folders,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to read folders." },
      { status: 400 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { rootPath, folderName, action } = body;

    if (!rootPath) {
      return NextResponse.json({ error: "Default Root Path is required." }, { status: 400 });
    }

    const rootDir = resolveRootDir(rootPath);
    await fs.promises.mkdir(rootDir, { recursive: true });

    if (action === "organize-qr" && folderName) {
      const targetFolder = resolveFolderInsideRoot(rootDir, folderName);
      if (!fs.existsSync(targetFolder)) {
        return NextResponse.json({ error: "Folder does not exist." }, { status: 404 });
      }
      const qrDir = path.join(targetFolder, "QR");
      await fs.promises.mkdir(qrDir, { recursive: true });

      const movedFiles: Array<{ from: string; to: string }> = [];
      const entries = await fs.promises.readdir(targetFolder, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile() || entry.name.startsWith(".__tmp_")) continue;
        if (classifyFileKind(entry.name) !== "qr") continue;

        const ext = path.extname(entry.name).toLowerCase();
        const baseWithoutExt = path.basename(entry.name, ext);
        const strippedVariant = baseWithoutExt
          .replace(new RegExp(`^${folderName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[_-]?`, "i"), "")
          .replace(/^qr[_-]?/i, "");
        const canonicalName = buildCanonicalRoleFileName(
          folderName,
          "qr",
          entry.name,
          strippedVariant || baseWithoutExt
        );

        let destPath = path.join(qrDir, canonicalName);
        if (fs.existsSync(destPath)) {
          const stem = path.basename(canonicalName, ext);
          destPath = path.join(qrDir, `${stem}_${Date.now()}${ext}`);
        }
        await fs.promises.rename(path.join(targetFolder, entry.name), destPath);
        movedFiles.push({
          from: entry.name,
          to: `QR/${path.basename(destPath)}`,
        });
      }

      return NextResponse.json({
        success: true,
        movedCount: movedFiles.length,
        movedFiles,
      });
    }

    if (!folderName) {
      return NextResponse.json({
        success: true,
        rootPath: rootDir,
      });
    }

    const targetFolder = resolveFolderInsideRoot(rootDir, folderName);
    await fs.promises.mkdir(targetFolder, { recursive: true });
    const stat = await fs.promises.stat(targetFolder);

    return NextResponse.json({
      success: true,
      folder: {
        name: path.basename(targetFolder),
        fullPath: targetFolder,
        fileCount: 0,
        totalBytes: 0,
        updatedAtMs: stat.mtimeMs,
        createdAtMs: stat.birthtimeMs || stat.mtimeMs,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to create folder." },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { rootPath, folder, fileName } = body;

    if (!rootPath || !folder || !fileName) {
      return NextResponse.json(
        { error: "rootPath, folder, and fileName are required." },
        { status: 400 }
      );
    }

    const targetFile = resolveFileInsideFolder(rootPath, folder, fileName);
    if (!fs.existsSync(targetFile)) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }

    await fs.promises.rm(targetFile, { force: true });
    return NextResponse.json({ success: true, deleted: fileName });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to delete file." },
      { status: 400 }
    );
  }
}
