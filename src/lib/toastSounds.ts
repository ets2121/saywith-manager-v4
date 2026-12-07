"use client";

export type ToastSoundVariant = "default" | "destructive" | "success" | null | undefined;

const STORAGE_KEY = "saywith_notif_volume";
const DEFAULT_VOLUME = 80;

let sharedAudioCtx: AudioContext | null = null;

export function getNotificationVolume(): number {
  if (typeof window === "undefined") return DEFAULT_VOLUME;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return DEFAULT_VOLUME;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_VOLUME;
    return Math.min(100, Math.max(0, Math.round(parsed)));
  } catch {
    return DEFAULT_VOLUME;
  }
}

export function setNotificationVolume(volumePct: number): number {
  const clamped = Math.min(100, Math.max(0, Math.round(volumePct)));
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(STORAGE_KEY, String(clamped));
    } catch {}
  }
  return clamped;
}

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
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peakGain), now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/**
 * Plays a distinct Web Audio chime depending on notification variant and configured volume.
 */
export function playToastSound(variant?: ToastSoundVariant, overrideVolume?: number) {
  try {
    const vol = (typeof overrideVolume === "number" ? overrideVolume : getNotificationVolume()) / 100;
    if (vol <= 0) return;

    const ctx = getAudioContext();
    if (!ctx) return;

    if (variant === "success") {
      // Bright ascending two-note chime (C6 -> E6)
      playTone(ctx, 1046.5, 0, 0.16, "sine", 0.32 * vol);
      playTone(ctx, 1318.5, 0.09, 0.25, "sine", 0.38 * vol);
    } else if (variant === "destructive") {
      // Clear descending alert tone (A3 -> F3)
      playTone(ctx, 240, 0, 0.16, "triangle", 0.36 * vol);
      playTone(ctx, 174.61, 0.11, 0.28, "triangle", 0.42 * vol);
    } else {
      // Crisp neutral notification ping (G5)
      playTone(ctx, 783.99, 0, 0.18, "sine", 0.28 * vol);
    }
  } catch {
    // Ignore audio context errors in restricted environments
  }
}
