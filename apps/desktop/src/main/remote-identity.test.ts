// pruebas del almacen de identidad remota.
//
// Lo que se protege: que el emparejamiento SOBREVIVA a reinicios (es el
// requisito central: escanear el QR una sola vez), que la clave privada nunca
// se escriba en claro, y que revocar sea efectivo e irreversible.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { generateIdentity, toBase64Url, fingerprint, fromBase64Url, sign, verify } from '@luxy/remote-crypto';
import {
  RemoteIdentityStore,
  remoteIdentityPath,
  type EncryptionBackend,
  type PairedDevice,
} from './remote-identity.js';

/**
 * cifrado falso pero REVERSIBLE y distinguible del texto plano.
 *
 * Invierte los bytes y antepone una marca. Asi una prueba puede comprobar que lo
 * escrito en disco NO es la clave en claro, cosa que un mock identidad no
 * permitiria detectar.
 */
function backendFalso(disponible = true): EncryptionBackend {
  return {
    isEncryptionAvailable: () => disponible,
    encryptString: (plain) => Buffer.concat([Buffer.from('DPAPI:'), Buffer.from(plain).reverse()]),
    decryptString: (encrypted) =>
      Buffer.from(encrypted.subarray('DPAPI:'.length)).reverse().toString(),
  };
}

let raiz: string;
let ruta: string;

beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'luxy-identidad-'));
  ruta = remoteIdentityPath(raiz);
});

afterEach(() => {
  rmSync(raiz, { recursive: true, force: true });
});

function dispositivo(overrides: Partial<PairedDevice> = {}): PairedDevice {
  const { publicKey } = generateIdentity();
  return {
    id: randomUUID(),
    name: 'Daniel-phone',
    kind: 'android',
    publicKey: toBase64Url(publicKey),
    fingerprint: fingerprint(publicKey),
    pairedAt: new Date().toISOString(),
    lastSeenAt: null,
    permissions: ['view', 'control'],
    unattended: false,
    requireBiometrics: false,
    revokedAt: null,
    ...overrides,
  };
}

