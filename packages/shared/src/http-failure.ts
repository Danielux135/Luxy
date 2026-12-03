// que significa un fallo HTTP de un proveedor de IA y que hacer con el.
//
// Un codigo no tiene una sola causa. Un 403 lo devuelve una clave mala, pero
// tambien una cuenta sin acceso a ese modelo, unas normas de contenido o una
// peticion mas grande de lo que el servidor admite. Lo unico que dice cual fue
// es el cuerpo de la respuesta, asi que lo que conto el proveedor va siempre a
// la vista, marcado como suyo, y el consejo no da por buena una causa que el
// codigo no demuestra.
//
// Lo usan el texto (`http-provider.ts`) y los medios (`media-runner.ts`); el
// catalogo (`catalog-refresh.ts`) lee el motivo con `providerMessageFromBody`.
// Si cada uno lo explicara a su manera, el mismo 403 diria cosas distintas
// segun por donde llegara.
//
// Logica pura, sin red ni disco. Quien la llama pasa el texto por `redact`
// antes de que salga: es quien sabe que claves hay en juego.
import { clipAtWord } from './schemas.js';

/** cuanto se enseña, como mucho, de lo que contesto el proveedor */
export const PROVIDER_SAID_MAX_CHARS = 300;

/**
 * cuanto cuerpo de una respuesta fallida guarda el error para leer despues el
 * motivo.
 *
 * Mas que lo que se enseña porque un JSON cortado ya no se puede leer, y
 * entonces lo unico que quedaria por enseñar es la llave en crudo.
 */
export const PROVIDER_ERROR_BODY_MAX_CHARS = 4000;

/** un codigo corto y legible: `KudosUpfront`, `invalid_api_key`, `model_not_found` */
const PROVIDER_CODE_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]{1,47}$/;

function textField(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const limpio = value.replace(/\s+/g, ' ').trim();
  return limpio.length === 0 ? null : limpio;
}

