import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { beforeEach, expect, it, vi } from 'vitest';
import { chooseLocalControl } from './local-control-confirmation.js';

const start = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', () => ({ spawn: start }));
vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => 'Luxy' } }));

function ownDialog() {
  const child = Object.assign(new EventEmitter(), { stdout: new PassThrough(), kill: vi.fn() });
  start.mockReturnValueOnce(child);
  return child;
}

beforeEach(() => { start.mockReset(); });

it.runIf(process.platform === 'win32')('consumes only the exact reply from its own completed dialog', async () => {
  for (const [reply, code, expected] of [
    ['view', 0, 'view'], ['control', 0, 'control'], ['control', 1, 'reject'],
    ['control\nview', 0, 'reject'], ['', 0, 'reject'],
  ] as const) {
    const child = ownDialog();
    const decision = chooseLocalControl({ peerName: 'Mi\nportátil', signal: new AbortController().signal });
    expect(start.mock.lastCall?.[1]).toEqual(['Mi portátil']);
    child.stdout.write(reply);
    child.emit('close', code);
    expect(await decision).toBe(expected);
  }
});

it.runIf(process.platform === 'win32')('rejects a late reply after revocation and leaves the next request independent', async () => {
  const first = ownDialog();
  const abort = new AbortController();
  const a = chooseLocalControl({ peerName: 'Equipo', signal: abort.signal });
  abort.abort();
  expect(first.kill).toHaveBeenCalledOnce();
  const second = ownDialog();
  const b = chooseLocalControl({ peerName: 'Equipo', signal: new AbortController().signal });
  first.stdout.write('control');
  first.emit('close', 0);
  second.emit('close', 1);
  expect(await a).toBe('reject');
  expect(await b).toBe('reject');
  expect(await chooseLocalControl({ peerName: 'Equipo', signal: abort.signal })).toBe('reject');
  expect(start).toHaveBeenCalledTimes(2);
});

it.runIf(process.platform === 'win32')('marca el alta recordada con un segundo argumento, y no la sesión puntual', async () => {
  const savedDialog = ownDialog();
  const d1 = chooseLocalControl({ peerName: 'Equipo', signal: new AbortController().signal, saved: true });
  expect(start.mock.lastCall?.[1]).toEqual(['Equipo', 'saved']);
  savedDialog.emit('close', 1);
  await d1;
  const sessionDialog = ownDialog();
  const d2 = chooseLocalControl({ peerName: 'Equipo', signal: new AbortController().signal, saved: false });
  expect(start.mock.lastCall?.[1]).toEqual(['Equipo']);
  sessionDialog.emit('close', 1);
  await d2;
});
