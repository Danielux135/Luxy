// pruebas de las puertas de aprobacion.
//
// Lo que se fija aqui son criterios del producto: un commit exige permiso, un
// push exige permiso Y doble confirmacion, y ningun modelo puede saltarselos
// porque no pasa por aqui: solo el usuario.
//
// Los worktrees son worktrees registrados de verdad (git worktree add desde el
// repositorio del proyecto), como los que crea el agente. Con un repositorio
// suelto haciendo de worktree, una prueba no distingue el trabajo de su
// proyecto de cualquier otra carpeta, y el descarte no puede funcionar.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { agentConfigSchema, type ProjectConfig } from '@luxy/shared';
import {
  checkApprovalGates,
  executeApproval,
  buildCommitMessage,
  resetConsumedApprovals,
  auditFilePath,
  type ApprovalRequest,
} from './approvals.js';
import { createWorktree } from './git.js';
import { runProcess } from './process.js';

const BRANCH = 'luxy/lux-a1b2-prueba';
/** el signo Kelvin, U+212A: toLowerCase lo pasa a «k», y NTFS no */
const KELVIN = String.fromCharCode(0x212a);

let base: string;
let repo: string;
let worktreesDir: string;
let worktree: string;
let auditFile: string;

// se tipa como ProjectConfig entero para que al ensancharse por el spread no
// se pierda de vista un campo obligatorio nuevo del esquema.
const project = (overrides: Partial<ProjectConfig> = {}): ProjectConfig => ({
  path: 'C:/proyecto',
  type: 'other' as const,
  testCommands: [],
  testTimeoutMs: 600_000,
  // las comprobaciones en el host son una capacidad peligrosa: aqui se prueban
  // las puertas de aprobacion, no eso, asi que va apagada como por defecto.
  allowHostChecks: false,
  allowEdits: true,
  allowCommit: true,
  allowPush: false,
  ...overrides,
});

/**
 * git para preparar los escenarios, sin hooks ni firma: la configuracion global
 * del equipo no debe cambiar lo que se prueba. Un fallo aqui es del escenario,
 * no de la conducta, y por eso lanza.
 */
async function git(cwd: string, ...args: string[]): Promise<string> {
  const result = await runProcess({
    executable: 'git',
    args: ['-c', 'core.hooksPath=', '-c', 'commit.gpgsign=false', ...args],
    cwd,
    timeoutMs: 30_000,
  });
  if (result.exitCode !== 0) {
    throw new Error(`git ${args.join(' ')}: ${result.stderr.trim()}`);
  }
  return result.stdout.trim();
}

/** repositorio de un usuario: rama main y, salvo que se pida vacio, un commit */
async function initRepository(path: string, withCommit = true): Promise<void> {
  mkdirSync(path, { recursive: true });
  await git(path, 'init', '-b', 'main');
  await git(path, 'config', 'user.email', 'luxy@example.com');
  await git(path, 'config', 'user.name', 'Luxy');
  if (!withCommit) return;
  writeFileSync(join(path, 'leeme.txt'), 'inicial\n');
  await git(path, 'add', '-A');
  await git(path, 'commit', '--no-verify', '-m', 'inicial');
}

/** worktree registrado en el repositorio, dentro de la carpeta de worktrees */
async function addWorktree(repository: string, folder: string, branch: string): Promise<string> {
  const path = join(worktreesDir, folder);
  await git(repository, 'worktree', 'add', '-b', branch, path, 'HEAD');
  return path;
}

/** commits alcanzables desde cualquier rama; sin ninguno, 0 */
async function commitCount(cwd: string): Promise<number> {
  return Number(await git(cwd, 'rev-list', '--count', '--all'));
}

const lines = (text: string) => text.split(/\r?\n/).filter((line) => line.length > 0);

/**
 * cambia el archivo .git de un worktree. Git lo deja oculto en Windows y
 * sobrescribir un archivo oculto da EPERM, asi que se borra y se crea de nuevo.
 */
function replaceGitFile(folder: string, content: string): void {
  const file = join(folder, '.git');
  rmSync(file);
  writeFileSync(file, content);
}

function config(
  projectOverrides: Partial<ProjectConfig> = {},
  others: Record<string, ProjectConfig> = {},
) {
  return agentConfigSchema.parse({
    machineName: 'maquina',
    gatewayUrl: 'https://gateway.example',
    machineToken: 'token-de-maquina-suficientemente-largo',
    projects: { demo: project({ path: repo, ...projectOverrides }), ...others },
  });
}

