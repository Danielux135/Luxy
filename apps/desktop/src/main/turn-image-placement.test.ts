// donde se enseña la imagen del turno (F41, 2026-10-14).
//
// ORIGEN: ella le reenvio una foto y Privado solo dijo «Te ha reenviado una
// imagen que ya tenía, sin gastar créditos. Está abajo, con el resto de
// archivos». Daniel: «ni puedo ver la foto». No sabia cual era, la lista de
// archivos estaba ENCIMA del aviso que decia «abajo», y en una conversacion
// nueva esa lista era la de otra.
//
// Es una guarda de TEXTO sobre `Vault.tsx`, como `renderer-effect-deps.test.ts`:
// el renderer no se monta en las pruebas. Un alias se le escapa; lo que no puede
// es dar verde con el aviso viejo o con la lista otra vez encima. Vive en `main`
// porque lee archivos y el tsconfig del renderer no tiene tipos de Node.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const VAULT = readFileSync(
  fileURLToPath(new URL('../renderer/pages/Vault.tsx', import.meta.url)),
  'utf8',
).replace(/\r\n/g, '\n');

/** el cuerpo de una funcion del archivo, hasta la siguiente de primer nivel */
function cuerpo(nombre: string): string {
  const inicio = VAULT.indexOf(`\nfunction ${nombre}(`);
  if (inicio < 0) return '';
  const fin = VAULT.indexOf('\nfunction ', inicio + 1);
  return VAULT.slice(inicio, fin < 0 ? undefined : fin);
}

describe('el aviso de la imagen del turno', () => {
  it('ya no manda «abajo» a buscarla', () => {
    expect(VAULT).not.toContain('Está abajo,');
    expect(VAULT).not.toContain('Aparece abajo, con el resto de archivos');
  });

  it('va justo debajo del hilo y ENCIMA de la lista de archivos', () => {
    const aviso = VAULT.indexOf('{vault.lastImage !== null && (');
    const lista = VAULT.indexOf('<MediaGallery');
    expect(aviso).toBeGreaterThan(0);
    expect(lista).toBeGreaterThan(aviso);
  });

  it('el reenvio dice que no se genero ninguna nueva y como pedirla', () => {
    const aviso = cuerpo('ImageOutcome');
    expect(aviso).toContain('sin generar ninguna nueva');
    expect(aviso).toContain('«hazme una nueva»');
    // y enseña la imagen detras del aviso: `Notice` es un <p> y no puede llevarla dentro
    expect(aviso).toContain('<TurnImage');
  });

  it('terminado sin medio ya no se anuncia como reenvio', () => {
    // es el corte del candado a mitad de generar: no se reenvio nada
    expect(cuerpo('ImageOutcome')).toContain('no llegó a guardarse');
  });
});

describe('la imagen del turno', () => {
  const imagen = cuerpo('TurnImage');

  it('descifra con la funcion desestructurada y no con el controlador (`D-106`)', () => {
    expect(imagen.length).toBeGreaterThan(0);
    expect(imagen).toContain('const { previewMedia } = vault;');
    expect(imagen).toContain('[mediaId, previewMedia, notPreviewable]');
  });

  it('no pisa el aviso del envio si no puede leerla', () => {
    // `openMedia` pone el error GLOBAL al fallar, y el efecto termina despues de
    // que el envio haya puesto el suyo —el del corte por el candado, por ejemplo—.
    // `previewMedia` no lo toca nunca
    expect(imagen).not.toContain('openMedia(');
    expect(imagen).toContain('previewMedia(mediaId)');
  });

  it('separa «no cabe» de «no se pudo leer» con lo que contesto main', () => {
    // revision de F41: `item.previewable` viene siempre a `true` de main, asi que
    // decidir «no cabe» por el item no salia nunca, y el null de un archivo
    // demasiado grande se pintaba como fallo. Lo dice `turnImageHint` sobre el
    // resultado etiquetado (`mediaPreviewOf`), probado en `useVault.test.ts`
    expect(imagen).toContain('turnImageHint(');
    expect(imagen).not.toContain('Vuelve a abrir la conversación');
    expect(imagen).not.toContain('justo debajo');
  });
});

// revision de F41: `lastImage` no sabe de que conversacion es y sobrevive al
// candado. Abrir una conversacion ponia su id ANTES de leerla y vaciaba
// `lastImage` DESPUES: en medio habia un render con la conversacion nueva y la
// imagen del turno viejo, y `TurnImage` la descifraba entera sin que nadie la
// pidiera —la de la misma conversacion al reabrirla tras el candado— para
// tirarla un instante despues. Guarda de texto sobre `useVault.ts`
describe('la imagen del turno pertenece a su conversacion', () => {
  const USE_VAULT = readFileSync(
    fileURLToPath(new URL('../renderer/useVault.ts', import.meta.url)),
    'utf8',
  ).replace(/\r\n/g, '\n');

  it('abrir una conversacion la suelta ANTES de esperar a leer nada', () => {
    const inicio = USE_VAULT.indexOf('const openConversation = useCallback(');
    const fin = USE_VAULT.indexOf('\n  );', inicio);
    expect(inicio).toBeGreaterThan(0);
    expect(fin).toBeGreaterThan(inicio);
    const abrir = USE_VAULT.slice(inicio, fin);
    const rama = abrir.indexOf('if (conversationId === null)');
    expect(rama).toBeGreaterThan(0);
    // junto al id, en el mismo tramo sin esperas: React los pinta en un render
    const antes = abrir.slice(0, rama);
    expect(antes).toContain('setOpenConversationId(conversationId);');
    expect(antes).toContain('setLastImage(null);');
    expect(antes).toContain('setLastMemoryStatus(null);');
    // y ninguna vuelta a vaciarla despues de esperar: seria la ventana de antes
    const espera = abrir.indexOf('await ');
    expect(espera).toBeGreaterThan(rama);
    expect(abrir.slice(espera)).not.toContain('setLastImage(');
  });

  it('el candado la suelta junto con la conversacion abierta', () => {
    // sin esto, al desbloquear se pintaba el aviso del turno de antes encima de
    // una conversacion nueva
    const inicio = USE_VAULT.indexOf('openConversation: () =>');
    const fin = USE_VAULT.indexOf('pendingAffairs:', inicio);
    expect(inicio).toBeGreaterThan(0);
    const purga = USE_VAULT.slice(inicio, fin);
    expect(purga).toContain('setOpenConversationId(null);');
    expect(purga).toContain('setLastImage(null);');
    expect(purga).toContain('setLastMemoryStatus(null);');
  });
});
