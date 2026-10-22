// confinamiento de rutas del ejecutor de herramientas.
//
// ESTA ES LA BARRERA. Toda operacion de archivo de una herramienta pasa por
// aqui, y si aqui hay un hueco, el aislamiento del worktree no existe.
//
// Lo que hacian la comprobacion anterior a confinePath, ya retirada, y la
// primera version de confinePath, y por que no bastaba:
//
//   1. hacia realpath del OBJETIVO. Si el objetivo no existe todavia -que es
//      justo el caso de crear un archivo- se saltaba realpath entero y solo
//      comparaba texto. Una junction en el camino colaba.
//   2. si realpath lanzaba, descartaba la comprobacion de enlaces y se quedaba
//      con el resultado textual. Fallaba ABIERTO.
//   3. solo normalizaba a mayusculas la letra de unidad, asi que dos rutas
//      equivalentes de Windows podian no coincidir.
//   4. la primera version de confinePath lo arreglo pasando las dos rutas a
//      minusculas, y eso abrio otro hueco. toLowerCase convierte el signo
//      Kelvin (U+212A) en «k», y el de ohmio y el de angstrom en «ω» y «å»,
//      pero NTFS los trata como letras distintas: «worktrees» escrito con el
//      Kelvin en lugar de la k es otra carpeta, hermana de la de verdad, y una
//      escritura alli pasaba como si fuera dentro del worktree. Lo mismo en una
//      carpeta que distingue mayusculas. Ademas resolvia con realpathSync, la
//      version de JS, que conserva las mayusculas y los nombres cortos 8.3 de
//      la entrada: una raiz escrita con su nombre corto no casaba con un
//      candidato escrito con el largo, y se rechazaba lo legitimo.
//
// Aqui se resuelve el antepasado EXISTENTE mas cercano con realpathSync.native
// (GetFinalPathNameByHandle en Windows: las mayusculas reales del disco y los
// nombres largos), se recompone el resto, se compara letra a letra, sin pasar a
// minusculas, y cualquier error deniega. Comparar exacto es correcto por dos
// razones:
//
//   - lo que de verdad esta dentro de la raiz tiene la raiz como antepasado
//     existente, y el disco da de los dos la misma forma canonica: la del
//     candidato empieza exactamente por la de la raiz, se escriba como se
//     escriba;
//   - la cola que todavia no existe no puede ser otra forma de escribir un
//     componente que si existe, porque NTFS lo habria encontrado al resolver y
//     seria parte del antepasado. Si no lo encuentra es que para el disco es
//     otro nombre, y tratarlo como distinto es lo correcto.
import { realpathSync, lstatSync } from 'node:fs';
import { isAbsolute, resolve, sep, parse, relative } from 'node:path';

export class PathConfinementError extends Error {
  constructor(
    message: string,
    readonly candidate: string,
  ) {
    super(message);
    this.name = 'PathConfinementError';
  }
}

/**
 * nombres de dispositivo reservados de Windows, segun la lista de Microsoft
 * («Naming Files, Paths, and Namespaces»): COM y LPT llevan un solo digito del
 * 1 al 9 o un superindice.
 *
 * el fs de Node pasa la ruta con el prefijo \\?\ y crea un archivo real con ese
 * nombre, pero quien analiza la ruta al modo Win32 abre el dispositivo. Con NUL,
 * .NET lee cero bytes y `git add -A` aborta con «short read», asi que el trabajo
 * ya no se podria aplicar.
 */
const RESERVED_DEVICES = /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(\..*)?$/i;

/** archivos que ninguna herramienta debe tocar, aunque esten dentro del worktree */
const FORBIDDEN_NAMES = new Set([
  '.env',
  '.env.local',
  '.env.production',
  '.env.providers',
  'secrets.enc',
  'id_rsa',
  'id_ed25519',
  '.npmrc',
  '.netrc',
  '.git-credentials',
]);

const FORBIDDEN_PATTERNS = [
  /^\.env(\..+)?$/i,
  /\.pem$/i,
  /\.pfx$/i,
  /\.p12$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)$/i,
];

