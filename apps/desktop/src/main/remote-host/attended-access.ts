import { z } from 'zod';
import { ATTENDED_PERMISSIONS } from '../../shared/remote-file-wire.js';
import type { Capability, SignalingMessage } from '@luxy/remote-protocol';

const requestSchema = z.object({
  type: z.literal('session.request'),
  deviceId: z.string().uuid(),
  requested: z
    .array(z.enum(ATTENDED_PERMISSIONS))
    .min(1)
    .max(ATTENDED_PERMISSIONS.length),
  mode: z.literal('attended'),
});

/** El buzon identifica al par; el cuerpo por si solo no autoriza una solicitud. */
export function attendedRequest(message: SignalingMessage, peerId: string, now: number) {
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
    !request.data.requested.includes('view')
  )
    return null;
  return { sessionId: message.sessionId, deviceId: peerId, requested: request.data.requested };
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
