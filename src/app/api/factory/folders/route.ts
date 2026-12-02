import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import {
  getSuggestedDefaultRootPath,
  resolveRootDir,
  resolveFolderInsideRoot,
  resolveFileInsideFolder,
  classifyFileKind,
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
        if (!entry.isFile() || entry.name.startsWith(".__tmp_")) continue;
        const full = path.join(targetFolder, entry.name);
        const stat = await fs.promises.stat(full);
        files.push({
          name: entry.name,
          fullPath: full,
          size: stat.size,
          kind: classifyFileKind(entry.name),
          mimeType: lookupMimeType(entry.name),
          ext: path.extname(entry.name).toLowerCase(),
          updatedAtMs: stat.mtimeMs,
          createdAtMs: stat.birthtimeMs || stat.mtimeMs,
        });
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
      try {
        const children = await fs.promises.readdir(folderPath, { withFileTypes: true });
        for (const child of children) {
          if (child.isFile() && !child.name.startsWith(".__tmp_")) {
            fileCount++;
            const cStat = await fs.promises.stat(path.join(folderPath, child.name));
            totalBytes += cStat.size;
            if (cStat.mtimeMs > latestFileMtime) latestFileMtime = cStat.mtimeMs;
          }
        }
      } catch {}

      folders.push({
        name: entry.name,
        fullPath: folderPath,
        fileCount,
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
    const { rootPath, folderName } = body;

    if (!rootPath) {
      return NextResponse.json({ error: "Default Root Path is required." }, { status: 400 });
    }

    const rootDir = resolveRootDir(rootPath);
    await fs.promises.mkdir(rootDir, { recursive: true });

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
