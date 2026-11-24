/* global document, navigator, fetch, atob, btoa, location, PublicKeyCredential */
const register = document.getElementById('register');
const verify = document.getElementById('verify');
const clear = document.getElementById('clear');
const status = document.getElementById('status');
let enrolled = false;
function read(value) {
  const s = value.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
}
function encode(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}
async function post(path, data = {}) {
  const result = await fetch(path, {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!result.ok) throw new Error('El verificador local rechazó el intento.');
  return result.json();
}
async function run(action) {
  register.disabled = verify.disabled = clear.disabled = true;
  try {
    await action();
  } catch (error) {
    status.textContent =
      error.name === 'NotAllowedError'
        ? 'El autenticador no completó la operación.'
        : error.message;
  } finally {
    register.disabled = false;
    verify.disabled = clear.disabled = !enrolled;
  }
}
register.onclick = () =>
  run(async () => {
    enrolled = false;
    const options = await post('/start');
    const credential = await navigator.credentials.create({
      publicKey: {
        rp: { id: location.hostname, name: 'Diagnóstico local de Luxy' },
        user: { id: read(options.user), name: 'Prueba local', displayName: 'Prueba local de Luxy' },
        challenge: read(options.challenge),
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        timeout: 60000,
        attestation: 'none',
        authenticatorSelection: { userVerification: 'required', residentKey: 'discouraged' },
      },
    });
    const resp = credential?.response;
    const key = resp?.getPublicKey?.();
    if (!key) throw new Error('El navegador no facilita una clave pública de prueba P-256.');
    await post('/register', {
      credentialId: encode(credential.rawId),
      spki: encode(key),
      algorithm: resp.getPublicKeyAlgorithm(),
      clientDataJSON: encode(resp.clientDataJSON),
      authenticatorData: encode(resp.getAuthenticatorData()),
    });
    enrolled = true;
    status.textContent = 'Credencial de prueba preparada. Pulsa «Verificar un intento».';
  });
verify.onclick = () =>
  run(async () => {
    const attempt = await post('/challenge');
    const credential = await navigator.credentials.get({
      publicKey: {
        rpId: location.hostname,
        challenge: read(attempt.challenge),
        userVerification: 'required',
        timeout: 60000,
        allowCredentials: [{ type: 'public-key', id: read(attempt.credentialId) }],
      },
    });
    if (!credential) throw new Error('El autenticador no devolvió la aserción.');
    const response = credential.response;
    await post('/verify', {
      id: attempt.id,
      assertion: {
        credentialId: encode(credential.rawId),
        authenticatorData: encode(response.authenticatorData),
        clientDataJSON: encode(response.clientDataJSON),
        signature: encode(response.signature),
      },
    });
    status.textContent =
      'El verificador local comprobó firma, reto de este intento, presencia y verificación de usuario.';
  });
clear.onclick = () =>
  run(async () => {
    await post('/clear');
    enrolled = false;
    status.textContent = 'Datos de la prueba borrados de este proceso.';
  });
if (typeof PublicKeyCredential === 'undefined') {
  register.disabled = true;
  status.textContent = 'Este navegador no ofrece WebAuthn en el origen actual.';
}