function recordOf(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** la lista de validacion de FastAPI: `[{ loc: ['body', 'max_tokens'], msg }]` */
function validationMessage(detail: unknown): string | null {
  if (!Array.isArray(detail)) return null;
  const partes = detail.flatMap((item) => {
    const record = recordOf(item);
    const msg = textField(record?.['msg']);
    if (record === null || msg === null) return [];
    const loc = Array.isArray(record['loc'])
      ? record['loc']
          .filter((parte) => typeof parte === 'string' || typeof parte === 'number')
          .join('.')
      : '';
    return [loc.length > 0 ? `${loc}: ${msg}` : msg];
  });
  return partes.length === 0 ? null : partes.join('; ');
}

/**
 * el mensaje de un JSON de error, en los campos donde lo ponen las APIs que usa
 * Luxy: `message`, `error.message` o `error` suelto (el contrato de OpenAI y
 * casi todas las pasarelas) y `detail` (los servidores hechos con FastAPI,
 * suelto o como lista de validacion)
 */
function messageOf(json: Record<string, unknown>): string | null {
  const error = json['error'];
  return (
    textField(json['message']) ??
    textField(recordOf(error)?.['message']) ??
    textField(error) ??
    textField(json['detail']) ??
    validationMessage(json['detail'])
  );
}

/** el codigo de error, si lo trae: `rc` es el de AI Horde */
function codeOf(json: Record<string, unknown>): string | null {
  for (const value of [json['rc'], recordOf(json['error'])?.['code'], json['code']]) {
    if (typeof value === 'string' && PROVIDER_CODE_PATTERN.test(value)) return value;
  }
  return null;
}

function parseObject(text: string): Record<string, unknown> | null {
  if (!text.startsWith('{')) return null;
  try {
    return recordOf(JSON.parse(text));
  } catch {
    return null;
  }
}

/**
 * lo que dijo el proveedor en el cuerpo de una respuesta fallida, o null si no
 * hay nada legible.
 *
 * Del JSON se saca el mensaje y, detras y entre parentesis, su codigo: la llave
 * entera es ruido y a veces repite la peticion. Una pagina HTML —la de error de
 * un proxy— se queda en su titulo, que es lo unico que se lee. Un texto suelto
 * vale tal cual.
 */
export function providerMessageFromBody(body: string): string | null {
  const text = body.trim();
  if (text.length === 0) return null;

  if (/^<(!doctype|html|head|body)\b/i.test(text)) {
    const titulo = textField(/<title[^>]*>([^<]*)<\/title>/i.exec(text)?.[1]);
    return titulo === null ? null : clipAtWord(titulo, PROVIDER_SAID_MAX_CHARS);
  }

  const json = parseObject(text);
  if (json !== null) {
    // `{}` no dice nada, y enseñarlo como motivo seria fingir que dijo algo
    if (Object.keys(json).length === 0) return null;
    const mensaje = messageOf(json);
    const codigo = codeOf(json);
    if (mensaje !== null) {
      if (codigo === null || mensaje.includes(codigo)) {
        return clipAtWord(mensaje, PROVIDER_SAID_MAX_CHARS);
      }
      // el codigo no se puede perder al cortar: es lo que se busca en la
      // documentacion del proveedor
      const sitio = PROVIDER_SAID_MAX_CHARS - codigo.length - 3;
      return `${clipAtWord(mensaje, sitio)} (${codigo})`;
    }
    if (codigo !== null) return codigo;
  }
  return clipAtWord(text.replace(/\s+/g, ' '), PROVIDER_SAID_MAX_CHARS);
}

interface StatusGuide {
  /** lo que paso, sin el nombre delante: «rechazó esta petición (403, prohibido)» */
  what: string;
  /** que hacer. Nunca da por buena una causa que el codigo no demuestra */
  advice: string;
}

/** un 4xx que no tiene entrada propia */
const OTHER_CLIENT_ERROR_ADVICE =
  'Un error 4xx viene de la petición, no de su servidor: repetirla igual da lo mismo. Si ' +
  'acabas de cambiar algo en la conexión o en el modelo, deshazlo y vuelve a probar.';

/** un 5xx: lo que se puede hacer es lo mismo para todos */
const SERVER_ERROR_ADVICE =
  'Es un fallo de su lado, no de Luxy ni de la petición: inténtalo más tarde.';

function guideFor(status: number): StatusGuide {
  switch (status) {
    case 400:
      return {
        what: 'rechazó la petición (400, petición no válida)',
        advice:
          'Suele ser un ajuste que ese modelo no admite —razonamiento, muestreo o ' +
          'herramientas— o un «Máximo de tokens» mayor que el suyo. Si acabas de cambiar ' +
          'alguno, deshazlo y vuelve a probar.',
      };
    case 401:
      return {
        what: 'no aceptó la clave de API (401, sin autorización)',
        advice:
          'La clave guardada falta, caducó o no es de este servicio. Pega otra en Conexiones, ' +
          'en el campo «Clave de API» de esta conexión (en un proveedor HTTP, tras pulsar ' +
          '«Editar»). Si también la rechaza, genera una nueva en el proveedor.',
      };
    case 402:
      return {
        what: 'no atiende la petición (402, pago requerido)',
        advice:
          'La cuenta del proveedor se quedó sin saldo o sin crédito. Se arregla en el ' +
          'proveedor; mientras tanto, usa otra conexión.',
      };
    case 403:
      return {
        what: 'rechazó esta petición (403, prohibido)',
        advice:
          'Un 403 no siempre es la clave: también lo dan una cuenta o un plan sin acceso a ' +
          'ese modelo, unas normas de contenido o una petición más grande de lo que admite, ' +
          'como un «Máximo de tokens» por encima de su límite. Si acabas de cambiar algo en ' +
          'la conexión, deshazlo y vuelve a probar; si no cambiaste nada, revisa la clave en ' +
          'Conexiones.',
      };
    case 404:
      return {
        what: 'no encuentra lo que se le pide (404)',
        advice:
          'Suele ser el nombre del modelo o la URL base de la conexión: revísalos en ' +
          'Conexiones.',
      };
    case 408:
      return {
        what: 'cortó la petición porque tardaba en llegar (408)',
        advice:
          'Es un corte de tiempo en el envío, no un rechazo: repite, y si vuelve a pasar, ' +
          'revisa tu conexión a internet.',
      };
    case 413:
      return {
        what: 'rechazó la petición por demasiado grande (413)',
        advice: 'Lo que se envía no le cabe: acorta la conversación o el contexto, o quita imágenes.',
      };
    case 422:
      return {
        what: 'no puede procesar algún dato de la petición (422)',
        advice:
          'Entendió la petición, pero algún valor no le sirve. Suele ser un ajuste del ' +
          'modelo, como el «Máximo de tokens» o el razonamiento: si acabas de cambiar alguno, ' +
          'deshazlo y vuelve a probar.',
      };
    case 429:
      return {
        what: 'pide que se espere (429, demasiadas peticiones)',
        advice:
          'Si el motivo habla de frecuencia, espera un poco y repite. Si habla de cuota, de ' +
          'plan o de verificar la cuenta, esperar no lo arregla: se resuelve en el proveedor.',
      };
    case 500:
      return { what: 'tuvo un error interno (500)', advice: SERVER_ERROR_ADVICE };
    case 502:
      return {
        what: 'devolvió un error de pasarela (502)',
        advice: `Un servidor intermedio no obtuvo respuesta del modelo. ${SERVER_ERROR_ADVICE}`,
      };
    case 503:
      return {
        what: 'no está disponible ahora (503)',
        advice: `Está caído, en mantenimiento o saturado. ${SERVER_ERROR_ADVICE}`,
      };
    // 504 y 524 son el corte por tiempo del proxy de delante, el 524 el de
    // Cloudflare: el modelo tardo mas de lo que aguanta. No es un fallo interno,
    // y repetir con el mismo modelo lento no suele arreglarlo
    case 504:
    case 524:
      return {
        what: `tardó demasiado y la conexión cortó la petición (${status})`,
        advice:
          'Es un modelo lento o saturado: prueba con uno más rápido de la misma familia o ' +
          'repite más tarde.',
      };
    default:
      if (status >= 400 && status < 500) {
        return { what: `rechazó la petición (${status})`, advice: OTHER_CLIENT_ERROR_ADVICE };
      }
      if (status >= 500) return { what: `falló por su lado (${status})`, advice: SERVER_ERROR_ADVICE };
      return {
        what: `respondió con un código inesperado (${status})`,
        advice: 'Luxy no sabe qué significa en este proveedor: solo su motivo, si lo dio, lo explica.',
      };
  }
}

export interface ProviderHttpFailure {
  /** como se presenta quien fallo: la conexion y, si se sabe, el modelo */
  displayName: string;
  status: number;
  /** lo que dijo el proveedor (`providerMessageFromBody`); null si nada legible */
  said: string | null;
  /**
   * lo que sabe quien llama y el codigo no dice —las cabeceras de limite, los
   * intentos que ya se hicieron—, un parrafo por elemento, entre el motivo y el
   * consejo
   */
  details?: readonly string[];
  /**
   * el consejo, cuando quien llama sabe por que falla mejor que el codigo; sin
   * el, el de ese codigo
   */
  advice?: string;
}

/**
 * el aviso entero para una persona: que paso, lo que dijo el proveedor —o que
 * no dijo nada—, lo que añada quien llama y que hacer.
 */
export function explainProviderHttpFailure(failure: ProviderHttpFailure): string {
  const guia = guideFor(failure.status);
  const dijo = failure.said === null ? 'No dio ningún motivo.' : `Dijo: «${failure.said}»`;
  return [
    `${failure.displayName} ${guia.what}.`,
    dijo,
    ...(failure.details ?? []),
    failure.advice ?? guia.advice,
  ].join('\n\n');
}
