import { describe, expect, it } from 'vitest';
import {
  PROVIDER_SAID_MAX_CHARS,
  explainProviderHttpFailure,
  providerMessageFromBody,
} from './http-failure.js';

describe('providerMessageFromBody', () => {
  it('saca el mensaje de los campos donde lo ponen las APIs', () => {
    expect(providerMessageFromBody('{"message":"a"}')).toBe('a');
    expect(providerMessageFromBody('{"error":{"message":"b"}}')).toBe('b');
    expect(providerMessageFromBody('{"error":"c"}')).toBe('c');
    expect(providerMessageFromBody('{"detail":"d"}')).toBe('d');
  });

  // FastAPI repite en `input` lo que se le mando, y lo que se le manda puede ser
  // una conversacion privada
  it('lee la lista de validacion de FastAPI sin lo que se envio', () => {
    const body = JSON.stringify({
      detail: [
        { loc: ['body', 'max_tokens'], msg: 'debe ser menor o igual que 1024', input: 'texto privado' },
        { msg: 'otro fallo' },
      ],
    });
    const leido = providerMessageFromBody(body);
    expect(leido).toBe('body.max_tokens: debe ser menor o igual que 1024; otro fallo');
    expect(leido).not.toContain('texto privado');
  });

  it('pone el codigo detras, sin repetirlo si ya va en el mensaje', () => {
    expect(providerMessageFromBody('{"message":"sin kudos","rc":"KudosUpfront"}')).toBe(
      'sin kudos (KudosUpfront)',
    );
    expect(providerMessageFromBody('{"error":{"message":"m","code":"invalid_api_key"}}')).toBe(
      'm (invalid_api_key)',
    );
    expect(providerMessageFromBody('{"message":"m","code":"model_not_found"}')).toBe(
      'm (model_not_found)',
    );
    expect(
      providerMessageFromBody('{"message":"KudosUpfront: sin kudos","rc":"KudosUpfront"}'),
    ).toBe('KudosUpfront: sin kudos');
  });

  it('un codigo sin mensaje vale por si solo', () => {
    expect(providerMessageFromBody('{"rc":"KudosUpfront"}')).toBe('KudosUpfront');
  });

  it('no toma por codigo lo que no lo parece', () => {
    expect(providerMessageFromBody('{"message":"m","code":402}')).toBe('m');
    expect(providerMessageFromBody('{"message":"m","code":"con espacios dentro"}')).toBe('m');
  });

  it('de una pagina HTML se queda con su titulo', () => {
    expect(
      providerMessageFromBody(
        '<!DOCTYPE html><html><head><title>502 Bad Gateway</title></head><body>x</body></html>',
      ),
    ).toBe('502 Bad Gateway');
    expect(providerMessageFromBody('<html><body>sin titulo</body></html>')).toBeNull();
  });

  it('un texto suelto vale tal cual, con los espacios juntos', () => {
    expect(providerMessageFromBody('  Too   Many\nRequests ')).toBe('Too Many Requests');
  });

  // otro campo puede dar la pista, y callarlo seria decir «no dio ningún motivo»
  it('un JSON sin mensaje ni codigo, o que no se puede leer, se enseña como texto', () => {
    expect(providerMessageFromBody('{"ok":false}')).toBe('{"ok":false}');
    expect(providerMessageFromBody('{"message":"   ","reason":7}')).toBe('{"message":" ","reason":7}');
    expect(providerMessageFromBody('{"message":"cort')).toBe('{"message":"cort');
  });

  it('sin nada legible devuelve null', () => {
    expect(providerMessageFromBody('')).toBeNull();
    expect(providerMessageFromBody('   \n ')).toBeNull();
    expect(providerMessageFromBody('{}')).toBeNull();
    expect(providerMessageFromBody(' { } ')).toBeNull();
  });

  it('corta en palabra en el tope, y el codigo no se pierde al cortar', () => {
    const largo = 'palabra '.repeat(100).trim();
    const suelto = providerMessageFromBody(JSON.stringify({ message: largo }));
    expect(suelto?.length).toBeLessThanOrEqual(PROVIDER_SAID_MAX_CHARS);
    expect(suelto).toMatch(/palabra…$/);

    const conCodigo = providerMessageFromBody(JSON.stringify({ message: largo, rc: 'CodigoLargo' }));
    expect(conCodigo?.length).toBeLessThanOrEqual(PROVIDER_SAID_MAX_CHARS);
    expect(conCodigo).toMatch(/palabra… \(CodigoLargo\)$/);
  });
});

