import { ISLAND_DRAFT_LIMIT, islandDraftText, type IslandAction, type IslandState } from '../../shared/island.js';
import type { IslandWindowTarget } from './capture.js';

type Operation = Extract<IslandAction, { type: 'capture' | 'handoff' | 'clear' }>;
export interface IslandOperations {
  targets(): IslandState['targets'];
  bind(signal: AbortSignal): Promise<IslandWindowTarget>;
  read(target: IslandWindowTarget, kind: 'selection' | 'window', signal: AbortSignal): Promise<{
    text: string; imageDataUrl?: string; notice?: string;
  }>;
  run(input: {
    destination: 'conversation' | 'job'; project: string; provider: string; model: string; prompt: string; imageDataUrl?: string;
  }, signal: AbortSignal): Promise<NonNullable<IslandState['result']>>;
}

function emptyState(session: number): IslandState {
  return { mode: 'compact', activity: 'idle', context: null, error: null, targets: { projects: [], providers: [] },
    result: null, sourceAvailable: false, session, busy: false, shortcutAvailable: false, shortcutLabel: '' };
}

/** la referencia nativa y los píxeles pertenecen a un único gesto de apertura. */
export class IslandSession {
  state = emptyState(0);
  private target: IslandWindowTarget | null = null;
  private operation = new AbortController();

  constructor(private readonly api: IslandOperations, private readonly allowed: () => boolean,
    private readonly changed: () => void) {}

  discard(): void {
    this.operation.abort();
    this.operation = new AbortController();
    this.target = null;
    this.state = emptyState(this.state.session + 1);
  }

  async compose(bind: boolean, reuseSource = false): Promise<IslandWindowTarget | null> {
    const previous = reuseSource ? this.target : null;
    this.discard();
    if (!this.allowed()) return null;
    const signal = this.operation.signal;
    let target = bind ? null : previous;
    let error: string | null = null;
    if (bind) {
      try { target = await this.api.bind(signal); }
      catch (cause) { error = cause instanceof Error ? cause.message : 'No se pudo identificar la ventana de origen.'; }
    }
    if (signal.aborted || !this.allowed()) return null;
    this.target = target;
    try { this.state.targets = this.api.targets(); }
    catch (cause) { error = cause instanceof Error ? cause.message : 'No se pudo leer la configuración de Luxy.'; }
    Object.assign(this.state, { mode: 'compose', sourceAvailable: !!target, error });
    this.changed();
    return target;
  }

  async apply(action: Operation): Promise<void> {
    if (!this.allowed() || action.session !== this.state.session || this.state.mode !== 'compose' || this.state.busy) return;
    this.state.error = null;
    if (action.type === 'clear') {
      this.state.context = null;
      this.changed();
      return;
    }
    if (this.state.result) return;
    const signal = this.operation.signal;
    const valid = (): boolean => !signal.aborted && this.allowed();
    this.state.busy = true;
    this.changed();
    try {
      if (action.type === 'capture') {
        // un intento fallido de sustituir el contexto tampoco debe dejar adjunto el anterior.
        this.state.context = null;
        if (!this.target) throw Error('Abre la isla desde la ventana que quieres usar.');
        const capture = await this.api.read(this.target, action.kind, signal);
        if (valid()) this.state.context = { ...capture, kind: action.kind, title: this.target.app };
      } else {
        const context = this.state.context;
        const image = action.attachment === 'image';
        if (image && (action.destination !== 'conversation' || context?.kind !== 'window' || !context.imageDataUrl)) {
          throw Error('La imagen sólo se puede adjuntar a una pregunta después de revisarla.');
        }
        if (!image && context && !context.text.trim()) throw Error('Quita la captura o elige enviar su imagen.');
        const prompt = islandDraftText(action.prompt, context, action.attachment);
        if (prompt.length > ISLAND_DRAFT_LIMIT) throw Error('Acorta la petición o retira el contexto para que quepa en el envío.');
        const result = await this.api.run({ destination: action.destination, project: action.project, provider: action.provider,
          model: action.model.trim(), prompt, ...(image && context?.imageDataUrl ? { imageDataUrl: context.imageDataUrl } : {}) }, signal);
        if (valid()) { this.state.result = result; this.state.context = null; }
      }
    } catch (cause) {
      if (valid()) this.state.error = cause instanceof Error ? cause.message : 'No se pudo completar la operación.';
    } finally {
      if (valid()) { this.state.busy = false; this.changed(); }
    }
  }
}
