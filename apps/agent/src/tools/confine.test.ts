// pruebas del confinamiento.
//
// se crean junctions y symlinks DE VERDAD en disco: el hueco que tenia el codigo
// anterior solo aparece con un enlace real, no con rutas de texto.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, realpathSync } from 'node:fs';
import type * as NodeFs from 'node:fs';
import { tmpdir, platform } from 'node:os';
import { join } from 'node:path';
import { confinePath, isForbiddenName, PathConfinementError } from './confine.js';

/**
 * fallos de disco inyectados en realpath y lstat.
 *
 * Un EACCES o un EPERM de verdad exige cambiar permisos del equipo, y eso no lo
 * hace una prueba; asi que se simula aqui. Cada entrada hace fallar su ruta y
 * todo lo que cuelga de ella. Sin entradas, `node:fs` es el de verdad, y las
 * junctions y los archivos de las demas pruebas siguen siendo reales.
 */
const fallosDeDisco = vi.hoisted(() => ({
  realpath: [] as Array<{ ruta: string; codigo: string }>,
  lstat: [] as Array<{ ruta: string; codigo: string }>,
}));
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof NodeFs>();
  const { resolve, sep } = await import('node:path');
  const comparable = (ruta: NodeFs.PathLike): string => {
    const absoluta = resolve(String(ruta));
    return process.platform === 'win32' ? absoluta.toLowerCase() : absoluta;
  };
  const simula = (
    lista: ReadonlyArray<{ ruta: string; codigo: string }>,
    ruta: NodeFs.PathLike,
  ): void => {
    const pedida = comparable(ruta);
    const fallo = lista.find(({ ruta: prefijo }) => {
      const base = comparable(prefijo);
      return pedida === base || pedida.startsWith(base + sep);
    });
    if (fallo === undefined) return;
    throw Object.assign(new Error(`${fallo.codigo}: simulado, '${String(ruta)}'`), {
      code: fallo.codigo,
    });
  };
  return {
    ...real,
    default: real,
    realpathSync: Object.assign(
      (...args: Parameters<typeof real.realpathSync>) => {
        simula(fallosDeDisco.realpath, args[0]);
        return real.realpathSync(...args);
      },
      { native: real.realpathSync.native },
    ),
    lstatSync: (...args: Parameters<typeof real.lstatSync>) => {
      simula(fallosDeDisco.lstat, args[0]);
      return real.lstatSync(...args);
    },
  };
});

const esWindows = platform() === 'win32';

let base: string;
let root: string;
let fuera: string;

beforeEach(() => {
  base = realpathSync(mkdtempSync(join(tmpdir(), 'luxy-confine-')));
  root = join(base, 'worktree');
  fuera = join(base, 'fuera');
  mkdirSync(root, { recursive: true });
  mkdirSync(join(root, 'src'), { recursive: true });
  mkdirSync(fuera, { recursive: true });
  writeFileSync(join(root, 'src', 'index.ts'), 'export const a = 1;\n');
  writeFileSync(join(fuera, 'secreto.txt'), 'no me leas\n');
});

afterEach(() => {
  fallosDeDisco.realpath.length = 0;
  fallosDeDisco.lstat.length = 0;
  rmSync(base, { recursive: true, force: true });
});

const confina = (candidate: string): string => confinePath({ root, candidate });

describe('rutas validas', () => {
  it('acepta una ruta relativa dentro del worktree', () => {
    expect(confina('src/index.ts')).toBe(join(root, 'src', 'index.ts'));
  });

  it('acepta la propia raiz', () => {
    expect(confina('.')).toBe(root);
  });

  it('acepta un archivo que TODAVIA NO existe', () => {
    // este es el caso de crear un archivo: el objetivo no existe y aun asi hay
    // que poder verificar que su destino cae dentro
    expect(confina('src/nuevo.ts')).toBe(join(root, 'src', 'nuevo.ts'));
  });

  it('acepta una carpeta nueva a varios niveles', () => {
    expect(confina('a/b/c/d.txt')).toBe(join(root, 'a', 'b', 'c', 'd.txt'));
  });

  it('acepta una ruta absoluta que cae dentro', () => {
    expect(confina(join(root, 'src', 'index.ts'))).toBe(join(root, 'src', 'index.ts'));
  });

  it('normaliza las barras', () => {
    expect(confina('src\\index.ts')).toBe(join(root, 'src', 'index.ts'));
  });
});

