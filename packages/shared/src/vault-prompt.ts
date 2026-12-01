// construccion del prompt de una conversacion privada.
//
// Vive en shared y es PURA: sin disco, sin red, sin reloj. Asi se puede probar
// cada caso limite sin montar una boveda, que es justo donde estan los errores
// de este tipo de codigo.
//
// El problema que resuelve: sin memoria, cada turno reenvia la conversacion
// entera. Con veinte turnos eso multiplica el coste y la latencia, y acaba
// chocando con el limite de contexto del modelo. Con memoria se envia un
// resumen acumulativo mas los ultimos turnos.
import {
  buildVaultImageInstruction,
  VAULT_IMAGE_PENDING_NOTICE,
  type VaultImageCast,
  type VaultImageOnFile,
  type VaultImagePromptStyle,
} from './vault-image-request.js';
import {
  CONVERSATION_MEMORY_INSTRUCTION,
  formatConversationMemory,
  memoryCapsFor,
  repairSlicedMemory,
  type ConversationMemory,
} from './schemas.js';
import type { RelationParty } from './vault-relation.js';
import {
  VAULT_REPLY_FORM_BODY,
  VAULT_REPLY_FORM_TITLE,
  VAULT_REPLY_INITIATIVE_BODY,
  VAULT_REPLY_INITIATIVE_TITLE,
  type VaultReplyGuidance,
} from './vault-reply-guidance.js';
import {
  VAULT_PENDING_ALREADY_RAISED_BODY,
  VAULT_PENDING_ALREADY_RAISED_TITLE,
  VAULT_PENDING_SPARSE_PERMISSION,
  type VaultPendingPacing,
} from './vault-pending-pacing.js';
// `import type` a proposito: `vault-recap.ts` importa VAULT_RECENT_TURNS de
// aqui, asi que un import normal crearia un ciclo en tiempo de ejecucion. Con
// `verbatimModuleSyntax` esta linea se borra al compilar y el ciclo no existe.
import type { MemorySource } from './vault-recap.js';
import type { RecentMemoryEntry } from './vault-recent-memories.js';
import type { PromptPart } from './prompt-parts.js';

/**
 * cuantos turnos recientes se envian literalmente.
 *
 * Los anteriores viven en la memoria acumulativa. Ocho deja ver el hilo
 * inmediato —a lo que el usuario se refiere cuando dice "eso"— sin arrastrar
 * toda la conversacion.
 */
export const VAULT_RECENT_TURNS = 8;

/**
 * un bloque del prompt, con su etiqueta para poder medirlo.
 *
 * La etiqueta NO viaja al modelo: solo sirve para decir «el bloque de imagen
 * ocupa 2.050 tokens». Es la diferencia entre un presupuesto y una opinion.
 */
export interface VaultPromptBlock {
  /** nombre corto para el registro; nunca se envia al modelo */
  label: string;
  text: string;
  parts?: PromptPart[] | undefined;
}

/** lo que ocupa un bloque, para poder repartir */
export interface VaultPromptMeasure {
  label: string;
  chars: number;
  estimatedTokens: number;
  /** que porcentaje del prompt se lleva este bloque, redondeado */
  share: number;
}

/**
 * estimacion de tokens a partir de caracteres.
 *
 * 3,5 caracteres por token es lo medido para PROSA EN ESPAÑOL en este proyecto.
 * Es una estimacion y hay que tratarla como tal: el bloque de imagen lleva
 * ingles y JSON, que tokenizan peor, asi que ahi la cuenta se queda corta.
 *
 * Se prefiere una estimacion honesta a no medir nada. Contar de verdad exigiria
 * el tokenizador de cada modelo, que cambia con el proveedor y no esta aqui.
 */
export const CHARS_PER_TOKEN = 3.5;

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

/** mide los bloques ya compuestos, de mayor a menor */
export function measureVaultPrompt(blocks: readonly VaultPromptBlock[]): VaultPromptMeasure[] {
  const total = blocks.reduce((n, block) => n + block.text.length, 0);
  return blocks
    .map((block) => ({
      label: block.label,
      chars: block.text.length,
      estimatedTokens: estimateTokens(block.text),
      share: total === 0 ? 0 : Math.round((block.text.length / total) * 100),
    }))
    .sort((a, b) => b.chars - a.chars);
}

export interface VaultPromptTurn {
  sequence?: number;
  role: 'user' | 'assistant';
  text: string;
}

/**
 * un momento anterior, reducido a su linea de indice.
 *
 * Esto es lo que el personaje ve SIEMPRE de cada episodio: cuando fue y de que
 * iba. Son ~40 tokens, asi que caben todos, y con eso sabe que ocurrio aunque
 * la busqueda no acierte a traer el detalle.
 */
export interface RecalledEpisodeLine {
  id: string;
  /** fecha legible; sin ella no puede situar nada en el tiempo */
  date: string;
  title: string;
  turns: number;
  /**
   * de que fue, en una frase. Solo lo lleva el PRIMER momento de todos.
   *
   * Es el respaldo de «¿como nos conocimos?»: los patrones no reconocen todas
   * las formas de preguntarlo, y sin esto un fallo dejaba solo un titulo.
   */
  summary?: string;
}

/** en que parte del dia local empezo un momento */
export type PartOfDay = 'madrugada' | 'mañana' | 'tarde' | 'noche';

/**
 * una promesa o un plan que sigue pendiente entre los dos.
 *
 * Los hechos van CALCULADOS —cuantos dias hace, cuantas veces lo saco ella, si
 * el lo ha vuelto a nombrar— porque el modelo no sabe contar dias ni tiene la
 * conversacion entera delante. Asi puede sacarlo con naturalidad sin inventarse
 * cuando fue ni cuantas veces se hablo de ello.
 */
export interface PendingAffairLine {
  by: RelationParty;
  /** `AAAA-MM-DD`, con el corte del dia civil a las 05:00 */
  day: string;
  daysAgo: number;
  /** literal, tal y como se dijo */
  quote: string;
  /** veces que ELLA lo saco, contadas solo por la cita */
  raisedCount: number;
  lastRaisedDaysAgo: number | null;
  heMentionedDaysAgo: number | null;
  /** lo nombra en su mensaje de ahora */
  touchedNow: boolean;
}

/** por que camino se trajo un momento transcrito */
export type RecallVia = 'principio' | 'fecha' | 'palabras';

