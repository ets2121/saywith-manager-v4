import { NextRequest, NextResponse } from "next/server";
import dns from "dns/promises";
import net from "net";
import path from "path";

export const runtime = "nodejs";

const MAX_REMOTE_BYTES = 200 * 1024 * 1024; // 200 MB cap

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const norm = ip.toLowerCase();
    return norm === "::1" || norm.startsWith("fc") || norm.startsWith("fd") || norm.startsWith("fe80");
  }
  return false;
}

async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are supported.");
  }
  const host = parsed.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("Local/internal host URLs cannot be fetched remotely.");
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error("Private network IPs are blocked.");
  } else {
    const addrs = await dns.lookup(host, { all: true });
    if (addrs.some((a) => isPrivateIp(a.address))) {
      throw new Error("Resolved private network IP is blocked.");
    }
  }
  return parsed;
}

function inferExtFromContentType(ct: string, fallbackUrl: string): string {
  const lower = ct.toLowerCase();
  if (lower.includes("video/mp4")) return ".mp4";
  if (lower.includes("video/webm")) return ".webm";
  if (lower.includes("video/quicktime")) return ".mov";
  if (lower.includes("audio/mpeg") || lower.includes("audio/mp3")) return ".mp3";
  if (lower.includes("audio/mp4") || lower.includes("audio/m4a")) return ".m4a";
  if (lower.includes("audio/wav")) return ".wav";
  if (lower.includes("audio/ogg")) return ".ogg";
  if (lower.includes("image/jpeg")) return ".jpg";
  if (lower.includes("image/png")) return ".png";
  if (lower.includes("image/webp")) return ".webp";
  if (lower.includes("image/gif")) return ".gif";
  try {
    const p = new URL(fallbackUrl).pathname;
    const ext = path.extname(p).toLowerCase();
    if (ext && ext.length <= 6) return ext;
  } catch {}
  return ".mp4";
}

function extractOgMediaFromHtml(html: string): { mediaUrl?: string; kind?: string } {
  const decodeEntities = (s: string) =>
    s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x2F;/g, "/");

  const videoPatterns = [
    /<meta[^>]+property=["']og:video:secure_url["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:video:secure_url["']/i,
    /<meta[^>]+property=["']og:video["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:video["']/i,
  ];
  for (const re of videoPatterns) {
    const m = html.match(re);
    if (m?.[1] && /^https?:\/\//i.test(m[1])) {
      return { mediaUrl: decodeEntities(m[1]), kind: "video" };
    }
  }

  const imagePatterns = [
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
  ];
  for (const re of imagePatterns) {
    const m = html.match(re);
    if (m?.[1] && /^https?:\/\//i.test(m[1])) {
      return { mediaUrl: decodeEntities(m[1]), kind: "image" };
    }
  }

  return {};
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const rawUrl = String(body.url || "").trim();
    if (!rawUrl) {
      return NextResponse.json({ error: "URL is required." }, { status: 400 });
    }

    const targetUrl = await assertPublicHttpUrl(rawUrl);

    const fetchHeaders = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "*/*",
    };

    let res = await fetch(targetUrl.toString(), {
      headers: fetchHeaders,
      redirect: "follow",
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          error: `Remote server returned HTTP ${res.status}. Private or login-protected browser links cannot be downloaded without signing in or exporting the media file.`,
        },
        { status: 400 }
      );
    }

    let contentType = (res.headers.get("content-type") || "").toLowerCase();
    let finalUrl = res.url || targetUrl.toString();

    // If user dropped a webpage link (e.g. FB reel/post), try public og:video / og:image metadata
    if (contentType.includes("text/html")) {
      const html = await res.text();
      const extracted = extractOgMediaFromHtml(html.slice(0, 400_000));
      if (!extracted.mediaUrl) {
        return NextResponse.json(
          {
            error:
              "This link points to a webpage rather than a direct video/audio/image file (or requires login). Try dragging the playing video/image element itself or pasting the direct CDN media URL.",
          },
          { status: 400 }
        );
      }

      await assertPublicHttpUrl(extracted.mediaUrl);
      res = await fetch(extracted.mediaUrl, { headers: fetchHeaders, redirect: "follow" });
      if (!res.ok) {
        return NextResponse.json(
          { error: `Could not download extracted media (${res.status}).` },
          { status: 400 }
        );
      }
      contentType = (res.headers.get("content-type") || "").toLowerCase();
      finalUrl = res.url || extracted.mediaUrl;
    }

    if (
      !contentType.startsWith("video/") &&
      !contentType.startsWith("audio/") &&
      !contentType.startsWith("image/") &&
      !contentType.includes("application/octet-stream")
    ) {
      return NextResponse.json(
        { error: `Unsupported remote content type: ${contentType || "unknown"}` },
        { status: 400 }
      );
    }

    const contentLength = Number(res.headers.get("content-length") || 0);
    if (contentLength > MAX_REMOTE_BYTES) {
      return NextResponse.json(
        { error: "Remote media exceeds 200 MB safety limit." },
        { status: 400 }
      );
    }

    const arrBuf = await res.arrayBuffer();
    if (arrBuf.byteLength > MAX_REMOTE_BYTES) {
      return NextResponse.json(
        { error: "Remote media exceeds 200 MB safety limit." },
        { status: 400 }
      );
    }

    const ext = inferExtFromContentType(contentType, finalUrl);
    const urlBaseName = path.basename(new URL(finalUrl).pathname).replace(/[^a-zA-Z0-9._-]/g, "");
    const safeName =
      urlBaseName && urlBaseName.includes(".") ? urlBaseName : `browser_media_${Date.now()}${ext}`;

    return new NextResponse(Buffer.from(arrBuf), {
      status: 200,
      headers: {
        "Content-Type": contentType || "application/octet-stream",
        "Content-Length": arrBuf.byteLength.toString(),
        "X-Downloaded-Filename": safeName,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to fetch dragged media URL." },
      { status: 400 }
    );
  }
}
