import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import console from 'node:console';
import { generateIdentity, toBase64Url } from '../dist/identity.js';
import { AdminIntentDiagnostic, signDiagnosticIntent } from '../dist/admin-intent-diagnostic.js';

const origin = 'http://localhost';
const pair = generateIdentity();
const authenticator = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const identities = { host: randomUUID(), admin: randomUUID(), target: randomUUID() };
const activeSession = randomUUID();
const grant = {
  ...identities,
  activeSession,
  grantId: randomUUID(),
  pairKey: toBase64Url(pair.publicKey),
  targetKey: toBase64Url(generateIdentity().publicKey),
  credentialId: randomBytes(24).toString('base64url'),
  spki: authenticator.publicKey.export({ format: 'der', type: 'spki' }).toString('base64url'),
};

// Vector de WebAuthn generado en memoria por software. Ningún autenticador físico participa.
const hash = (bytes) => createHash('sha256').update(bytes).digest();
function assertion(challenge) {
  const client = Buffer.from(
    JSON.stringify({ type: 'webauthn.get', origin, challenge, crossOrigin: false }),
  );
  const auth = Buffer.alloc(37);
  hash('localhost').copy(auth);
  auth[32] = 0x05;
  return {
    credentialId: grant.credentialId,
    clientDataJSON: client.toString('base64url'),
    authenticatorData: auth.toString('base64url'),
    signature: sign(
      'sha256',
      Buffer.concat([auth, hash(client)]),
      authenticator.privateKey,
    ).toString('base64url'),
  };
}
let enabled = true;
const diagnostic = new AdminIntentDiagnostic(origin, () => (enabled ? grant : null));
const cut = { ...identities, action: 'cut', session: activeSession };
const revoke = { ...identities, action: 'revoke' };
function request(intent) {
  const issued = diagnostic.issue(intent);
  const proof = {
    pairSignature: signDiagnosticIntent(pair.privateKey, intent, issued),
    assertion: assertion(issued.challenge),
  };
  return { issued, proof };
}
for (const intent of [cut, revoke]) {
  const { issued, proof } = request(intent);
  assert.equal(await diagnostic.check(issued.id, intent, proof), true);
  assert.equal(await diagnostic.check(issued.id, intent, proof), false);
}
const altered = request(cut);
assert.equal(
  await diagnostic.check(altered.issued.id, { ...cut, target: randomUUID() }, altered.proof),
  false,
);
const withdrawn = request(revoke);
const verifying = diagnostic.check(withdrawn.issued.id, revoke, withdrawn.proof);
enabled = false;
assert.equal(await verifying, false);
console.log(
  'Dos intenciones verificadas con claves de prueba independientes y dos repeticiones rechazadas. ' +
    'También se rechazaron un cambio de destino y una retirada del rol durante la verificación. ' +
    'Factor simulado en memoria. El ensayo terminó con cero cambios en sesiones y aparatos.',
);
