/** #48 · Voice-note limits, checked on the server whatever the browser says. */
export const VOICE_MAX_SECONDS = 60;
export const VOICE_MAX_BYTES = 1536 * 1024;
export const VOICE_FORMATS = ['webm', 'ogg', 'opus', 'm4a', 'mp4', 'mp3', 'wav', 'weba'] as const;

/** The browser's recording type, before any byte is sent on. */
export function acceptableAudio(type: string, size: number): 'ok' | 'type' | 'size' | 'empty' {
  if (!size) return 'empty';
  if (size > VOICE_MAX_BYTES) return 'size';
  return /^audio\/(webm|ogg|mp4|mpeg|wav|x-m4a|aac)(;|$)/i.test(type) ? 'ok' : 'type';
}

/** What Cloudinary measured. Two seconds of grace for the recorder's own rounding. */
export function acceptableDuration(seconds: unknown): boolean {
  const n = Number(seconds);
  return Number.isFinite(n) && n > 0 && n <= VOICE_MAX_SECONDS + 2;
}
