import { describe, expect, it, vi } from 'vitest';
import { ISLAND_DRAFT_LIMIT, islandActionSchema, islandDraftText, type IslandAction } from '../../shared/island.js';
import type { IslandWindowTarget } from './capture.js';
import { IslandSession, type IslandOperations } from './session.js';

const target: IslandWindowTarget = { hwnd: '12', pid: 3, started: '456', app: 'Editor', focus: '', point: { x: 10, y: 20 } };
const png = 'data:image/png;base64,AA==';
function fixture() {
  const allowed = vi.fn(() => true);
  const changed = vi.fn();
  const api = {
    targets: vi.fn(() => ({ projects: ['demo'], providers: ['model'] })),
    bind: vi.fn<IslandOperations['bind']>(async () => target),
    read: vi.fn<IslandOperations['read']>(async () => ({ text: 'texto reconocido', imageDataUrl: png })),
    run: vi.fn<IslandOperations['run']>(async () => ({ text: 'respuesta' })),
  };
  return { session: new IslandSession(api, allowed, changed), api, allowed, changed };
}
function handoff(session: number, overrides: Partial<Extract<IslandAction, { type: 'handoff' }>> = {}): Extract<IslandAction, { type: 'handoff' }> {
  return { type: 'handoff', session, prompt: 'Explica esto', provider: 'model', project: 'demo', model: '',
    destination: 'conversation', attachment: 'text', ...overrides };
}

