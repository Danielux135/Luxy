import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { z } from 'zod';
import type * as Koffi from 'koffi';

const TEXT_LIMIT = 6000;
const IMAGE_LIMIT = 4 * 1024 * 1024;
const PNG_PREFIX = 'data:image/png;base64,';
const OUTPUT_LIMIT = Math.ceil(IMAGE_LIMIT / 3) * 4 + TEXT_LIMIT * 6 + 2048;
const targetSchema = z.object({
  hwnd: z.string().regex(/^[1-9]\d{0,18}$/),
  pid: z.number().int().positive(),
  started: z.string().regex(/^[1-9]\d{0,18}$/),
  app: z.string().min(1).max(260),
  focus: z.string().max(384).regex(/^(?:-?\d+(?:,-?\d+){0,31})?$/),
  point: z.object({ x: z.number().int(), y: z.number().int() }),
}).strict();
export type IslandWindowTarget = z.infer<typeof targetSchema>;

const selectionSchema = z.object({ text: z.string().min(1).max(TEXT_LIMIT) }).strict();
const snapshotSchema = z.object({
  text: z.string().max(TEXT_LIMIT),
  imageDataUrl: z.string().startsWith(PNG_PREFIX).max(PNG_PREFIX.length + Math.ceil(IMAGE_LIMIT / 3) * 4)
    .refine((source) => {
      const encoded = source.substring(PNG_PREFIX.length);
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4 !== 0) return false;
      const bytes = Buffer.from(encoded, 'base64');
      if (bytes.length < 24 || bytes.length > IMAGE_LIMIT || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
          bytes.subarray(12, 16).toString('ascii') !== 'IHDR') return false;
      const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
      return width > 0 && width <= 1920 && height > 0 && height <= 1080;
    }),
  notice: z.string().max(200).nullable(),
}).strict();

const errors = new Map<number, string>([
  [3, 'La ventana cambió de tamaño durante la captura. Vuelve a invocar la isla.'],
  [4, 'El escritorio de Windows está bloqueado o protegido.'],
  [5, 'Windows no pudo capturar esa ventana. Comprueba que siga abierta y visible.'],
  [30, 'Esta ventana no se puede compartir. Vuelve a abrir la isla desde una aplicación externa.'],
  [31, 'Windows ha identificado un campo de contraseña en esta ventana.'],
  [32, 'La aplicación no ofrece una selección de texto accesible. Puedes usar una captura de su ventana.'],
  [33, 'La selección es demasiado larga. Selecciona un fragmento más corto.'],
  [34, 'Windows no pudo leer el contenido de esa ventana.'],
  [35, 'La imagen supera el tamaño permitido. Reduce la ventana y vuelve a capturarla.'],
]);

function runCapture(helper: string, args: string[], signal: AbortSignal | undefined, limit: number): Promise<unknown> {
  if (signal?.aborted) return Promise.reject(new Error('Captura cancelada.'));
  return new Promise((resolve, reject) => {
    const child = spawn(helper, args, {
      cwd: dirname(helper), shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
      env: { SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR },
    });
    let settled = false, size = 0;
    const chunks: Buffer[] = [];
    const finish = (): boolean => {
      if (settled) return false;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      return true;
    };
    const stop = (reason: string): void => {
      if (!finish()) return;
      // este ejecutable de una sola lectura no lanza procesos hijos.
      child.kill();
      chunks.length = 0;
      reject(new Error(reason));
    };
    const abort = (): void => stop('Captura cancelada.');
    const timer = setTimeout(() => stop('Windows tardó demasiado en leer esa ventana.'), 10000);
    signal?.addEventListener('abort', abort, { once: true });
    child.stdout.on('data', (chunk: Buffer) => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) stop('El contenido capturado supera el tamaño permitido.');
      else chunks.push(chunk);
    });
    child.stdout.on('error', () => stop('Se interrumpió la lectura de la captura.'));
    child.on('error', () => stop('No se pudo iniciar el capturador de Windows.'));
    child.once('close', (code) => {
      if (!finish()) return;
      if (code !== 0) { reject(new Error(errors.get(code ?? -1) ?? 'Windows no pudo completar la captura.')); return; }
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown); }
      catch { reject(new Error('La respuesta del capturador está incompleta.')); }
    });
  });
}

let foreground: (() => number | bigint) | undefined;
export async function bindIslandWindow(helperPath: string, signal?: AbortSignal): Promise<IslandWindowTarget> {
  if (signal?.aborted) throw new Error('Captura cancelada.');
  // la ventana se fija en el mismo evento del atajo, antes de lanzar el ayudante o ceder el foco.
  if (!foreground) {
    const koffi: typeof Koffi = createRequire(import.meta.url)('koffi');
    foreground = koffi.load('user32.dll').func('uintptr_t GetForegroundWindow()');
  }
  const hwnd = String(foreground());
  const output = await runCapture(helperPath, ['--island-bind', String(process.pid), hwnd], signal, 4096);
  const result = targetSchema.safeParse(output);
  if (!result.success || result.data.hwnd !== hwnd || result.data.pid === process.pid) throw new Error('Windows no pudo identificar la ventana externa.');
  return result.data;
}

export async function readIslandWindow(helperPath: string, target: IslandWindowTarget, kind: 'selection' | 'window',
  signal?: AbortSignal): Promise<{ text: string; imageDataUrl?: string; notice?: string }> {
  const checked = targetSchema.safeParse(target);
  if (!checked.success || target.pid === process.pid) throw new Error('El origen de la captura ha caducado.');
  const args = ['--island-' + kind, String(process.pid), target.hwnd, String(target.pid), target.started, target.focus];
  const output = await runCapture(helperPath, args, signal, kind === 'selection' ? TEXT_LIMIT * 6 + 32 : OUTPUT_LIMIT);
  if (kind === 'selection') {
    const result = selectionSchema.safeParse(output);
    if (!result.success) throw new Error('Windows devolvió una selección no válida.');
    return result.data;
  }
  const result = snapshotSchema.safeParse(output);
  if (!result.success) throw new Error('Windows devolvió una imagen no válida.');
  const { text, imageDataUrl, notice } = result.data;
  return notice ? { text, imageDataUrl, notice } : { text, imageDataUrl };
}
