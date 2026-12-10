import { qualityOptionsSchema, type QualityOptions, type QualityPreset } from '@luxy/remote-protocol';
import { z } from 'zod';
import { CONTENT_HINT, DEGRADATION_PREFERENCE, encodingFor } from '../../shared/codec-preferences.js';

const codecSchema = z.enum(['auto', 'h264', 'vp8', 'vp9', 'av1']);
export type VideoCodec = z.infer<typeof codecSchema>;
export type VideoPreset = QualityPreset;
export type VideoSettings = QualityOptions & { codec?: VideoCodec | undefined };

export const videoPresets: readonly { id: VideoPreset; label: string }[] = [
  { id: 'auto', label: 'Por defecto' },
  { id: 'saver', label: 'Ahorro' },
  { id: 'balanced', label: 'Equilibrado' },
  { id: 'high', label: 'Alta calidad' },
  { id: 'custom', label: 'Personalizado' },
];

const settingsSchema = qualityOptionsSchema.extend({ codec: codecSchema.optional() });
export const videoPreferencesSchema = z.object({
  selected: settingsSchema,
  custom: settingsSchema.extend({ preset: z.literal('custom') }).optional(),
});
export interface VideoPreferences {
  selected: VideoSettings;
  custom?: VideoSettings | undefined;
}

export function resolveVideoSettings(settings: VideoSettings) {
  const custom = settings.preset === 'custom';
  const limits = encodingFor(custom ? { preset: 'auto' } : settings, 1080);
  return {
    preset: settings.preset,
    maxFps: (custom ? settings.maxFps : undefined) ?? limits.maxFramerate,
    maxBitrateKbps: (custom ? settings.maxBitrateKbps : undefined) ?? limits.maxBitrate / 1000,
    maxHeight: custom ? settings.maxHeight : undefined,
    contentHint: (custom ? settings.contentHint : undefined) ?? CONTENT_HINT,
    degradationPreference: (custom ? settings.degradationPreference : undefined) ?? DEGRADATION_PREFERENCE,
    adaptiveBitrate: custom ? (settings.adaptiveBitrate ?? true) : settings.preset === 'auto',
    codec: (custom ? settings.codec : undefined) ?? 'auto',
  };
}

export function videoQualityRequest(settings: VideoSettings): QualityOptions {
  if (settings.preset !== 'custom') return { preset: settings.preset };
  const { codec: _codec, ...options } = resolveVideoSettings(settings);
  return options;
}