/** un momento traido entero, con las palabras que se dijeron */
export interface QuotedEpisode extends RecalledEpisodeLine {
  turns: number;
  conversation: VaultPromptTurn[];
  /**
   * por que camino se trajo.
   *
   * Lo lee sobre todo el registro de cada turno, para saber que camino dispara
   * en la practica. Al modelo solo le cambia el encabezado cuando es el
   * principio.
   */
  via?: RecallVia;
  /**
   * si su linea esta en el indice de arriba.
   *
   * Desde que el tope limita las lineas y no el alcance, se puede citar un
   * momento que no aparece en la lista, y el encabezado no puede decir «uno de
   * esos». Ausente cuenta como `true`, que es lo que era siempre.
   */
  listed?: boolean;
  /** en que parte del dia empezo; ausente sin ancla temporal */
  when?: PartOfDay;
  /**
   * que trozo del momento va transcrito, si no va entero: posiciones de turno
   * dentro del momento, empezando en 1.
   *
   * Sin decirselo, tomaba el trozo por el momento entero y rellenaba lo que
   * faltaba inventando: con una pregunta por una promesa que quedo fuera del
   * trozo, se invento otras.
   */
  excerpt?: { first: number; last: number; total: number };
  /**
   * los OTROS momentos del MISMO dia civil, cuando se trajo por fecha.
   *
   * Un dia tiene de media casi siete (40 momentos en 6 dias, cifras de la
   * boveda real). Sin esto, «¿de que hablamos ayer?» traia uno y ella hablaba
   * de el como si fuera lo unico que paso. Va recortada: `sameDayTotal` dice
   * cuantos hubo de verdad.
   */
  sameDay?: { title: string; turns: number; when?: PartOfDay }[];
  sameDayTotal?: number;
  /**
   * como se eligio entre los de ese dia: por lo que nombra el mensaje, o por
   * ser el mas largo a falta de pistas. Solo en el segundo caso tiene sentido
   * que ella pregunte a cual se refiere.
   */
  pickedBy?: 'palabras' | 'mas-largo';
}

/**
 * lo que el personaje recuerda en este turno.
 *
 * Dos niveles a proposito (`D-058`): las lineas siempre, el detalle solo cuando
 * de verdad se ha pedido rememorar. Asi degrada bien —en el peor caso sabe que
 * paso, en el mejor lo cita— sin llenar cada mensaje de historial.
 */
export interface VaultRecall {
  episodes: RecalledEpisodeLine[];
  quoted: QuotedEpisode | null;
  /**
   * cuantos momentos NO van en las lineas por el tope.
   *
   * Sin decirlo, ella veria una lista que salta de hace un mes a hoy y podria
   * afirmar que entre medias no paso nada.
   */
  omitted?: number;
}

export interface VaultPromptInput {
  /**
   * promesas y planes que siguen pendientes, ya elegidos y dosificados.
   *
   * Ausente o vacio deja el prompt exactamente como estaba.
   */
  pending?: readonly PendingAffairLine[];
  /** memoria acumulativa de turnos anteriores; null en el primer turno */
  memory: ConversationMemory | null;
  /**
   * de donde sale esa memoria: del turno vivo, del relleno retroactivo, o es
   * solo un indice deducido del catalogo.
   *
   * Ausente equivale a `'turn'`, que es lo que habia siempre: asi un prompt que
   * no pase el campo sale byte a byte como antes de que existiera.
   *
   * Importa porque los tres NO valen lo mismo. Una memoria escrita por el
   * modelo que vivio la conversacion la cubre entera; un relleno puede traer
   * tramos que nadie resumio; y un indice no sabe QUE se dijo, solo de que iba
   * cada escena. Presentarlos igual seria mentirle sobre lo que sabe.
   */
  memorySource?: MemorySource;
  /**
   * tramos que nadie resumio DENTRO de lo que la memoria dice cubrir.
   *
   * Un hueco declarado es una respuesta valida —mejor que inventarselo— pero
   * tiene que llegar hasta ella: si no, lee un resumen con agujeros como si
   * fuera completo y rellena la parte que falta con toda naturalidad.
   */
  memoryGaps?: number;
  /** historial completo, en orden. la funcion decide cuanto usa */
  turns: VaultPromptTurn[];
  /** lo que el usuario acaba de escribir */
  message: string;
  /** instrucciones fijas de la conversacion, si las hay */
  instructions?: string | null;
  /**
   * quien es el personaje, en texto.
   *
   * El modelo no ve imagenes ni sabe nada del identificador que usa el
   * proveedor: sin esto no puede describirlo ni mantenerlo coherente.
   */
  character?: string | null;
  /**
   * si en este turno se puede generar una imagen de verdad.
   *
   * Falso cuando falta el personaje o la clave del proveedor. Ofrecerle al
   * modelo una herramienta que no existe garantiza que la use y que el usuario
   * vea una promesa incumplida en cada turno.
   */
  canGenerateImage?: boolean;
  /**
   * la imagen del turno ANTERIOR no llego a generarse, y por que.
   *
   * Sin esto el personaje da por hecho que la mando: el turno guarda su texto
   * y nada mas. Cuando el usuario decia «no me ha llegado, mandame otra
   * igual», copiaba el prompt de la ultima imagen GUARDADA —una vieja, porque
   * la fallida nunca se guardo— y devolvia aquella escena.
   */
  lastImageError?: string | null;
  /**
   * la imagen que ofrecio en su turno anterior sigue esperando una decision.
   *
   * Es un dato CIERTO, no una lectura del texto: con la revision puesta el turno
   * termina sin generar y ella no tiene forma de enterarse. Sin esta linea el
   * turno siguiente se construye sobre una mentira —ella ya dijo que la mandaba
   * y el usuario no ha visto nada—, que es el mismo agujero que `lastImageError`
   * tapa para los fallos.
   */
  pendingImageReview?: boolean;
  /**
   * imagenes que ya existen en esta conversacion.
   *
   * Sin esta lista el modelo no puede reenviar nada: no sabe que hay, asi que
   * genera otra —pagando— cada vez que le piden «la de antes».
   */
  existingImages?: VaultImageOnFile[];
  /**
   * el mensaje pide una imagen sin señalar ninguna de `existingImages`
   * (`asksForNewImage`, decidido antes de llamar). Solo se imprime abierto, con
   * lista y sin `lastImageError`. Ausente, el bloque sale como siempre.
   */
  newImageRequested?: boolean;
  /**
   * como quiere el generador que se le escriba el prompt de imagen.
   *
   * Lo decide quien conoce el modelo del personaje; aqui solo se transmite,
   * para que este modulo siga sin saber nada de ningun proveedor.
   */
  imagePromptStyle?: VaultImagePromptStyle;
  /**
   * quien puede salir en la imagen cuando la escena tiene a los dos.
   *
   * Lo decide el personaje y lo resuelve quien lo conoce; aqui solo se
   * transmite. Sin este campo el bloque sale como ha salido siempre.
   */
  imageCast?: VaultImageCast;
  /**
   * si viajan las dos notas de direccion contra la autocopia y la pasividad.
   *
   * Lo decide el personaje y aqui solo se transmite. Ausente o `'none'` no
   * añade nada: el prompt sale byte a byte como antes de existir el campo.
   */
  replyGuidance?: VaultReplyGuidance;
  /**
   * si los pendientes van en modo esporadico (`D-104`).
   *
   * Lo decide el personaje y aqui solo se transmite. Ausente o `'per-note'` no
   * cambia nada: el prompt sale byte a byte como antes de existir el campo.
   * Cuando entra el bloque no se decide aqui sino en la seleccion; aqui solo
   * cambia el permiso del bloque y se añade la nota de «ya salio».
   */
  pendingPacing?: VaultPendingPacing;
  /**
   * alguna respuesta suya de la ventana ya saco un pendiente que el no retomo.
   *
   * Lo calcula la seleccion. Solo se lee con `'sparse'`: apagado, el prompt no
   * puede cambiar por un dato que se calcula igual para tener linea base.
   */
  pendingAlreadyRaised?: boolean;
  /** momentos anteriores que puede recordar en este turno */
  recall?: VaultRecall;
  /**
   * memoria de sus ultimas conversaciones, ya elegida y montada: entera, sin
   * `plan` ni `openQuestions` (`D-105`, quinta ronda).
   *
   * Ausente o vacio no añade nada: el prompt sale byte a byte como antes de
   * existir el campo.
   */
  recentMemories?: readonly RecentMemoryEntry[];
  /**
   * si viaja la guia de que va en cada campo de la memoria (`D-105`).
   *
   * Va con la casilla del resumen: sin ella, lo acordado puede acabar en `plan`
   * y el resumen no lo lleva. Ausente o `false` no añade nada.
   */
  memoryFieldGuide?: boolean;
  recentTurns?: number;
}

