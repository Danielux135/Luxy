import { observeAddress } from '../../../remote-web/observe-address.mjs';
import { DIRECT_UDP_PORT, isPublicDirectIPv4 } from './direct-candidate.js';
import type { MenuItemConstructorOptions } from 'electron';
export { readTraceAddress } from '../../../remote-web/observe-address.mjs';

function httpsOrigin(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && url.origin === raw.replace(/\/$/, '') ? url.origin : null;
  } catch {
    return null;
  }
}

export class DirectAccess {
  private chosenOrigin: string | null = null;
  private revision = 0;

  constructor(
    private readonly gateway: () => string | null,
    private readonly observe = observeAddress,
  ) {}

  get enabled(): boolean {
    return this.chosenOrigin !== null && this.chosenOrigin === httpsOrigin(this.gateway());
  }

  setEnabled(enabled: boolean): void {
    const origin = enabled ? httpsOrigin(this.gateway()) : null;
    if (enabled && !origin) throw new Error('Se necesita un gateway HTTPS configurado.');
    this.chosenOrigin = origin;
    this.revision++;
  }

  async address(): Promise<string | null> {
    const origin = httpsOrigin(this.gateway());
    if (!origin) return null;
    const revision = this.revision;
    const address = await this.observe(origin).catch(() => null);
    if (revision !== this.revision || httpsOrigin(this.gateway()) !== origin) return null;
    if (!address || !isPublicDirectIPv4(address)) throw new Error('direct_ipv4_address_unavailable');
    return address;
  }

  menuItem(report: (message: string) => void): MenuItemConstructorOptions {
    return {
      type: 'checkbox',
      label: `Diagnóstico: usar puerto UDP fijo (${DIRECT_UDP_PORT}) hasta cerrar Luxy`,
      enabled: httpsOrigin(this.gateway()) !== null,
      checked: this.enabled,
      click: item => {
        try {
          this.setEnabled(item.checked);
          report(item.checked
            ? `En la próxima sesión aceptada Luxy intentará usar el puerto UDP ${DIRECT_UDP_PORT} para el diagnóstico.`
            : 'En la próxima sesión Luxy elegirá los puertos automáticamente.');
        } catch {
          report('Comprueba el gateway HTTPS de este PC antes de activar el puerto de diagnóstico.');
        }
      },
    };
  }
}
