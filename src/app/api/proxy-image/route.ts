import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { resolveMediaBinary } from '@/lib/mediaServerUtils';

export const runtime = 'nodejs';

const VIDEO_EXT_RE = /\.(mp4|mov|avi|webm|mkv|m4v|3gp|wmv|flv|mpeg|mpg|ts)(\?|#|$)/i;

function extractVideoFrame(ffmpegBin: string, inputSource: string, seekSec: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(
      ffmpegBin,
      [
        '-y',
        '-ss',
        seekSec,
        '-i',
        inputSource,
        '-frames:v',
        '1',
        '-q:v',
        '2',
        '-f',
        'image2',
        'pipe:1',
      ],
      { encoding: 'buffer', maxBuffer: 15 * 1024 * 1024, timeout: 15000 },
      (err, stdout) => {
        if (err) return reject(err);
        resolve(Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout));
      }
    );
  });
}

async function extractVideoThumbnailDataUri(inputSource: string): Promise<string> {
  const ffmpegBin = resolveMediaBinary('ffmpeg');
  let frameBuf: Buffer | null = null;
  try {
    frameBuf = await extractVideoFrame(ffmpegBin, inputSource, '0.5');
  } catch {}
  if (!frameBuf || frameBuf.length === 0) {
    frameBuf = await extractVideoFrame(ffmpegBin, inputSource, '0');
  }
  if (!frameBuf || frameBuf.length === 0) {
    throw new Error('Could not extract thumbnail frame from video.');
  }
  return `data:image/jpeg;base64,${frameBuf.toString('base64')}`;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mediaUrl = searchParams.get('url');

  if (!mediaUrl) {
    return NextResponse.json({ error: 'Media URL is required' }, { status: 400 });
  }

  try {
    // Handle local relative paths under public/
    if (mediaUrl.startsWith('/')) {
      const publicDir = path.resolve(process.cwd(), 'public');
      const localPath = path.resolve(publicDir, mediaUrl.replace(/^\/+/, ''));
      const rel = path.relative(publicDir, localPath);
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(localPath)) {
        return NextResponse.json({ error: 'Local media file not found.' }, { status: 404 });
      }
      if (VIDEO_EXT_RE.test(localPath)) {
        const dataUri = await extractVideoThumbnailDataUri(localPath);
        return NextResponse.json({ dataUri, fromVideo: true });
      }
      const buffer = await fs.promises.readFile(localPath);
      const ext = path.extname(localPath).toLowerCase().replace('.', '') || 'png';
      const mime = ext === 'svg' ? 'image/svg+xml' : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
      return NextResponse.json({ dataUri: `data:${mime};base64,${buffer.toString('base64')}` });
    }

    const response = await fetch(mediaUrl);

    if (!response.ok) {
      throw new Error(`Failed to fetch media: ${response.status} ${response.statusText}`);
    }

    const contentType = response.headers.get('content-type') || '';

    if (contentType.startsWith('video/') || VIDEO_EXT_RE.test(mediaUrl)) {
      const dataUri = await extractVideoThumbnailDataUri(mediaUrl);
      return NextResponse.json({ dataUri, fromVideo: true });
    }

    if (!contentType.startsWith('image/')) {
      return NextResponse.json({ error: 'The provided URL does not point to a valid image or video.' }, { status: 400 });
    }

    const buffer = await response.arrayBuffer();
    const base64 = Buffer.from(buffer).toString('base64');
    const dataUri = `data:${contentType};base64,${base64}`;

    return NextResponse.json({ dataUri });
  } catch (error: any) {
    console.error('Proxy image/video thumbnail error:', error);
    return NextResponse.json({ error: error.message || 'Failed to proxy media thumbnail' }, { status: 500 });
  }
}