export interface ConfineOptions {
  /** raiz permitida; normalmente el worktree del trabajo */
  root: string;
  /** ruta que pide la herramienta, relativa a la raiz o absoluta dentro de ella */
  candidate: string;
}

/**
 * true si el nombre del archivo es de los que nunca se exponen.
 *
 * aqui si se pasa a minusculas: no decide si una ruta esta dentro, decide si un
 * nombre esta prohibido, y NTFS abre «.ENV» como «.env». Los nombres de la lista
 * son ASCII, y lo unico que toLowerCase iguala de mas (el Kelvin con la k)
 * solo puede rechazar de mas.
 */
export function isForbiddenName(name: string): boolean {
  const lower = name.toLowerCase();
  if (FORBIDDEN_NAMES.has(lower)) return true;
  return FORBIDDEN_PATTERNS.some((pattern) => pattern.test(name));
}

/**
 * normaliza los separadores para comparar. No pasa a minusculas: las dos rutas
 * llegan con la forma que da el disco, y toLowerCase igualaria letras que NTFS
 * distingue (punto 4 de la cabecera)
 */
function forCompare(value: string): string {
  return value.replace(/[\\/]+/g, sep).replace(new RegExp(`\\${sep}+$`), '');
}

/**
 * true solo si el error dice que un componente de la ruta todavia no existe.
 *
 * es lo unico que se puede tolerar: crear un archivo nuevo pasa por ahi. POSIX
 * contesta ENOTDIR cuando un archivo hace de carpeta; Windows, ENOENT. Un
 * EACCES, un EPERM o un ELOOP no dicen que la ruta sea segura, dicen que no se
 * ha podido mirar.
 */
function isMissingComponent(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false;
  return error.code === 'ENOENT' || error.code === 'ENOTDIR';
}

/**
 * resuelve el antepasado existente mas cercano con realpathSync.native y
 * recompone el resto.
 *
 * es la pieza que cierra el hueco: para crear un archivo nuevo, el objetivo no
 * existe, pero su carpeta padre si, y es ahi donde puede haber una junction.
 */
function realpathOfNearestAncestor(target: string): string {
  const segments: string[] = [];
  let current = target;

  for (;;) {
    try {
      const real = realpathSync.native(current);
      return segments.length === 0 ? real : resolve(real, ...segments.reverse());
    } catch (error) {
      // subir al padre con un componente que no se deja resolver recompondria
      // por texto justo lo que pudo ser una junction
      if (!isMissingComponent(error)) throw error;
      const parent = resolve(current, '..');
      if (parent === current) {
        // se llego a la raiz sin encontrar nada existente: no se puede verificar
        throw new PathConfinementError('no se pudo resolver ninguna parte de la ruta', target);
      }
      segments.push(relative(parent, current));
      current = parent;
    }
  }
}

/** rechaza enlaces simbolicos y puntos de reanalisis dentro de la raiz */
function assertNoReparsePoints(root: string, resolved: string): void {
  let current = resolved;
  const rootCompare = forCompare(root);

  while (forCompare(current) !== rootCompare) {
    try {
      const stats = lstatSync(current);
      if (stats.isSymbolicLink()) {
        throw new PathConfinementError('la ruta atraviesa un enlace simbolico', resolved);
      }
    } catch (error) {
      if (error instanceof PathConfinementError) throw error;
      // el componente no existe todavia: normal al crear un archivo. Con
      // cualquier otro error no se sabe si es un enlace que sale
      if (!isMissingComponent(error)) {
        throw new PathConfinementError(
          'no se pudo comprobar en el disco si la ruta atraviesa un enlace; revisa los permisos y el estado de la ruta antes de reintentar',
          resolved,
        );
      }
    }
    const parent = resolve(current, '..');
    if (parent === current) break;
    current = parent;
  }
}

/**
 * resuelve una ruta de herramienta dentro de la raiz permitida.
 *
 * devuelve la ruta absoluta ya verificada, con la forma que da el disco para lo
 * que ya existe, o lanza. NUNCA devuelve algo dudoso: ante cualquier error,
 * deniega.
 */
