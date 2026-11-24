import {
  ADMIN_ENROLLMENT_ORIGIN,
  ADMIN_ENROLLMENT_RESPONSE_CONTEXT,
  adminEnrollmentResponseParts,
  fromBase64Url,
  signWebCrypto,
  toBase64Url,
  verifyAdminEnrollmentChallenge,
  type AdminEnrollmentChallenge,
  type AdminEnrollmentResponse,
} from '@luxy/remote-crypto';
import type { Pairing, ViewerIdentity } from './store.js';

const challengeLimit = 4096;
const responseLimit = 32768;

function bytes(value: ArrayBuffer, max: number): string {
  if (!value.byteLength || value.byteLength > max) throw new Error();
  return toBase64Url(new Uint8Array(value));
}

function publicCredential(credential: Credential | null): PublicKeyCredential {
  if (!credential || credential.type !== 'public-key' || !('rawId' in credential))
    throw new Error();
  return credential as PublicKeyCredential;
}

export function bindAdminEnrollment(
  element: <T extends HTMLElement>(id: string) => T,
  gateway: string,
  identity: ViewerIdentity,
  getPair: () => Pairing | null,
): void {
  const challengeBox = element<HTMLTextAreaElement>('admin-challenge');
  const create = element<HTMLButtonElement>('admin-create');
  const confirm = element<HTMLButtonElement>('admin-confirm');
  const cancel = element<HTMLButtonElement>('admin-cancel');
  const result = element('admin-result');
  const response = element<HTMLTextAreaElement>('admin-response');
  const status = element('admin-status');
  challengeBox.maxLength = challengeLimit;

  let challenge: AdminEnrollmentChallenge | null = null;
  let registration: { credentialId: string; spki: string } | null = null;
  let active: AbortController | null = null;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  let deadline = 0;

  function reset() {
    active?.abort();
    active = null;
    clearTimeout(expiry);
    challenge = null;
    registration = null;
    response.value = '';
    result.hidden = true;
    confirm.hidden = true;
    confirm.disabled = false;
    cancel.hidden = true;
    create.disabled = false;
    status.textContent = '';
  }

  function trusted(raw: unknown) {
    const pair = getPair();
    if (
      !pair ||
      location.origin !== ADMIN_ENROLLMENT_ORIGIN ||
      (challenge && performance.now() >= deadline)
    )
      return null;
    return verifyAdminEnrollmentChallenge(raw, {
      hostId: pair.hostId,
      peerId: pair.deviceId,
      hostKey: pair.hostKey,
      peerKey: identity.publicKey,
      gatewayOrigin: gateway,
      controllerOrigin: location.origin,
    });
  }

  function expired() {
    reset();
    status.textContent = 'El reto ha caducado. Prepara otro en el host.';
  }

  function current(operation: AbortController): AdminEnrollmentChallenge {
    if (active !== operation || !challenge || !trusted(challenge)) throw new Error();
    return challenge;
  }

  // Un gesto inicia la creación y otro la aserción. Así ambos diálogos parten de un clic local.
  create.onclick = async () => {
    if (active || registration) return;
    reset();
    if (
      location.origin !== ADMIN_ENROLLMENT_ORIGIN ||
      !window.isSecureContext ||
      !navigator.credentials?.create
    ) {
      status.textContent =
        'Abre el visor en http://localhost:47831 y empareja allí el controlador para usar el autenticador.';
      return;
    }
    const operation = new AbortController();
    active = operation;
    try {
      if (challengeBox.value.length > challengeLimit) throw new Error();
      const checked = trusted(JSON.parse(challengeBox.value));
      if (!checked) throw new Error();
      challenge = checked;
      deadline = performance.now() + (checked.expiresAt - Date.now());
      create.disabled = true;
      cancel.hidden = false;
      expiry = setTimeout(expired, checked.expiresAt - Date.now());
      status.textContent = 'Crea una credencial para cortes y revocaciones en el autenticador.';
      const credential = publicCredential(
        await navigator.credentials.create({
          signal: operation.signal,
          publicKey: {
            rp: { id: 'localhost', name: 'Luxy Remote' },
            user: {
              id: crypto.getRandomValues(new Uint8Array(32)),
              name: 'Cortes y revocaciones de Luxy',
              displayName: 'Cortes y revocaciones de Luxy',
            },
            challenge: Uint8Array.from(fromBase64Url(checked.createChallenge)),
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
            authenticatorSelection: { userVerification: 'required', residentKey: 'discouraged' },
            attestation: 'none',
            timeout: checked.expiresAt - Date.now(),
          },
        }),
      );
      current(operation);
      const attestation = credential.response as AuthenticatorAttestationResponse;
      const key = attestation.getPublicKey?.();
      if (!key || attestation.getPublicKeyAlgorithm() !== -7) throw new Error();
      registration = { credentialId: bytes(credential.rawId, 1023), spki: bytes(key, 256) };
      confirm.hidden = false;
      status.textContent =
        'Credencial creada. Verifica su posesión para preparar la respuesta al host.';
    } catch {
      if (active !== operation) return;
      reset();
      status.textContent =
        'No se pudo preparar la credencial. Comprueba el reto, su vigencia y el autenticador.';
    } finally {
      if (active === operation) active = null;
    }
  };

  confirm.onclick = async () => {
    if (active || !registration || !challenge) return;
    const operation = new AbortController();
    active = operation;
    const pin = registration;
    confirm.disabled = true;
    try {
      const checked = current(operation);
      const credential = publicCredential(
        await navigator.credentials.get({
          signal: operation.signal,
          publicKey: {
            rpId: 'localhost',
            userVerification: 'required',
            allowCredentials: [
              { type: 'public-key', id: Uint8Array.from(fromBase64Url(pin.credentialId)) },
            ],
            challenge: Uint8Array.from(fromBase64Url(checked.getChallenge)),
            timeout: checked.expiresAt - Date.now(),
          },
        }),
      );
      current(operation);
      const credentialId = bytes(credential.rawId, 1023);
      if (credentialId !== pin.credentialId) throw new Error();
      const assertion = credential.response as AuthenticatorAssertionResponse;
      const proof = {
        version: 1 as const,
        id: checked.id,
        ...pin,
        assertion: {
          credentialId,
          authenticatorData: bytes(assertion.authenticatorData, 48),
          clientDataJSON: bytes(assertion.clientDataJSON, 6144),
          signature: bytes(assertion.signature, 96),
        },
      };
      const pairSignature = toBase64Url(
        await signWebCrypto(
          identity.privateKey,
          ADMIN_ENROLLMENT_RESPONSE_CONTEXT,
          adminEnrollmentResponseParts(checked, proof),
        ),
      );
      current(operation);
      const signed: AdminEnrollmentResponse = { ...proof, pairSignature };
      const raw = JSON.stringify(signed);
      if (raw.length > responseLimit) throw new Error();
      response.value = raw;
      result.hidden = false;
      registration = null;
      confirm.hidden = true;
      status.textContent =
        'Copia la respuesta y pégala en «Acreditación para cortes y revocaciones» del host para confirmar el alta.';
    } catch {
      if (active !== operation) return;
      reset();
      status.textContent =
        'No se pudo verificar y firmar la respuesta. Prepara un nuevo reto en el host.';
    } finally {
      if (active === operation) {
        active = null;
        confirm.disabled = false;
      }
    }
  };

  response.oncopy = (event) => {
    if (!challenge || !trusted(challenge)) {
      event.preventDefault();
      expired();
    }
  };
  challengeBox.oninput = reset;
  cancel.onclick = () => {
    reset();
    challengeBox.value = '';
    status.textContent = 'Preparación cancelada en este visor.';
  };
  window.addEventListener('pagehide', reset);
}
