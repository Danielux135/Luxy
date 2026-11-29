import type * as React from 'react';
import { Children, isValidElement, type ReactNode, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BRIDGE_FAILURE_MESSAGE } from '../bridge-call.js';
import { HomePage, RemoteViewerPanel } from './Overview.js';

const screen = vi.hoisted(() => ({ state: null as unknown }));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
  useState: () => [
    screen.state,
    (value: unknown) => {
      screen.state = value;
    },
  ],
}));

type ElementProps = {
  children?: ReactNode;
  actions?: ReactNode;
  onClick?: () => void;
  onToggle?: (event: { currentTarget: { open: boolean } }) => void;
  disabled?: boolean;
  hasGateway?: boolean;
};

function elements(tree: ReactNode): ReactElement<ElementProps>[] {
  return Children.toArray(tree).flatMap((child) =>
    isValidElement<ElementProps>(child)
      ? [child, ...elements(child.props.children), ...elements(child.props.actions)]
      : [],
  );
}

const openRemoteViewer = vi.fn();
const onOpenSetup = vi.fn();
const panel = (hasGateway = true) => RemoteViewerPanel({ hasGateway, onOpenSetup });
function button(label: string, hasGateway = true): ElementProps {
  const match = elements(panel(hasGateway)).find(
    (element) => element.type === 'button' && element.props.children === label,
  );
  if (!match) throw new Error(`Falta el botón «${label}»`);
  return match.props;
}
const markup = () => renderToStaticMarkup(panel());

beforeEach(() => {
  screen.state = null;
  vi.clearAllMocks();
  vi.stubGlobal('window', { luxy: { openRemoteViewer } });
});
afterEach(() => vi.unstubAllGlobals());

describe('Inicio · Escritorio remoto', () => {
  it('abre el visor desde Equipo y conexiones aunque el agente esté detenido y ocupado en otra acción', () => {
    const home = () => HomePage({
      status: { runState: 'stopped', lastError: null, agent: null },
      activity: [],
      pending: [],
      busy: true,
      error: null,
      agentHint: null,
      configured: true,
      gatewayUrl: 'https://gateway.invalid',
      onOpenSetup,
      onOpenHistory: vi.fn(),
      onNewConversation: vi.fn(),
      onNewJob: vi.fn(),
      onOpenJobs: vi.fn(),
      onOpenProjects: vi.fn(),
      onOpenLogs: vi.fn(),
      onStart: vi.fn(),
      onStop: vi.fn(),
      onRestart: vi.fn(),
      onApprove: vi.fn(),
    });
    const closed = elements(home());
    expect(closed.find((element) => element.type === RemoteViewerPanel)).toBeUndefined();
    const equipment = closed.find((element) => element.type === 'details');
    expect(equipment?.props.onToggle).toBeTypeOf('function');
    equipment?.props.onToggle?.({ currentTarget: { open: true } });
    const remote = elements(home()).find((element) => element.type === RemoteViewerPanel);
    expect(remote?.props.hasGateway).toBe(true);
    screen.state = null;
    expect(button('Controlar otro PC').disabled).toBe(false);
  });

  it('sin gateway conduce al asistente y no ofrece apertura', () => {
    const html = renderToStaticMarkup(panel(false));
    expect(html).toContain('Configura el gateway');
    expect(html).not.toContain('Controlar otro PC');
    expect(html).not.toContain('127.0.0.1');
    button('Abrir el asistente', false).onClick!();
    expect(onOpenSetup).toHaveBeenCalledOnce();
    expect(openRemoteViewer).not.toHaveBeenCalled();
  });

  it('el botón principal solicita localhost y espera antes de mostrar la dirección y el perfil', async () => {
    let finish!: (value: unknown) => void;
    openRemoteViewer.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    button('Controlar otro PC').onClick!();
    expect(openRemoteViewer.mock.calls).toEqual([['window']]);
    expect(button('Controlar otro PC').disabled).toBe(true);
    expect(button('Abrir con 127.0.0.1').disabled).toBe(true);
    expect(markup()).toContain('Abriendo el visor');
    expect(markup()).not.toContain('Visor abierto');
    finish({ ok: true, value: { url: 'http://localhost:47831' } });
    await vi.waitFor(() => expect(markup()).toContain('Visor abierto'));
    expect(markup()).toContain('Visor abierto en Luxy Remote.');
    expect(markup()).toContain('empareja el PC una vez');
  });

  it('muestra el fallo concreto y reintenta el mismo origen del emparejamiento anterior', async () => {
    openRemoteViewer
      .mockResolvedValueOnce({
        ok: false,
        error: 'El puerto está ocupado.',
        hint: 'Cierra el otro lanzador.',
      })
      .mockResolvedValueOnce({ ok: true, value: { url: 'http://127.0.0.1:47831' } });
    button('Abrir con 127.0.0.1').onClick!();
    await vi.waitFor(() => expect(markup()).toContain('El puerto está ocupado.'));
    expect(markup()).toContain('Cierra el otro lanzador.');
    expect(markup()).not.toContain('Visor abierto');
    button('Reintentar con 127.0.0.1').onClick!();
    await vi.waitFor(() => expect(markup()).toContain('<code>http://127.0.0.1:47831</code>'));
    expect(openRemoteViewer.mock.calls).toEqual([['127.0.0.1'], ['127.0.0.1']]);
  });

  it('si falla el puente se puede reintentar y la razón interna queda oculta', async () => {
    openRemoteViewer.mockRejectedValueOnce(new Error('detalle interno'));
    button('Controlar otro PC').onClick!();
    await vi.waitFor(() => expect(markup()).toContain(BRIDGE_FAILURE_MESSAGE));
    expect(button('Reintentar').disabled).toBe(false);
    expect(markup()).not.toContain('detalle interno');
  });

  it.each(['https://otro.invalid', 'http://127.0.0.1:47831'])(
    'rechaza una respuesta que no coincide con la dirección solicitada (%s)',
    async (url) => {
      openRemoteViewer.mockResolvedValueOnce({ ok: true, value: { url } });
      button('Controlar otro PC').onClick!();
      await vi.waitFor(() => expect(markup()).toContain('no pudo confirmar'));
      expect(markup()).not.toContain('Visor abierto');
      expect(markup()).not.toContain(`<code>${url}</code>`);
    },
  );
});
