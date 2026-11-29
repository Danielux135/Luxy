// ejecutor de herramientas.
//
// Todo lo que un modelo puede hacer sobre un proyecto pasa por aqui. Las reglas
// que no se negocian:
//
//   1. TODA ruta pasa por confinePath. Sin excepciones.
//   2. Los comandos de prueba salen de la configuracion del proyecto. El modelo
//      elige CUAL ejecutar (por indice), nunca QUE se ejecuta.
//   3. Escribir exige allowEdits. La puerta se comprueba aqui, no en la interfaz.
//   4. Los limites son techos duros: al alcanzarlos la herramienta falla con
//      explicacion en vez de seguir gastando.
//   5. Cada invocacion que se resuelve, bien o con un rechazo, se notifica por
//      onInvocation con la herramienta, si fue bien y la duracion. El detalle,
//      redactado, resume los argumentos solo cuando sale bien; en un rechazo es
//      el nombre pedido. Una herramienta que no existe se notifica como
//      read_file, porque el campo solo admite nombres conocidos. Los topes de
//      pasos, lecturas y cambios, y la cancelacion, lanzan ToolLimitError sin
//      pasar por onInvocation. El tope por archivo devuelve un rechazo y si
//      se notifica.
import {
  readFileSync,
  writeFileSync,
  unlinkSync,
  readdirSync,
  statSync,
  mkdirSync,
  realpathSync,
} from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import {
  redact,
  type AgentToolName,
  type LoopLimitKind,
  type ModelLimits,
  type ProjectConfig,
} from '@luxy/shared';
import { confinePath, isForbiddenName, PathConfinementError } from './confine.js';
import { TOOL_SCHEMAS, TOOL_DESCRIPTIONS, isToolName } from './definitions.js';
import { status as gitStatus, collectDiff } from '../git.js';
import { hostChecksBlockedReason, runProjectTests, type TestRunnerOptions } from '../test-runner.js';
import {
  detectManifestChanges,
  describeManifestChanges,
  snapshotManifests,
  type ManifestSnapshot,
} from './manifest-guard.js';

/** tope de salida por herramienta: protege el contexto del modelo y la memoria */
const MAX_OUTPUT_CHARS = 20_000;
/** tope de un archivo leido de una vez */
const MAX_FILE_BYTES = 512_000;

export interface ToolInvocation {
  tool: AgentToolName;
  /** argumentos ya redactados, solo para mostrar y auditar */
  detail: string;
  ok: boolean;
  durationMs: number;
}

export interface ToolContext {
  /** raiz permitida: el worktree del trabajo */
  root: string;
  project: ProjectConfig;
  limits: ModelLimits;
  allowedTools: readonly AgentToolName[];
  signal: AbortSignal;
  /** se invoca por cada herramienta ejecutada, para auditar y para la interfaz */
  onInvocation: (invocation: ToolInvocation) => void;
  /** solo las operaciones de archivo que terminaron; nunca recibe búsquedas, contenido o líneas de comandos. */
  onFileAction?: (kind: 'read' | 'edit', path: string) => Promise<void>;
  onResult?: TestRunnerOptions['onResult'];
}

export interface ToolResult {
  ok: boolean;
  /** contenido que se devuelve al modelo, ya recortado y redactado */
  content: string;
}

export class ToolLimitError extends Error {
  /**
   * @param kind cual de los limites, para que el aviso diga como seguir; null
   *   en la cancelacion, que no es un limite
   */
  constructor(
    message: string,
    readonly kind: LoopLimitKind | null,
  ) {
    super(message);
    this.name = 'ToolLimitError';
  }
}

/**
 * el principio del texto que el parser no pudo leer como JSON, o null si los
 * argumentos no llegan marcados. Se recorta porque solo sirve para que el
 * modelo vea donde se rompio su llamada.
 */
function invalidJsonFragment(rawArgs: unknown): string | null {
  if (typeof rawArgs !== 'object' || rawArgs === null || !('__invalidJson' in rawArgs)) {
    return null;
  }
  const text = rawArgs.__invalidJson;
  return typeof text === 'string' ? text.slice(0, 100) : '';
}

/** contadores acumulados durante un trabajo */
interface Counters {
  filesRead: number;
  bytesRead: number;
  steps: number;
}

