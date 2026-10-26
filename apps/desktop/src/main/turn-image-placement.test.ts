// donde se enseña la imagen del turno (F40, 2026-10-14; F43, 2026-10-23).
//
// ORIGEN: ella le reenvio una foto y Privado solo dijo «Te ha reenviado una
// imagen que ya tenía, sin gastar créditos. Está abajo, con el resto de
// archivos». Daniel: «ni puedo ver la foto». No sabia cual era, la lista de
// archivos estaba ENCIMA del aviso que decia «abajo», y en una conversacion
// nueva esa lista era la de otra. F40 lo arreglo descifrando la imagen y
// pintandola debajo del aviso.
//
// Y el 23/10, Daniel, con la foto de Lia en medio del hilo: las fotos, SIEMPRE
// ocultas, y solo se ven desde el historial de fotos («Archivos de esta
// conversación»). El aviso se queda donde F40 lo puso, pero ya no descifra ni
// pinta nada: lleva a la lista, que señala cual es y no lee un byte hasta que
// se pulsa.
//
// Es una guarda de TEXTO sobre `Vault.tsx`, como `renderer-effect-deps.test.ts`:
// el renderer no se monta en las pruebas. Un alias se le escapa; lo que no puede
// es dar verde con la imagen otra vez en el hilo o con la lista otra vez encima.
// Vive en `main` porque lee archivos y el tsconfig del renderer no tiene tipos de
// Node.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const VAULT = readFileSync(
  fileURLToPath(new URL('../renderer/pages/Vault.tsx', import.meta.url)),
  'utf8',
).replace(/\r\n/g, '\n');

const USE_VAULT = readFileSync(
  fileURLToPath(new URL('../renderer/useVault.ts', import.meta.url)),
  'utf8',
).replace(/\r\n/g, '\n');

/** el cuerpo de una funcion del archivo, hasta la siguiente de primer nivel */
function cuerpo(nombre: string): string {
  const inicio = VAULT.indexOf(`\nfunction ${nombre}(`);
  if (inicio < 0) return '';
  const fin = VAULT.indexOf('\nfunction ', inicio + 1);
  return VAULT.slice(inicio, fin < 0 ? undefined : fin);
}

/**
 * lo que descifra un medio o lo pinta: ninguno puede estar en el hilo. El visor
 * va en la lista porque descifra al montarse: montarlo en el aviso pasaba la
 * guarda con todo lo demas en su sitio (revision del 26/10)
 */
const DESCIFRA_O_PINTA = [
  '<img',
  '<video',
  '<MediaViewer',
  'openMedia(',
  'previewMedia',
  'readVaultMedia',
];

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
  });

  it('terminado sin medio ya no se anuncia como reenvio', () => {
    // es el corte del candado a mitad de generar: no se reenvio nada
    expect(cuerpo('ImageOutcome')).toContain('no llegó a guardarse');
  });
});