function request(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  return {
    approvalId: `apr-${Math.random().toString(36).slice(2)}`,
    jobId: 'job-1',
    shortId: 'LUX-A1B2',
    action: 'commit',
    projectAlias: 'demo',
    worktreePath: worktree,
    branch: BRANCH,
    confirmedTwice: false,
    source: 'telegram',
    requestedBy: '12345',
    ...overrides,
  };
}

beforeEach(async () => {
  resetConsumedApprovals();
  base = realpathSync(mkdtempSync(join(tmpdir(), 'luxy-apr-')));
  repo = join(base, 'repo');
  worktreesDir = join(base, 'worktrees');
  auditFile = auditFilePath(join(base, 'logs'));

  // git de verdad: las puertas se prueban contra repositorios reales
  await initRepository(repo);
  worktree = await addWorktree(repo, 'lux-a1b2-1', BRANCH);
  // un cambio sin guardar, como el que deja el modelo al terminar
  writeFileSync(join(worktree, 'a.txt'), 'contenido\n');
});

afterEach(() => rmSync(base, { recursive: true, force: true }));

const deps = () => ({ config: config(), worktreesDirectory: worktreesDir, auditFile });

// -----------------------------------------------------------------------------
// puertas
// -----------------------------------------------------------------------------
describe('puertas de politica', () => {
  it('el commit exige allowCommit', () => {
    expect(checkApprovalGates(request(), project())).toBeNull();
    expect(checkApprovalGates(request(), project({ allowCommit: false }))).toContain(
      'no permite crear commits',
    );
  });

  it('el push exige allowPush', () => {
    const push = request({ action: 'push', confirmedTwice: true });
    expect(checkApprovalGates(push, project({ allowPush: false }))).toContain('no permite hacer push');
    expect(checkApprovalGates(push, project({ allowPush: true }))).toBeNull();
  });

  it('el push exige ADEMAS la segunda confirmacion', () => {
    // dos condiciones independientes: tener permiso no basta
    const sinConfirmar = request({ action: 'push', confirmedTwice: false });
    expect(checkApprovalGates(sinConfirmar, project({ allowPush: true }))).toContain(
      'segunda confirmacion',
    );
  });

  it('un proyecto que no declara allowPush no permite el push', () => {
    // el valor por defecto lo pone el esquema al leer config.json, no la prueba
    const declaredProject: Partial<ProjectConfig> = project();
    delete declaredProject.allowPush;
    const parsed = agentConfigSchema.parse({
      machineName: 'maquina',
      gatewayUrl: 'https://gateway.example',
      machineToken: 'token-de-maquina-suficientemente-largo',
      projects: { demo: declaredProject },
    });
    expect(parsed.projects.demo?.allowPush).toBe(false);
    const push = request({ action: 'push', confirmedTwice: true });
    expect(checkApprovalGates(push, parsed.projects.demo)).toContain('no permite hacer push');
  });

  it('un proyecto desconocido se rechaza', () => {
    expect(checkApprovalGates(request(), undefined)).toContain('no esta configurado');
  });

  it('descartar no necesita permisos especiales', () => {
    expect(checkApprovalGates(request({ action: 'discard' }), project())).toBeNull();
  });
});