describe('identidad del host y pares por origen', () => {
  const a = 'https://a.invalid', b = 'https://b.invalid';
  const reopen = (origin?: string) => {
    const store = new RemoteIdentityStore(remoteIdentityPath(raiz, origin), backendFalso());
    store.load();
    return store;
  };
  it('rechaza una concesión modificada en disco sin volver a firmarla al cambiar permisos', () => {
    const store = reopen(a);
    const peer = dispositivo();
    store.rememberHost(a, randomUUID());
    store.addDevice(peer);
    store.rememberAccess(peer.id, { credentialId: 'YWJj', spki: 'YWJj' }, ['view']);
    const file = remoteIdentityPath(raiz, a);
    const contents = JSON.parse(readFileSync(file, 'utf8'));
    contents.devices[0].remembered.permissions.push('control');
    writeFileSync(file, JSON.stringify(contents));
    const loaded = reopen(a);
    expect(loaded.rememberedAccess(peer.id)).toBeNull();
    loaded.setPermissions(peer.id, ['view', 'control']);
    expect(reopen(a).rememberedAccess(peer.id)).toBeNull();
  });
  it('sólo restaura la concesión del par confirmado y no vuelve a ampliar su techo', () => {
    const store = reopen(a);
    store.rememberHost(a, randomUUID());
    const first = dispositivo({ unattended: true });
    const second = dispositivo({ name: first.name });
    store.addDevice(first);
    store.addDevice(second);
    expect(store.rememberedAccess(first.id)).toBeNull();
    const factor = { credentialId: 'YWJj', spki: 'YWJj' };
    store.rememberAccess(first.id, factor, ['view', 'control']);
    const loaded = reopen(a);
    expect(loaded.rememberedAccess(first.id)).toMatchObject({ ...factor, permissions: ['view', 'control'] });
    expect(loaded.rememberedAccess(second.id)).toBeNull();
    loaded.setPermissions(first.id, ['view']);
    loaded.setPermissions(first.id, ['view', 'control']);
    expect(reopen(a).rememberedAccess(first.id)?.permissions).toEqual(['view']);
    loaded.setUnattended(first.id, false);
    expect(reopen(a).rememberedAccess(first.id)).toBeNull();
    expect(loaded.findDevice(first.id)?.revokedAt).toBeNull();
    loaded.rememberAccess(first.id, factor, ['view']);
    loaded.revokeDevice(first.id);
    expect(reopen(a).rememberedAccess(first.id)).toBeNull();
  });
  it('no deja elevar un grant recordado manipulando el disco', () => {
    const store = reopen(a);
    store.rememberHost(a, randomUUID());
    const device = dispositivo({ unattended: true });
    store.addDevice(device);
    // Control corriente recordado, sin permiso de administrador.
    store.rememberAccess(device.id, { credentialId: 'YWJj', spki: 'YWJj' }, ['view', 'control']);
    expect(reopen(a).rememberedAccess(device.id)).not.toHaveProperty('elevatedControl');
    // El flag va dentro de lo firmado: subirlo a mano invalida el grant entero.
    const file = remoteIdentityPath(raiz, a);
    const contents = JSON.parse(readFileSync(file, 'utf8'));
    contents.devices[0].remembered.elevatedControl = true;
    writeFileSync(file, JSON.stringify(contents));
    expect(reopen(a).rememberedAccess(device.id)).toBeNull();
  });
  it('guarda el control de administrador sólo con control, firmado, y lo retira al bajar el permiso', () => {
    const store = reopen(a);
    store.rememberHost(a, randomUUID());
    const device = dispositivo({ unattended: true });
    store.addDevice(device);
    const factor = { credentialId: 'YWJj', spki: 'YWJj' };
    // Pedir administrador sin conceder control no guarda nada elevado.
    store.rememberAccess(device.id, factor, ['view'], true);
    expect(reopen(a).rememberedAccess(device.id)).not.toHaveProperty('elevatedControl');
    store.setUnattended(device.id, false);
    // Con control y confirmación sí: firmado y persistente tras reabrir.
    store.rememberAccess(device.id, factor, ['view', 'control'], true);
    expect(reopen(a).rememberedAccess(device.id)?.elevatedControl).toBe(true);
    // Bajar el permiso por debajo de control retira también el de administrador.
    store.setPermissions(device.id, ['view']);
    const grant = reopen(a).rememberedAccess(device.id);
    expect(grant?.permissions).toEqual(['view']);
    expect(grant).not.toHaveProperty('elevatedControl');
  });
  it('un permiso con Hello se lee y se firma igual que antes de existir el control de administrador', () => {
    const store = reopen(a);
    store.rememberHost(a, randomUUID());
    const device = dispositivo();
    store.addDevice(device);
    store.rememberAccess(device.id, { credentialId: 'YWJj', spki: 'YWJj' }, ['view', 'control']);
    const file = remoteIdentityPath(raiz, a);
    const contents = JSON.parse(readFileSync(file, 'utf8'));
    const saved = contents.devices[0].remembered;
    // Campos y orden de la versión anterior, escritos aquí a mano: es su contrato, no el nuestro.
    expect(Object.keys(saved).sort()).toEqual(['credentialId', 'grantId', 'hostId', 'hostKey', 'origin',
      'peerId', 'peerKey', 'permissions', 'signature', 'spki', 'version']);
    const legacyParts = [String(saved.version), saved.grantId, saved.origin, saved.hostId, saved.hostKey, saved.peerId,
      saved.peerKey, saved.credentialId, saved.spki, ...saved.permissions];
    expect(verify(store.publicKey(), 'luxy.local.remembered-access.v1', legacyParts, fromBase64Url(saved.signature))).toBe(true);
    saved.signature = toBase64Url(sign(store.privateKey(), 'luxy.local.remembered-access.v1', legacyParts));
    writeFileSync(file, JSON.stringify(contents));
    expect(reopen(a).rememberedAccess(device.id)?.permissions).toEqual(['view', 'control']);
  });
  it('una retirada que no llega al archivo principal sigue retirada al reabrir', () => {
    const store = reopen(a);
    store.rememberHost(a, randomUUID());
    const device = dispositivo();
    store.addDevice(device);
    store.rememberAccess(device.id, null, ['view', 'control'], true);
    const file = remoteIdentityPath(raiz, a), before = readFileSync(file, 'utf8');
    // Una carpeta en su sitio impide sustituir el archivo, como otro programa que lo tenga abierto.
    rmSync(file);
    mkdirSync(file);
    expect(store.setUnattended(device.id, false)).toBe(true);
    expect(store.rememberedAccess(device.id)).toBeNull();
    expect(store.settleRetirements()).toBe(true);
    rmSync(file, { recursive: true });
    writeFileSync(file, before);
    expect(reopen(a).rememberedAccess(device.id)).toBeNull();
    expect(JSON.parse(readFileSync(file, 'utf8')).devices[0]).not.toHaveProperty('remembered');
    expect(readdirSync(raiz).filter(name => name.includes('.retired-'))).toEqual([]);
  });
  it('avisa si no puede guardar la retirada de ninguna forma y la termina al reintentar', () => {
    const store = reopen(a);
    store.rememberHost(a, randomUUID());
    const device = dispositivo();
    store.addDevice(device);
    store.rememberAccess(device.id, null, ['view', 'control'], true);
    const grantId = store.rememberedAccess(device.id)!.grantId;
    const file = remoteIdentityPath(raiz, a), mark = file + '.retired-' + grantId, before = readFileSync(file, 'utf8');
    rmSync(file);
    mkdirSync(file);
    mkdirSync(mark);
    store.setUnattended(device.id, false);
    expect(store.rememberedAccess(device.id)).toBeNull();
    expect(store.settleRetirements()).toBe(false);
    rmSync(mark, { recursive: true });
    rmSync(file, { recursive: true });
    writeFileSync(file, before);
    expect(store.settleRetirements()).toBe(true);
    expect(reopen(a).rememberedAccess(device.id)).toBeNull();
  });
  it('guarda un grant sin Hello (sólo clave del par), sin biometría y con control de administrador', () => {
    const store = reopen(a);
    store.rememberHost(a, randomUUID());
    const device = dispositivo({ unattended: true });
    store.addDevice(device);
    // Sin factor: reconexión por sólo-clave del par, sin credencial Hello.
    store.rememberAccess(device.id, null, ['view', 'control'], true);
    const grant = reopen(a).rememberedAccess(device.id);
    expect(grant?.credentialId).toBeUndefined();
    expect(grant?.spki).toBeUndefined();
    expect(grant?.elevatedControl).toBe(true);
    expect(reopen(a).findDevice(device.id)?.requireBiometrics).toBe(false);
  });
  it('conserva los pares anteriores sólo en el origen registrado, incluidas sus revocaciones', () => {
    const old = reopen(), host = randomUUID(), device = dispositivo();
    old.rememberHost(a, host);
    old.addDevice(device);
    old.revokeDevice(device.id);
    const first = reopen(a), second = reopen(b);
    expect(first.publicKeyBase64()).toBe(old.publicKeyBase64());
    expect(first.registeredHost(a)).toBe(host);
    expect(first.findDevice(device.id)?.revokedAt).toBeTruthy();
    expect(second.publicKeyBase64()).not.toBe(first.publicKeyBase64());
    expect(second.listDevices()).toEqual([]);
    second.rememberHost(b, randomUUID());
    second.addDevice(dispositivo({ id: device.id }));
    expect(reopen(b).findDevice(device.id)?.revokedAt).toBe(null);
    expect(reopen(a).findDevice(device.id)?.revokedAt).toBeTruthy();
    expect(() => first.rememberHost(a, randomUUID())).toThrow();
    expect(reopen(a).registeredHost(a)).toBe(host);
  });
  it('deja intacto el archivo antiguo si sus pares carecen de un origen registrado', () => {
    const old = reopen(), device = dispositivo();
    old.addDevice(device);
    expect(reopen(a).listDevices()).toEqual([]);
    expect(reopen(b).publicKeyBase64()).not.toBe(old.publicKeyBase64());
    expect(reopen().findDevice(device.id)?.publicKey).toBe(device.publicKey);
  });
  it('rechaza el par 65 sin escribir un archivo que impida reiniciar ni eliminar vetos previos', () => {
    const store = reopen(), first = dispositivo();
    store.addDevice(first);
    store.revokeDevice(first.id);
    for (let i = 1; i < 64; i++) store.addDevice(dispositivo());
    const saved = readFileSync(ruta, 'utf8');
    expect(() => store.addDevice(dispositivo())).toThrow(/64/);
    expect(readFileSync(ruta, 'utf8')).toBe(saved);
    expect(reopen().listDevices()).toHaveLength(64);
    expect(reopen().findDevice(first.id)?.revokedAt).toBeTruthy();
  });
});

