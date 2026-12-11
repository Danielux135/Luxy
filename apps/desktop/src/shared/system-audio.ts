/** Puertos locales que sólo main puede entregar a los dos documentos de la sesión. */
export const SYSTEM_AUDIO = {
  open: 'luxy:capture:open-system-audio',
  close: 'luxy:capture:close-system-audio',
  port: 'luxy:capture:system-audio-port',
  sourceArgument: '--luxy-system-audio-source',
  element: 'luxy-system-audio',
  ended: 'luxy-system-audio-ended',
} as const;

export interface SystemAudioBridge {
  openSystemAudio(sessionId: string): Promise<boolean>;
  stopSystemAudio(): void;
}
