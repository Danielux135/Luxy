import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as viewerServer from '../../remote-web/serve.mjs';
import { ConfigStore } from './config-store.js';
import { readPackagedViewerOrigin, RemoteViewerLauncher, requestedDesktopWindow } from './remote-viewer-launcher.js';

vi.mock('../../remote-web/serve.mjs', async (loadOriginal) => ({
  ...(await loadOriginal<typeof viewerServer>()),
  startViewerServers: vi.fn(),
  stopViewerServers: vi.fn(),
}));

const start = vi.mocked(viewerServer.startViewerServers);
const stop = vi.mocked(viewerServer.stopViewerServers);
const mainAddress = 'http://localhost:47831';
const legacyAddress = 'http://127.0.0.1:47831';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function fixture() {
  const state: { gateway: string | null } = { gateway: 'https://first.example/' };
  const openExternal = vi.fn(async (_address: string) => {});
  const openWindow = vi.fn(async (_address: string) => {});
  const closeWindow = vi.fn();
  const launcher = new RemoteViewerLauncher({
    gatewayUrl: () => state.gateway,
    assetsRoot: 'viewer-assets',
    openExternal,
    window: { open: openWindow, close: closeWindow },
  });
  return { state, openExternal, launcher, openWindow, closeWindow };
}

beforeEach(() => {
  start.mockReset().mockImplementation(async () => [createServer(), createServer()]);
  stop.mockReset().mockResolvedValue();
});