describe('creacion', () => {
  it('crea una identidad la primera vez', () => {
    const store = new RemoteIdentityStore(ruta, backendFalso());
    store.load();

    expect(store.publicKey()).toHaveLength(65);
    expect(store.fingerprint()).toHaveLength(64);
  });

  it('SIN cifrado del sistema NO guarda nada en claro: falla', () => {
    // una clave privada de control remoto en texto plano en el disco es peor que
    // no tener control remoto
    const store = new RemoteIdentityStore(ruta, backendFalso(false));
    expect(() => store.load()).toThrow(/no la guardara en claro/);
  });

  it('la clave privada NO aparece en claro en el archivo', () => {
    const store = new RemoteIdentityStore(ruta, backendFalso());
    store.load();

    const contenido = readFileSync(ruta, 'utf8');
    expect(contenido).not.toContain(toBase64Url(store.privateKey()));
    expect(contenido).toContain('encryptedPrivateKey');
  });
});

describe('persistencia entre reinicios', () => {
  it('LA IDENTIDAD ES LA MISMA tras reiniciar', () => {
    // es el requisito central: escanear el QR una sola vez
    const primero = new RemoteIdentityStore(ruta, backendFalso());
    primero.load();
    const huella = primero.fingerprint();

    const segundo = new RemoteIdentityStore(ruta, backendFalso());
    segundo.load();

    expect(segundo.fingerprint()).toBe(huella);
    expect(segundo.privateKey()).toEqual(primero.privateKey());
  });

  it('LOS DISPOSITIVOS SOBREVIVEN al reinicio', () => {
    const primero = new RemoteIdentityStore(ruta, backendFalso());
    primero.load();
    const movil = dispositivo();
    primero.addDevice(movil);
    primero.setUnattended(movil.id, true);

    const segundo = new RemoteIdentityStore(ruta, backendFalso());
    segundo.load();

    const guardado = segundo.findDevice(movil.id);
    expect(guardado).not.toBeNull();
    expect(guardado?.name).toBe('Daniel-phone');
    expect(guardado?.unattended).toBe(true);
    expect(guardado?.publicKey).toBe(movil.publicKey);
  });

  it('un archivo manipulado se rechaza en vez de usarse', () => {
    const store = new RemoteIdentityStore(ruta, backendFalso());
    store.load();

    // se cambia la clave publica por la de otro: seguir adelante significaria
    // anunciar una identidad que no se puede firmar
    const datos = JSON.parse(readFileSync(ruta, 'utf8'));
    datos.publicKey = toBase64Url(generateIdentity().publicKey);
    writeFileSync(ruta, JSON.stringify(datos), 'utf8');

    const otro = new RemoteIdentityStore(ruta, backendFalso());
    expect(() => otro.load()).toThrow(/manipulado/);
  });

  it('un archivo corrupto se rechaza', () => {
    writeFileSync(ruta, '{"version":99}', 'utf8');
    const store = new RemoteIdentityStore(ruta, backendFalso());
    expect(() => store.load()).toThrow(/corrupto/);
  });
});