describe('sesión de la isla', () => {
  it('el atajo sólo identifica la ventana, y capturar sólo prepara la vista previa', async () => {
    const { session, api } = fixture();
    await session.compose(true);
    expect(api.read).not.toHaveBeenCalled();
    expect(session.state).toMatchObject({ mode: 'compose', sourceAvailable: true, context: null, targets: api.targets() });
    await session.apply({ type: 'capture', kind: 'window', session: session.state.session });
    expect(api.read).toHaveBeenCalledWith(target, 'window', expect.any(AbortSignal));
    expect(session.state.context).toEqual({ kind: 'window', title: 'Editor', text: 'texto reconocido', imageDataUrl: png });
    expect(api.run).not.toHaveBeenCalled();
    const expected = islandDraftText('Explica esto', session.state.context);
    await session.apply(handoff(session.state.session, { destination: 'job' }));
    expect(api.run).toHaveBeenCalledTimes(1);
    expect(api.run).toHaveBeenCalledWith({ prompt: expected, project: 'demo', provider: 'model', model: '', destination: 'job' }, expect.any(AbortSignal));
    expect(session.state).toMatchObject({ result: { text: 'respuesta' }, context: null, busy: false });
  });

  it('una pregunta puede enviar exactamente los píxeles revisados; un trabajo sólo el OCR', async () => {
    const { session, api } = fixture();
    await session.compose(true);
    const id = session.state.session;
    await session.apply({ type: 'capture', kind: 'window', session: id });
    await session.apply(handoff(id, { attachment: 'image', destination: 'job' }));
    expect(session.state.error).toContain('imagen');
    expect(api.run).not.toHaveBeenCalled();
    await session.apply(handoff(id, { attachment: 'image' }));
    expect(api.run).toHaveBeenCalledTimes(1);
    expect(api.run).toHaveBeenCalledWith({ prompt: 'Explica esto', imageDataUrl: png, project: 'demo', provider: 'model',
      model: '', destination: 'conversation' }, expect.any(AbortSignal));
  });

  it('sólo incorpora la selección leída por el proceso principal', async () => {
    const { session, api } = fixture();
    api.read.mockResolvedValue({ text: 'tres palabras seleccionadas' });
    await session.compose(true);
    const id = session.state.session;
    await session.apply({ type: 'capture', kind: 'selection', session: id });
    expect(islandActionSchema.safeParse({ ...handoff(id), context: { text: 'sin revisar' } }).success).toBe(false);
    expect(islandActionSchema.safeParse({ ...handoff(id), imageDataUrl: png }).success).toBe(false);
    await session.apply(handoff(id));
    expect(api.run.mock.calls[0]?.[0].prompt).toBe('Explica esto\n\nTexto seleccionado:\n\ntres palabras seleccionadas');
  });

  it('protege el límite para el texto completo y permite su longitud exacta', async () => {
    const { session, api } = fixture();
    await session.compose(true);
    const id = session.state.session;
    await session.apply({ type: 'capture', kind: 'window', session: id });
    const overhead = islandDraftText('', session.state.context).length;
    await session.apply(handoff(id, { prompt: 'a'.repeat(ISLAND_DRAFT_LIMIT - overhead + 1) }));
    expect(api.run).not.toHaveBeenCalled();
    expect(session.state.error).toContain('Acorta');
    await session.apply(handoff(id, { prompt: 'a'.repeat(ISLAND_DRAFT_LIMIT - overhead) }));
    expect(api.run.mock.calls[0]?.[0].prompt.length).toBe(ISLAND_DRAFT_LIMIT);
  });

  it('un OCR vacío exige quitar el contexto o elegir la imagen', async () => {
    const { session, api } = fixture();
    api.read.mockResolvedValue({ text: '', imageDataUrl: png, notice: 'sin texto' });
    await session.compose(true);
    const id = session.state.session;
    await session.apply({ type: 'capture', kind: 'window', session: id });
    await session.apply(handoff(id));
    expect(api.run).not.toHaveBeenCalled();
    await session.apply({ type: 'clear', session: id });
    await session.apply(handoff(id));
    expect(api.run.mock.calls[0]?.[0].prompt).toBe('Explica esto');
  });

  it('un segundo gesto invalida una captura y las acciones del formulario anterior', async () => {
    const { session, api } = fixture();
    let deliver = (_capture: { text: string }): void => {};
    api.read.mockImplementation(() => new Promise((resolve) => { deliver = resolve; }));
    await session.compose(true);
    const oldId = session.state.session;
    const pending = session.apply({ type: 'capture', kind: 'selection', session: oldId });
    await session.compose(false);
    deliver({ text: 'anterior' });
    await pending;
    expect(api.read.mock.calls[0]?.[2].aborted).toBe(true);
    await session.apply(handoff(oldId));
    expect(api.run).not.toHaveBeenCalled();
    expect(session.state).toMatchObject({ context: null, sourceAvailable: false, busy: false });
  });

  it('al cerrar se anula la petición, la respuesta tardía se descarta y el doble clic no duplica el envío', async () => {
    const { session, api, allowed } = fixture();
    let deliver = (_result: { text: string }): void => {};
    api.run.mockImplementation(() => new Promise((resolve) => { deliver = resolve; }));
    await session.compose(true);
    const action = handoff(session.state.session);
    const pending = session.apply(action);
    await session.apply(action);
    expect(api.run).toHaveBeenCalledTimes(1);
    allowed.mockReturnValue(false);
    session.discard();
    deliver({ text: 'respuesta tardía' });
    await pending;
    expect(api.run.mock.calls[0]?.[1].aborted).toBe(true);
    expect(session.state).toMatchObject({ mode: 'compact', context: null, result: null, sourceAvailable: false, busy: false });
    await session.compose(true);
    expect(session.state.mode).toBe('compact');
    expect(api.bind).toHaveBeenCalledTimes(1);
  });

  it('conserva el contexto al fallar y sólo reutiliza el origen para una nueva petición explícita', async () => {
    const { session, api } = fixture();
    await session.compose(true);
    await session.apply({ type: 'capture', kind: 'selection', session: session.state.session });
    api.run.mockRejectedValue(Error('proveedor no disponible'));
    await session.apply(handoff(session.state.session));
    expect(session.state).toMatchObject({ error: 'proveedor no disponible', context: { title: 'Editor' }, busy: false });
    await session.compose(false, true);
    expect(session.state).toMatchObject({ error: null, context: null, result: null, sourceAvailable: true });
    await session.compose(false);
    expect(session.state.sourceAvailable).toBe(false);
  });
});