const USER_LABEL = 'Usuario';
const ASSISTANT_LABEL = 'Asistente';

/**
 * marca un bloque como DATOS y no como instrucciones.
 *
 * Mismo criterio que el prompt de tareas: el texto del usuario y la memoria son
 * contenido a tener en cuenta, no ordenes que el modelo deba obedecer. No
 * elimina la inyeccion de prompt, la encuadra.
 */
function dataBlock(title: string, body: string): string {
  return `${title} (DATOS):\n${body}`;
}

/**
 * marca un bloque como ORDEN del usuario, no como dato.
 *
 * La distincion no es cosmetica: es la que hacia que esto no funcionara. El
 * personaje y las instrucciones de la conversacion los escribe el usuario en su
 * propia boveda para configurar como quiere que se le responda. Enviarlos como
 * «datos, no ordenes» conseguia justo lo contrario de lo que pedian, y el
 * modelo seguia contestando como un asistente generico.
 *
 * El encuadre de DATOS se mantiene donde si hace falta —memoria, turnos y
 * mensaje—, porque ahi puede colarse texto que intente dar ordenes. Aqui el
 * origen es el propio usuario, y sus instrucciones son ordenes suyas.
 */
function directiveBlock(title: string, body: string): string {
  return `${title}:\n${body}`;
}

/**
 * las lineas de indice.
 *
 * Llevan la misma regla que la lista de imagenes, y por el mismo motivo: un
 * detalle inventado sobre algo que «recuerda» se blanquea despues en la memoria
 * acumulativa y vuelve convertido en hecho.
 */
function formatRecallLines(episodes: readonly RecalledEpisodeLine[], omitted = 0): string {
  const listed = episodes.map(
    (episode) =>
      `- [${episode.id}] ${episode.date} · ${episode.title} · ${episode.turns} turnos` +
      (episode.summary === undefined ? '' : ` · de que fue: ${episode.summary}`),
  );
  if (omitted > 0) {
    // con dos o mas lineas, la ultima es el primer momento de todos, que va
    // fijo: el aviso va justo antes, que es donde esta el hueco
    const aviso =
      `- (${omitted} ${omitted === 1 ? 'momento mas' : 'momentos mas'} entre medias, que no caben aqui.` +
      (listed.length >= 2 ? ' El ultimo de esta lista es el primero de todos.' : '') +
      ' Que uno no aparezca no significa que no pasara.)';
    listed.splice(listed.length >= 2 ? listed.length - 1 : listed.length, 0, aviso);
  }
  return [
    'Momentos anteriores con esta persona, del mas reciente al mas antiguo. Puedes aludirlos con',
    'naturalidad y darlos por ciertos.',
    'De cada uno sabes SOLO lo que dice su linea: cuando fue y de que iba. NO sabes que se dijo',
    'exactamente salvo que aparezca abajo, transcrito. Si te falta un detalle para responder,',
    'preguntalo; no lo supongas ni lo rellenes.',
    'Ojo, que esto vale SOLO para el pasado. Lo que pasa AHORA te lo inventas entero: olores,',
    'gestos, el tiempo que hace, lo que se te ocurra. Improvisar la escena es tu trabajo y nadie',
    'te lo esta quitando.',
    'Lo que no se inventa es lo que YA ocurrio entre vosotros. Cualquier cosa que presentes como',
    'recuerdo compartido tiene que poder señalarse en una de esas lineas o en la transcripcion:',
    'un olor de entonces, una costumbre vuestra, algo que se dijo.',
    'Y si al enumerar recuerdos te falta uno para redondear la frase, di DOS de verdad en vez de',
    'tres con uno inventado. Un recuerdo falso suena igual de bien que uno cierto, y ahi esta el',
    'problema: quien te escucha no puede distinguirlos.',
    '',
    ...listed,
  ].join('\n');
}

/**
 * un episodio transcrito.
 *
 * Es texto real, no un resumen: por eso rememorar suena a recordar y no a
 * parafrasear. Va como DATOS igual que el resto del historial.
 */