describe('explainProviderHttpFailure', () => {
  // los que tienen entrada propia, uno de cada familia sin ella y uno que no es
  // un error
  const ESTADOS = [400, 401, 402, 403, 404, 408, 413, 422, 429, 500, 502, 503, 504, 524, 418, 599, 302];

  it('cada codigo dice que paso, lo que dijo el proveedor y que hacer', () => {
    for (const status of ESTADOS) {
      const partes = explainProviderHttpFailure({ displayName: 'P', status, said: 'motivo' }).split(
        '\n\n',
      );
      expect(partes, String(status)).toHaveLength(3);
      expect(partes[0], String(status)).toMatch(/^P .+\.$/);
      expect(partes[0], String(status)).toContain(String(status));
      expect(partes[1], String(status)).toBe('Dijo: «motivo»');
      expect(partes[2]!.length, String(status)).toBeGreaterThan(20);
    }
  });

  // POR QUE EXISTE: el aviso de antes mandaba a «Ajustes -> Conexiones» y a un
  // boton «Probar» que Conexiones no tiene
  it('ningun consejo manda a un sitio o a un boton que no existen', () => {
    for (const status of ESTADOS) {
      const texto = explainProviderHttpFailure({ displayName: 'P', status, said: null });
      expect(texto, String(status)).not.toContain('Ajustes');
      expect(texto, String(status)).not.toContain('Probar');
      expect(texto, String(status)).not.toContain('->');
    }
  });

  // POR QUE EXISTE: un 403 de AI Horde salio como «rechazó la clave de API» y
  // Daniel creyo haberla borrado. Solo el 401 es la clave por definicion
  it('solo el 401 culpa a la clave; el 403 dice que no siempre es ella', () => {
    const noAutorizado = explainProviderHttpFailure({ displayName: 'P', status: 401, said: null });
    expect(noAutorizado).toContain('no aceptó la clave de API (401, sin autorización)');
    expect(noAutorizado).toContain('«Clave de API»');

    const prohibido = explainProviderHttpFailure({ displayName: 'P', status: 403, said: null });
    expect(prohibido).toContain('rechazó esta petición (403, prohibido)');
    expect(prohibido).toContain('Un 403 no siempre es la clave');
    expect(prohibido).toContain('«Máximo de tokens»');
    expect(prohibido).not.toContain('no aceptó la clave');
  });

  it('sin motivo dice que no lo dio', () => {
    const texto = explainProviderHttpFailure({ displayName: 'P', status: 500, said: null });
    expect(texto.split('\n\n')[1]).toBe('No dio ningún motivo.');
  });

  it('lo que añade quien llama va entre el motivo y el consejo', () => {
    const partes = explainProviderHttpFailure({
      displayName: 'P',
      status: 429,
      said: 'm',
      details: ['uno', 'dos'],
    }).split('\n\n');
    expect(partes.slice(1, 4)).toEqual(['Dijo: «m»', 'uno', 'dos']);
    expect(partes[4]).toContain('Si el motivo habla de frecuencia');
  });

  it('un consejo propio sustituye al del codigo', () => {
    const partes = explainProviderHttpFailure({
      displayName: 'P',
      status: 404,
      said: null,
      advice: 'Es una limitación conocida.',
    }).split('\n\n');
    expect(partes).toEqual(['P no encuentra lo que se le pide (404).', 'No dio ningún motivo.', 'Es una limitación conocida.']);
  });

  it('504 y 524 son un corte por tiempo, no un error interno', () => {
    for (const status of [504, 524]) {
      const texto = explainProviderHttpFailure({ displayName: 'P', status, said: null });
      expect(texto).toContain(`tardó demasiado y la conexión cortó la petición (${status})`);
      expect(texto).not.toContain('error interno');
    }
    expect(explainProviderHttpFailure({ displayName: 'P', status: 500, said: null })).toContain(
      'tuvo un error interno (500)',
    );
  });

  it('un codigo sin entrada propia se explica por su familia', () => {
    expect(explainProviderHttpFailure({ displayName: 'P', status: 418, said: null })).toContain(
      'P rechazó la petición (418).',
    );
    expect(explainProviderHttpFailure({ displayName: 'P', status: 599, said: null })).toContain(
      'P falló por su lado (599).',
    );
    expect(explainProviderHttpFailure({ displayName: 'P', status: 302, said: null })).toContain(
      'P respondió con un código inesperado (302).',
    );
  });
});