export class ToolExecutor {
  private readonly counters: Counters = { filesRead: 0, bytesRead: 0, steps: 0 };
  /** archivos distintos modificados, para no contar dos veces el mismo */
  private readonly changed = new Set<string>();
  /**
   * huella de los manifiestos al empezar. Si el modelo los cambia, las
   * comprobaciones dejan de ejecutarse solas: `npm test` ejecuta lo que ponga
   * package.json, asi que un manifiesto editado por el modelo es codigo suyo.
   */
  private readonly manifestsAtStart: ManifestSnapshot;
  /** la raiz resuelta en el disco, para mostrar las rutas relativas a ella */
  private rootOnDisk: string | null = null;

  constructor(private readonly context: ToolContext) {
    this.manifestsAtStart = snapshotManifests(context.root);
  }

  get filesChanged(): number {
    return this.changed.size;
  }

  /**
   * ejecuta una herramienta pedida por el modelo.
   *
   * nunca lanza: un fallo se devuelve como resultado para que el modelo pueda
   * corregirse. Lo que si corta el bucle son los limites.
   */
  async execute(name: string, rawArgs: unknown): Promise<ToolResult> {
    const started = Date.now();

    const finish = (ok: boolean, content: string, detail: string): ToolResult => {
      this.context.onInvocation({
        tool: isToolName(name) ? name : 'read_file',
        detail: redact(detail).slice(0, 300),
        ok,
        durationMs: Date.now() - started,
      });
      return { ok, content: redact(content).slice(0, MAX_OUTPUT_CHARS) };
    };

    if (!isToolName(name)) {
      return finish(false, `la herramienta "${name}" no existe`, name);
    }
    if (!this.context.allowedTools.includes(name)) {
      return finish(false, `la herramienta "${name}" no esta habilitada para este modelo`, name);
    }

    this.counters.steps += 1;
    if (this.counters.steps > this.context.limits.maxToolSteps) {
      throw new ToolLimitError(
        `se alcanzo el limite de ${this.context.limits.maxToolSteps} pasos de herramienta`,
        'tool_steps',
      );
    }
    if (this.context.signal.aborted) {
      throw new ToolLimitError('el trabajo se cancelo', null);
    }

    // la escritura exige que el proyecto lo permita. Se comprueba aqui, en el
    // agente, y no solo en la interfaz de Telegram.
    if (TOOL_DESCRIPTIONS[name].mutating && !this.context.project.allowEdits) {
      return finish(false, 'este proyecto no permite modificar archivos', name);
    }

    // el parser entrega el JSON roto bajo esta clave en vez de lanzar. Hay que
    // rechazarlo antes del esquema: los que no tienen campos obligatorios
    // descartarian la clave ajena, lo tomarian por {} y harian otra cosa de la
    // pedida (todas las comprobaciones, el listado de la raiz) dandola por buena
    const invalidJson = invalidJsonFragment(rawArgs);
    if (invalidJson !== null) {
      return finish(
        false,
        'los argumentos no son JSON valido; reenvia la llamada con un objeto JSON completo ' +
          `(recibido: ${invalidJson})`,
        name,
      );
    }

    const parsed = TOOL_SCHEMAS[name].safeParse(rawArgs ?? {});
    if (!parsed.success) {
      const detalle = parsed.error.issues
        .slice(0, 3)
        .map((issue) => `${issue.path.join('.') || 'raiz'}: ${issue.message}`)
        .join('; ');
      return finish(false, `argumentos invalidos (${detalle})`, name);
    }

    try {
      const { content, detail } = await this.dispatch(name, parsed.data as never);
      if (this.context.onFileAction && (name === 'read_file' || name === 'write_file' || name === 'apply_patch' || name === 'delete_file') &&
          'path' in parsed.data && typeof parsed.data.path === 'string') {
        await this.context.onFileAction(name === 'read_file' ? 'read' : 'edit', parsed.data.path);
      }
      return finish(true, content, detail);
    } catch (error) {
      if (error instanceof ToolLimitError) throw error;
      const message =
        error instanceof PathConfinementError
          ? `ruta rechazada: ${error.message}`
          : error instanceof Error
            ? error.message
            : String(error);
      return finish(false, message, name);
    }
  }

  // ---------------------------------------------------------------------------

  private resolve(candidate: string): string {
    return confinePath({ root: this.context.root, candidate });
  }