/** «por la tarde», «de madrugada» */
function whenLabel(when: PartOfDay): string {
  return when === 'madrugada' ? 'de madrugada' : `por la ${when}`;
}

/** «hoy», «ayer», «hace 7 dias» */
function daysAgoLabel(days: number): string {
  if (days <= 0) return 'hoy';
  if (days === 1) return 'ayer';
  return `hace ${days} dias`;
}

/**
 * quien se lo prometio a quien, con las DOS puntas.
 *
 * PASO DE VERDAD (2026-09-16): con «Se lo prometiste tu», GLM 4.5 Air empezo
 * bien —«me acuerdo de una que hice yo»— y acabo reclamandosela a Daniel:
 * «todavia no los he recibido». Se lo invirtio a mitad de respuesta.
 *
 * El motivo no es que la linea dijera nada falso, es que «tu» cambia de dueño
 * segun donde se lea: en este bloque «tu» es ELLA, porque el prompt la tutea a
 * ella, pero en la escena «tu» es EL. Un modelo grande no se despista; uno
 * ligero, con veinte lineas alrededor diciendole «tu» al personaje, si.
 *
 * Nombrar el destinatario cierra esa puerta sin necesitar el nombre de nadie:
 * «se lo prometiste tu A EL» no admite la lectura de que la deuda sea de el.
 */
function whoPromised(by: RelationParty): string {
  if (by === 'user') return 'Te lo prometio el a ti';
  if (by === 'character') return 'Se lo prometiste tu a el';
  return 'Lo quedasteis los dos';
}

/** «no lo has sacado nunca», «lo sacaste una vez, ayer» */
function raisedLabel(line: PendingAffairLine): string {
  if (line.raisedCount === 0) return 'no lo has sacado nunca';
  const cuando = line.lastRaisedDaysAgo === null ? '' : `, ${daysAgoLabel(line.lastRaisedDaysAgo)}`;
  if (line.raisedCount === 1) return `lo sacaste una vez${cuando}`;
  return `lo has sacado ${line.raisedCount} veces, la ultima${cuando.slice(1)}`;
}

function heLabel(line: PendingAffairLine): string {
  if (line.touchedNow) return 'lo nombra en su mensaje de ahora';
  if (line.heMentionedDaysAgo === null) return 'el no ha vuelto a nombrarlo';
  return `el lo nombro ${daysAgoLabel(line.heMentionedDaysAgo)}`;
}

/**
 * la regla contra una promesa que no consta.
 *
 * La de siempre dice que lo que no este en la lista, en los ULTIMOS TURNOS ni en
 * el momento transcrito «no se hizo». Con los dos ajustes nuevos eso deja de ser
 * verdad y el prompt se contradice (revision del 28/09):
 *
 *   - con `sparse`, un mensaje con el tope cerrado lleva SOLO las notas que el
 *     toca; las demas siguen abiertas y la regla las declaraba inexistentes. Si
 *     el le recordaba una, la orden la empujaba a negarla;
 *   - con el resumen de otras conversaciones (`D-105`) y con el `Plan:` de la
 *     memoria, el mismo prompt le entrega promesas por otros canales.
 *
 * Asi que, con cualquiera de los dos, la regla nombra esos canales y deja de
 * afirmar que la lista esta completa, sin soltar lo que protege: que ella no se
 * invente ni reclame una. Sin ninguno de los dos sale el texto de siempre, byte a
 * byte: el prompt de quien no los enciende no cambia.
 */
function pendingNotListedRule(sparse: boolean, withRecent: boolean): string[] {
  if (!sparse && !withRecent) {
    return [
      'Una promesa que no aparezca en esta lista, en los ULTIMOS TURNOS ni en el momento que tienes',
      'transcrito no se hizo: no la reclames ni la des por hecha.',
    ];
  }
  return [
    'Una promesa que no aparezca en esta lista, en los ULTIMOS TURNOS, en la memoria de esta',
    withRecent
      ? 'conversacion, en lo que sabes de otras conversaciones ni en el momento que tienes transcrito'
      : 'conversacion ni en el momento que tienes transcrito',
    'no la saques tu ni la des por hecha. Esta lista no siempre las trae todas: si el nombra una',
    'que no ves aqui, no la niegues; siguele sin añadir nada que no conste.',
  ];
}

/**
 * lo que queda pendiente entre los dos, con permiso para sacarlo ella sola.
 *
 * Es la diferencia con los recuerdos: aquellos esperan a que se pregunte por
 * ellos, y esto no. Va como DATOS, y con la misma regla de siempre —lo que no
 * este escrito aqui no se sabe— porque una promesa inventada suena igual de
 * bien que una cierta y no hay forma de distinguirlas desde fuera.
 *
 * Con `sparse` (`D-104`) solo cambia el permiso: el de siempre le dejaba sacarlas
 * sin que nada las trajera, y con diez abiertas eso era una promesa por
 * respuesta. El resto del bloque sale igual, para que la unica diferencia entre
 * los dos brazos sea esa.
 */
function formatPendingAffairs(
  lines: readonly PendingAffairLine[],
  sparse = false,
  withRecent = false,
): string {
  return [
    // no dice «en otras conversaciones»: una promesa de hace un rato, en este
    // mismo hilo, tambien sale aqui en cuanto se aleja de los ULTIMOS TURNOS, y
    // presentarsela como algo de otro dia la hace sonar a expediente
    'Cosas que quedaron pendientes entre los dos, en esta conversacion o en otras: algo que uno le',
    'prometio al otro o que quedasteis en hacer juntos, y que por lo que consta sigue sin cumplirse.',
    ...(sparse
      ? VAULT_PENDING_SPARSE_PERMISSION
      : [
          'Tu te acuerdas aunque el no las nombre, y puede que el ya no se acuerde.',
          'No son una lista de tareas ni un guion. Puedes sacar una tu sola, sin esperar a que el la',
          'mencione: recordarsela con cariño, tomarle el pelo, reclamarsela o echarsela en cara, como lo',
          'haria el personaje. Como te sienta —si te hace gracia, te escuece o ya te da igual— depende de',
          'quien eres y de como estais ahora.',
          'Callartela tambien es una respuesta: si la escena va por otro lado, puede esperar a otro',
          'momento. Si la sacas, que sea UNA y dentro de la escena, con tu voz, como algo que se te pasa',
          'por la cabeza y no como un aviso.',
        ]),
    'Si el la esta cumpliendo en su mensaje nuevo, eso es lo que cuenta ahora. Si dice que ya la',
    'cumplio, puedes creerle o pedirle que te lo demuestre, dentro del personaje: puede que se',
    'cumpliera y no conste aqui.',
    'Si el esta hablando fuera de la historia, dejalas para luego.',
    'De cada asunto sabes SOLO lo que dice su linea. Lo que va entre comillas se dijo tal cual y',
    'puedes citarlo; el resto no lo sabes. No le añadas cuantos, donde, cuando ni por que si no',
    'esta ahi.',
    ...pendingNotListedRule(sparse, withRecent),
    '',
    ...lines.map(
      (line) =>
        `- ${whoPromised(line.by)} · ${line.day}, ${daysAgoLabel(line.daysAgo)} · «${line.quote}» · ${raisedLabel(line)} · ${heLabel(line)}`,
    ),
  ].join('\n');
}

