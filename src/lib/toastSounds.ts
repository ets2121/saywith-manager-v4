"use client";

export type ToastSoundVariant = "default" | "destructive" | "success" | null | undefined;

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType,
  peakGain: number
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/**
 * Plays a distinct subtle Web Audio chime depending on notification variant.
 */
export function playToastSound(variant?: ToastSoundVariant) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (variant === "success") {
      // Bright ascending two-note chime (C6 -> E6)
      playTone(ctx, 1046.5, 0, 0.14, "sine", 0.07);
      playTone(ctx, 1318.5, 0.09, 0.22, "sine", 0.08);
    } else if (variant === "destructive") {
      // Clear descending alert tone (A3 -> F3)
      playTone(ctx, 220, 0, 0.14, "triangle", 0.08);
      playTone(ctx, 174.61, 0.11, 0.24, "triangle", 0.09);
    } else {
      // Soft single neutral notification ping (G5)
      playTone(ctx, 783.99, 0, 0.16, "sine", 0.055);
    }
  } catch {
    // Ignore audio context errors in restricted environments
  }
}
