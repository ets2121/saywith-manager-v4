import { NextRequest, NextResponse } from "next/server";
import { S3Client, ListObjectsV2Command } from "@aws-sdk/client-s3";
import fs from "fs";
import path from "path";

export const runtime = "nodejs";

interface EntryUsageInput {
  id: string;
  name?: string;
  storageProvider?: string;
  mediaUrl?: string;
  audioUrl?: string;
  R2mediaPath?: string;
  R2audioPath?: string;
  srtContent?: string;
}

function getR2ClientIfConfigured(): { client: S3Client; bucket: string } | null {
  const { R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT, R2_BUCKET_NAME } = process.env;
  if (!R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_ENDPOINT || !R2_BUCKET_NAME) {
    return null;
  }
  return {
    bucket: R2_BUCKET_NAME,
    client: new S3Client({
      region: "auto",
      endpoint: R2_ENDPOINT,
      credentials: {
        accessKeyId: R2_ACCESS_KEY_ID,
        secretAccessKey: R2_SECRET_ACCESS_KEY,
      },
    }),
  };
}

async function listR2Sizes(): Promise<Map<string, number>> {
  const sizes = new Map<string, number>();
  const r2 = getR2ClientIfConfigured();
  if (!r2) return sizes;

  let token: string | undefined;
  do {
    const res = await r2.client.send(
      new ListObjectsV2Command({
        Bucket: r2.bucket,
        ContinuationToken: token,
      })
    );
    for (const obj of res.Contents || []) {
      if (obj.Key && typeof obj.Size === "number") {
        sizes.set(obj.Key, obj.Size);
      }
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);

  return sizes;
}

async function headRemoteSize(url?: string): Promise<number> {
  if (!url || !/^https?:\/\//i.test(url)) return 0;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(url, { method: "HEAD", signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return 0;
    return Number(res.headers.get("content-length") || 0) || 0;
  } catch {
    return 0;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const entries: EntryUsageInput[] = Array.isArray(body.entries) ? body.entries : [];

    // 1. Fetch R2 object sizes in bulk (fast)
    const r2Map = await listR2Sizes().catch(() => new Map<string, number>());

    // 2. Compute local public/uploads path helper
    const localBaseDir = path.join(process.cwd(), "public", "uploads");

    const byProvider: Record<
      string,
      { records: number; mediaBytes: number; audioBytes: number; srtBytes: number; totalBytes: number }
    > = {
      r2: { records: 0, mediaBytes: 0, audioBytes: 0, srtBytes: 0, totalBytes: 0 },
      firebase: { records: 0, mediaBytes: 0, audioBytes: 0, srtBytes: 0, totalBytes: 0 },
      github: { records: 0, mediaBytes: 0, audioBytes: 0, srtBytes: 0, totalBytes: 0 },
      local: { records: 0, mediaBytes: 0, audioBytes: 0, srtBytes: 0, totalBytes: 0 },
    };

    const records = await Promise.all(
      entries.map(async (entry) => {
        const provider = (entry.storageProvider || "firebase").toLowerCase();
        const srtBytes = Buffer.byteLength(entry.srtContent || "", "utf8");
        let mediaBytes = 0;
        let audioBytes = 0;

        if (provider === "r2") {
          if (entry.R2mediaPath && r2Map.has(entry.R2mediaPath)) {
            mediaBytes = r2Map.get(entry.R2mediaPath) || 0;
          } else {
            for (const [k, s] of r2Map.entries()) {
              if (k.startsWith(`${entry.id}/media`)) {
                mediaBytes = s;
                break;
              }
            }
          }

          if (entry.R2audioPath && r2Map.has(entry.R2audioPath)) {
            audioBytes = r2Map.get(entry.R2audioPath) || 0;
          } else if (entry.audioUrl && !entry.audioUrl.includes("default-audio.mp3")) {
            for (const [k, s] of r2Map.entries()) {
              if (k.startsWith(`${entry.id}/audio`)) {
                audioBytes = s;
                break;
              }
            }
          }
        } else if (provider === "local") {
          const folderDir = path.join(localBaseDir, path.basename(entry.id));
          if (fs.existsSync(folderDir)) {
            for (const f of fs.readdirSync(folderDir)) {
              const s = fs.statSync(path.join(folderDir, f)).size;
              if (f.startsWith("media")) mediaBytes += s;
              else if (f.startsWith("audio")) audioBytes += s;
            }
          }
        } else {
          // Firebase Storage or GitHub raw URLs -> fast HEAD check
          if (entry.mediaUrl) mediaBytes = await headRemoteSize(entry.mediaUrl);
          if (entry.audioUrl && !entry.audioUrl.includes("default-audio.mp3")) {
            audioBytes = await headRemoteSize(entry.audioUrl);
          }
        }

        const totalBytes = mediaBytes + audioBytes + srtBytes;
        const bucketStats =
          byProvider[provider] ||
          (byProvider[provider] = {
            records: 0,
            mediaBytes: 0,
            audioBytes: 0,
            srtBytes: 0,
            totalBytes: 0,
          });
        bucketStats.records += 1;
        bucketStats.mediaBytes += mediaBytes;
        bucketStats.audioBytes += audioBytes;
        bucketStats.srtBytes += srtBytes;
        bucketStats.totalBytes += totalBytes;

        return {
          id: entry.id,
          name: entry.name || "Untitled",
          provider,
          mediaBytes,
          audioBytes,
          srtBytes,
          totalBytes,
        };
      })
    );

    records.sort((a, b) => b.totalBytes - a.totalBytes);
    const totalBytes = records.reduce((acc, r) => acc + r.totalBytes, 0);

    // Also include total raw R2 bucket bytes for comparison (captures orphaned files too)
    let rawR2BucketBytes = 0;
    for (const s of r2Map.values()) rawR2BucketBytes += s;

    return NextResponse.json({
      totalBytes,
      rawR2BucketBytes,
      totalRecords: records.length,
      byProvider,
      records,
    });
  } catch (error: any) {
    console.error("Storage usage calculation error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to calculate storage usage." },
      { status: 500 }
    );
  }
}