// -----------------------------------------------------------------------------
// ejecucion
// -----------------------------------------------------------------------------
describe('ejecucion de aprobaciones', () => {
  it('crea el commit cuando el proyecto lo permite', async () => {
    const outcome = await executeApproval(request(), deps());
    expect(outcome).toMatchObject({ ok: true, message: `commit creado en ${BRANCH}` });
    expect(await git(worktree, 'log', '-1', '--format=%B')).toContain('Luxy: LUX-A1B2');
  }, 60_000);

  it('NO crea el commit si el proyecto no lo permite', async () => {
    const outcome = await executeApproval(request(), {
      ...deps(),
      config: config({ allowCommit: false }),
    });
    expect(outcome.ok).toBe(false);
    expect(outcome.deniedBy).toContain('no permite crear commits');

    // solo el commit inicial del proyecto, y el cambio sigue sin guardar: la
    // puerta impidio de verdad que se escribiera
    expect(await commitCount(worktree)).toBe(1);
    expect(await git(worktree, 'status', '--porcelain')).toContain('a.txt');
  }, 60_000);

  it('NO hace push sin doble confirmacion, aunque allowPush sea true', async () => {
    const outcome = await executeApproval(request({ action: 'push' }), {
      ...deps(),
      config: config({ allowPush: true }),
    });
    expect(outcome.ok).toBe(false);
    expect(outcome.deniedBy).toContain('segunda confirmacion');
  }, 60_000);

  it('una aprobacion no se puede reutilizar', async () => {
    const reutilizable = request();
    const primera = await executeApproval(reutilizable, deps());
    expect(primera.ok).toBe(true);

    // el mismo id otra vez: un reenvio no puede repetir la accion
    const segunda = await executeApproval(reutilizable, deps());
    expect(segunda.ok).toBe(false);
    expect(segunda.deniedBy).toContain('ya se uso');
  }, 60_000);

  it('rechaza un worktree fuera de la carpeta de worktrees', async () => {
    const fuera = join(base, 'otro-sitio');
    mkdirSync(fuera, { recursive: true });
    const outcome = await executeApproval(request({ worktreePath: fuera }), deps());
    expect(outcome.ok).toBe(false);
    expect(outcome.deniedBy).toContain('no es valida');
  }, 60_000);

  it('distingue "ya confirmado" de "no habia nada"', async () => {
    // pulsar Confirmar dos veces daba el mismo mensaje que no haber cambiado
    // nada, y parecia que el boton no funcionaba
    await executeApproval(request(), deps());
    resetConsumedApprovals();
    const segunda = await executeApproval(request(), deps());
    expect(segunda.ok).toBe(false);
    expect(segunda.message).toContain('ya estan confirmados');
    expect(segunda.message).toContain('LUX-A1B2');
  }, 60_000);

  it('avisa si el trabajo no cambio nada', async () => {
    // worktree limpio y sin ningun commit de Luxy
    rmSync(join(worktree, 'a.txt'), { force: true });
    const outcome = await executeApproval(request(), deps());
    expect(outcome.ok).toBe(false);
    expect(outcome.message).toContain('no hay cambios');
  }, 60_000);

  it('descartar elimina el worktree y su rama de verdad', async () => {
    // a.txt sigue sin guardar: descartar tira el trabajo entero, con sus cambios
    const outcome = await executeApproval(request({ action: 'discard' }), deps());
    expect(outcome).toEqual({
      ok: true,
      action: 'discard',
      message: 'worktree descartado',
      deniedBy: null,
    });
    expect(existsSync(worktree)).toBe(false);
    expect(await git(repo, 'branch', '--list', BRANCH)).toBe('');
    expect(await git(repo, 'worktree', 'list', '--porcelain')).not.toContain('lux-a1b2-1');
  }, 60_000);

  it('descartar sin el repositorio del proyecto no borra nada', async () => {
    // el worktree se comprueba contra el repositorio del proyecto antes de
    // tocarlo: si la ruta del proyecto no es un repositorio, se deniega ahi, y
    // no porque "git worktree remove" falle despues
    const notARepository = join(base, 'no-es-repo');
    mkdirSync(notARepository);
    const outcome = await executeApproval(request({ action: 'discard' }), {
      ...deps(),
      config: config({ path: notARepository }),
    });
    expect(outcome.ok).toBe(false);
    expect(outcome.deniedBy).toContain('el proyecto no es un repositorio de git');
    expect(existsSync(join(worktree, 'a.txt'))).toBe(true);
    expect(await git(repo, 'branch', '--list', BRANCH)).toContain(BRANCH);
  }, 60_000);

  it.runIf(process.platform === 'win32')(
    'en Windows reconoce el worktree aunque la ruta llegue con otras mayusculas',
    async () => {
      const outcome = await executeApproval(
        request({ worktreePath: worktree.toUpperCase() }),
        deps(),
      );
      expect(outcome).toMatchObject({ ok: true, message: `commit creado en ${BRANCH}` });
    },
    60_000,
  );
});