export function confinePath(options: ConfineOptions): string {
  const { root, candidate } = options;
  // NO se recorta: un espacio final es exactamente lo que hay que detectar,
  // porque Windows lo ignora al abrir y dos textos distintos acabarian
  // apuntando al mismo archivo
  const raw = candidate;

  if (raw.trim().length === 0) {
    throw new PathConfinementError('la ruta esta vacia', candidate);
  }

  // 1. formas de ruta que ni siquiera se consideran
  if (raw.includes('\0')) {
    throw new PathConfinementError('la ruta contiene un byte nulo', candidate);
  }
  if (/^\\\\[?.]\\/.test(raw)) {
    throw new PathConfinementError('no se admiten las rutas \\\\?\\ ni \\\\.\\', candidate);
  }
  if (/^\\\\/.test(raw) || /^\/\//.test(raw)) {
    throw new PathConfinementError('no se admiten rutas de red UNC', candidate);
  }
  // flujos de datos alternativos: el contenido quedaria invisible para git
  const withoutDrive = raw.replace(/^[a-zA-Z]:/, '');
  if (withoutDrive.includes(':')) {
    throw new PathConfinementError('no se admiten los flujos de datos alternativos', candidate);
  }

  for (const segment of raw.split(/[\\/]+/)) {
    if (segment.length === 0) continue;
    // "." y ".." son segmentos legitimos; el escape lo resuelve la comparacion
    // contra la raiz, no esta comprobacion
    if (segment === '.' || segment === '..') continue;
    if (RESERVED_DEVICES.test(segment)) {
      throw new PathConfinementError(
        `"${segment}" es un nombre de dispositivo reservado de Windows`,
        candidate,
      );
    }
    // windows recorta puntos y espacios finales: dos textos distintos apuntarian
    // al mismo archivo y la comparacion dejaria de ser fiable
    if (/[. ]$/.test(segment)) {
      throw new PathConfinementError(
        'un componente de la ruta termina en punto o espacio',
        candidate,
      );
    }
  }

  // 2. una ruta absoluta solo vale si ya cae dentro de la raiz
  const absolute = isAbsolute(raw) ? resolve(raw) : resolve(root, raw);

  // 3. raiz y candidato resueltos por su antepasado existente mas cercano
  let realRoot: string;
  let realTarget: string;
  try {
    realRoot = realpathSync.native(root);
    realTarget = realpathOfNearestAncestor(absolute);
  } catch (error) {
    // FALLA CERRADO: si no se puede verificar, no se permite
    throw new PathConfinementError(
      error instanceof PathConfinementError
        ? error.message
        : 'no se pudo verificar la ruta en el disco',
      candidate,
    );
  }

  // 4. comparacion por segmento y letra a letra, sin pasar a minusculas: las
  // dos son la forma que da el disco (ver la cabecera)
  const rootCompare = forCompare(realRoot);
  const targetCompare = forCompare(realTarget);
  if (targetCompare !== rootCompare && !targetCompare.startsWith(rootCompare + sep)) {
    throw new PathConfinementError('la ruta queda fuera del worktree', candidate);
  }

  // 5. ningun componente puede ser un enlace que salga
  assertNoReparsePoints(realRoot, realTarget);

  // 6. archivos que nunca se exponen, ni para leer. Si el archivo ya existe, el
  // nombre es el que da el disco, no el que se escribio
  const name = parse(realTarget).base;
  if (isForbiddenName(name)) {
    throw new PathConfinementError(
      `"${name}" contiene credenciales y no se puede leer ni escribir`,
      candidate,
    );
  }

  // 7. el .git interno solo se toca con las herramientas de git, nunca a mano.
  // En minusculas por lo mismo que los nombres prohibidos: «.GIT» es el mismo
  // .git, y esto no decide pertenencia
  const relativeToRoot = relative(realRoot, realTarget);
  if (relativeToRoot.split(sep).some((segment) => segment.toLowerCase() === '.git')) {
    throw new PathConfinementError('no se puede acceder al directorio .git', candidate);
  }

  return realTarget;
}