describe('la imagen del turno no se ve en el hilo', () => {
  const aviso = cuerpo('ImageOutcome');

  it('el aviso no descifra ni pinta nada', () => {
    expect(aviso.length).toBeGreaterThan(0);
    for (const pieza of DESCIFRA_O_PINTA) expect(aviso).not.toContain(pieza);
  });

  it('el componente que la pintaba ya no existe, ni su lectura', () => {
    expect(cuerpo('TurnImage')).toBe('');
    expect(VAULT).not.toContain('<TurnImage');
    // la lectura que solo servia para pintarla en el hilo: sin ella, un archivo
    // de la conversacion solo se descifra en el visor, al pulsarlo
    expect(USE_VAULT).not.toContain('previewMedia');
  });

  it('lleva a la lista de archivos, a la entrada de ESA imagen', () => {
    expect(aviso).toContain('onReveal(shown.mediaId)');
    expect(aviso).toContain('en «Archivos de esta conversación»');
  });

  it('en toda la pantalla solo pintan imagenes el visor, el avatar y la prueba de vision', () => {
    // el visor es el historial al pulsar. El avatar sale en la lista de
    // personajes, dentro de «Generar imagen o vídeo»: no se ve hasta desplegarla,
    // pero se descifra al montarse aunque este plegada. La prueba de vision
    // enseña una imagen del disco que se acaba de elegir y no se guarda. Un
    // componente nuevo que pinte una imagen tiene que pasar por aqui y explicar
    // por que
    const pintan = new Set<string>();
    let funcion = '';
    for (const linea of VAULT.split('\n')) {
      const cabecera = /^(?:export )?function (\w+)\(/.exec(linea);
      if (cabecera !== null) funcion = cabecera[1] ?? '';
      if (linea.includes('<img') || linea.includes('<video')) pintan.add(funcion);
    }
    expect([...pintan].sort()).toEqual(['CharacterAvatar', 'MediaViewer', 'VisionBench']);
  });
});

describe('la lista de archivos señala la del turno sin abrirla', () => {
  const lista = cuerpo('MediaGallery');
  const entrada = cuerpo('GalleryEntry');

  it('la entrada se marca como «de este turno» y se puede encontrar', () => {
    expect(lista).toContain('fromThisTurn={item.mediaId === turnMediaId}');
    expect(entrada).toContain('data-media-id={item.mediaId}');
    expect(entrada).toContain('de este turno');
  });

  it('una entrada no descifra ni pinta nada hasta que se pulsa (`D-069`)', () => {
    expect(entrada.length).toBeGreaterThan(0);
    for (const pieza of DESCIFRA_O_PINTA) expect(entrada).not.toContain(pieza);
  });

  it('llevar a la entrada despliega la lista pero no abre el visor', () => {
    // el tramo de los dos efectos que atienden el enlace del aviso
    const inicio = lista.indexOf('const handledNonce');
    const fin = lista.indexOf('const imagenes', inicio);
    expect(inicio).toBeGreaterThan(0);
    expect(fin).toBeGreaterThan(inicio);
    const llevar = lista.slice(inicio, fin);
    expect(llevar).toContain('setExpanded(true)');
    expect(llevar).toContain('scrollIntoView(');
    expect(llevar).not.toContain('setOpenId(');
    for (const pieza of DESCIFRA_O_PINTA) expect(llevar).not.toContain(pieza);
  });

  it('un enlace de otra conversacion no despliega la lista nueva', () => {
    // la lista se remonta al cambiar de conversacion (`key`): lo pulsado antes
    // de montarse cuenta como atendido
    expect(lista).toContain('useRef(revealed?.nonce ?? 0)');
    const inicio = VAULT.indexOf('<MediaGallery');
    const galeria = VAULT.slice(inicio, VAULT.indexOf('/>', inicio));
    expect(galeria).toContain("key={vault.openConversationId ?? ''}");
  });

  it('nace plegada y solo la despliega `expanded`', () => {
    expect(lista).toContain('const [expanded, setExpanded] = useState(false);');
    expect(lista).toMatch(/<details[^>]*\sopen=\{expanded\}\s/);
  });

  it('el visor solo lo abre pulsar una entrada', () => {
    // descifra al montarse: se monta en un unico sitio, la lista, y solo con lo
    // que se pulso. Dos `setOpenId(`: el de la entrada y el de cerrar
    expect(VAULT.split('<MediaViewer').length - 1).toBe(1);
    expect(lista).toContain('<MediaViewer');
    expect(lista).toContain('const [openId, setOpenId] = useState<string | null>(null);');
    expect(lista.split('setOpenId(').length - 1).toBe(2);
    expect(lista).toContain('onOpen={() => setOpenId(item.mediaId)}');
    expect(lista).toContain('onClose={() => setOpenId(null)}');
  });

  it('ni un foco puesto por script ni el segundo clic abren una entrada', () => {
    // tras pulsar con el raton, el foco puesto por script no se pinta, y el
    // siguiente Espacio o Intro abria el visor; y el segundo clic de un doble
    // clic puede caer en una entrada que la lista ha desplazado bajo el puntero
    expect(lista).not.toContain('.focus(');
    expect(entrada).toContain('if (event.detail > 1) return;');
  });
});

// revision de F40: `lastImage` no sabe de que conversacion es y sobrevive al
// candado. Abrir una conversacion ponia su id ANTES de leerla y vaciaba
// `lastImage` DESPUES: en medio habia un render con la conversacion nueva y la
// imagen del turno viejo, que entonces se descifraba entera sin que nadie la
// pidiera. Hoy ya no se descifra, pero el aviso viejo señalaria una entrada de
// la lista nueva. Guarda de texto sobre `useVault.ts`
describe('la imagen del turno pertenece a su conversacion', () => {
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
