/**
 * Client-side media trimming helper functions.
 * - Attempts server-side ffmpeg processing via /api/media/trim (fast, high quality MP4/MP3)
 * - Automatically falls back to Web Audio API for audio slicing when needed
 */

// Helper to encode AudioBuffer to standard WAV Blob
function audioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
  const bitDepth = 16;

  let result: Float32Array;
  if (numChannels === 2) {
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    result = new Float32Array(left.length + right.length);
    for (let i = 0; i < left.length; i++) {
      result[i * 2] = left[i];
      result[i * 2 + 1] = right[i];
    }
  } else {
    result = buffer.getChannelData(0);
  }

  const bytesPerSample = bitDepth / 8;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = result.length * bytesPerSample;
  const bufferLength = 44 + dataSize;
  const arrayBuffer = new ArrayBuffer(bufferLength);
  const view = new DataView(arrayBuffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // RIFF identifier
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");

  // fmt sub-chunk
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, format, true); // AudioFormat
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true); // ByteRate
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);

  // data sub-chunk
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  // Write PCM samples
  let offset = 44;
  for (let i = 0; i < result.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, result[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

// Client-side Web Audio API audio trimmer
export async function trimAudioClientSide(
  file: File,
  startTime: number,
  endTime: number
): Promise<File> {
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  const audioCtx = new AudioContextClass();

  try {
    const arrayBuffer = await file.arrayBuffer();
    const decodedBuffer = await audioCtx.decodeAudioData(arrayBuffer);

    const sampleRate = decodedBuffer.sampleRate;
    const channels = decodedBuffer.numberOfChannels;

    const startOffset = Math.max(0, Math.floor(startTime * sampleRate));
    const endOffset = Math.min(decodedBuffer.length, Math.floor(endTime * sampleRate));
    const frameCount = Math.max(1, endOffset - startOffset);

    const trimmedBuffer = audioCtx.createBuffer(channels, frameCount, sampleRate);

    for (let c = 0; c < channels; c++) {
      const srcChannel = decodedBuffer.getChannelData(c);
      const dstChannel = trimmedBuffer.getChannelData(c);
      dstChannel.set(srcChannel.subarray(startOffset, endOffset));
    }

    const wavBlob = audioBufferToWav(trimmedBuffer);
    const baseName = file.name.replace(/\.[^.]+$/, "");
    return new File([wavBlob], `${baseName}_trimmed.wav`, { type: "audio/wav" });
  } finally {
    audioCtx.close();
  }
}

// Primary trimming function: attempts API route with FFmpeg first, then client-side fallback
export async function trimMediaFile(
  file: File,
  startTime: number,
  endTime: number,
  onProgress?: (status: string) => void
): Promise<File> {
  const isVideo = file.type.startsWith("video/") || /\.(mp4|mov|avi|webm|mkv)$/i.test(file.name);
  const isAudio = file.type.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|aac)$/i.test(file.name);

  onProgress?.("Processing media trim with FFmpeg...");

  try {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("start", startTime.toString());
    formData.append("end", endTime.toString());

    const response = await fetch("/api/media/trim", {
      method: "POST",
      body: formData,
    });

    if (response.ok) {
      const blob = await response.blob();
      const ext = isVideo ? ".mp4" : ".mp3";
      const contentType = isVideo ? "video/mp4" : "audio/mpeg";
      const baseName = file.name.replace(/\.[^.]+$/, "");
      return new File([blob], `${baseName}_trimmed${ext}`, { type: contentType });
    }

    // If server responded with an error, inspect it
    const errJson = await response.json().catch(() => null);
    console.warn("Server FFmpeg trimming returned non-ok, checking fallback:", errJson);
  } catch (apiErr) {
    console.warn("Server-side FFmpeg endpoint unreachable, using client-side fallback:", apiErr);
  }

  // Fallback for audio: Pure client-side Web Audio API
  if (isAudio) {
    onProgress?.("Applying client-side audio slicing...");
    return await trimAudioClientSide(file, startTime, endTime);
  }

  throw new Error("Failed to trim video file. Please check server connection and media format.");
}
