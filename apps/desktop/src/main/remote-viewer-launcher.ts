import type { Server } from 'node:http';
import { gatewayOrigin, startViewerServers, stopViewerServers } from '../../remote-web/serve.mjs';

const addresses = {
  localhost: 'http://localhost:47831',
  '127.0.0.1': 'http://127.0.0.1:47831',
} as const;
type ViewerHost = keyof typeof addresses;
type ViewerAddress = (typeof addresses)[ViewerHost];

interface Options {
  gatewayUrl: () => string | null;
  assetsRoot: string;
  openExternal: (address: ViewerAddress) => Promise<unknown>;
}

export class RemoteViewerLauncher {
  private gateway: string | null = null;
  private generation = 0;
  private disposed = false;
  private active: { generation: number; servers: Server[] } | null = null;
  private lifecycle: Promise<void> = Promise.resolve();
  private readonly opening = new Map<
    ViewerHost,
    { generation: number; result: Promise<ViewerAddress> }
  >();

  constructor(private readonly options: Options) {}

  async open(host: ViewerHost = 'localhost'): Promise<ViewerAddress> {
    if (host !== 'localhost' && host !== '127.0.0.1')
      throw new Error('Dirección de visor desconocida.');
    this.readGateway();
    if (this.disposed) throw new Error('Luxy se está cerrando.');
    if (!this.gateway) {
      await this.serialize(() => this.closeObsolete());
      throw new Error('Configura un origen HTTPS válido en Ajustes → Máquina → URL del gateway.');
    }

    const generation = this.generation;
    const pending = this.opening.get(host);
    if (pending?.generation === generation) return pending.result;
    const gateway = this.gateway;
    const address = addresses[host];
    const result = this.serialize(async () => {
      await this.closeObsolete();
      this.requireCurrent(generation);
      if (!this.active) {
        let servers: Server[];
        try {
          servers = await startViewerServers(gateway, this.options.assetsRoot);
        } catch (error) {
          if (
            typeof error === 'object' &&
            error !== null &&
            'code' in error &&
            error.code === 'EADDRINUSE'
          ) {
            throw new Error(
              'El puerto del visor ya está en uso. Cierra el otro lanzador antes de volver a intentarlo.',
            );
          }
          throw error;
        }
        this.active = { generation, servers };
      }
      try {
        this.requireCurrent(generation);
      } finally {
        await this.closeObsolete();
      }
    }).then(async () => {
      // El navegador puede tardar en abrirse. La parada del servidor tiene su propia cola.
      this.requireCurrent(generation);
      await this.options.openExternal(address);
      this.requireCurrent(generation);
      return address;
    });
    this.opening.set(host, { generation, result });
    try {
      return await result;
    } finally {
      if (this.opening.get(host)?.result === result) this.opening.delete(host);
      if (this.active && (this.disposed || this.active.generation !== this.generation)) {
        await this.serialize(() => this.closeObsolete());
      }
    }
  }

  configChanged(): Promise<void> {
    this.readGateway();
    return this.serialize(() => this.closeObsolete());
  }

  dispose(): Promise<void> {
    this.disposed = true;
    return this.serialize(() => this.closeObsolete());
  }

  private readGateway(): void {
    let gateway: string | null = null;
    try {
      const value = this.options.gatewayUrl();
      if (value) gateway = gatewayOrigin(value);
    } catch {
      // Si falta o se ha dañado la configuración, se invalida también el servidor anterior.
    }
    if (this.gateway !== gateway) {
      this.gateway = gateway;
      this.generation++;
    }
  }

  private requireCurrent(generation: number): void {
    this.readGateway();
    if (this.disposed || this.generation !== generation) {
      throw new Error(
        'El visor se ha cerrado o ha cambiado el gateway. Vuelve a abrirlo desde Luxy.',
      );
    }
  }

  private serialize(action: () => Promise<void>): Promise<void> {
    const result = this.lifecycle.then(action);
    this.lifecycle = result.catch(() => undefined);
    return result;
  }

  private async closeObsolete(): Promise<void> {
    if (!this.active || (!this.disposed && this.active.generation === this.generation)) return;
    const { servers } = this.active;
    this.active = null;
    await stopViewerServers(servers);
  }
}