// -----------------------------------------------------------------------------
// pertenencia: la ruta tiene que ser un worktree de Luxy del repositorio del
// proyecto, y la rama, la que ese worktree tiene de verdad
// -----------------------------------------------------------------------------
describe('el worktree tiene que ser del repositorio del proyecto', () => {
  it('el permiso de un proyecto no vale para el worktree de otro repositorio', async () => {
    const repoB = join(base, 'repo-b');
    const remoteB = join(base, 'remoto-b.git');
    await initRepository(repoB);
    await git(base, 'init', '--bare', '-b', 'main', remoteB);
    await git(repoB, 'remote', 'add', 'origin', remoteB);
    const branchB = 'luxy/lux-b1c2-otro';
    const worktreeB = await addWorktree(repoB, 'lux-b1c2-1', branchB);
    writeFileSync(join(worktreeB, 'b.txt'), 'cambio de B\n');

    // demo lo permite todo; otro, nada
    const withB = {
      ...deps(),
      config: config(
        { allowCommit: true, allowPush: true },
        { otro: project({ path: repoB, allowCommit: false, allowPush: false }) },
      ),
    };
    const targetB = { worktreePath: worktreeB, branch: branchB };

    // con su propio alias, la puerta de B lo para
    const ownAlias = await executeApproval(request({ ...targetB, projectAlias: 'otro' }), withB);
    expect(ownAlias.deniedBy).toContain('no permite crear commits');

    // con el alias de demo, que si lo permite, tampoco
    const commit = await executeApproval(request(targetB), withB);
    expect(commit.ok).toBe(false);
    expect(commit.deniedBy).toContain(
      'no es un worktree de Luxy del repositorio del proyecto "demo"',
    );

    const push = await executeApproval(
      request({ ...targetB, action: 'push', confirmedTwice: true }),
      withB,
    );
    expect(push.ok).toBe(false);
    expect(push.deniedBy).toContain(
      'no es un worktree de Luxy del repositorio del proyecto "demo"',
    );

    expect(await commitCount(worktreeB)).toBe(1);
    expect(await git(worktreeB, 'status', '--porcelain')).toContain('b.txt');
    expect(await git(remoteB, 'for-each-ref', '--format=%(refname)')).toBe('');
  }, 60_000);

  it('el push solo publica la rama del trabajo, nunca main', async () => {
    const remote = join(base, 'remoto.git');
    await git(base, 'init', '--bare', '-b', 'main', remote);
    await git(repo, 'remote', 'add', 'origin', remote);
    await git(repo, 'push', '--no-verify', 'origin', 'main:main');
    const publishedMain = await git(remote, 'rev-parse', 'main');

    // main del usuario con un commit suyo que todavia no quiere publicar
    writeFileSync(join(repo, 'privado.txt'), 'sin publicar\n');
    await git(repo, 'add', '-A');
    await git(repo, 'commit', '--no-verify', '-m', 'trabajo sin publicar');

    const withPush = { ...deps(), config: config({ allowPush: true }) };
    const main = await executeApproval(
      request({ action: 'push', confirmedTwice: true, branch: 'main' }),
      withPush,
    );
    expect(main.ok).toBe(false);
    expect(main.deniedBy).toContain('no es la del worktree');
    expect(await git(remote, 'rev-parse', 'main')).toBe(publishedMain);

    // la rama del trabajo si se publica, y main sigue donde estaba
    const ownBranch = await executeApproval(
      request({ action: 'push', confirmedTwice: true }),
      withPush,
    );
    expect(ownBranch).toMatchObject({ ok: true, message: `rama ${BRANCH} publicada` });
    expect(lines(await git(remote, 'for-each-ref', '--format=%(refname)'))).toEqual([
      `refs/heads/${BRANCH}`,
      'refs/heads/main',
    ]);
    expect(await git(remote, 'rev-parse', 'main')).toBe(publishedMain);
  }, 60_000);

  it('descartar no borra una rama del usuario', async () => {
    await git(repo, 'switch', '-c', 'rama-usuario');
    writeFileSync(join(repo, 'idea.txt'), 'trabajo del usuario sin fusionar\n');
    await git(repo, 'add', '-A');
    await git(repo, 'commit', '--no-verify', '-m', 'idea sin fusionar');
    await git(repo, 'switch', 'main');
    const userBranchTip = await git(repo, 'rev-parse', 'rama-usuario');

    const outcome = await executeApproval(
      request({ action: 'discard', branch: 'rama-usuario' }),
      deps(),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.deniedBy).toContain('no es la del worktree');
    expect(await git(repo, 'rev-parse', 'rama-usuario')).toBe(userBranchTip);
    expect(existsSync(join(worktree, 'a.txt'))).toBe(true);
  }, 60_000);

  it('rechaza un repositorio suelto aunque este en la carpeta de worktrees', async () => {
    // pasa el confinamiento y lleva una rama de Luxy, pero no es el trabajo
    // aislado de ningun proyecto
    const looseRepository = join(worktreesDir, 'lux-e5f6-1');
    mkdirSync(looseRepository);
    await git(looseRepository, 'init', '-b', 'luxy/lux-e5f6-suelto');
    writeFileSync(join(looseRepository, 'e.txt'), 'cambio\n');
    const withLoose = {
      ...deps(),
      config: config({}, { suelto: project({ path: looseRepository }) }),
    };
    const targetLoose = { worktreePath: looseRepository, branch: 'luxy/lux-e5f6-suelto' };

    // ni con el alias de otro proyecto ni con uno cuya ruta es la propia
    // carpeta: esa seria la carpeta del usuario, no un worktree aislado
    for (const projectAlias of ['demo', 'suelto']) {
      const outcome = await executeApproval(request({ ...targetLoose, projectAlias }), withLoose);
      expect(outcome.ok).toBe(false);
      expect(outcome.deniedBy).toContain(
        `no es un worktree de Luxy del repositorio del proyecto "${projectAlias}"`,
      );
    }
    expect(await commitCount(looseRepository)).toBe(0);
  }, 60_000);

  it('el primer commit de un worktree huerfano sigue funcionando', async () => {
    // un proyecto sin historia entra con una rama huerfana (createWorktree
    // --orphan): HEAD todavia no resuelve y su rama tiene que reconocerse igual
    const emptyRepository = join(base, 'repo-vacio');
    await initRepository(emptyRepository, false);
    writeFileSync(join(emptyRepository, 'leeme.txt'), 'sin historia\n');
    const orphan = await createWorktree(emptyRepository, 'LUX-C3D4', 'primer commit', worktreesDir);
    const withEmpty = {
      ...deps(),
      config: config({}, { vacio: project({ path: emptyRepository }) }),
    };

    const outcome = await executeApproval(
      request({
        shortId: 'LUX-C3D4',
        projectAlias: 'vacio',
        worktreePath: orphan.path,
        branch: orphan.branch,
      }),
      withEmpty,
    );
    expect(outcome).toMatchObject({ ok: true, message: `commit creado en ${orphan.branch}` });
    expect(await git(orphan.path, 'log', '--format=%B')).toContain('Luxy: LUX-C3D4');
    expect(await git(orphan.path, 'ls-files')).toContain('leeme.txt');
  }, 60_000);

  it('una aprobacion sigue valiendo con acentos en la ruta', async () => {
    // git no entrecomilla rutas de "worktree list": si alguien cambia la lectura, esto lo vigila
    const accentedWorktrees = join(base, 'Users', 'José', 'AppData', 'Local', 'Luxy', 'worktrees');
    const accentedRepository = join(base, 'área', 'proyecto-ñ');
    await initRepository(accentedRepository);
    await git(accentedRepository, 'config', 'core.quotePath', 'true');
    const created = await createWorktree(
      accentedRepository,
      'LUX-E6F7',
      'acentos en la ruta',
      accentedWorktrees,
    );
    writeFileSync(join(created.path, 'c.txt'), 'cambio\n');
    const withAccents = {
      ...deps(),
      worktreesDirectory: accentedWorktrees,
      config: config({}, { acentos: project({ path: accentedRepository }) }),
    };

    const outcome = await executeApproval(
      request({
        shortId: 'LUX-E6F7',
        projectAlias: 'acentos',
        worktreePath: created.path,
        branch: created.branch,
      }),
      withAccents,
    );
    expect(outcome).toMatchObject({ ok: true, message: `commit creado en ${created.branch}` });
    expect(await git(accentedRepository, 'log', '-1', '--format=%B', created.branch)).toContain(
      'Luxy: LUX-E6F7',
    );
  }, 60_000);

  it('no actua sobre un worktree de la hermana de worktrees con el signo Kelvin', async (ctx) => {
    // toLowerCase pasa el signo Kelvin (U+212A) a «k», pero NTFS lo trata como
    // otra letra: la hermana esta fuera de la carpeta de worktrees aunque en
    // minusculas lo parezca, y su worktree es del repositorio y de una rama luxy/
    const sibling = join(base, `wor${KELVIN}trees`);
    // un disco que pliega el Kelvin sobre la k (APFS) no tiene este hueco
    if (existsSync(sibling)) ctx.skip();
    const branch = 'luxy/lux-k1-kelvin';
    const outside = join(sibling, 'lux-k1-1');
    await git(repo, 'worktree', 'add', '-b', branch, outside, 'HEAD');
    writeFileSync(join(outside, 'k.txt'), 'cambio\n');

    const commit = await executeApproval(request({ worktreePath: outside, branch }), deps());
    expect(commit.ok).toBe(false);
    expect(commit.deniedBy).toContain('no es valida');
    const discard = await executeApproval(
      request({ action: 'discard', worktreePath: outside, branch }),
      deps(),
    );
    expect(discard.ok).toBe(false);
    expect(discard.deniedBy).toContain('no es valida');
    expect(await git(repo, 'rev-list', '--count', branch)).toBe('1');
    expect(existsSync(join(outside, 'k.txt'))).toBe(true);
  }, 60_000);

  it('una carpeta que solo coincide en minusculas con un worktree registrado no vale', async (ctx) => {
    // dentro de la carpeta de worktrees, con el .git del registrado, la gemela
    // escrita con el signo Kelvin lee su repositorio y su rama: solo el
    // registro, comparado letra a letra, dice que no es la suya
    const branch = 'luxy/lux-k1-kelvin';
    const registered = await addWorktree(repo, 'lux-k1-1', branch);
    const twin = join(worktreesDir, `lux-${KELVIN}1-1`);
    // un disco que pliega el Kelvin sobre la k (APFS) no admite la gemela
    if (existsSync(twin)) ctx.skip();
    mkdirSync(twin);
    writeFileSync(join(twin, '.git'), readFileSync(join(registered, '.git'), 'utf8'));
    writeFileSync(join(twin, 'gemela.txt'), 'cambio\n');

    const outcome = await executeApproval(request({ worktreePath: twin, branch }), deps());
    expect(outcome.ok).toBe(false);
    expect(outcome.deniedBy).toContain('no esta registrado en el repositorio del proyecto');
    expect(await git(repo, 'rev-list', '--count', branch)).toBe('1');
  }, 60_000);

  it('una subcarpeta del worktree no vale', async () => {
    // la raiz exacta la exige el registro del repositorio: una subcarpeta no
    // figura en el aunque use su mismo .git y su misma rama
    const sub = join(worktree, 'src');
    mkdirSync(sub);
    writeFileSync(join(sub, 'b.txt'), 'cambio\n');
    const outcome = await executeApproval(request({ worktreePath: sub }), deps());
    expect(outcome.ok).toBe(false);
    expect(outcome.deniedBy).toContain('no esta registrado en el repositorio del proyecto');
    expect(await commitCount(worktree)).toBe(1);
  }, 60_000);

  it('un worktree del usuario con su propia rama no se descarta', async () => {
    // aunque este en la carpeta de worktrees y la peticion diga su rama, un
    // worktree cuya rama no es de Luxy no es un trabajo aislado
    const userWorktree = await addWorktree(repo, 'feature-1', 'feature-usuario');
    writeFileSync(join(userWorktree, 'f.txt'), 'trabajo del usuario\n');

    const outcome = await executeApproval(
      request({ action: 'discard', worktreePath: userWorktree, branch: 'feature-usuario' }),
      deps(),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.deniedBy).toContain('no es una rama de Luxy');
    expect(existsSync(join(userWorktree, 'f.txt'))).toBe(true);
    expect(await git(repo, 'branch', '--list', 'feature-usuario')).toContain('feature-usuario');
  }, 60_000);

  it('un .git que lleva al de otro trabajo del mismo repositorio no vale', async () => {
    // la lista de worktrees lee la rama en la carpeta de control que el
    // repositorio guarda para esa ruta, y symbolic-ref la lee a traves del .git
    // de la propia carpeta: si este apunta a la de otro trabajo, no coinciden
    const otherBranch = 'luxy/lux-d4e5-otro';
    const otherWorktree = await addWorktree(repo, 'lux-d4e5-1', otherBranch);
    replaceGitFile(worktree, readFileSync(join(otherWorktree, '.git'), 'utf8'));

    const outcome = await executeApproval(request({ branch: otherBranch }), deps());
    expect(outcome.ok).toBe(false);
    expect(outcome.deniedBy).toContain('registrado en el proyecto con otra rama');
    expect(await git(repo, 'rev-list', '--count', otherBranch)).toBe('1');
  }, 60_000);

  it('un .git que lleva a otro repositorio no vale', async () => {
    // el .git de un worktree es un archivo de la propia carpeta. Si apunta a
    // una carpeta de control hecha a mano cuyo commondir es el de otro
    // repositorio, la raiz, la rama y el registro siguen cuadrando con el
    // trabajo, pero git escribiria en ese otro repositorio
    const repoB = join(base, 'repo-b');
    await initRepository(repoB);
    const control = join(worktree, 'control');
    mkdirSync(control);
    writeFileSync(join(control, 'HEAD'), `ref: refs/heads/${BRANCH}\n`);
    writeFileSync(join(control, 'commondir'), `${join(repoB, '.git')}\n`);
    replaceGitFile(worktree, `gitdir: ${control}\n`);

    const outcome = await executeApproval(request(), deps());
    expect(lines(await git(repoB, 'for-each-ref', '--format=%(refname)'))).toEqual([
      'refs/heads/main',
    ]);
    expect(outcome.ok).toBe(false);
    expect(outcome.deniedBy).toContain('usa otro repositorio');
  }, 60_000);
});

