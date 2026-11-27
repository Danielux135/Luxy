import {
  canonicalPublicKey,
  confirmationWords,
  fromBase64Url,
  hashBody,
  PAIRING_CODE_TTL_MS,
  pairConfirmParts,
  parseQrPayload,
  requestParts,
  signWebCrypto,
  toBase64Url,
} from '@luxy/remote-crypto';
import { z } from 'zod';
import type { Pairing, ViewerIdentity } from './store.js';

export class ViewerGatewayChanged extends Error {
  constructor() {
    super('El gateway del visor ha cambiado. Cierra esta pestaña y vuelve a abrir el visor desde Luxy.');
  }
}

function pageGateway(): string {
  const gateway = document.querySelector<HTMLMetaElement>('meta[name="luxy-viewer-gateway"]')?.content;
  if (!gateway || !gateway.startsWith('https://') || new URL(gateway).origin !== gateway) {
    throw new ViewerGatewayChanged();
  }
  return gateway;
}

export async function api(
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<unknown> {
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    cache: 'no-store',
    credentials: 'omit',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
      'x-luxy-viewer-gateway': pageGateway(),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(18000),
  });
  if (response.status === 409 && response.headers.get('x-luxy-viewer-stale') === '1') {
    throw new ViewerGatewayChanged();
  }
  if (!response.ok) throw new Error('El gateway ha respondido con HTTP ' + response.status + '.');
  return response.json();
}

export async function loadViewerGateway(): Promise<string> {
  const gateway = pageGateway();
  z.object({ gateway: z.literal(gateway) }).parse(await api('/config.json'));
  return gateway;
}

/** El visor de Windows usa el servidor del propio equipo. En Android por USB el servidor corre en el portátil. */
export function usesWindowsViewerServer(): boolean {
  const { userAgentData, platform } = navigator as Navigator & { userAgentData?: { platform?: string } };
  return userAgentData?.platform ? userAgentData.platform === 'Windows' : /^Win(?:32|64)$/i.test(platform);
}

/** El servidor local consulta su salida IPv4 en el gateway configurado por Luxy. */
export async function readDirectIPv4(): Promise<string | null> {
  try {
    const data = z.object({ address: z.string().ip({ version: 'v4' }).nullable() }).parse(
      await api('/direct-ipv4.json'),
    );
    return data.address;
  } catch {
    return null;
  }
}

export async function signedPost(
  identity: ViewerIdentity,
  deviceId: string,
  path: string,
  body: unknown,
  beforeSend?: () => void,
): Promise<unknown> {
  const timestamp = Date.now();
  const nonce = crypto.randomUUID();
  const parts = requestParts('POST', path, await hashBody(JSON.stringify(body)), {
    deviceId,
    timestamp,
    nonce,
  });
  const signature = toBase64Url(
    await signWebCrypto(identity.privateKey, 'luxy.auth.challenge.v1', parts),
  );
  beforeSend?.();
  return api(path, body, {
    'x-luxy-device': deviceId,
    'x-luxy-timestamp': String(timestamp),
    'x-luxy-nonce': nonce,
    'x-luxy-signature': signature,
  });
}

export function readInvitation(raw: string, gateway: string) {
  const parsed = parseQrPayload(raw);
  if (!parsed.ok) throw new Error(parsed.detail);
  const url = new URL(parsed.gatewayUrl);
  if (
    url.origin !== gateway ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'El origen del gateway en la invitación difiere del que configuraste al abrir el visor.',
    );
  }
  return parsed;
}

export async function claimInvitation(
  raw: string,
  name: string,
  gateway: string,
  identity: ViewerIdentity,
) {
  const qr = /^\d{8}$/.test(raw) ? null : readInvitation(raw, gateway);
  const code = qr?.code ?? raw;
  const signature = toBase64Url(
    await signWebCrypto(identity.privateKey, 'luxy.pair.claim.v1', [code, identity.publicKey]),
  );
  const response = z
    .object({
      state: z.literal('claimed'),
      hostDeviceId: z.string().uuid(),
      hostPublicKey: z.string().max(90),
      hostName: z.string().min(1).max(64),
    })
    .parse(
      await api('/api/remote/pair/claim', {
        code,
        name,
        kind: 'web',
        publicKey: identity.publicKey,
        signature,
      }),
    );
  const hostKey = canonicalPublicKey(response.hostPublicKey);
  if (
    !hostKey ||
    hostKey !== response.hostPublicKey ||
    (qr && toBase64Url(qr.desktopPublicKey) !== hostKey)
  ) {
    throw new Error('La clave del host es inválida o difiere de la invitación.');
  }
  return {
    code,
    expiresAt: qr?.expiresAt ?? Date.now() + PAIRING_CODE_TTL_MS,
    hostId: response.hostDeviceId,
    hostKey,
    name: qr?.desktopName ?? response.hostName,
    words: confirmationWords(fromBase64Url(hostKey), fromBase64Url(identity.publicKey)).join(' · '),
  };
}
export type Pending = Awaited<ReturnType<typeof claimInvitation>>;

const pairState = z.object({
  state: z.enum(['claimed', 'confirmed', 'expired', 'used', 'rejected']),
  deviceId: z.string().uuid().nullish(),
  hostDeviceId: z.string().uuid().optional(),
  claimantPublicKey: z.string().nullish(),
  hostPublicKey: z.string().optional(),
});

export async function finishPairing(
  pending: Pending,
  identity: ViewerIdentity,
  accept: boolean,
): Promise<Pairing | null> {
  if (Date.now() >= pending.expiresAt) throw new Error('La invitación ha caducado.');
  const parts = pairConfirmParts(pending.code, pending.hostKey, identity.publicKey, accept);
  const signature = toBase64Url(
    await signWebCrypto(identity.privateKey, 'luxy.pair.confirm.v1', parts),
  );
  let state = pairState.parse(
    await api('/api/remote/pair/confirm', {
      code: pending.code,
      side: 'claimant',
      accepted: accept,
      signature,
    }),
  );
  if (!accept) return null;
  while (state.state === 'claimed' && Date.now() < pending.expiresAt) {
    await new Promise((resolve) => setTimeout(resolve, 1300));
    state = pairState.parse(await api('/api/remote/pair/' + pending.code + '/state'));
    if (state.claimantPublicKey !== identity.publicKey)
      throw new Error('Ha cambiado la identidad del controlador.');
  }
  if (
    state.state !== 'confirmed' ||
    !state.deviceId ||
    state.hostDeviceId !== pending.hostId ||
    (state.hostPublicKey !== undefined && state.hostPublicKey !== pending.hostKey)
  ) {
    throw new Error('Los equipos no han completado la confirmación con las identidades esperadas.');
  }
  return {
    deviceId: state.deviceId,
    hostId: pending.hostId,
    hostKey: pending.hostKey,
    name: pending.name,
  };
}