describe('escapes del worktree', () => {
  it('rechaza .. que sale', () => {
    expect(() => confina('../fuera/secreto.txt')).toThrow(PathConfinementError);
  });

  it('rechaza .. encadenados', () => {
    expect(() => confina('src/../../fuera/secreto.txt')).toThrow(PathConfinementError);
  });

  it('rechaza una ruta absoluta externa', () => {
    expect(() => confina(join(fuera, 'secreto.txt'))).toThrow(PathConfinementError);
  });

  it('rechaza una carpeta hermana con prefijo comun', () => {
    // "worktree-otro" empieza por "worktree": la comparacion debe ser por segmento
    const hermana = `${root}-otro`;
    mkdirSync(hermana, { recursive: true });
    expect(() => confina(join(hermana, 'x.txt'))).toThrow(PathConfinementError);
  });

  it('rechaza rutas UNC', () => {
    expect(() => confina('\\\\servidor\\recurso\\x.txt')).toThrow(PathConfinementError);
  });

  it('rechaza el prefijo \\\\?\\', () => {
    expect(() => confina('\\\\?\\C:\\Windows\\System32')).toThrow(PathConfinementError);
  });

  it('rechaza el prefijo \\\\.\\ de dispositivo', () => {
    expect(() => confina('\\\\.\\PhysicalDrive0')).toThrow(PathConfinementError);
  });
});

describe('trampas de windows', () => {
  it('rechaza los nombres de dispositivo reservados', () => {
    for (const nombre of ['NUL', 'con', 'CON.txt', 'com1', 'LPT9', 'aux', 'prn']) {
      expect(() => confina(`src/${nombre}`)).toThrow(PathConfinementError);
    }
  });

  it('rechaza las variantes de COM y LPT con superindice', () => {
    // la documentacion de Windows reserva COM¹..COM³ y LPT¹..LPT³ igual que
    // COM1..COM9: se rechazan por lo que promete, no por lo que haga una
    // version concreta al abrirlos
    const aceptados = ['COM¹', 'com²', 'COM³', 'LPT¹', 'lpt²', 'LPT³', 'LPT².txt'].filter(
      (nombre) => {
        try {
          confina(`src/${nombre}`);
          return true;
        } catch (error) {
          return !(error instanceof PathConfinementError);
        }
      },
    );
    expect(aceptados).toEqual([]);
  });

  it('acepta los nombres que solo se parecen a un dispositivo', () => {
    // la lista de Microsoft («Naming Files, Paths, and Namespaces») reserva COM y
    // LPT seguidos de UN digito del 1 al 9 o de un superindice; con dos ya es un
    // archivo normal, y rechazarlo seria inventarse una regla que Windows no tiene
    for (const nombre of ['COM1¹', 'LPT9²³', 'COM10', 'lpt10.txt']) {
      expect(confina(`src/${nombre}`)).toBe(join(root, 'src', nombre));
    }
  });

  it('rechaza los flujos de datos alternativos', () => {
    // un ADS quedaria invisible para git status y el diff mentiria
    expect(() => confina('src/index.ts:oculto')).toThrow(PathConfinementError);
  });

  it('rechaza componentes que terminan en punto o espacio', () => {
    expect(() => confina('src/archivo.')).toThrow(PathConfinementError);
    expect(() => confina('src/archivo ')).toThrow(PathConfinementError);
  });

  it('rechaza un byte nulo', () => {
    expect(() => confina('src/index.ts\0.png')).toThrow(PathConfinementError);
  });

  it('rechaza una ruta vacia', () => {
    expect(() => confina('   ')).toThrow(PathConfinementError);
  });
});

describe('enlaces y junctions reales', () => {
  it('rechaza escribir a traves de un enlace de directorio que sale', (ctx) => {
    // ESTE es el hueco que tenia la comprobacion anterior a confinePath: como
    // el objetivo no existe, se saltaba realpath y solo comparaba texto
    const tipo = esWindows ? 'junction' : 'dir';
    try {
      symlinkSync(fuera, join(root, 'puente'), tipo);
    } catch {
      // sin permisos para crear enlaces: sale como saltada, no como verde
      ctx.skip();
    }
    expect(() => confina('puente/nuevo.txt')).toThrow(PathConfinementError);
  });

  it('rechaza leer a traves de un enlace de directorio que sale', (ctx) => {
    const tipo = esWindows ? 'junction' : 'dir';
    try {
      symlinkSync(fuera, join(root, 'puente'), tipo);
    } catch {
      ctx.skip();
    }
    expect(() => confina('puente/secreto.txt')).toThrow(PathConfinementError);
  });

  it('rechaza un enlace de archivo que apunta fuera', (ctx) => {
    try {
      symlinkSync(join(fuera, 'secreto.txt'), join(root, 'atajo.txt'), 'file');
    } catch {
      ctx.skip();
    }
    expect(() => confina('atajo.txt')).toThrow(PathConfinementError);
  });
});