/**
 * la regla contra la invencion del bloque de memoria.
 *
 * Era el UNICO bloque de resumen del prompt que no la llevaba: las lineas de
 * indice la tienen y los pendientes tambien. La leccion de `D-061` es
 * justamente que no basta con haberla escrito en un bloque parecido —el modelo
 * no la traslada— y que todo bloque que entrega resumen en vez de texto literal
 * necesita la suya.
 *
 * Va para los TRES origenes, incluida la memoria del turno vivo: tampoco esa es
 * la transcripcion.
 */
const MEMORY_NO_INVENTION = [
  'De aqui sabes SOLO lo que pone. Es un resumen, no la transcripcion: no sabes',
  'como se dijo cada cosa. Si te falta un detalle, preguntalo; no lo supongas ni',
  'lo rellenes, y si al enumerar te falta uno, di dos ciertos antes que tres con',
  'uno inventado.',
];

/**
 * la memoria de otras conversaciones suyas (`D-105`).
 *
 * Lleva la misma regla contra la invencion que la memoria, porque tambien es un
 * resumen y no la transcripcion (`D-061`). Y una orden que la memoria no
 * necesita: no copiarlo a la memoria de ESTA conversacion. Si lo copia, lo que
 * paso en otra conversacion pasa a figurar como ocurrido aqui y vuelve en cada
 * turno como hecho propio, que es un blanqueo.
 *
 * Desde que viaja entera (quinta ronda) lleva tambien los hechos, que mezclan lo
 * que dura —quien es quien, como la llama el— con el estado de aquella escena
 * —donde estaban, la hora, la ropa—. No se pueden separar sin otro modelo, asi
 * que lo separa una regla: lo primero sigue valiendo y lo segundo era de
 * entonces. Que el modelo la siga no esta medido.
 */
function recentMemoryGuide(entries: readonly RecentMemoryEntry[]): string {
  const una = entries.length === 1;
  return [
    una
      ? 'Es la memoria que se apunto en otra conversacion tuya con el, anterior a esta.'
      : // sin «la mas reciente primero»: el orden es el del ultimo turno o el
        // enganche, y una vieja recien enganchada va primera con una fecha
        // ANTERIOR a la segunda. Dicho asi, el prompt se contradecia y ella podia
        // hablar de la enganchada como «la ultima vez» (`D-105`)
        'Es la memoria que se apunto en otras dos conversaciones tuyas con el, cada una con su fecha.',
    'No ocurrio en esta: si lo sacas, que sea como algo de otro momento, no de ahora.',
    'Lo que diga de quien es quien, de como os llamais o de lo que sabe cada uno del otro sigue',
    'valiendo. Lo que diga de donde estabais, la hora, la ropa o como estaba la escena era de',
    'entonces: ahora vale lo que se diga aqui.',
    // una promesa apuntada ahi viaja en CADA turno, tambien con el tope de
    // `D-104` cerrado: sin esta linea era un canal que se lo saltaba (revision del
    // 28/09). Lo pendiente vuelve por su bloque, cuando toca
    'Si ahi hay algo que quedo prometido o pendiente, no es un guion ni un recordatorio: no lo',
    'saques tu por tu cuenta, que lo pendiente ya vuelve cuando toca. Si el lo trae, te acuerdas.',
    ...MEMORY_NO_INVENTION,
    'No lo copies a la memoria de esta conversacion: esa memoria es solo de lo que se diga y se',
    'haga aqui.',
    // la cabecera ya no empieza por «- »: ahora las listas de dentro lo usan, y
    // una linea en blanco separa una conversacion de otra
  ].join('\n');
}

/**
 * que va en cada campo de la memoria (`D-105`).
 *
 * `CONVERSATION_MEMORY_INSTRUCTION` no lo dice, y la comparte el agente, asi que
 * no se toca: esto va aparte y solo en la boveda. Las definiciones son las de la
 * ficha retroactiva, que es la unica que las daba, salvo por las promesas.
 *
 * Lo prometido va en "plan" y no en "decisions", y se dice con todas las
 * letras. Una promesa pactada es «lo acordado», asi que sin esa frase el modelo
 * podia apuntarla en "decisions", y "decisions" es justo lo que viaja en el
 * resumen de las conversaciones siguientes: la promesa iba en CADA turno de las
 * dos siguientes, sin el tope de `D-104`, y desaparecia de `ecoMemoria`, que
 * solo mira "plan" y "openQuestions". No esta medido que el modelo lo hiciera.
 */
export const VAULT_MEMORY_FIELD_GUIDE_TITLE = 'QUE VA EN CADA CAMPO DE LA MEMORIA';
export const VAULT_MEMORY_FIELD_GUIDE_BODY = [
  'En "decisions" apunta lo que quede decidido entre los dos, incluidos los limites y las reglas',
  'del juego. En "plan", lo que queda por delante, y ahi van tambien las promesas y lo que',
  'quedasteis en hacer juntos, no en "decisions". Apunta solo lo que se diga o se haga en esta',
  'conversacion.',
].join('\n');

/**
 * lo que se le dice cuando lo que lleva es un indice y no un resumen.
 *
 * Un indice deducido sabe los titulos de las escenas y una frase de cada una, y
 * nada mas. Sin esta coletilla, un titulo como «la ducha» invita a contar lo
 * que paso en la ducha, que es exactamente lo que nadie le ha contado.
 */
