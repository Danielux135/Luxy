import { describe, expect, it } from 'vitest';
import { attendedRequest, confirmsRememberedAccess, describeAttendedPermissions, sessionChoices } from './attended-access.js';
import type { SignalingMessage } from '@luxy/remote-protocol';

const peer = '00000000-0000-4000-8000-000000000001';
const request: SignalingMessage = {
  kind: 'session.request',
  from: peer,
  sessionId: '00000000-0000-4000-8000-000000000002',
  ts: 1000,
  payload: { type: 'session.request', mode: 'attended', deviceId: peer, requested: ['view'] },
};
describe('solicitud en el buzon del host', () => {
  it('un permiso retirado en el gateway impide reconectar incluso con una copia local anterior', () => {
    const self = { id: request.sessionId, publicKey: 'host', revoked: false };
    const device = { id: peer, publicKey: 'visor', revoked: false, permissions: ['view'], unattended: true, requireBiometrics: true };
    const allows = (devices: unknown[], biometrics = true) =>
      confirmsRememberedAccess({ self, devices }, self.id, 'host', peer, 'visor', ['view'], biometrics);
    expect(allows([device])).toBe(true);
    for (const change of [{ unattended: false }, { revoked: true }, { permissions: [] }, { publicKey: 'otra' }])
      expect(allows([{ ...device, ...change }])).toBe(false);
    expect(allows([device, device])).toBe(false);
    // La biometría del gateway debe coincidir con la fuerza del permiso local, en ambos sentidos.
    expect(allows([{ ...device, requireBiometrics: false }])).toBe(false);
    expect(allows([{ ...device, requireBiometrics: false }], false)).toBe(true);
    expect(allows([device], false)).toBe(false);
  });
  it('admite al par del buzon y solo en modo atendido', () => {
    expect(attendedRequest(request, peer, 1000)?.requested).toEqual(['view']);
    expect(attendedRequest(request, request.sessionId, 1000)).toBeNull();
    expect(attendedRequest({ ...request, from: request.sessionId }, peer, 1000)).toBeNull();
    expect(
      attendedRequest(
        {
          ...request,
          payload: {
            type: 'session.request',
            mode: 'unattended',
            deviceId: peer,
            requested: ['view'],
          },
        },
        peer,
        1000,
      ),
    ).toBeNull();
    expect(attendedRequest(request, peer, 61001)).toBeNull();
  });
  it('el dialogo local solo ofrece los permisos disponibles', () => {
    expect(sessionChoices(['view']).map((c) => c.granted)).toEqual([[], ['view']]);
    expect(sessionChoices(['control'])).toEqual([{ label: 'Rechazar', granted: [] }]);
  });
  it('describe las capacidades una sola vez y las transferencias desde la perspectiva del anfitrión', () => {
    expect(describeAttendedPermissions(['view', 'file_receive', 'audio', 'file_send', 'view'])).toBe(
      'ver la pantalla, escuchar el sonido de este PC, enviar archivos desde este PC y recibir archivos en este PC',
    );
  });
  it('permite escuchar con o sin control y conserva la opción de solo ver', () => {
    expect(sessionChoices(['view', 'audio']).map(c => c.granted)).toEqual([[], ['view'], ['view', 'audio']]);
    expect(sessionChoices(['view', 'control', 'audio']).at(-1)?.granted).toEqual(['view', 'control', 'audio']);
  });
});
