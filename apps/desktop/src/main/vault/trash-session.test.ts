import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkTrashOwner, type TrashContext } from './trash-session.js';
import { VaultError } from './vault-service.js';

function fixture(): TrashContext {
  return {
    gatewayUrl: 'https://example.invalid',
    accounts: { personalTrashToken: () => 'sesion-sintetica' },
    vault: { subkeyFor: () => new Uint8Array(), onLock: () => () => {}, onUnlock: () => () => {} },
    machineToken: () => { throw new Error('la verificación usa la cuenta'); },
  };
}
afterEach(() => vi.unstubAllGlobals());
describe('comprobación de la cuenta propietaria de la papelera', () => {
  it.each(['personal', 'session'] as const)('conserva la causa local %s sin pedir datos', async (reason) => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const context = fixture();
    context.accounts.personalTrashToken = () => { throw new VaultError('Requiere identidad', null, reason); };
    expect(await checkTrashOwner(() => context)).toEqual({ owner:false, reason, message:'Requiere identidad' });
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([[401, 'session'], [403, 'forbidden'], [503, 'service']] as const)(
    'propaga HTTP %s con su motivo y el mensaje del servicio', async (status, reason) => {
      vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'Detalle del servicio' }, { status })));
      expect(await checkTrashOwner(fixture)).toEqual({ owner:false, reason, message:'Detalle del servicio' });
    },
  );
  it('sólo confirma una respuesta válida y vuelve a probar tras un corte', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new Error('sin red')).mockRejectedValueOnce(new Error('sin red'))
      .mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json({ status:'ok' }));
    vi.stubGlobal('fetch', fetch);
    expect(await checkTrashOwner(fixture)).toMatchObject({ owner:false, reason:'service' });
    expect(await checkTrashOwner(fixture)).toMatchObject({ owner:false, reason:'service' });
    expect(await checkTrashOwner(fixture)).toEqual({ owner:true });
  });
});