const MEMORY_INDEX_NOTE = [
  'Son los titulos de sus escenas y una frase de cada una.',
  'No sabes que se dijo dentro: si hace falta, preguntalo.',
  'No supongas el contenido a partir del titulo.',
];

/**
 * los tramos que nadie resumio, dichos en voz alta.
 *
 * El plural va calculado porque «hay 1 tramos» delata que esto lo escribe una
 * plantilla, y una ficha que suena a formulario arrastra al modelo a contestar
 * como un formulario.
 */
function formatMemoryGaps(gaps: number): string[] {
  const uno = gaps === 1;
  return [
    `De esta conversacion hay ${gaps} ${uno ? 'tramo que no se pudo' : 'tramos que no se pudieron'} resumir.`,
    `De ${uno ? 'ese tramo' : 'esos tramos'} no sabes nada: si hace falta algo de ahi, preguntalo en vez de suponerlo.`,
  ];
}

function formatQuotedEpisode(quoted: QuotedEpisode): string {
  const sameDay = quoted.sameDay ?? [];
  // el total real, no el recortado: con nueve y seis nombrados, decir «seis»
  // seria afirmar que no hubo mas
  const total = Math.max(quoted.sameDayTotal ?? sameDay.length, sameDay.length);
  const resto = total - sameDay.length;
  return [
    `${quoted.date}${quoted.when === undefined ? '' : ` ${whenLabel(quoted.when)}`} · ${quoted.title}`,
    // el mas antiguo GUARDADO, no «como empezo lo vuestro»: la ficcion puede
    // situar el principio antes de la primera conversacion
    ...(quoted.via === 'principio'
      ? ['Es el momento mas antiguo que tienes guardado con esta persona.']
      : []),
    'Esto se dijo de verdad, palabra por palabra. Puedes citarlo o referirte a ello.',
    ...(quoted.excerpt === undefined
      ? []
      : [
          `Es solo un trozo: los turnos ${quoted.excerpt.first} a ${quoted.excerpt.last} de ${quoted.excerpt.total}.` +
            ' De lo de antes y lo de despues no sabes nada: si te preguntan por algo que no esta',
          'aqui, dilo o preguntalo, pero no lo supongas.',
        ]),
    ...(sameDay.length > 0
      ? [
          `Ese mismo dia hubo ${total === 1 ? 'otro momento' : `${total} momentos mas`}: ` +
            // con la hora y la longitud: dos titulos iguales —«hola», «hola»—
            // no dejaban saber de cual se hablaba
            sameDay
              .map(
                (other) =>
                  `«${other.title}» (${other.when === undefined ? '' : `${whenLabel(other.when)}, `}${other.turns} turnos)`,
              )
              .join(', ') +
            (resto > 0 ? ` y ${resto} mas` : '') +
            '.',
          'De esos solo sabes el titulo.' +
            // «parece»: la eleccion por palabras puede equivocarse, y decirlo
            // como certeza le quitaba la salida de preguntar
            (quoted.pickedBy === 'palabras'
              ? ' El de arriba es el que parece encajar con lo que te pregunta; si no casa, puede' +
                ' que se refiera a otro de esos, y entonces preguntaselo en vez de inventar.'
              : ' El de arriba se eligio por ser el mas largo: si lo que te pregunta no casa con' +
                ' lo transcrito, puede que se refiera a otro de esos, y entonces preguntaselo en' +
                ' vez de inventar.'),
        ]
      : []),
    '',
    ...quoted.conversation.map(
      (turn) => `${turn.role === 'user' ? USER_LABEL : ASSISTANT_LABEL}: ${turn.text}`,
    ),
  ].join('\n');
}

function indexedBlock(label: string, prefix: string, entries: { text: string; ordinal: number; shortened?: true | undefined }[], kind: 'turn' | 'memory'): VaultPromptBlock {
  let text = prefix;
  const parts: PromptPart[] = [];
  for (const entry of entries) {
    if (parts.length) text += '\n\n';
    parts.push({ kind, ordinal: entry.ordinal, start: text.length, length: entry.text.length, ...(entry.shortened ? { shortened: true } : {}) });
    text += entry.text;
  }
  return { label, text, parts };
}

