import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { NativeFrameReader } from './native-frame-reader.js';

function fixture() {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const child = Object.assign(new EventEmitter(), { stdin, stdout, pid: 12345, killed: false, exitCode: null, kill: vi.fn() });
  return { stdin, stdout, child, reader: new NativeFrameReader(child as never) };
}

function header(width: number, height: number, length: number): Buffer {
  const data = Buffer.alloc(12);
  data.writeUInt32LE(width);
  data.writeUInt32LE(height, 4);
  data.writeUInt32LE(length, 8);
  return data;
}

describe('fotogramas del auxiliar de Windows', () => {
  it('pide un único fotograma y ensambla cabecera y píxeles partidos entre lecturas', async () => {
    const { reader, stdin, stdout } = fixture();
    expect(stdin.read()).toBeNull();
    const pending = reader.read();
    expect(await reader.read()).toBeNull();
    expect(stdin.read()).toEqual(Buffer.from([1]));
    const message = Buffer.concat([header(2, 1, 8), Buffer.from([1, 2, 3, 255, 4, 5, 6, 255])]);
    for (const byte of message) stdout.write(Buffer.from([byte]));
    expect(await pending).toEqual({ width: 2, height: 1, rgba: new Uint8Array([1, 2, 3, 255, 4, 5, 6, 255]) });
    reader.close();
    expect(await reader.read()).toBeNull();
  });

  it.each([[1921, 1, 7684], [1, 1081, 4324], [0, 0, 0], [1, 1, 0xffffffff]])(
    'rechaza una cabecera fuera de contrato (%i, %i, %i)', async (width, height, length) => {
      const { reader, stdout, child } = fixture();
      const pending = reader.read();
      stdout.write(header(width, height, length));
      expect(await pending).toBeNull();
      expect(child.kill).toHaveBeenCalledOnce();
    },
  );

  it('sólo acepta una textura pedida, dentro de los tres slots y con handle válido', async () => {
    const accepted = fixture();
    const pending = accepted.reader.read(true);
    expect(accepted.stdin.read()).toEqual(Buffer.from([2]));
    const handle = Buffer.alloc(16);
    handle.writeBigUInt64LE(0x1234n);
    handle.writeBigUInt64LE(2_345_678n, 8);
    for (const byte of Buffer.concat([header(1920, 1080, 0xf0000002), handle]))
      accepted.stdout.write(Buffer.from([byte]));
    const lease = await pending;
    if (!lease || typeof lease !== 'object' || !('kind' in lease)) throw Error('falta la textura');
    expect(lease).toMatchObject({ width: 1920, height: 1080, childPid: 12345, handle: 0x1234n, timestamp: 2_345_678 });
    lease.release(); lease.release();
    expect(accepted.stdin.read()).toEqual(Buffer.from([6]));
    accepted.reader.close();
    for (const [textures, slot, value] of [[false, 0, 1], [true, 3, 1], [true, 2, 0]] as const) {
      const f = fixture();
      const result = f.reader.read(textures);
      handle.writeBigUInt64LE(BigInt(value));
      f.stdout.write(Buffer.concat([header(1920, 1080, 0xf0000000 + slot), handle]));
      expect(await result).toBeNull();
      expect(f.child.kill).toHaveBeenCalledOnce();
    }
  });

  it('admite una cabecera vacía sólo después de un fotograma y rechaza píxeles sobrantes', async () => {
    const { reader, stdout, child } = fixture();
    const first = reader.read();
    stdout.write(Buffer.concat([header(1, 1, 4), Buffer.alloc(4)]));
    expect(await first).toMatchObject({ width: 1 });
    const unchanged = reader.read();
    stdout.write(Buffer.alloc(7));
    stdout.write(Buffer.alloc(5));
    expect(await unchanged).toBe('unchanged');
    const invalid = reader.read();
    stdout.write(Buffer.alloc(13));
    expect(await invalid).toBeNull();
    expect(child.kill).toHaveBeenCalledOnce();
  });

  it.each(['sobrantes', 'salida', 'EOF', 'corte'] as const)(
    'una respuesta con %s no entrega datos ni deja la petición viva', async cause => {
      const { reader, stdout, child } = fixture();
      const pending = reader.read();
      if (cause === 'sobrantes') stdout.write(Buffer.concat([header(1, 1, 4), Buffer.alloc(5)]));
      if (cause === 'salida') child.emit('exit', 4);
      if (cause === 'EOF') stdout.end();
      if (cause === 'corte') reader.close();
      expect(await pending).toBeNull();
      expect(await reader.read()).toBeNull();
    },
  );

  it('cierra el productor si no responde en el plazo de arranque', async () => {
    vi.useFakeTimers();
    try {
      const { reader, child } = fixture();
      const pending = reader.read();
      await vi.advanceTimersByTimeAsync(8000);
      expect(await pending).toBeNull();
      expect(child.kill).toHaveBeenCalledOnce();
    } finally { vi.useRealTimers(); }
  });
});