describe('archivos que nunca se exponen', () => {
  it('rechaza los .env aunque esten dentro del worktree', () => {
    for (const nombre of ['.env', '.env.local', '.env.providers', '.env.production']) {
      writeFileSync(join(root, nombre), 'CLAVE=secreta');
      expect(() => confina(nombre)).toThrow(PathConfinementError);
    }
  });

  it('rechaza claves privadas', () => {
    for (const nombre of ['id_rsa', 'id_ed25519', 'cert.pem', 'almacen.pfx']) {
      expect(() => confina(`src/${nombre}`)).toThrow(PathConfinementError);
    }
  });

  it('rechaza credenciales de herramientas', () => {
    for (const nombre of ['.npmrc', '.netrc', '.git-credentials', 'secrets.enc']) {
      expect(() => confina(nombre)).toThrow(PathConfinementError);
    }
  });

  it('rechaza el directorio .git', () => {
    // los hooks viven ahi: escribir uno seria ejecucion de codigo en el commit
    expect(() => confina('.git/config')).toThrow(PathConfinementError);
    expect(() => confina('.git/hooks/pre-commit')).toThrow(PathConfinementError);
  });

  it('isForbiddenName reconoce las variantes', () => {
    expect(isForbiddenName('.env')).toBe(true);
    expect(isForbiddenName('.ENV')).toBe(true);
    expect(isForbiddenName('clave.pem')).toBe(true);
    expect(isForbiddenName('index.ts')).toBe(false);
    expect(isForbiddenName('environment.ts')).toBe(false);
  });
});

describe('falla cerrado', () => {
  it('deniega si la raiz no existe', () => {
    expect(() =>
      confinePath({ root: join(base, 'raiz-inexistente'), candidate: 'x.txt' }),
    ).toThrow(PathConfinementError);
  });

  it('el error nunca revela el contenido, solo la ruta pedida', () => {
    try {
      confina('../fuera/secreto.txt');
    } catch (error) {
      expect((error as PathConfinementError).candidate).toBe('../fuera/secreto.txt');
      expect((error as Error).message).not.toContain('no me leas');
    }
  });
});

describe('errores del disco', () => {
  // solo «este componente todavia no existe» deja seguir: cualquier otro error
  // es un disco que no se deja verificar, y eso deniega

  it('deniega si realpath y lstat de un archivo fallan con EACCES', () => {
    const archivo = join(root, 'src', 'index.ts');
    fallosDeDisco.realpath.push({ ruta: archivo, codigo: 'EACCES' });
    fallosDeDisco.lstat.push({ ruta: archivo, codigo: 'EACCES' });
    expect(() => confina('src/index.ts')).toThrow(PathConfinementError);
  });

  it('deniega si solo realpath falla con EACCES y lstat responde', () => {
    // lstat no ve nada raro; lo que deniega es no haber podido resolver la ruta,
    // porque subir al padre la recompondria por texto
    fallosDeDisco.realpath.push({ ruta: join(root, 'src', 'index.ts'), codigo: 'EACCES' });
    expect(() => confina('src/index.ts')).toThrow(PathConfinementError);
  });

  it('deniega si lstat de un componente falla con EPERM aunque realpath responda', () => {
    // sin lstat no se sabe si ese componente es un enlace que sale
    fallosDeDisco.lstat.push({ ruta: join(root, 'src'), codigo: 'EPERM' });
    expect(() => confina('src/index.ts')).toThrow(PathConfinementError);
  });

  it('deniega una junction que sale cuando el disco no deja resolverla', (ctx) => {
    const tipo = esWindows ? 'junction' : 'dir';
    try {
      symlinkSync(fuera, join(root, 'puente'), tipo);
    } catch {
      // sin permisos para crear enlaces: sale como saltada, no como verde
      ctx.skip();
    }
    // el enlace es real y atravesarlo sigue funcionando; solo falla preguntar por el
    fallosDeDisco.realpath.push({ ruta: join(root, 'puente'), codigo: 'EPERM' });
    fallosDeDisco.lstat.push({ ruta: join(root, 'puente'), codigo: 'EPERM' });
    expect(() => confina('puente/secreto.txt')).toThrow(PathConfinementError);
  });

  it('sigue aceptando ENOTDIR como componente que aun no existe', () => {
    // es lo que da POSIX cuando un archivo hace de carpeta; Windows da ENOENT
    const nuevo = join(root, 'src', 'nuevo.ts');
    fallosDeDisco.realpath.push({ ruta: nuevo, codigo: 'ENOTDIR' });
    fallosDeDisco.lstat.push({ ruta: nuevo, codigo: 'ENOTDIR' });
    expect(confina('src/nuevo.ts')).toBe(nuevo);
  });
});
