import {
  ADMIN_ENROLLMENT_ORIGIN,
  adminEnrollmentEnvelopeSchema,
  adminEnrollmentResponseSchema,
  sealAdminEnrollmentResponse,
  verifyAdminEnrollmentOffer,
  type AdminEnrollmentPins,
  type AdminEnrollmentOffer,
  type AdminEnrollmentEnvelope,
} from '@luxy/remote-crypto';
import { z } from 'zod';
import { signedPost } from './gateway.js';
import type { Pairing, ViewerIdentity } from './store.js';

const path = '/api/remote/enrollment/mailbox';
const readResult = z
  .object({
    packet: z
      .object({
        id: z.string().uuid(),
        expiresAt: z.number().int(),
        challenge: z.unknown(),
        reply: adminEnrollmentEnvelopeSchema.nullable(),
      })
      .strict()
      .nullable(),
  })
  .strict();
const accepted = z.object({ ok: z.literal(true) }).strict();

export function bindEnrollmentMailbox(
  element: <T extends HTMLElement>(id: string) => T,
  gateway: string,
  identity: ViewerIdentity,
  getPair: () => Pairing | null,
): () => void {
  const read = element<HTMLButtonElement>('admin-read');
  const send = element<HTMLButtonElement>('admin-send');
  const challengeBox = element<HTMLTextAreaElement>('admin-challenge');
  const responseBox = element<HTMLTextAreaElement>('admin-response');
  const status = element('admin-mailbox-status');
  const manualOutput = element('admin-manual-output');
  let serial = 0;
  let busy = false;
  let offer: AdminEnrollmentOffer | null = null;
  let monotonicDeadline = 0;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  let pendingReply: { raw: string; envelope: AdminEnrollmentEnvelope } | null = null;

  function reset() {
    serial++;
    clearTimeout(expiry);
    busy = false;
    offer = null;
    pendingReply = null;
    manualOutput.hidden = false;
    status.textContent = '';
    read.disabled = false;
    send.disabled = false;
    send.hidden = true;
  }

  function clearForm() {
    challengeBox.value = '';
    challengeBox.dispatchEvent(new Event('input'));
  }

  function pins(): AdminEnrollmentPins {
    const pair = getPair();
    if (!pair || location.origin !== ADMIN_ENROLLMENT_ORIGIN || !window.isSecureContext)
      throw new Error();
    return {
      hostId: pair.hostId,
      peerId: pair.deviceId,
      hostKey: pair.hostKey,
      peerKey: identity.publicKey,
      gatewayOrigin: gateway,
      controllerOrigin: location.origin,
    };
  }

  function stillPaired(id: number, expected: AdminEnrollmentPins) {
    const now = pins();
    if (
      id !== serial ||
      expected.hostId !== now.hostId ||
      expected.hostKey !== now.hostKey ||
      expected.peerId !== now.peerId ||
      expected.peerKey !== now.peerKey
    )
      throw new Error();
  }

  read.onclick = async () => {
    if (busy) return;
    if (manualOutput.hidden) clearForm();
    else reset();
    const id = serial;
    busy = read.disabled = true;
    try {
      const expected = pins();
      const check = () => stillPaired(id, expected);
      const raw = await signedPost(
        identity,
        expected.peerId,
        path,
        { peerDeviceId: expected.hostId, op: 'read' },
        check,
      );
      check();
      const { packet } = readResult.parse(raw);
      if (!packet) {
        status.textContent = 'El buzón no tiene un reto disponible para este aparato.';
        return;
      }
      const verified = verifyAdminEnrollmentOffer(packet.challenge, expected);
      if (
        !verified ||
        packet.id !== verified.challenge.id ||
        packet.expiresAt !== verified.challenge.expiresAt ||
        (packet.reply && packet.reply.id !== packet.id)
      )
        throw new Error();
      if (packet.reply) {
        status.textContent =
          'El buzón ya contiene una respuesta para este reto. Consulta su estado en el host.';
        return;
      }
      // Sustituir el reto invalida cualquier ceremonia o respuesta del formulario anterior.
      challengeBox.value = JSON.stringify(verified.challenge);
      challengeBox.dispatchEvent(new Event('input'));
      offer = verified;
      const remaining = verified.challenge.expiresAt - Date.now();
      monotonicDeadline = performance.now() + remaining;
      expiry = setTimeout(() => {
        if (offer !== verified) return;
        clearForm();
        status.textContent = 'El reto del buzón ha caducado.';
      }, remaining);
      send.hidden = false;
      manualOutput.hidden = true;
      status.textContent =
        'Reto del host verificado. Crea la credencial, verifica y firma. Después pulsa «Enviar respuesta cifrada al host».';
    } catch {
      if (id === serial)
        status.textContent = 'No se pudo recoger y verificar un reto para este emparejamiento.';
    } finally {
      if (id === serial) busy = read.disabled = false;
    }
  };

  send.onclick = async () => {
    if (busy || !offer || !responseBox.value || responseBox.value.length > 32768) return;
    const id = serial;
    const selected = offer;
    const raw = responseBox.value;
    busy = read.disabled = send.disabled = true;
    try {
      const expected = pins();
      const check = () => {
        stillPaired(id, expected);
        if (
          offer !== selected ||
          responseBox.value !== raw ||
          performance.now() >= monotonicDeadline ||
          !verifyAdminEnrollmentOffer(selected, expected)
        )
          throw new Error();
      };
      check();
      // Si el buzón guardó el POST y se perdió su respuesta, acepta de nuevo el mismo sobre.
      if (!pendingReply) {
        const proof = adminEnrollmentResponseSchema.parse(JSON.parse(raw));
        const envelope = await sealAdminEnrollmentResponse(selected, expected, proof);
        check();
        pendingReply = { raw, envelope };
      }
      if (pendingReply.raw !== raw || pendingReply.envelope.id !== selected.challenge.id) throw new Error();
      const reply = pendingReply.envelope;
      const result = await signedPost(
        identity,
        expected.peerId,
        path,
        {
          peerDeviceId: expected.hostId,
          op: 'reply',
          id: selected.challenge.id,
          reply,
        },
        check,
      );
      check();
      accepted.parse(result);
      clearForm();
      status.textContent =
        'Respuesta cifrada guardada en el buzón. El host debe importarla y confirmar el alta.';
    } catch {
      if (id === serial)
        status.textContent =
          'No se ha confirmado el envío. Si el reto sigue vigente, reintenta el envío al buzón.';
    } finally {
      if (id === serial) busy = read.disabled = send.disabled = false;
    }
  };

  challengeBox.addEventListener('input', reset);
  element('admin-cancel').addEventListener('click', reset);
  window.addEventListener('pagehide', clearForm);
  return clearForm;
}
