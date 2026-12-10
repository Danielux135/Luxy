import { setTimeout as sleep } from 'node:timers/promises';
import { afterEach, expect, it, vi } from 'vitest';
import { TextureClock } from './texture-clock.js';

vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn() }));
afterEach(() => { vi.restoreAllMocks(); vi.mocked(sleep).mockReset(); });

function frameTimer() {
  return { wait: vi.fn(async (_ms: number) => {}), close: vi.fn() };
}

it('reutiliza un recurso y cancela futuras lecturas al cerrar', async () => {
  const timer = frameTimer();
  const open = vi.fn(async () => timer);
  const clock = new TextureClock(open);
  vi.spyOn(performance, 'now').mockReturnValue(50);
  await clock.wait(6); await clock.wait(4);
  expect(open).toHaveBeenCalledOnce();
  expect(timer.wait.mock.calls).toEqual([[6], [4]]);
  clock.close(); clock.close(); await clock.wait(8);
  expect(timer.wait).toHaveBeenCalledTimes(2);
  expect(timer.close).toHaveBeenCalledOnce();
});

it('respeta el plazo si al abrir el recurso ya pasó el instante de lectura', async () => {
  const timer = frameTimer();
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const clock = new TextureClock(async () => { now += 20; return timer; });
  await clock.wait(7);
  expect(timer.wait).not.toHaveBeenCalled();
  expect(sleep).not.toHaveBeenCalled();
  clock.close();
});

it('descarta el recurso si se corta la sesión durante la apertura', async () => {
  const timer = frameTimer();
  let opened!: (value: typeof timer) => void;
  const clock = new TextureClock(() => new Promise(resolve => { opened = resolve; }));
  const pending = clock.wait(8);
  clock.close(); opened(timer); await pending;
  expect(timer.close).toHaveBeenCalledOnce();
  expect(timer.wait).not.toHaveBeenCalled();
});

it('cierra durante una espera nativa sin programar un nuevo temporizador', async () => {
  const timer = frameTimer();
  let wake!: () => void;
  timer.wait.mockImplementation(() => new Promise(resolve => { wake = resolve; }));
  timer.close.mockImplementation(() => wake());
  const clock = new TextureClock(async () => timer);
  const pending = clock.wait(8);
  await Promise.resolve();
  clock.close(); await pending;
  expect(timer.wait).toHaveBeenCalledOnce();
  expect(sleep).not.toHaveBeenCalled();
});

it.each(['open', 'wait'])('conserva el plazo restante después de un fallo de %s', async mode => {
  let now = 100;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const timer = frameTimer();
  timer.wait.mockImplementation(async () => { now += 3; throw Error('wait'); });
  const open = vi.fn(async () => {
    if (mode === 'open') { now += 3; throw Error('open'); }
    return timer;
  });
  const clock = new TextureClock(open);
  await clock.wait(8); await clock.wait(8);
  expect(open).toHaveBeenCalledOnce();
  expect(vi.mocked(sleep).mock.calls.map(call => call[0])).toEqual([5, 8]);
  expect(timer.close).toHaveBeenCalledTimes(mode === 'open' ? 0 : 1);
  clock.close();
});

it('aborta la espera de compatibilidad cuando se cierra la fuente', async () => {
  let started!: () => void;
  const waiting = new Promise<void>(resolve => { started = resolve; });
  vi.mocked(sleep).mockImplementation((_delay, _value, opts) => new Promise((_resolve, reject) => {
    opts!.signal!.addEventListener('abort', () => reject(new Error('abort')), { once: true });
    started();
  }));
  const clock = new TextureClock(async () => { throw Error('unavailable'); });
  const pending = clock.wait(8);
  await waiting; clock.close(); await pending;
  expect(sleep).toHaveBeenCalledOnce();
});
