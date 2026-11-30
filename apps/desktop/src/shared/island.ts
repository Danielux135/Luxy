import { z } from 'zod';

export const ISLAND_SHORTCUTS = [
  { accelerator: 'Control+Alt+Space', label: 'Ctrl + Alt + Espacio' },
  { accelerator: 'Control+Shift+Space', label: 'Ctrl + Shift + Espacio' },
] as const;
export const ISLAND_DRAFT_LIMIT = 6000;
export const islandPublicActivitySchema = z.enum(['idle', 'work', 'reply']);
export type IslandActivity = z.infer<typeof islandPublicActivitySchema> | 'remote';
export type IslandMode = 'compact' | 'peek' | 'compose';

const session = z.number().int().nonnegative();
export const islandActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('compose') }).strict(),
  z.object({ type: z.literal('collapse') }).strict(),
  z.object({ type: z.literal('clear'), session }).strict(),
  z.object({ type: z.literal('openActivity') }).strict(),
  z.object({ type: z.literal('capture'), kind: z.enum(['selection', 'window']), session }).strict(),
  z.object({
    type: z.literal('handoff'), destination: z.enum(['conversation', 'job']), session,
    prompt: z.string().trim().min(1).max(ISLAND_DRAFT_LIMIT), attachment: z.enum(['text', 'image']),
    project: z.string().min(1).max(200), provider: z.string().min(1).max(200), model: z.string().max(300),
  }).strict(),
]);
export type IslandAction = z.infer<typeof islandActionSchema>;
export interface IslandState {
  mode: IslandMode;
  activity: IslandActivity;
  shortcutAvailable: boolean;
  shortcutLabel: string;
  sourceAvailable: boolean;
  context: null | { kind: 'selection' | 'window'; title: string; text: string; imageDataUrl?: string; notice?: string };
  busy: boolean;
  session: number;
  error: string | null;
  targets: { projects: string[]; providers: string[] };
  result: null | { text: string; jobId?: string };
}
export interface IslandBridge {
  getState(): Promise<IslandState>;
  action(action: IslandAction): Promise<IslandState>;
  onState(callback: (state: IslandState) => void): () => void;
}
export interface IslandSettings {
  enabled: boolean;
  shortcutAvailable: boolean;
  shortcutLabel: string;
  pausedBy: 'vault' | 'windows' | null;
}
export interface IslandStudioBridge {
  getIslandSettings(): Promise<IslandSettings>;
  onIslandSettingsChanged(callback: (settings: IslandSettings) => void): () => void;
  setIslandEnabled(enabled: boolean): Promise<IslandSettings>;
  openIsland(): Promise<IslandSettings>;
  setIslandActivity(activity: z.infer<typeof islandPublicActivitySchema>): Promise<void>;
  onIslandActivityOpen(callback: (activity: IslandActivity, jobId?: string) => void): () => void;
}

export function islandDraftText(prompt: string, context: IslandState['context'], attachment: 'text' | 'image' = 'text'): string {
  const question = prompt.trim();
  if (!context || attachment === 'image') return question;
  return [question, context.kind === 'selection' ? 'Texto seleccionado:' : 'Texto reconocido en la captura:', context.text].join('\n\n');
}