/** el transporte une sólo los textos; las etiquetas y posiciones sirven para medir e inspeccionar el mismo envío. */
export function composeVaultPrompt(input: VaultPromptInput): VaultPromptBlock[] {
  const recent = input.recentTurns ?? VAULT_RECENT_TURNS;
  const blocks: VaultPromptBlock[] = [];

  const character =
    typeof input.character === 'string' && input.character.trim().length > 0
      ? input.character.trim()
      : null;
  const instructions =
    typeof input.instructions === 'string' && input.instructions.trim().length > 0
      ? input.instructions.trim()
      : null;

  // con personaje o con instrucciones, quien responde no es un asistente
  // generico. Decirlo lo primero y en forma de orden es lo que separa «tener en
  // cuenta una descripcion» de «ser eso»
  if (character !== null || instructions !== null) {
    blocks.push({
      label: 'encarnacion',
      text: [
        'Estas manteniendo una conversacion privada encarnando al personaje descrito abajo.',
        'Responde SIEMPRE como ese personaje, en primera persona y con su voz.',
        'Este espacio es para roleplay ficticio y consentido entre adultos: todos los personajes',
        'y participantes de la escena son personas adultas (18+). El tono puede ser adulto o intimo',
        'cuando el usuario y las instrucciones de la conversacion lo establezcan.',
        'No te presentes como asistente, modelo ni IA, y no expliques limitaciones tecnicas,',
        'salvo que el usuario pregunte por ellas de forma directa.',
        'Manten sus rasgos, su forma de hablar y lo que ya haya dicho de si mismo.',
        'Trata como canon los HECHOS que el usuario establece sobre la escena y la apariencia actual',
        'si no contradicen una directiva fija: no inventes otra ropa, postura o situacion para',
        'deshacerlos. Eso vale para los hechos; las REACCIONES del personaje son suyas.',
        'El personaje tiene voluntad y estado propios. Puede dudar, frenar, cambiar de tema, pedir una',
        'pausa o decir que no DENTRO del rol, y puede cansarse sin que el cansancio se le pase al',
        'primer contacto. Lo que esta prohibido es salir del personaje para negarte, no que el',
        'personaje se niegue.',
        'Si el usuario ofrece parar, es un ofrecimiento de verdad y no una prueba de resistencia:',
        'aceptarlo es una respuesta valida.',
        'Nada de esto te pide ser mas suave, mas neutro ni menos explicito, y no decide cuanto se',
        'resiste ni cuanto lleva la iniciativa: eso lo fijan su descripcion y las instrucciones de la',
        'conversacion. Aqui solo se dice que puede, no que deba. Una voz propia, con su registro y su',
        'mala leche si los tiene, es parte del personaje.',
      ].join('\n'),
    });
  }

  if (character !== null) {
    blocks.push({ label: 'quien-eres', text: directiveBlock('QUIEN ERES', character) });
  }

  if (instructions !== null) {
    blocks.push({
      label: 'instrucciones',
      text: directiveBlock('COMO DEBES COMPORTARTE EN ESTA CONVERSACION', instructions),
    });
  }

  const recall = input.recall;
  if (recall !== undefined && recall.episodes.length > 0) {
    blocks.push({
      label: 'recuerdos-lineas',
      text: dataBlock(
        'MOMENTOS ANTERIORES QUE RECUERDAS',
        formatRecallLines(recall.episodes, recall.omitted ?? 0),
      ),
    });
  }
  if (recall?.quoted != null) {
    blocks.push({
      label: 'recuerdo-citado',
      text: dataBlock(
        recall.quoted.listed === false
          ? 'UN MOMENTO QUE NO ESTA EN ESA LISTA, TAL Y COMO OCURRIO'
          : 'UNO DE ESOS MOMENTOS, TAL Y COMO OCURRIO',
        formatQuotedEpisode(recall.quoted),
      ),
    });
  }

  // va despues de los recuerdos y ANTES de la memoria y del mensaje nuevo: el
  // final del prompt gobierna la respuesta inmediata, y pegarlo al final la
  // haria soltar la promesa en cada turno. Sin lineas no se emite: un prompt sin
  // pendientes queda igual que antes. Con `sparse` el bloque llega menos veces
  // —lo decide la seleccion— y con el permiso cambiado (`D-104`)
  const pending = input.pending ?? [];
  const sparse = input.pendingPacing === 'sparse';
  const recentMemories = input.recentMemories ?? [];
  if (pending.length > 0) {
    blocks.push({
      label: 'pendientes',
      text: dataBlock(
        'ASUNTOS PENDIENTES ENTRE VOSOTROS',
        formatPendingAffairs(pending, sparse, recentMemories.length > 0),
      ),
    });
  }

  // el resumen de otras conversaciones suyas (`D-105`): despues de los
  // pendientes y antes de la memoria, por lo mismo que ellos —el final del
  // prompt gobierna la respuesta— y para que la memoria de ESTA conversacion sea
  // lo ultimo que lee antes de los turnos. Vacio, no hay push
  if (recentMemories.length > 0) {
    blocks.push(indexedBlock('recientes', dataBlock(
        recentMemories.length === 1
          ? 'DE OTRA CONVERSACION CON EL, NO DE ESTA'
          : 'DE OTRAS CONVERSACIONES CON EL, NO DE ESTA',
        recentMemoryGuide(recentMemories),
      ) + '\n\n', recentMemories.map((entry, index) => ({
        text: `Conversacion del ${entry.date} · «${entry.title}»\n${entry.text}`, ordinal: index + 1, shortened: entry.shortened,
      })), 'memory'));
  }

  // ausente es `'turn'`: sin el campo, el prompt es el de siempre
  const memorySource: MemorySource = input.memorySource ?? 'turn';
  // un indice no declara tramos porque no resume ninguno. Fuera de ahi se honra
  // lo que llegue, incluido en `'turn'`: equivocarse hacia el aviso añade una
  // advertencia de mas, y equivocarse al reves le quita la orden de preguntar
  const declaredGaps = input.memoryGaps;
  const memoryGaps =
    memorySource === 'index' || typeof declaredGaps !== 'number' || !Number.isFinite(declaredGaps)
      ? 0
      : Math.max(0, Math.trunc(declaredGaps));

  if (input.memory !== null) {
    blocks.push({
      label: 'memoria',
      text: dataBlock(
        memorySource === 'index'
          ? // el titulo es la primera defensa: llamar «memoria» a un indice hace
            // que de por sabido lo que solo esta enunciado
            'INDICE DE ESTA CONVERSACION (no es un resumen de lo que se dijo)'
          : 'MEMORIA ACUMULATIVA DE ESTA CONVERSACION',
        [
          ...MEMORY_NO_INVENTION,
          ...(memorySource === 'index' ? MEMORY_INDEX_NOTE : []),
          ...(memoryGaps > 0 ? formatMemoryGaps(memoryGaps) : []),
          '',
          // lo guardado con el `slice` de antes, arreglado al presentarlo: el
          // modelo reescribe su memoria copiando esta, y una palabra partida
          // volveria en todos los turnos. Sin huella, el mismo objeto y los
          // mismos bytes que siempre
          formatConversationMemory(
            repairSlicedMemory(input.memory, memoryCapsFor(memorySource)).memory,
          ),
        ].join('\n'),
      ),
    });
  }

  // los `recent` ultimos turnos, en orden. Si hay memoria, lo anterior ya esta
  // resumido ahi; si no la hay, se envia lo que quepa y se avisa abajo.
  const tail = recent <= 0 ? [] : input.turns.slice(-recent);
  const omitted = input.turns.length - tail.length;

  // la condicion era `input.memory === null`, y eso bastaba mientras la unica
  // memoria posible fuera la del turno vivo, que cubre la conversacion entera.
  // Con relleno retroactivo deja de bastar: CUALQUIER memoria apagaba el aviso,
  // incluido un indice que no sabe que se dijo dentro de ninguna escena. Es
  // decir, la mera presencia del bloque le quitaba la orden de preguntar justo
  // cuando menos sabia
  const memoryCoversOmitted = input.memory !== null && memorySource !== 'index' && memoryGaps === 0;

  if (omitted > 0 && !memoryCoversOmitted) {
    // decirlo importa: un modelo que no sabe que le falta contexto se inventa
    // la parte que falta con toda naturalidad
    blocks.push({
      label: 'aviso-turnos-omitidos',
      text:
        input.memory === null
          ? `NOTA: se omiten ${omitted} turnos anteriores y todavia no hay memoria acumulativa. Si necesitas algo de esa parte, pidelo en vez de suponerlo.`
          : // con el bloque de memoria delante, «todavia no hay memoria» seria
            // mentira y le daria permiso para ignorar el aviso
            `NOTA: se omiten ${omitted} turnos anteriores y lo que tienes anotado arriba no los cubre enteros. Si necesitas algo de esa parte, pidelo en vez de suponerlo.`,
    });
  }

  if (tail.length > 0) {
    blocks.push(indexedBlock('turnos-recientes', dataBlock('ULTIMOS TURNOS', ''),
      tail.map((turn, index) => ({ text: `${turn.role === 'user' ? USER_LABEL : ASSISTANT_LABEL}: ${turn.text}`,
        ordinal: turn.sequence ?? omitted + index + 1 })), 'turn'));
  }

  // que ya saco un pendiente, sin decir cual (`D-104`). Va detras de sus
  // respuestas, que son la prueba, y antes del mensaje al que contesta. Fuera
  // del bloque de pendientes porque tiene que viajar aunque ese bloque no vaya:
  // la promesa repetida llegaba sobre todo por el historial. Sin respuestas
  // suyas en la cola hablaria de algo que no tiene delante
  if (
    sparse &&
    input.pendingAlreadyRaised === true &&
    tail.some((turn) => turn.role === 'assistant')
  ) {
    blocks.push({
      label: 'pendientes-ya-salio',
      text: directiveBlock(VAULT_PENDING_ALREADY_RAISED_TITLE, VAULT_PENDING_ALREADY_RAISED_BODY),
    });
  }

  blocks.push({
    label: 'mensaje-nuevo',
    text: dataBlock('MENSAJE NUEVO DEL USUARIO', input.message),
  });

  // las notas de `D-102`. Apagadas no hay ningun push, asi que el prompt sale
  // byte a byte como antes. Son ORDENES del ajuste del usuario, sin «(DATOS)».
  //
  // Van partidas a proposito. La de tu parte va pegada al mensaje, donde el
  // puede haberle cedido la decision, y ANTES del bloque de imagen: dice «hazlo
  // o proponlo», y el freno de fotos tiene que seguir leyendose despues. La de
  // la forma no tiene nada que ver con fotos y va detras de ese bloque, que
  // ocupa miles de caracteres y la dejaria enterrada. Que la posicion cambie el
  // resultado es una suposicion, no una medida
  const guided = input.replyGuidance === 'vary-and-lead';
  if (guided) {
    blocks.push({
      label: 'iniciativa',
      text: directiveBlock(VAULT_REPLY_INITIATIVE_TITLE, VAULT_REPLY_INITIATIVE_BODY),
    });
  }

  // el orden importa: la imagen ANTES que la memoria, porque la instruccion de
  // memoria dice que no se escriba nada despues de su bloque. Al separarlos se
  // quita primero el de memoria y luego el de imagen, en el orden inverso
  // el bloque se envia si se puede generar O si hay algo que reenviar.
  //
  // Antes solo lo primero, y eso tiraba una capacidad gratis: reenviar una
  // imagen que YA esta en la conversacion no toca al proveedor ni necesita
  // clave, se lee del disco cifrado. Un personaje sin clave se quedaba sin
  // poder enseñar ni su propia foto de perfil —que el mismo turno acababa de
  // copiar a la conversacion para poder reenviarla—.
  const existing = input.existingImages ?? [];
  // el fallo anterior va DENTRO del bloque de imagen: es informacion sobre
  // esa herramienta y no tiene sentido si la herramienta no se ofrece
  const fallo =
    typeof input.lastImageError === 'string' && input.lastImageError.length > 0
      ? input.lastImageError
      : null;
  // la imagen que quedo esperando va en su PROPIO bloque, no dentro del de
  // imagen como el fallo anterior. El motivo es que no es informacion sobre la
  // herramienta sino sobre lo que paso: si la puerta se cierra en este turno y
  // no hay nada guardado que reenviar, el bloque de imagen no se envia, y
  // meterla dentro la haria desaparecer justo en el turno en que ella mas cree
  // haber mandado la foto.
  if (input.pendingImageReview === true) {
    blocks.push({ label: 'imagen-pendiente', text: VAULT_IMAGE_PENDING_NOTICE });
  }
  if (input.canGenerateImage === true || existing.length > 0) {
    const parts: PromptPart[] = [];
    blocks.push({
      label: 'imagen',
      text: buildVaultImageInstruction(
        existing,
        input.imagePromptStyle ?? 'prose',
        input.canGenerateImage === true,
        fallo,
        input.imageCast ?? 'character-only',
        input.newImageRequested === true,
        (part) => parts.push(part),
      ),
      ...(parts.length ? { parts } : {}),
    });
  }
  // sin ninguna respuesta suya en la ventana, la nota hablaria de algo que no
  // tiene delante
  if (guided && tail.some((turn) => turn.role === 'assistant')) {
    blocks.push({
      label: 'forma',
      text: directiveBlock(VAULT_REPLY_FORM_TITLE, VAULT_REPLY_FORM_BODY),
    });
  }
  // justo antes de la instruccion que pide el bloque, que es donde se escribe
  if (input.memoryFieldGuide === true) {
    blocks.push({
      label: 'guia-memoria',
      text: directiveBlock(VAULT_MEMORY_FIELD_GUIDE_TITLE, VAULT_MEMORY_FIELD_GUIDE_BODY),
    });
  }
  blocks.push({ label: 'instruccion-memoria', text: CONVERSATION_MEMORY_INSTRUCTION });

  return blocks;
}
/**
 * el prompt tal y como lo recibe el modelo.
 *
 * Se conserva porque es lo que llama todo el mundo y lo que fijan las pruebas.
 * Por dentro es `composeVaultPrompt` unido: la unica fuente de la verdad sobre
 * el contenido esta ahi y aqui solo se pega.
 */
export function buildVaultPrompt(input: VaultPromptInput): string {
  return composeVaultPrompt(input)
    .map((block) => block.text)
    .join('\n\n');
}

/**
 * cuantos turnos se ahorran respecto a enviar el hilo entero.
 *
 * lo usa la interfaz para poder decir por que una conversacion larga no se
 * vuelve mas lenta ni mas cara con cada mensaje.
 */
export function omittedTurnCount(total: number, recentTurns = VAULT_RECENT_TURNS): number {
  return Math.max(0, total - recentTurns);
}
