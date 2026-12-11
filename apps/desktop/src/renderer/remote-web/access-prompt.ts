import { fromBase64Url, toBase64Url } from '@luxy/remote-crypto';
import type {
  RemoteAccessChallenge,
  RemoteAccessFactor,
  RemoteAccessProof,
} from '@luxy/remote-protocol';

export type AccessResponse = Pick<RemoteAccessProof, 'assertion' | 'credentialId' | 'spki'>;

function encoded(buffer: ArrayBuffer, max: number) {
  if (!buffer.byteLength || buffer.byteLength > max) throw new Error();
  return toBase64Url(new Uint8Array(buffer));
}
function credential(value: Credential | null): PublicKeyCredential {
  if (value?.type !== 'public-key' || !('rawId' in value)) throw new Error();
  return value as PublicKeyCredential;
}
const bytes = (value: string) => Uint8Array.from(fromBase64Url(value));
const rightNames: Record<string, string> = {
  view: 'pantalla',
  control: 'ratón y teclado',
  audio: 'sonido',
};

export function bindAccessPrompt(element: <T extends HTMLElement>(id: string) => T) {
  const panel = element('access-prompt');
  const details = element('access-rights');
  const action = element<HTMLButtonElement>('access-verify');
  const cancel = element<HTMLButtonElement>('access-cancel');
  let attempt: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function reset() {
    attempt?.abort();
    attempt = undefined;
    clearTimeout(timer);
    panel.hidden = true;
    action.onclick = cancel.onclick = null;
  }

  return {
    reset,
    show(
      challenge: RemoteAccessChallenge,
      hostName: string,
      submit: (response: AccessResponse) => Promise<void>,
      stop: (reason: string) => void,
    ) {
      reset();
      if (
        !window.isSecureContext ||
        !navigator.credentials?.create ||
        !navigator.credentials?.get
      ) {
        stop(
          'Windows Hello no está disponible en este visor. Puedes solicitar una sesión atendida.',
        );
        return;
      }
      const operation = new AbortController();
      attempt = operation;
      const deadline = performance.now() + challenge.expiresAt - Date.now();
      const remaining = () =>
        Math.min(challenge.expiresAt - Date.now(), deadline - performance.now());
      const valid = () => attempt === operation && remaining() > 0;
      const end = (reason: string) => {
        if (attempt === operation) {
          reset();
          stop(reason);
        }
      };
      timer = setTimeout(
        () => end('El reto de Windows Hello ha caducado. Vuelve a conectar.'),
        Math.max(0, remaining()),
      );
      let factor: RemoteAccessFactor | null = challenge.factor;
      const rights = challenge.ceiling
        .filter((cap) => challenge.mode === 'enroll' || challenge.requested.includes(cap))
        .map((cap) => rightNames[cap])
        .join(', ');
      details.textContent =
        challenge.mode === 'enroll'
          ? hostName +
            ' autoriza este aparato para futuras conexiones con Windows Hello. Podrás conectar sin otra confirmación en el equipo remoto. Permisos: ' +
            rights +
            '.'
          : 'Verifica tu identidad para conectar con ' +
            hostName +
            '. Permisos para esta sesión: ' +
            rights +
            '.';
      action.textContent = factor
        ? 'Verificar con Windows Hello'
        : 'Crear credencial de Windows Hello';
      action.disabled = false;
      panel.hidden = false;
      cancel.onclick = () =>
        end('Verificación cancelada. Puedes volver a conectar o solicitar una sesión atendida.');
      action.onclick = async () => {
        if (!valid() || action.disabled) return;
        action.disabled = true;
        try {
          if (!factor) {
            if (challenge.mode !== 'enroll' || !challenge.createChallenge) throw new Error();
            const created = credential(
              await navigator.credentials.create({
                signal: operation.signal,
                publicKey: {
                  rp: { id: 'localhost', name: 'Luxy Remote' },
                  challenge: bytes(challenge.createChallenge),
                  user: {
                    id: crypto.getRandomValues(new Uint8Array(32)),
                    name: hostName,
                    displayName: 'Luxy Remote · ' + hostName,
                  },
                  authenticatorSelection: {
                    authenticatorAttachment: 'platform',
                    userVerification: 'required',
                    residentKey: 'discouraged',
                  },
                  pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
                  timeout: remaining(),
                  attestation: 'none',
                },
              }),
            );
            if (!valid()) return;
            const attestation = created.response as AuthenticatorAttestationResponse;
            const spki = attestation.getPublicKey?.();
            if (!spki || attestation.getPublicKeyAlgorithm() !== -7) throw new Error();
            factor = { credentialId: encoded(created.rawId, 1023), spki: encoded(spki, 192) };
            action.textContent = 'Confirmar credencial con Windows Hello';
            action.disabled = false;
            return;
          }
          const result = credential(
            await navigator.credentials.get({
              signal: operation.signal,
              publicKey: {
                challenge: bytes(challenge.challenge),
                rpId: 'localhost',
                userVerification: 'required',
                allowCredentials: [
                  { type: 'public-key', id: bytes(factor.credentialId), transports: ['internal'] },
                ],
                timeout: remaining(),
              },
            }),
          );
          if (!valid()) return;
          const credentialId = encoded(result.rawId, 1023);
          if (credentialId !== factor.credentialId) throw new Error();
          const response = result.response as AuthenticatorAssertionResponse;
          await submit({
            ...factor,
            assertion: {
              credentialId,
              authenticatorData: encoded(response.authenticatorData, 48),
              clientDataJSON: encoded(response.clientDataJSON, 6144),
              signature: encoded(response.signature, 96),
            },
          });
          if (attempt === operation) reset();
        } catch {
          end(
            'No se completó la verificación con Windows Hello. Puedes volver a conectar o solicitar una sesión atendida.',
          );
        }
      };
    },
  };
}