  /**
   * decide si una entrada de directorio se puede visitar.
   *
   * los recorridos usaban join() y statSync() directamente, y eso SIGUE los
   * enlaces: un symlink dentro del worktree apuntando a ..\.env se habria
   * leido. El worktree se crea desde el repositorio del usuario, asi que puede
   * contener enlaces que Luxy no ha creado.
   */
  private canVisit(entry: { name: string; isSymbolicLink(): boolean }, full: string): boolean {
    if (entry.name === '.git' || entry.name === 'node_modules') return false;
    if (isForbiddenName(entry.name)) return false;
    // un enlace no se sigue nunca: ni para listar, ni para leer, ni para bajar
    if (entry.isSymbolicLink()) return false;
    try {
      // y ademas se confirma que la ruta real sigue dentro de la raiz
      this.resolve(full);
      return true;
    } catch {
      return false;
    }
  }

  private relativeToRoot(absolute: string): string {
    return relative(this.rootAsOnDisk(), absolute).split(sep).join('/') || '.';
  }

  /**
   * la raiz con la forma que da el disco. confinePath devuelve asi las rutas, y
   * relative() contra una raiz escrita de otra manera (con un nombre corto 8.3,
   * o detras de una junction) daria «../../...» en vez de la ruta en el worktree
   */
  private rootAsOnDisk(): string {
    if (this.rootOnDisk === null) {
      try {
        this.rootOnDisk = realpathSync.native(this.context.root);
      } catch {
        // si la raiz no se deja resolver, confinePath ya habra denegado la ruta
        return this.context.root;
      }
    }
    return this.rootOnDisk;
  }

  private countRead(bytes: number): void {
    this.counters.filesRead += 1;
    this.counters.bytesRead += bytes;
    if (this.counters.filesRead > this.context.limits.maxFilesRead) {
      throw new ToolLimitError(
        `se alcanzo el limite de ${this.context.limits.maxFilesRead} archivos leidos`,
        'files_read',
      );
    }
    if (this.counters.bytesRead > this.context.limits.maxBytesRead) {
      throw new ToolLimitError('se alcanzo el limite de bytes leidos', 'bytes_read');
    }
  }

  private countChange(absolute: string): void {
    this.changed.add(absolute);
    if (this.changed.size > this.context.limits.maxFilesChanged) {
      throw new ToolLimitError(
        `se alcanzo el limite de ${this.context.limits.maxFilesChanged} archivos modificados`,
        'files_changed',
      );
    }
  }

  private async dispatch(
    name: AgentToolName,
    args: Record<string, never>,
  ): Promise<{ content: string; detail: string }> {
    switch (name) {
      case 'list_files':
        return this.listFiles(args as never);
      case 'read_file':
        return this.readFile(args as never);
      case 'search_files':
        return this.searchFiles(args as never);
      case 'search_text':
        return this.searchText(args as never);
      case 'write_file':
        return this.writeFile(args as never);
      case 'apply_patch':
        return this.applyPatch(args as never);
      case 'delete_file':
        return this.deleteFile(args as never);
      case 'git_status':
        return this.gitStatus();
      case 'git_diff':
        return this.gitDiff();
      case 'run_tests':
      case 'run_lint':
      case 'run_build':
        return this.runConfiguredCommand(name, args as never);
    }
  }

  private listFiles({ path, recursive }: { path: string; recursive: boolean }): {
    content: string;
    detail: string;
  } {
    const absolute = this.resolve(path);
    const entries: string[] = [];

    const walk = (current: string, depth: number): void => {
      if (entries.length >= 500) return;
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        // el tope se mira por entrada, no solo al bajar: en una carpeta plana
        // enorme cada canVisit hace un realpath y el agente se quedaria parado
        // recorriendo lo que ya no va a devolver
        if (entries.length >= 500) return;
        const full = join(current, entry.name);
        if (!this.canVisit(entry, full)) continue;

        entries.push(`${entry.isDirectory() ? 'dir ' : 'file'} ${this.relativeToRoot(full)}`);
        if (recursive && entry.isDirectory() && depth < 6) walk(full, depth + 1);
      }
    };

