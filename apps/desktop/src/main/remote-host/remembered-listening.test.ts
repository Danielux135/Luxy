import { afterEach, expect, it, vi } from 'vitest';
import { RememberedListening } from './remembered-listening.js';

afterEach(() => vi.useRealTimers());

it('reintenta la misma concesión con espera creciente y acotada', async () => {
  vi.useFakeTimers();
  const open = vi.fn(async () => { throw Error('sin conexión'); });
  const listening = new RememberedListening(() => ['a'], () => false, open);
  listening.start();
  await vi.advanceTimersByTimeAsync(0);
  expect(open).toHaveBeenCalledOnce();
  let attempts = 1;
  for (const delay of [1000, 2000, 4000, 8000, 16_000, 30_000, 30_000]) {
    expect(listening.status()).toEqual({ peerId: 'a', state: 'retrying' });
    await vi.advanceTimersByTimeAsync(delay - 1);
    expect(open).toHaveBeenCalledTimes(attempts);
    await vi.advanceTimersByTimeAsync(1);
    expect(open).toHaveBeenCalledTimes(++attempts);
  }
  listening.pause();
  listening.start();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(open).toHaveBeenCalledTimes(attempts);
});

it('exige una elección con varias concesiones y no cambia de par al revocar la elegida', async () => {
  const candidates = ['a', 'b'];
  const open = vi.fn(async () => true);
  const listening = new RememberedListening(() => candidates, () => false, open);
  listening.start();
  expect(open).not.toHaveBeenCalled();
  expect(listening.status()).toEqual({ state: 'choosing' });
  listening.select('a');
  listening.start();
  expect(open).toHaveBeenCalledOnce();
  expect(open).toHaveBeenCalledWith('a', expect.any(Function));
  listening.forget('a');
  candidates.shift();
  listening.start();
  expect(open).toHaveBeenCalledOnce();
  listening.select('b');
  listening.start();
  expect(open).toHaveBeenLastCalledWith('b', expect.any(Function));
});

it('un bloqueo invalida la apertura en vuelo y el desbloqueo retoma sólo el par elegido', () => {
  let locked = false;
  const open = vi.fn((_peerId: string, _current: () => boolean) => new Promise<boolean>(() => {}));
  const listening = new RememberedListening(() => locked ? [] : ['a'], () => false, open);
  listening.start();
  const first = open.mock.lastCall![1];
  expect(first()).toBe(true);
  locked = true;
  listening.suspend();
  expect(first()).toBe(false);
  listening.start();
  expect(open).toHaveBeenCalledOnce();
  locked = false;
  listening.start();
  expect(open).toHaveBeenCalledTimes(2);
  expect(open.mock.lastCall![1]()).toBe(true);
  expect(first()).toBe(false);
});

it('vuelve al retraso inicial sólo después de una escucha estable', async () => {
  vi.useFakeTimers();
  const open = vi.fn(async () => true);
  const listening = new RememberedListening(() => ['a'], () => false, open);
  listening.start();
  await vi.advanceTimersByTimeAsync(0);
  listening.suspend();
  listening.retry('a');
  await vi.advanceTimersByTimeAsync(1000);
  expect(open).toHaveBeenCalledTimes(2);
  listening.suspend();
  listening.retry('a');
  await vi.advanceTimersByTimeAsync(1000);
  expect(open).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1000);
  expect(open).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(30_000);
  listening.suspend();
  listening.retry('a');
  await vi.advanceTimersByTimeAsync(1000);
  expect(open).toHaveBeenCalledTimes(4);
});
