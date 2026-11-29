import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrivateTrashItem } from '../../../shared/ipc.js';
import { recoverableTrashItems, studioTrashOwner, StudioTrashPanel } from './StudioTrashPanel.js';

const now = Date.UTC(2026, 0, 2, 12);
const expiry = new Date(now + 60_000).toISOString();
const account = {
  email: 'owner@example.invalid',
  signedIn: true,
  expiresAt: expiry,
  openedWithRecoveryKey: false,
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('papelera privada de conversaciones', () => {
  it('requiere bóveda abierta y cuenta personal con sesión vigente', () => {
    expect(studioTrashOwner({ unlocked: true, account }, now)).toBe(account.email);
    expect(studioTrashOwner({ unlocked: false, account }, now)).toBeNull();
    for (const value of [
      { signedIn: false },
      { email: null },
      { expiresAt: null },
      { expiresAt: new Date(now).toISOString() },
    ]) {
      expect(
        studioTrashOwner({ unlocked: true, account: { ...account, ...value } }, now),
      ).toBeNull();
    }
  });

  it('retira la fila exactamente cuando vence, sin contaminar las demás', () => {
    const row: PrivateTrashItem = {
      id: 'recuperable',
      title: 'Hilo de prueba',
      archived: true,
      expiresAt: expiry,
      deletedAt: new Date(now - 360_000).toISOString(),
    };
    const rows = [row, { ...row, id: 'caducada', expiresAt: new Date(now).toISOString() }];
    expect(recoverableTrashItems(rows, now)).toEqual([row]);
    expect(recoverableTrashItems(rows, Date.parse(expiry))).toEqual([]);
  });

  it('monta plegada, sin solicitar el inventario, y desaparece con la sesión caducada', () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const listStudioTrash = vi.fn();
    vi.stubGlobal('window', { luxy: { listStudioTrash } });
    const panel = () =>
      renderToStaticMarkup(createElement(StudioTrashPanel, { expiresAt: expiry }));
    expect(panel()).toContain('aria-expanded="false"');
    expect(panel()).not.toContain('Cargando papelera');
    expect(listStudioTrash).not.toHaveBeenCalled();
    vi.setSystemTime(Date.parse(expiry));
    expect(panel()).toBe('');
  });
  it('el acceso directo abre la papelera con una sesión vigente y respeta su caducidad', () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const panel = () => renderToStaticMarkup(createElement(StudioTrashPanel, { expiresAt: expiry, initialOpen: true }));
    expect(panel()).toContain('Cerrar papelera');
    vi.setSystemTime(Date.parse(expiry));
    expect(panel()).toBe('');
  });
});
