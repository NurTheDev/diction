export const VOICE_KINDS = ['suggestion', 'complaint', 'thanks'] as const;
export type VoiceKind = (typeof VOICE_KINDS)[number];
