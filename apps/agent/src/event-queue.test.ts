import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { JobEventInput } from '@luxy/shared';
import { EventQueue } from './event-queue.js';

let temporal: string;

beforeEach(() => {
  temporal = mkdtempSync(join(tmpdir(), 'luxy-cola-'));
});

afterEach(() => {
  rmSync(temporal, { recursive: true, force: true });
});

/** un gateway al que se le puede retener la primera entrega */
class SenderRetenido {
  enviados: string[] = [];
  llamadas = 0;
  fallarPrimera = false;
  private soltar: (() => void) | null = null;
  private readonly retenida: Promise<void>;

  constructor() {
    this.retenida = new Promise((resolve) => {
      this.soltar = resolve;
    });
  }

  libera(): void {
    this.soltar?.();
  }

  async sendEvents(_jobId: string, events: JobEventInput[]): Promise<void> {
    this.llamadas += 1;
    if (this.llamadas === 1) {
      await this.retenida;
      if (this.fallarPrimera) throw new Error('sin conexion');
    }
    this.enviados.push(...events.map((event) => event.message));
  }
}

// POR QUE EXISTE: con una entrega en marcha, `flush()` devolvia true al
// instante sin enviar nada. El vaciado que precede al cierre de un trabajo no
// vaciaba: el cierre llegaba antes que los ultimos eventos, el gateway los
// descartaba por llegar a un trabajo terminado y `forget` borraba el resto.
// En LUX-U9NX pasaron 9 s entre el final de la llamada y el cierre.
describe('EventQueue con una entrega en marcha', () => {
  it('espera a la entrega en curso y envia lo que llego mientras tanto', async () => {
    const sender = new SenderRetenido();
    const queue = new EventQueue(sender, { directory: temporal });
    queue.push('job-1', 'provider_output', 'primero');
    const primera = queue.flush();

    queue.push('job-1', 'provider_output', 'ultimo');
    let segundaTermino = false;
    const segunda = queue.flush().then((vacia) => {
      segundaTermino = true;
      return vacia;
    });

    // con la primera retenida, la segunda no puede darse por terminada
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(segundaTermino).toBe(false);

    sender.libera();
    expect(await segunda).toBe(true);
    await primera;
    expect(sender.enviados).toEqual(['primero', 'ultimo']);
    expect(queue.size).toBe(0);
  });

  it('si la entrega en curso falla, quien esperaba no la repite en cadena', async () => {
    const sender = new SenderRetenido();
    sender.fallarPrimera = true;
    const queue = new EventQueue(sender, { directory: temporal, onError: () => undefined });
    queue.push('job-1', 'log', 'uno');
    const primera = queue.flush();
    queue.push('job-1', 'log', 'dos');
    const segunda = queue.flush();

    sender.libera();
    expect(await primera).toBe(false);
    expect(await segunda).toBe(false);
    // un solo intento: el reintento es cosa del bucle de reenvio
    expect(sender.llamadas).toBe(1);
    expect(queue.size).toBe(2);
  });

  // es lo que hace el cierre de un trabajo: tras el cierre el gateway ignora los
  // eventos y `forget` borra el resto, asi que no puede dejarlos al bucle
  it('una segunda llamada tras una entrega fallida envia lo que llego mientras tanto', async () => {
    const sender = new SenderRetenido();
    sender.fallarPrimera = true;
    const queue = new EventQueue(sender, { directory: temporal, onError: () => undefined });
    queue.push('job-1', 'provider_output', 'en vuelo');
    const enVuelo = queue.flush();
    queue.push('job-1', 'provider_output', 'el final');

    const cierre = (async (): Promise<boolean> => {
      if (await queue.flush()) return true;
      return queue.flush();
    })();
    sender.libera();

    await enVuelo;
    expect(await cierre).toBe(true);
    expect(sender.enviados).toEqual(['en vuelo', 'el final']);
    expect(queue.size).toBe(0);
  });

  it('sin entrega en marcha se comporta como siempre', async () => {
    const sender = new SenderRetenido();
    sender.libera();
    const queue = new EventQueue(sender, { directory: temporal });
    expect(await queue.flush()).toBe(true);
    queue.push('job-1', 'phase', 'fase');
    expect(await queue.flush()).toBe(true);
    expect(sender.enviados).toEqual(['fase']);
  });
});
