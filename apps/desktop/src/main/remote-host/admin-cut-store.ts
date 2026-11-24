import { createHash, randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  adminCutGrantSchema,
  sameAdminEnrollmentPins,
  type AdminCutGrant,
  type AdminEnrollmentPins,
} from '@luxy/remote-crypto';
import type { EncryptionBackend } from '../remote-identity.js';

/** Un único escritor (la instancia principal). Un alta jamás reemplaza el registro existente. */
export class AdminCutStore {
  private readonly directory: string;

  constructor(
    userData: string,
    private readonly crypto: EncryptionBackend,
  ) {
    this.directory = join(userData, 'remote-cut-credentials');
  }

  private path(pins: AdminEnrollmentPins): string {
    // El pin del controlador sí se comprueba dentro de la fila: si cambia, exige retirada expresa.
    const scope = JSON.stringify([
      pins.gatewayOrigin,
      pins.hostId,
      pins.hostKey,
      pins.peerId,
      pins.controllerOrigin,
    ]);
    return join(this.directory, createHash('sha256').update(scope).digest('hex') + '.bin');
  }

  inspect(pins: AdminEnrollmentPins): { grant: AdminCutGrant; matches: boolean } | null {
    const path = this.path(pins);
    try {
      if (statSync(path).size > 65536 || !this.crypto.isEncryptionAvailable()) throw new Error();
      const raw: unknown = JSON.parse(this.crypto.decryptString(readFileSync(path)));
      const grant = adminCutGrantSchema.parse(raw);
      if (!sameAdminEnrollmentPins({ ...pins, peerKey: grant.peerKey }, grant)) throw new Error();
      return { grant, matches: pins.peerKey === grant.peerKey };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw new Error('No se pudo verificar el registro local de la credencial.');
    }
  }

  save(grant: AdminCutGrant, current: AdminEnrollmentPins): void {
    const clean = adminCutGrantSchema.parse(grant);
    if (!sameAdminEnrollmentPins(clean, current) || !this.crypto.isEncryptionAvailable())
      throw new Error('No se puede guardar esta credencial en el registro local.');
    const path = this.path(current);
    const temp = path + '.' + randomUUID() + '.tmp';
    try {
      mkdirSync(this.directory, { recursive: true });
      const bytes = this.crypto.encryptString(JSON.stringify(clean));
      writeFileSync(temp, bytes, { flag: 'wx', mode: 0o600 });
      // Sólo publica el contenido completo cuando el nombre definitivo aún no existe.
      linkSync(temp, path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        throw new Error(
          'Ya hay una credencial para ese aparato. Revísala y retírala antes de iniciar otra alta.',
        );
      }
      throw new Error('No se pudo guardar la credencial en este PC.');
    } finally {
      rmSync(temp, { force: true });
    }
  }

  remove(pins: AdminEnrollmentPins, expectedGrantId: string): boolean {
    const registered = this.inspect(pins);
    if (!registered || registered.grant.grantId !== expectedGrantId) return false;
    rmSync(this.path(pins));
    return true;
  }
}
