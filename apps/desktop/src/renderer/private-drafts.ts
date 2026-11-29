import type { VaultComposer } from './useVault.js';

export const MAX_PRIVATE_DRAFTS = 24;
type Draft = Omit<VaultComposer, 'visionProvider' | 'visionModel' | 'visionEffort'>;

/** sólo viven aquí los borradores de hilos que no están abiertos */
export class PrivateDrafts {
  private readonly saved = new Map<string | null, Draft>();

  change(from: string | null, to: string | null, composer: VaultComposer):
    { ok: true; draft: Draft | null } | { ok: false } {
    const incoming = this.saved.get(to) ?? null;
    const hasDraft = Boolean(composer.message || composer.caption || composer.instructions !== null || composer.characterId);
    if (hasDraft && incoming === null && this.saved.size >= MAX_PRIVATE_DRAFTS) return { ok: false };
    this.saved.delete(to);
    if (hasDraft) {
      const { message, caption, instructions, characterId, characterDescription, project, provider, model, effort } = composer;
      this.saved.set(from, { message, caption, instructions, characterId, characterDescription, project, provider, model, effort });
    }
    return { ok: true, draft: incoming };
  }

  forget(id: string): void { this.saved.delete(id); }
  clear(): void { this.saved.clear(); }
}