    walk(absolute, 0);
    return {
      content: entries.length === 0 ? '(carpeta vacia)' : entries.join('\n'),
      detail: path,
    };
  }

  private readFile({
    path,
    startLine,
    endLine,
  }: {
    path: string;
    startLine?: number;
    endLine?: number;
  }): { content: string; detail: string } {
    const text = this.readWithinLimits(this.resolve(path));
    // sin ningun extremo se devuelve tal cual, con sus finales de linea
    if (startLine === undefined && endLine === undefined) return { content: text, detail: path };

    const lines = text.split(/\r?\n/);
    const first = startLine ?? 1;
    const from = Math.max(0, first - 1);
    const to = endLine === undefined ? lines.length : Math.min(lines.length, endLine);
    return { content: lines.slice(from, to).join('\n'), detail: `${path}:${first}-${to}` };
  }

  /**
   * lee un archivo del proyecto respetando el tamano maximo y contandolo.
   *
   * la comparten read_file y apply_patch: un camino que abriera el archivo por
   * su cuenta dejaria fuera de los topes justo lo que se lee sin devolverlo.
   */
  private readWithinLimits(absolute: string): string {
    const stats = statSync(absolute);
    if (stats.size > MAX_FILE_BYTES) {
      throw new Error(`el archivo ocupa ${stats.size} bytes, mas del maximo permitido`);
    }
    this.countRead(stats.size);
    return readFileSync(absolute, 'utf8');
  }

  private searchFiles({ pattern, path }: { pattern: string; path: string }): {
    content: string;
    detail: string;
  } {
    const absolute = this.resolve(path);
    // glob simple: solo * y ?, nunca una expresion regular del modelo
    const regex = new RegExp(
      `^${pattern
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/\?/g, '.')}$`,
      'i',
    );
    const found: string[] = [];

    const walk = (current: string, depth: number): void => {
      if (found.length >= 200 || depth > 8) return;
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        // por entrada, igual que en listFiles
        if (found.length >= 200) return;
        const full = join(current, entry.name);
        if (!this.canVisit(entry, full)) continue;
        if (entry.isDirectory()) walk(full, depth + 1);
        else if (regex.test(entry.name)) found.push(this.relativeToRoot(full));
      }
    };

    walk(absolute, 0);
    return {
      content: found.length === 0 ? '(sin coincidencias)' : found.join('\n'),
      detail: `${pattern} en ${path}`,
    };
  }

  private searchText({
    query,
    path,
    maxResults,
  }: {
    query: string;
    path: string;
    maxResults: number;
  }): { content: string; detail: string } {
    const absolute = this.resolve(path);
    const results: string[] = [];
    const needle = query.toLowerCase();

    const walk = (current: string, depth: number): void => {
      if (results.length >= maxResults || depth > 8) return;
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        if (results.length >= maxResults) return;
        const full = join(current, entry.name);
        if (!this.canVisit(entry, full)) continue;

        if (entry.isDirectory()) {
          walk(full, depth + 1);
          continue;
        }
        let stats;
        try {
          stats = statSync(full);
        } catch {
          continue;
        }
        if (stats.size > MAX_FILE_BYTES) continue;
        this.countRead(stats.size);

        let text: string;
        try {
          text = readFileSync(full, 'utf8');
        } catch {
          continue;
        }
        text.split(/\r?\n/).forEach((line, index) => {
          if (results.length >= maxResults) return;
          if (line.toLowerCase().includes(needle)) {
            results.push(`${this.relativeToRoot(full)}:${index + 1}: ${line.trim().slice(0, 200)}`);
          }
        });
      }
    };

    walk(absolute, 0);
    return {
      content: results.length === 0 ? '(sin coincidencias)' : results.join('\n'),
      detail: `"${query}" en ${path}`,
    };
  }

  private writeFile({ path, content }: { path: string; content: string }): {
    content: string;
    detail: string;
  } {
    const absolute = this.resolve(path);
    this.countChange(absolute);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, content, 'utf8');
    return {
      content: `escrito ${this.relativeToRoot(absolute)} (${content.length} caracteres)`,
      detail: path,
    };
  }

  private applyPatch({ path, find, replace }: { path: string; find: string; replace: string }): {
    content: string;
    detail: string;
  } {
    const absolute = this.resolve(path);
    const original = this.readWithinLimits(absolute);

    const first = original.indexOf(find);
    if (first === -1) {
      throw new Error('el fragmento a sustituir no aparece en el archivo');
    }
    // coincidencia unica obligatoria: adivinar cual de varias es la buena seria
    // una fuente silenciosa de cambios equivocados
    if (original.indexOf(find, first + 1) !== -1) {
      throw new Error('el fragmento aparece varias veces; incluye mas contexto para desambiguarlo');
    }

    this.countChange(absolute);
    // se empalma a mano: String.replace interpretaria $&, $$, $` y $' del
    // reemplazo, que son corrientes en SQL, bash o expresiones regulares
    const patched = original.slice(0, first) + replace + original.slice(first + find.length);
    writeFileSync(absolute, patched, 'utf8');
    return { content: `parche aplicado en ${this.relativeToRoot(absolute)}`, detail: path };
  }

  private deleteFile({ path }: { path: string }): { content: string; detail: string } {
    const absolute = this.resolve(path);
    this.countChange(absolute);
    unlinkSync(absolute);
    return { content: `borrado ${this.relativeToRoot(absolute)}`, detail: path };
  }

  private async gitStatus(): Promise<{ content: string; detail: string }> {
    const porcelain = await gitStatus(this.context.root);
    return { content: porcelain.length === 0 ? '(sin cambios)' : porcelain, detail: 'git status' };
  }

  private async gitDiff(): Promise<{ content: string; detail: string }> {
    // marcar los archivos nuevos escribe en el indice, y escribir exige
    // allowEdits (regla 3). Sin el, la raiz es la carpeta del propio proyecto y
    // no un worktree de Luxy: el diff deja fuera lo que no tiene seguimiento,
    // que git_status sigue mostrando
    const summary = await collectDiff(this.context.root, undefined, {
      markNewFiles: this.context.project.allowEdits,
    });
    return {
      content: summary.diff.length === 0 ? '(sin cambios)' : summary.diff,
      detail: 'git diff',
    };
  }

  /**
   * ejecuta uno de los comandos configurados para el proyecto.
   *
   * el modelo solo elige el INDICE. El contenido del comando sale de
   * config.json y pasa por la lista blanca de test-runner, igual que antes.
   */
  private async runConfiguredCommand(
    name: 'run_tests' | 'run_lint' | 'run_build',
    { commandIndex }: { commandIndex?: number },
  ): Promise<{ content: string; detail: string }> {
    const commands = this.context.project.testCommands;
    if (commands.length === 0) {
      return {
        content: 'este proyecto no tiene comandos de comprobacion configurados',
        detail: name,
      };
    }

    const blocked = hostChecksBlockedReason(this.context.project);
    if (blocked !== null) {
      return { content: `comprobaciones bloqueadas: ${blocked}`, detail: `${name} (bloqueado)` };
    }

    // sellado del vector npm run: si cambio un manifiesto, no se ejecuta. Va
    // detras de lo anterior porque, sin nada que ejecutar, el motivo es otro
    const changes = detectManifestChanges(this.context.root, this.manifestsAtStart);
    if (changes.length > 0) {
      return { content: describeManifestChanges(changes), detail: `${name} (bloqueado)` };
    }

    const selected = commandIndex === undefined ? undefined : commands[commandIndex];
    if (commandIndex !== undefined && selected === undefined) {
      throw new Error(`no existe el comando ${commandIndex}; hay ${commands.length} configurados`);
    }

    // se reutiliza el ejecutor de pruebas tal cual, con su lista blanca y su
    // validacion de argumentos: solo se acota que comandos entran
    const results = await runProjectTests({
      workingDirectory: this.context.root,
      project: {
        ...this.context.project,
        testCommands: selected === undefined ? commands : [selected],
        testTimeoutMs: Math.min(
          this.context.limits.maxCommandDurationMs,
          this.context.project.testTimeoutMs,
        ),
      },
      signal: this.context.signal,
      onEvent: () => undefined,
      ...(this.context.onResult ? { onResult: this.context.onResult } : {}),
    });

    const lines = results.map(
      (result) =>
        `${result.passed ? 'OK  ' : 'FALLO'} ${result.command} ${result.args.join(' ')}\n` +
        `${result.stdoutTail.slice(-2000)}\n${result.stderrTail.slice(-1000)}`,
    );
    return { content: lines.join('\n---\n'), detail: `${name} (${results.length} comandos)` };
  }
}
