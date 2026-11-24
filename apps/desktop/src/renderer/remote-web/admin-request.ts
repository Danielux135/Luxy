import {
  ADMIN_ENROLLMENT_ORIGIN,
  createAdminRequest,
  verifyAdminRequest,
  verifyAdminRequestSeen,
  type AdminEnrollmentPins,
  type AdminRequest,
} from '@luxy/remote-crypto';
import { z } from 'zod';
import { signedPost } from './gateway.js';
import type { Pairing, ViewerIdentity } from './store.js';

const path = '/api/remote/admin/requests';
const refSchema = z
  .object({
    id: z.string().uuid(),
    signature: z
      .string()
      .length(86)
      .regex(/^[A-Za-z0-9_-]+$/),
    expiresAt: z.number().int().positive().safe(),
  })
  .strict();
type Reference = z.infer<typeof refSchema>;
const readSchema = z
  .object({
    packet: z.object({ request: z.unknown(), seen: z.unknown().nullable() }).strict().nullable(),
  })
  .strict();
const accepted = z.object({ ok: z.literal(true) }).strict();

export function bindAdminRequest(
  element: <T extends HTMLElement>(id: string) => T,
  gateway: string,
  identity: ViewerIdentity,
  getPair: () => Pairing | null,
): () => void {
  const target = element<HTMLInputElement>('notice-target');
  const action = element<HTMLSelectElement>('notice-action');
  const publish = element<HTMLButtonElement>('notice-publish');
  const read = element<HTMLButtonElement>('notice-read');
  const cancel = element<HTMLButtonElement>('notice-cancel');
  const status = element('notice-status');
  let reference: Reference | null = null;
  let request: AdminRequest | null = null;
  let storageKey = '';
  let monotonicDeadline = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let busy = false;
  let retry = false;

  function render() {
    target.disabled = busy || !!reference;
    action.disabled = busy || !!reference;
    publish.hidden = !!reference && !(retry && request);
    publish.disabled = busy;
    publish.textContent = reference ? 'Reintentar envío' : 'Pedir reto';
    read.hidden = cancel.hidden = !reference;
    read.disabled = cancel.disabled = busy;
  }

  function reset() {
    generation++;
    clearTimeout(timer);
    if (storageKey) {
      try {
        sessionStorage.removeItem(storageKey);
      } catch {
        /* El seguimiento en esta pestaña sigue funcionando. */
      }
    }
    storageKey = '';
    request = reference = null;
    retry = busy = false;
    target.value = '';
    action.value = 'cut';
    status.textContent = '';
    render();
  }

  function expired() {
    reset();
    status.textContent = 'La petición ha caducado. Puedes pedir un reto nuevo.';
  }

  function startClock(ref: Reference) {
    const remaining = ref.expiresAt - Date.now();
    if (remaining <= 0 || remaining > 120_000) {
      expired();
      return;
    }
    monotonicDeadline = performance.now() + remaining;
    clearTimeout(timer);
    timer = setTimeout(expired, remaining);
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

  function key(p: AdminEnrollmentPins) {
    return (
      'luxy.admin-request.v1:' +
      JSON.stringify([p.gatewayOrigin, p.hostId, p.peerId, p.hostKey, p.peerKey])
    );
  }

  function guard(id: number, p: AdminEnrollmentPins) {
    if (id !== generation) throw new Error();
    if (key(pins()) !== key(p)) {
      reset();
      throw new Error();
    }
    if (
      reference &&
      (Date.now() >= reference.expiresAt ||
        performance.now() >= monotonicDeadline ||
        Date.now() < reference.expiresAt - 120_000)
    ) {
      expired();
      throw new Error();
    }
  }

  try {
    storageKey = key(pins());
    const saved = sessionStorage.getItem(storageKey);
    if (saved && saved.length <= 300) {
      reference = refSchema.parse(JSON.parse(saved));
      status.textContent = 'Consulta el buzón para comprobar la recepción de tu petición.';
      startClock(reference);
    }
  } catch {
    /* Sin referencia verificable se puede iniciar una petición desde el par actual. */
  }
  render();

  async function perform(op: 'publish' | 'read' | 'clear') {
    if (busy || (!reference && op !== 'publish')) return;
    const id = ++generation;
    busy = true;
    render();
    try {
      const p = pins();
      const currentKey = key(p);
      if (reference && currentKey !== storageKey) {
        reset();
        return;
      }
      const check = () => guard(id, p);
      check();
      const body = { peerDeviceId: p.hostId, op };
      if (op === 'publish') {
        if (!reference) {
          const targetId = z.string().uuid().parse(target.value.trim().toLowerCase());
          const chosen = z.enum(['cut', 'revoke']).parse(action.value);
          if (targetId === p.hostId || targetId === p.peerId) throw new Error();
          const created = await createAdminRequest(p, targetId, chosen, identity.privateKey);
          check();
          request = created;
          reference = {
            id: created.id,
            signature: created.signature,
            expiresAt: created.expiresAt,
          };
          storageKey = currentKey;
          retry = true;
          try {
            sessionStorage.setItem(storageKey, JSON.stringify(reference));
          } catch {
            /* Queda en memoria. */
          }
          startClock(reference);
        }
        if (!request || !retry) return;
        check();
        const ack = await signedPost(identity, p.peerId, path, { ...body, request }, check);
        check();
        accepted.parse(ack);
        retry = false;
        status.textContent = 'Petición pendiente de recogida por el host.';
      } else if (op === 'clear') {
        const ack = await signedPost(
          identity,
          p.peerId,
          path,
          { ...body, id: reference!.id },
          check,
        );
        check();
        accepted.parse(ack);
        reset();
        status.textContent = 'Petición retirada del buzón.';
      } else {
        const response = await signedPost(identity, p.peerId, path, body, check);
        check();
        const { packet } = readSchema.parse(response);
        if (!packet) {
          retry = !!request;
          status.textContent = request
            ? 'El buzón no devuelve tu petición. Puedes reintentar el envío o retirarla.'
            : 'El buzón no devuelve tu petición. Puedes retirar la referencia antes de pedir otro reto.';
          return;
        }
        const received = verifyAdminRequest(packet.request, p);
        if (!received) throw new Error();
        if (received.id !== reference!.id) {
          status.textContent =
            'El buzón contiene otra petición. Se conserva la referencia de la tuya.';
          return;
        }
        if (
          received.signature !== reference!.signature ||
          received.expiresAt !== reference!.expiresAt
        )
          throw new Error();
        if (packet.seen !== null && !verifyAdminRequestSeen(packet.seen, received, p))
          throw new Error();
        request = received;
        retry = false;
        target.value = received.targetId;
        action.value = received.action;
        status.textContent =
          packet.seen === null
            ? 'Petición pendiente de recogida por el host.'
            : 'El host firmó la recepción de la petición de ' +
              (received.action === 'cut' ? 'corte' : 'revocación') +
              ' para ' +
              received.targetId +
              '. La operación sigue sin autorizar.';
      }
    } catch {
      if (id === generation)
        status.textContent =
          op === 'publish' && !reference
            ? 'Comprueba el emparejamiento y el UUID de otro aparato.'
            : 'No se pudo confirmar esta petición. Consulta el buzón mientras siga vigente.';
    } finally {
      if (id === generation) {
        busy = false;
        render();
      }
    }
  }

  publish.onclick = () => perform('publish');
  read.onclick = () => perform('read');
  cancel.onclick = () => perform('clear');
  window.addEventListener('pagehide', () => {
    generation++;
    busy = false;
    render();
  });
  return reset;
}
