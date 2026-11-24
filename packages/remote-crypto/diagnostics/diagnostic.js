/* global document, navigator, fetch, atob, btoa, location, PublicKeyCredential */
const registerPlatform = document.getElementById('register-platform');
const register = document.getElementById('register');
const verify = document.getElementById('verify');
const clear = document.getElementById('clear');
const status = document.getElementById('status');
let enrollment = null;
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
  registerPlatform.disabled = register.disabled = verify.disabled = clear.disabled = true;
  try {
    await action();
  } catch (error) {
    status.textContent =
      error.name === 'NotAllowedError'
        ? 'El autenticador no completó la operación. Si la cancelaste o se agotó el tiempo, puedes reintentar.'
        : error.message;
  } finally {
    registerPlatform.disabled = register.disabled = false;
    verify.disabled = clear.disabled = !enrollment;
  }
}
function requireIntegratedCredential(credential) {
  if (credential?.authenticatorAttachment === 'cross-platform') {
    throw new Error(
      'El navegador devolvió un autenticador externo. Repite la prueba en este equipo.',
    );
  }
}
function startRegistration(platformOnly) {
  return run(async () => {
    if (
      platformOnly &&
      typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
    ) {
      if (!(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())) {
        const previous = enrollment ? ' Sigue seleccionada la credencial de prueba anterior.' : '';
        throw new Error(
          'El navegador no encuentra un autenticador integrado disponible. En Windows, compruébalo desde Edge o Chrome y revisa Configuración > Cuentas > Opciones de inicio de sesión.' +
            previous,
        );
      }
    }
    enrollment = null;
    const options = await post('/start');
    const credential = await navigator.credentials.create({
      publicKey: {
        rp: { id: location.hostname, name: 'Diagnóstico local de Luxy' },
        user: { id: read(options.user), name: 'Prueba local', displayName: 'Prueba local de Luxy' },
        challenge: read(options.challenge),
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        timeout: 60000,
        attestation: 'none',
        authenticatorSelection: {
          userVerification: 'required',
          residentKey: 'discouraged',
          ...(platformOnly && { authenticatorAttachment: 'platform' }),
        },
        ...(platformOnly && { hints: ['client-device'] }),
      },
    });
    if (platformOnly) requireIntegratedCredential(credential);
    const resp = credential?.response;
    const key = resp?.getPublicKey?.();
    if (!key) throw new Error('El navegador no facilita una clave pública de prueba P-256.');
    const credentialId = encode(credential.rawId);
    await post('/register', {
      credentialId,
      spki: encode(key),
      algorithm: resp.getPublicKeyAlgorithm(),
      clientDataJSON: encode(resp.clientDataJSON),
      authenticatorData: encode(resp.getAuthenticatorData()),
    });
    enrollment = { credentialId, platformOnly };
    status.textContent = 'Credencial de prueba preparada. Pulsa «Verificar un intento».';
  });
}
registerPlatform.onclick = () => startRegistration(true);
register.onclick = () => startRegistration(false);
verify.onclick = () =>
  run(async () => {
    if (!enrollment) throw new Error('Crea primero una credencial de prueba.');
    const { credentialId, platformOnly } = enrollment;
    const attempt = await post('/challenge');
    if (attempt.credentialId !== credentialId) {
      throw new Error('La credencial del proceso ha cambiado. Crea otra credencial de prueba.');
    }
    const credential = await navigator.credentials.get({
      publicKey: {
        rpId: location.hostname,
        challenge: read(attempt.challenge),
        userVerification: 'required',
        timeout: 60000,
        allowCredentials: [
          {
            type: 'public-key',
            id: read(credentialId),
            ...(platformOnly && { transports: ['internal'] }),
          },
        ],
        ...(platformOnly && { hints: ['client-device'] }),
      },
    });
    if (!credential) throw new Error('El autenticador no devolvió la aserción.');
    if (platformOnly) requireIntegratedCredential(credential);
    if (encode(credential.rawId) !== credentialId) {
      throw new Error('El navegador devolvió una credencial distinta. Repite la prueba.');
    }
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
    enrollment = null;
    status.textContent = 'Datos de la prueba borrados de este proceso.';
  });
if (
  typeof PublicKeyCredential === 'undefined' ||
  !navigator.credentials?.create ||
  !navigator.credentials.get
) {
  registerPlatform.disabled = register.disabled = true;
  status.textContent = 'Este navegador no ofrece WebAuthn en el origen actual.';
}