describe('dispositivos', () => {
  let store: RemoteIdentityStore;

  beforeEach(() => {
    store = new RemoteIdentityStore(ruta, backendFalso());
    store.load();
  });

  it('rechaza una clave publica que no esta en la curva', () => {
    const bytes = new Uint8Array(65).fill(0x07);
    bytes[0] = 0x04;
    expect(() => store.addDevice(dispositivo({ publicKey: toBase64Url(bytes) }))).toThrow(
      /no es valida/,
    );
  });

  it('no empareja dos veces la misma clave', () => {
    const movil = dispositivo();
    store.addDevice(movil);
    expect(() => store.addDevice(dispositivo({ publicKey: movil.publicKey }))).toThrow(/ya esta/);
  });

  it('el acceso desatendido esta DESACTIVADO por defecto', () => {
    const movil = dispositivo();
    store.addDevice(movil);
    expect(store.findDevice(movil.id)?.unattended).toBe(false);
  });
});

describe('revocacion', () => {
  it('se puede reintentar una revocación si falla el reemplazo del archivo', () => {
    const identity = new RemoteIdentityStore(ruta, backendFalso());
    identity.load();
    const device = dispositivo();
    identity.addDevice(device);
    renameSync(ruta, ruta + '.old');
    mkdirSync(ruta);
    expect(() => identity.revokeDevice(device.id)).toThrow();
    expect(identity.findDevice(device.id)?.revokedAt).toBe(null);
    rmSync(ruta, { recursive: true });
    renameSync(ruta + '.old', ruta);
    expect(identity.revokeDevice(device.id)).toBe(true);
    const reopened = new RemoteIdentityStore(ruta, backendFalso());
    reopened.load();
    expect(reopened.findDevice(device.id)?.revokedAt).toBeTruthy();
  });
  let store: RemoteIdentityStore;

  beforeEach(() => {
    store = new RemoteIdentityStore(ruta, backendFalso());
    store.load();
  });

  it('un dispositivo revocado deja de estar activo', () => {
    const movil = dispositivo();
    store.addDevice(movil);
    expect(store.activeDevices()).toHaveLength(1);

    expect(store.revokeDevice(movil.id)).toBe(true);
    expect(store.activeDevices()).toHaveLength(0);
  });

  it('revocar QUITA el desatendido y los permisos', () => {
    const movil = dispositivo();
    store.addDevice(movil);
    store.setUnattended(movil.id, true);

    store.revokeDevice(movil.id);

    const revocado = store.findDevice(movil.id);
    expect(revocado?.unattended).toBe(false);
    expect(revocado?.permissions).toEqual([]);
  });

  it('un dispositivo revocado NO puede recuperar permisos ni desatendido', () => {
    // hay que volver a emparejarlo: es la unica forma de que el usuario tenga
    // que estar delante del ordenador otra vez
    const movil = dispositivo();
    store.addDevice(movil);
    store.revokeDevice(movil.id);

    expect(store.setUnattended(movil.id, true)).toBe(false);
    expect(store.setPermissions(movil.id, ['view'])).toBe(false);
    expect(store.findDevice(movil.id)?.unattended).toBe(false);
  });

  it('la revocacion SOBREVIVE al reinicio', () => {
    const movil = dispositivo();
    store.addDevice(movil);
    store.revokeDevice(movil.id);

    const otro = new RemoteIdentityStore(ruta, backendFalso());
    otro.load();
    expect(otro.activeDevices()).toHaveLength(0);
    expect(otro.findDevice(movil.id)?.revokedAt).not.toBeNull();
  });

  it('NO borra la fila: queda el rastro de quien tuvo acceso', () => {
    const movil = dispositivo();
    store.addDevice(movil);
    store.revokeDevice(movil.id);

    expect(store.listDevices()).toHaveLength(1);
    expect(store.findDevice(movil.id)?.revokedAt).toBeTruthy();
  });

  it('revocar dos veces no hace nada la segunda', () => {
    const movil = dispositivo();
    store.addDevice(movil);
    expect(store.revokeDevice(movil.id)).toBe(true);
    expect(store.revokeDevice(movil.id)).toBe(false);
  });
});