// -----------------------------------------------------------------------------
// auditoria
// -----------------------------------------------------------------------------
describe('auditoria', () => {
  const lastAuditLines = (count: number) =>
    lines(readFileSync(auditFile, 'utf8'))
      .slice(-count)
      .map((line) => JSON.parse(line));

  it('registra la accion permitida con su origen y su usuario', async () => {
    await executeApproval(request({ source: 'desktop', requestedBy: 'daniel' }), deps());

    const [linea] = lastAuditLines(1);
    expect(linea.action).toBe('commit');
    expect(linea.source).toBe('desktop');
    expect(linea.requestedBy).toBe('daniel');
    expect(linea.shortId).toBe('LUX-A1B2');
    expect(linea.ok).toBe(true);
    expect(typeof linea.ts).toBe('string');
  }, 60_000);

  it('registra TAMBIEN los intentos denegados', async () => {
    await executeApproval(request({ action: 'push', confirmedTwice: false }), {
      ...deps(),
      config: config({ allowPush: true }),
    });

    const [linea] = lastAuditLines(1);
    expect(linea.ok).toBe(false);
    expect(linea.action).toBe('push');
    expect(linea.deniedBy).toContain('segunda confirmacion');
  }, 60_000);

  it('registra la rama que no cuadra y no gasta la aprobacion', async () => {
    // el rechazo llega antes de tocar nada: la misma aprobacion, con la rama
    // del trabajo, todavia se puede ejecutar
    const approval = request({ branch: 'main' });
    const rejected = await executeApproval(approval, deps());
    expect(rejected.ok).toBe(false);
    expect(await commitCount(worktree)).toBe(1);

    const corrected = await executeApproval({ ...approval, branch: BRANCH }, deps());
    expect(corrected.ok).toBe(true);

    const [first, second] = lastAuditLines(2);
    expect(first.approvalId).toBe(approval.approvalId);
    expect(first.ok).toBe(false);
    expect(first.deniedBy).toContain('no es la del worktree');
    expect(second.approvalId).toBe(approval.approvalId);
    expect(second.ok).toBe(true);
  }, 60_000);

  it('el registro es append-only: no se pierde lo anterior', async () => {
    await executeApproval(request(), deps());
    await executeApproval(request({ action: 'push' }), deps());

    const lineas = lines(readFileSync(auditFile, 'utf8'));
    expect(lineas.length).toBe(2);
    expect(existsSync(auditFile)).toBe(true);
  }, 60_000);
});

describe('mensaje de commit', () => {
  it('incluye el identificador del trabajo', () => {
    expect(buildCommitMessage(request())).toContain('LUX-A1B2');
  });

  it('colapsa los saltos de linea del texto del usuario', () => {
    const message = buildCommitMessage(request({ message: 'arregla\nel\nmenu' }));
    expect(message.split('\n')[0]).toBe('arregla el menu');
  });

  it('recorta un mensaje demasiado largo', () => {
    const message = buildCommitMessage(request({ message: 'x'.repeat(500) }));
    expect(message.split('\n')[0]!.length).toBeLessThanOrEqual(200);
  });
});