describe('visor de una distribución personal', () => {
  it('sólo lee el campo de origen HTTPS del manifiesto incluido en el ASAR', () => {
    const root = mkdtempSync(join(tmpdir(), 'luxy-viewer-manifest-'));
    try {
      mkdirSync(join(root, 'app.asar'));
      const file = join(root, 'app.asar', 'package.json');
      const origin = 'https://gateway.example:8443';
      writeFileSync(join(root, 'package.json'), JSON.stringify({ luxyViewerGatewayOrigin: origin }));
      expect(readPackagedViewerOrigin(root)).toBeNull();
      for (const value of [undefined, {}, 1, 'http://example.test', origin + '/ruta',
        origin + '?clave=valor', origin + '/ruta/..', 'https://nombre:clave@gateway.example']) {
        writeFileSync(file, JSON.stringify({ luxyViewerGatewayOrigin: value }));
        expect(readPackagedViewerOrigin(root)).toBeNull();
      }
      writeFileSync(file, JSON.stringify({ name: 'luxy-desktop', luxyViewerGatewayOrigin: origin + '/' }));
      expect(readPackagedViewerOrigin(root)).toBe(origin);
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });

  it('abre sin registrar una máquina y conserva la autoridad local al configurarla o dañarse', async () => {
    const root = mkdtempSync(join(tmpdir(), 'luxy-viewer-profile-'));
    const file = join(root, 'config.json');
    const config = new ConfigStore(file);
    const launcher = new RemoteViewerLauncher({
      gatewayUrl: () => config.load()?.gatewayUrl ?? null,
      distributionOrigin: 'https://distribution.example',
      assetsRoot: 'assets',
      window: { open: vi.fn(), close: vi.fn() },
      openExternal: vi.fn(),
    });
    try {
      await launcher.open();
      expect(start.mock.calls).toEqual([['https://distribution.example', 'assets']]);
      expect(existsSync(file)).toBe(false);
      writeFileSync(file, JSON.stringify({ machineName: 'visor', gatewayUrl: 'https://local.example' }));
      await launcher.open();
      expect(start.mock.calls[1]).toEqual(['https://local.example', 'assets']);
      for (const damaged of ['{', '{}', JSON.stringify({ machineName: 'visor', gatewayUrl: 'http://local.example' })]) {
        writeFileSync(file, damaged);
        await expect(launcher.open()).rejects.toThrow(/origen HTTPS/);
      }
      expect(start).toHaveBeenCalledTimes(2);
      expect(stop).toHaveBeenCalledTimes(2);
    } finally {
      await launcher.dispose();
      rmSync(root, { force: true, recursive: true });
    }
  });

  it('un segundo arranque elige ventana sin aceptar una dirección propuesta', () => {
    expect(requestedDesktopWindow([], { openPortableViewer: true })).toBe('viewer');
    expect(requestedDesktopWindow([], { openPortableViewer: true, startHidden: true })).toBe('hidden');
    expect(requestedDesktopWindow(['--hidden'], { openPortableViewer: true })).toBe('hidden');
    expect(requestedDesktopWindow(['https://other.example'], { gateway: 'https://other.example' })).toBe('studio');
    expect(requestedDesktopWindow([], null)).toBe('studio');
  });
});

describe('lanzador local del visor', () => {
  it('el botón principal abre Luxy y el cambio de gateway cierra su ventana antes de liberar el puerto', async () => {
    const { launcher, state, openWindow, openExternal, closeWindow } = fixture();
    expect(await launcher.open()).toBe(mainAddress);
    expect(openWindow).toHaveBeenCalledWith(mainAddress);
    expect(openExternal).not.toHaveBeenCalled();
    state.gateway = 'https://second.example';
    await launcher.configChanged();
    expect(closeWindow).toHaveBeenCalledOnce();
    expect(closeWindow.mock.invocationCallOrder[0]).toBeLessThan(stop.mock.invocationCallOrder[0]!);
    await launcher.open();
    await launcher.dispose();
    expect(closeWindow).toHaveBeenCalledTimes(2);
  });

  it('sólo inicia al pedir abrir y conserva los orígenes normal y anterior', async () => {
    const { launcher, openExternal } = fixture();
    await launcher.configChanged();
    expect(start).not.toHaveBeenCalled();
    expect(await launcher.open('localhost')).toBe(mainAddress);
    expect(await launcher.open('127.0.0.1')).toBe(legacyAddress);
    expect(openExternal.mock.calls).toEqual([[mainAddress], [legacyAddress]]);
    expect(start.mock.calls).toEqual([['https://first.example', 'viewer-assets']]);
    await launcher.dispose();
    expect(stop.mock.calls).toEqual([[await start.mock.results[0]!.value]]);
  });

  it('coinciden dos clics durante el arranque y mientras el sistema abre el navegador', async () => {
    const { launcher, openExternal } = fixture();
    const opening = deferred<void>();
    const release = deferred<void>();
    openExternal.mockImplementationOnce(async () => {
      opening.resolve();
      await release.promise;
    });
    const first = launcher.open('localhost');
    const second = launcher.open('localhost');
    await opening.promise;
    const third = launcher.open('localhost');
    release.resolve();
    expect(await Promise.all([first, second, third])).toEqual([
      mainAddress,
      mainAddress,
      mainAddress,
    ]);
    expect(start).toHaveBeenCalledOnce();
    expect(openExternal).toHaveBeenCalledOnce();
    expect(await launcher.open('localhost')).toBe(mainAddress);
    expect(openExternal).toHaveBeenCalledTimes(2);
    await launcher.dispose();
  });

  it.each([
    null,
    'http://first.example',
    'https://first.example/ruta',
    'https://first.example/?x=1',
  ])(
    'rechaza un gateway ausente o inválido y cierra ambos listeners anteriores (%s)',
    async (gateway) => {
      const { launcher, state, openExternal } = fixture();
      await launcher.open('localhost');
      state.gateway = gateway;
      await expect(launcher.open('localhost')).rejects.toThrow(/origen HTTPS/);
      expect(start).toHaveBeenCalledOnce();
      expect(openExternal).toHaveBeenCalledOnce();
      expect(stop.mock.calls).toEqual([[await start.mock.results[0]!.value]]);
    },
  );

  it('un argumento ajeno al selector no puede abrir una URL externa', async () => {
    const { launcher, openExternal } = fixture();
    await expect(launcher.open('https://other.example' as 'localhost')).rejects.toThrow(
      /Dirección/,
    );
    expect(openExternal).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  it('un puerto ocupado impide abrir el navegador y un gesto nuevo puede reintentar', async () => {
    const { launcher, openExternal } = fixture();
    start.mockRejectedValueOnce(Object.assign(new Error(), { code: 'EADDRINUSE' }));
    await expect(launcher.open('localhost')).rejects.toThrow(/puerto.*en uso/);
    expect(openExternal).not.toHaveBeenCalled();
    expect(stop).not.toHaveBeenCalled();
    expect(await launcher.open('localhost')).toBe(mainAddress);
    expect(start).toHaveBeenCalledTimes(2);
    await launcher.dispose();
  });

  it('espera el cierre del primer gateway antes de servir el segundo, sin reiniciar al guardar el mismo', async () => {
    const { launcher, state, openExternal } = fixture();
    await launcher.open('localhost');
    state.gateway = 'https://first.example';
    await launcher.configChanged();
    expect(stop).not.toHaveBeenCalled();
    const closing = deferred<void>();
    const release = deferred<void>();
    stop.mockImplementationOnce(async () => {
      closing.resolve();
      await release.promise;
    });
    state.gateway = 'https://second.example';
    const changed = launcher.configChanged();
    const open = launcher.open('localhost');
    await closing.promise;
    expect(start).toHaveBeenCalledOnce();
    expect(openExternal).toHaveBeenCalledOnce();
    release.resolve();
    await changed;
    expect(await open).toBe(mainAddress);
    expect(start.mock.calls[1]).toEqual(['https://second.example', 'viewer-assets']);
    await launcher.dispose();
  });

  it.each(['gateway', 'salida'] as const)(
    'si cambia el contexto durante el bind, recoge lo que se abrió y no lanza el navegador (%s)',
    async (reason) => {
      const { launcher, state, openExternal } = fixture();
      const binding = deferred<void>();
      const release = deferred<Server[]>();
      const servers = [createServer(), createServer()];
      start.mockImplementationOnce(async () => {
        binding.resolve();
        return release.promise;
      });
      const open = launcher.open('localhost');
      await binding.promise;
      state.gateway = 'https://second.example';
      const cleanup = reason === 'gateway' ? launcher.configChanged() : launcher.dispose();
      release.resolve(servers);
      await expect(open).rejects.toThrow();
      await cleanup;
      expect(openExternal).not.toHaveBeenCalled();
      expect(stop.mock.calls).toEqual([[servers]]);
      if (reason === 'salida') {
        await expect(launcher.open('localhost')).rejects.toThrow(/cerrando/);
        await launcher.dispose();
        expect(stop).toHaveBeenCalledOnce();
      }
    },
  );

  it('relee la configuración tras el bind si no llegó la notificación de cambio', async () => {
    const { launcher, state, openExternal } = fixture();
    start.mockImplementationOnce(async () => {
      state.gateway = null;
      return [createServer()];
    });
    await expect(launcher.open('localhost')).rejects.toThrow();
    expect(openExternal).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalledOnce();
  });

  it('recoge el servidor obsoleto si el gateway cambia mientras Windows abre el navegador', async () => {
    const { launcher, state, openExternal } = fixture();
    openExternal.mockImplementationOnce(async () => {
      state.gateway = 'https://second.example';
    });
    await expect(launcher.open('localhost')).rejects.toThrow(/gateway/);
    expect(stop.mock.calls).toEqual([[await start.mock.results[0]!.value]]);
  });

  it('el cierre no espera a que Windows termine de abrir el navegador', async () => {
    const { launcher, openExternal } = fixture();
    const opening = deferred<void>();
    const release = deferred<void>();
    openExternal.mockImplementationOnce(async () => {
      opening.resolve();
      await release.promise;
    });
    const open = launcher.open('localhost');
    await opening.promise;
    await launcher.dispose();
    expect(stop).toHaveBeenCalledOnce();
    release.resolve();
    await expect(open).rejects.toThrow();
  });

  it('si Windows no abre el navegador, propaga el fallo y admite reintentar en el mismo servidor', async () => {
    const { launcher, openExternal } = fixture();
    openExternal.mockRejectedValueOnce(new Error('Sin navegador predeterminado'));
    await expect(launcher.open('localhost')).rejects.toThrow(/navegador/);
    expect(await launcher.open('localhost')).toBe(mainAddress);
    expect(start).toHaveBeenCalledOnce();
    await launcher.dispose();
  });
});
