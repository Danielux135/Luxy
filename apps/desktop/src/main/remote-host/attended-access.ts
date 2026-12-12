import { z } from 'zod';
import { ATTENDED_PERMISSIONS, type AttendedPermission } from '../../shared/remote-file-wire.js';
import type { Capability, SignalingMessage } from '@luxy/remote-protocol';

const directoryPeer = z.object({ id: z.string().uuid(), publicKey: z.string(), revoked: z.boolean() });
const accessDirectory = z.object({
  self: directoryPeer,
  devices: z.array(directoryPeer.extend({
    unattended: z.boolean(), requireBiometrics: z.boolean(), permissions: z.array(z.string()),
  })),
});

/**
 * Confirma contra el gateway que el aparato sigue siendo recordado y desatendido. La biometría
 * del gateway debe COINCIDIR con la del permiso local: un recordado con Hello la exige y uno
 * sólo-clave exige que no la haya, de modo que una rebaja de la fuerza del permiso no reconecta.
 */
export function confirmsRememberedAccess(directory: unknown, self: string, hostKey: string,
  peerId: string, peerKey: string, permissions: readonly Capability[], requireBiometrics: boolean): boolean {
  const parsed = accessDirectory.safeParse(directory);
  if (!parsed.success || parsed.data.self.revoked || parsed.data.self.id !== self ||
      parsed.data.self.publicKey !== hostKey) return false;
  const matches = parsed.data.devices.filter(peer => peer.id === peerId || peer.publicKey === peerKey);
  const peer = matches[0];
  return matches.length === 1 && !!peer && peer.id === peerId && peer.publicKey === peerKey &&
    !peer.revoked && peer.unattended && peer.requireBiometrics === requireBiometrics &&
    permissions.every(p => peer.permissions.includes(p));
}

const requestSchema = z.object({
  type: z.literal('session.request'),
  deviceId: z.string().uuid(),
  requested: z
    .array(z.enum(ATTENDED_PERMISSIONS))
    .min(1)
    .max(ATTENDED_PERMISSIONS.length),
  mode: z.enum(['attended', 'unattended']),
  rememberable: z.literal(true).optional(),
}).strict();

/** El buzon identifica al par; el cuerpo por si solo no autoriza una solicitud. */
export function attendedRequest(message: SignalingMessage, peerId: string, now: number, remembered = false) {
  if (
    message.kind !== 'session.request' ||
    message.from !== peerId ||
    Math.abs(now - message.ts) > 60_000
  )
    return null;
  const request = requestSchema.safeParse(message.payload);
  if (
    !request.success ||
    request.data.deviceId !== peerId ||
    !request.data.requested.includes('view') ||
    (request.data.mode === 'unattended' && (!remembered || request.data.rememberable))
  )
    return null;
  return { sessionId: message.sessionId, deviceId: peerId, requested: request.data.requested, mode: request.data.mode,
    ...(request.data.rememberable ? { rememberable: true } : {}) };
}

export function sessionChoices(available: readonly Capability[]): Array<{
  label: string;
  granted: Capability[];
}> {
  const choices: Array<{ label: string; granted: Capability[] }> = [
    { label: 'Rechazar', granted: [] },
  ];
  if (!available.includes('view')) return choices;
  choices.push({ label: 'Solo ver', granted: ['view'] });
  if (available.includes('control'))
    choices.push({ label: 'Ver y controlar', granted: ['view', 'control'] });
  if (available.includes('audio')) {
    choices.push({ label: 'Ver y escuchar', granted: ['view', 'audio'] });
    if (available.includes('control'))
      choices.push({ label: 'Ver, escuchar y controlar', granted: ['view', 'control', 'audio'] });
  }
  return choices;
}

const permissionDescriptions: Record<AttendedPermission, string> = {
  view: 'ver la pantalla',
  control: 'usar el ratón y el teclado',
  audio: 'escuchar el sonido de este PC',
  file_send: 'enviar archivos desde este PC',
  file_receive: 'recibir archivos en este PC',
};
const permissionList = new Intl.ListFormat('es', { type: 'conjunction' });

export function describeAttendedPermissions(permissions: readonly Capability[]): string {
  return permissionList.format(ATTENDED_PERMISSIONS.filter(cap => permissions.includes(cap))
    .map(cap => permissionDescriptions[cap]));
}

export function describeControlLimit(requested: readonly Capability[], ceiling: readonly Capability[], releasePending: boolean): string | undefined {
  if (requested.includes('control') && !ceiling.includes('control'))
    return 'Para ofrecer control, cambia el permiso máximo en «Recibir solicitudes de» y pide al visor que vuelva a solicitarlo.';
  if (requested.includes('control') && releasePending)
    return 'Windows aún tiene pendiente liberar una tecla o un botón de la sesión anterior. Podrás ofrecer control en una nueva solicitud cuando se libere.';
  if (!requested.includes('control') && ceiling.includes('control'))
    return 'Para controlar este PC, marca «Solicitar ratón y teclado» en el visor antes de enviar una nueva solicitud.';
}
