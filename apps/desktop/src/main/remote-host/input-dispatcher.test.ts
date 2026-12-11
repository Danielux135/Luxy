// pruebas del despacho de entrada.
//
// LO QUE MAS IMPORTA: que no quede nada pulsado. SendInput no reinicia el
// teclado, asi que un corte de red con Ctrl hundido deja la tecla pegada y el
// ordenador haciendo cosas raras sin que el usuario sepa por que.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WindowsInputPaused } from './windows-input-guard.js';
import { InputDispatcher, describeElevatedBlock, type InputBackend } from './input-dispatcher.js';
import { SENDINPUT_MAX, type DisplayInfo } from './monitors.js';
import type { ControlMessage } from '@luxy/remote-protocol';

function display(overrides: Partial<DisplayInfo> = {}): DisplayInfo {
  return {
    id: 'principal',
    label: 'Principal',
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    scaleFactor: 1,
    primary: true,
    rotation: 0,
    physical: { x: 0, y: 0, width: 1920, height: 1080 },
    ...overrides,
  };
}

const SEGUNDO = display({
  id: 'segundo',
  primary: false,
  bounds: { x: 1920, y: 0, width: 1920, height: 1080 },
  physical: { x: 1920, y: 0, width: 1920, height: 1080 },
});

/** backend que registra todo lo que se le pide */
function backendFalso(): InputBackend & { llamadas: string[] } {
  const llamadas: string[] = [];
  return {
    llamadas,
    moveTo: (p) => llamadas.push(`move ${p.dx},${p.dy}`),
    mouseButton: (b, a) => llamadas.push(`${b} ${a}`),
    scroll: (_p, dx, dy) => llamadas.push(`scroll ${dx},${dy}`),
    keyDown: (k) => llamadas.push(`down ${k}`),
    keyUp: (k) => llamadas.push(`up ${k}`),
    typeText: (t) => llamadas.push(`text ${t}`),
  };
}

let backend: ReturnType<typeof backendFalso>;
let dispatcher: InputDispatcher;

beforeEach(() => {
  backend = backendFalso();
  dispatcher = new InputDispatcher(backend, [display(), SEGUNDO]);
});

function mensaje(m: ControlMessage): ControlMessage {
  return m;
}

describe('raton', () => {
  it('mover traduce a coordenadas absolutas', () => {
    dispatcher.dispatch(mensaje({ type: 'mouse.move', x: 0, y: 0 }));
    expect(backend.llamadas[0]).toBe('move 0,0');
  });

  it('un clic completo no deja nada pulsado', () => {
    dispatcher.dispatch(mensaje({ type: 'mouse.button', button: 'left', action: 'down', x: 0.5, y: 0.5 }));
    expect(dispatcher.pressedCount()).toBe(1);

    dispatcher.dispatch(mensaje({ type: 'mouse.button', button: 'left', action: 'up', x: 0.5, y: 0.5 }));
    expect(dispatcher.pressedCount()).toBe(0);
  });

  it('el scroll pasa los dos ejes', () => {
    dispatcher.dispatch(mensaje({ type: 'mouse.scroll', x: 0.5, y: 0.5, dx: 0, dy: -3 }));
    expect(backend.llamadas[0]).toBe('scroll 0,-3');
  });
});

describe('LO QUE NO PUEDE QUEDAR PULSADO', () => {
  it('tras perder el permiso sólo reintenta los UP confirmados por el propio backend', () => {
    vi.useFakeTimers();
    let remaining = 0, desktopAvailable = true;
    const cleanup = vi.fn(() => {
      if (!desktopAvailable) throw new WindowsInputPaused();
      remaining = 0;
    });
    const input = {
      ...backendFalso(),
      ownedInput: { count: () => remaining, releaseAll: cleanup },
      mouseButton: vi.fn(() => { remaining++; }),
      keyUp: vi.fn(),
      typeText: vi.fn(),
    };
    const d = new InputDispatcher(input, [display()]);
    try {
      expect(d.dispatch({ type: 'mouse.button', action: 'down', button: 'left', x: 0.1, y: 0.5 }, () => true).ok).toBe(true);
      expect(d.pressedCount()).toBe(1);
      const released = vi.fn();
      d.whenReleased(released);
      desktopAvailable = false;
      d.releaseAll();
      expect(d.pressedCount()).toBe(1);
      expect(d.dispatch({ type: 'key.text', text: 'a' }, () => false).ok).toBe(false);
      expect(d.dispatch({ type: 'input.release_all' }, () => false).ok).toBe(false);
      expect(cleanup).toHaveBeenCalledOnce();
      vi.advanceTimersByTime(1_000);
      expect(released).not.toHaveBeenCalled();
      desktopAvailable = true;
      vi.advanceTimersByTime(3_000);
      expect(d.pressedCount()).toBe(0);
      expect(released).toHaveBeenCalledOnce();
      expect(d.dispatch({ type: 'key.text', text: 'a' }, () => false).ok).toBe(false);
      expect(cleanup.mock.calls.every(args => args.length === 0)).toBe(true);
      expect(input.mouseButton).toHaveBeenCalledOnce();
      expect(input.keyUp).not.toHaveBeenCalled();
      expect(input.typeText).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  it.each([0, 1])('respeta el prefijo nativo confirmado de un lote de texto interrumpido (%s DOWN)', inserted => {
    let remaining = 0;
    const cleanup = vi.fn(() => { remaining = 0; });
    const input = { ...backendFalso(), ownedInput: { count: () => remaining, releaseAll: cleanup },
      typeText: () => { remaining = inserted; throw new Error('inserción incompleta'); } };
    const d = new InputDispatcher(input, [display()]);
    expect(d.dispatch({ type: 'key.text', text: 'X' }).ok).toBe(false);
    expect(d.pressedCount()).toBe(inserted);
    d.releaseAll();
    expect(d.pressedCount()).toBe(0);
    expect(cleanup.mock.calls).toEqual([[]]);
    expect(input.llamadas).toEqual([]);
  });

  it('un arrastre interrumpido deja el boton pulsado... hasta releaseAll', () => {
    // el caso real: se cae el canal a mitad de arrastrar una ventana
    dispatcher.dispatch(mensaje({ type: 'mouse.button', button: 'left', action: 'down', x: 0.2, y: 0.2 }));
    dispatcher.dispatch(mensaje({ type: 'mouse.move', x: 0.5, y: 0.5 }));
    expect(dispatcher.pressedCount()).toBe(1);

    dispatcher.releaseAll();

    expect(dispatcher.pressedCount()).toBe(0);
    expect(backend.llamadas).toContain('left up');
  });

  it('releaseAll NO mueve el cursor: suelta sin punto', () => {
    // soltar a ciegas no sabe donde esta el cursor. Si se pasara {dx:0,dy:0},
    // cortar la sesion con un boton pulsado teletransportaria el cursor del
    // usuario a la esquina superior izquierda de su pantalla.
    const puntos: Array<unknown> = [];
    const espia = backendFalso();
    espia.mouseButton = (_b, _a, p) => puntos.push(p);
    const d = new InputDispatcher(espia, [display()]);

    d.dispatch(mensaje({ type: 'mouse.button', button: 'left', action: 'down', x: 0.5, y: 0.5 }));
    d.releaseAll();

    expect(puntos[puntos.length - 1]).toBeNull();
  });

  it('releaseAll suelta VARIOS botones', () => {
    for (const boton of ['left', 'right', 'middle'] as const) {
      dispatcher.dispatch(mensaje({ type: 'mouse.button', button: boton, action: 'down', x: 0.5, y: 0.5 }));
    }
    expect(dispatcher.pressedCount()).toBe(3);

    dispatcher.releaseAll();
    expect(dispatcher.pressedCount()).toBe(0);
  });

  it('el mensaje input.release_all del cliente tambien suelta', () => {
    dispatcher.dispatch(mensaje({ type: 'mouse.button', button: 'left', action: 'down', x: 0.5, y: 0.5 }));
    dispatcher.dispatch(mensaje({ type: 'input.release_all' }));
    expect(dispatcher.pressedCount()).toBe(0);
  });

  it('un error nativo aislado conserva sólo la liberación pendiente y veta nuevas órdenes hasta confirmarla', () => {
    vi.useFakeTimers();
    try {
      const mouseButton = backend.mouseButton;
      let reject = true;
      backend.mouseButton = (button, action, point) => {
        if (button === 'left' && action === 'up' && reject) throw new Error('SendInput parcial');
        mouseButton(button, action, point);
      };
      for (const button of ['left', 'right'] as const)
        dispatcher.dispatch({ type: 'mouse.button', button, action: 'down', x: 0, y: 0 });
      dispatcher.releaseAll();
      expect(dispatcher.pressedCount()).toBe(1);
      const blocked = dispatcher.dispatch({ type: 'key.text', text: 'antiguo' });
      expect(blocked.ok).toBe(false);
      expect(blocked.protectedInput).toBeUndefined();
      expect(backend.llamadas).toEqual(['left down', 'right down', 'right up']);
      reject = false;
      vi.advanceTimersByTime(1000);
      expect(dispatcher.pressedCount()).toBe(0);
      expect(dispatcher.dispatch({ type: 'key.text', text: 'nuevo' }).ok).toBe(true);
      expect(backend.llamadas).toEqual(['left down', 'right down', 'right up', 'left up', 'text nuevo']);
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  it('ante un fallo parcial conserva la pulsación para poder liberarla', () => {
    // si la llamada nativa falla, el boton tiene que quedar registrado para que
    // releaseAll lo suelte. Al reves se quedaria pulsado sin que nadie lo supiera.
    const roto = backendFalso();
    roto.mouseButton = () => {
      throw new Error('fallo');
    };
    const d = new InputDispatcher(roto, [display()]);

    const resultado = d.dispatch(
      mensaje({ type: 'mouse.button', button: 'left', action: 'down', x: 0.5, y: 0.5 }),
    );

    expect(resultado.ok).toBe(false);
    expect(d.pressedCount()).toBe(1);
    roto.mouseButton = () => {};
    d.releaseAll();
  });

  it('un fallo de la capa nativa NO tumba la sesion: se informa', () => {
    // si dispatch propagara, un solo clic fallido cortaria la conexion por nada
    const roto = backendFalso();
    roto.moveTo = () => {
      throw new Error('SendInput fallo');
    };
    const d = new InputDispatcher(roto, [display()]);

    const resultado = d.dispatch(mensaje({ type: 'mouse.move', x: 0.5, y: 0.5 }));

    expect(resultado.ok).toBe(false);
    expect(resultado.reason).toContain('SendInput');
  });
});

describe('interrupción de Windows entre eventos', () => {
  it('un error ordinario al soltar una tecla no permite nuevas pulsaciones ni olvida la tecla', () => {
    const up = backend.keyUp;
    backend.keyUp = () => { throw new Error('cero eventos aceptados'); };
    expect(dispatcher.dispatch({ type: 'key.press', key: 'f4', modifiers: [] }).ok).toBe(false);
    dispatcher.releaseAll();
    expect(dispatcher.pressedCount()).toBe(1);
    expect(dispatcher.dispatch({ type: 'key.text', text: 'antiguo' }).ok).toBe(false);
    backend.keyUp = up;
    expect(dispatcher.dispatch({ type: 'key.text', text: 'nuevo' }).ok).toBe(true);
    expect(backend.llamadas).toEqual(['down f4', 'up f4', 'text nuevo']);
  });
  it('un botón que Windows impidió pulsar no se suelta a posteriori', () => {
    backend.mouseButton = () => { throw new WindowsInputPaused(); };
    expect(dispatcher.dispatch({ type: 'mouse.button', button: 'left', action: 'down', x: 0, y: 0 })).toMatchObject({ protectedInput: true });
    expect(dispatcher.pressedCount()).toBe(0);
  });

  it('al volver al escritorio suelta la tecla realmente pulsada antes de continuar', () => {
    let paused = false;
    backend.keyDown = (key) => {
      if (key === 'f4') { paused = true; throw new WindowsInputPaused(); }
      backend.llamadas.push('down ' + key);
    };
    backend.keyUp = (key) => {
      if (paused) throw new WindowsInputPaused();
      backend.llamadas.push('up ' + key);
    };
    expect(dispatcher.dispatch({ type: 'key.press', key: 'f4', modifiers: ['alt'] }).protectedInput).toBe(true);
    expect(dispatcher.pressedCount()).toBe(1);
    dispatcher.dispatch({ type: 'input.release_all' });
    expect(dispatcher.dispatch({ type: 'key.text', text: 'antiguo' }).protectedInput).toBe(true);
    paused = false;
    expect(dispatcher.dispatch({ type: 'key.text', text: 'nuevo' }).ok).toBe(true);
    expect(backend.llamadas).toEqual(['down alt', 'up alt', 'text nuevo']);
  });

  it('tras cortar durante la elevación reintenta sólo la liberación al volver, una vez', () => {
    vi.useFakeTimers();
    try {
      dispatcher.dispatch({ type: 'mouse.button', action: 'down', button: 'left', x: 0, y: 0 });
      const original = backend.mouseButton;
      backend.mouseButton = () => { throw new WindowsInputPaused(); };
      dispatcher.releaseAll();
      dispatcher.releaseAll();
      expect(vi.getTimerCount()).toBe(1);
      vi.advanceTimersByTime(1_000);
      expect(dispatcher.pressedCount()).toBe(1);
      backend.mouseButton = original;
      vi.advanceTimersByTime(3_000);
      expect(backend.llamadas).toEqual(['left down', 'left up']);
      expect(dispatcher.pressedCount()).toBe(0);
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });

  it('conserva un arrastre si Windows intercepta el evento de soltarlo', () => {
    const down = { type: 'mouse.button', button: 'left', action: 'down', x: 0, y: 0 } as const;
    dispatcher.dispatch(down);
    const original = backend.mouseButton;
    backend.mouseButton = () => { throw new WindowsInputPaused(); };
    dispatcher.dispatch({ ...down, action: 'up' });
    dispatcher.releaseAll();
    expect(dispatcher.pressedCount()).toBe(1);
    backend.mouseButton = original;
    dispatcher.dispatch({ type: 'key.text', text: 'nuevo' });
    expect(backend.llamadas).toEqual(['left down', 'left up', 'text nuevo']);
  });
});

describe('teclado', () => {
  it('una combinacion pulsa y suelta todo', () => {
    dispatcher.dispatch(mensaje({ type: 'key.press', key: 'f4', modifiers: ['alt'] }));

    expect(backend.llamadas).toEqual(['down alt', 'down f4', 'up f4', 'up alt']);
    expect(dispatcher.pressedCount()).toBe(0);
  });

  it('los modificadores se sueltan en ORDEN INVERSO', () => {
    // es lo que hace un teclado real; soltarlos en el mismo orden deja
    // combinaciones intermedias que algunas aplicaciones interpretan
    dispatcher.dispatch(mensaje({ type: 'key.press', key: 'KeyT', modifiers: ['ctrl', 'shift'] }));

    const soltados = backend.llamadas.filter((l) => l.startsWith('up '));
    expect(soltados).toEqual(['up KeyT', 'up shift', 'up ctrl']);
  });

  it('el texto va por su propio camino', () => {
    // KEYEVENTF_UNICODE, que no sirve para modificadores ni atajos
    dispatcher.dispatch(mensaje({ type: 'key.text', text: 'año 🙂' }));
    expect(backend.llamadas[0]).toBe('text año 🙂');
  });
});

describe('monitores', () => {
  it('cambiar de monitor mueve el origen de las coordenadas', () => {
    const antes = dispatcher.dispatch(mensaje({ type: 'mouse.move', x: 0, y: 0 }));
    expect(antes.ok).toBe(true);
    expect(backend.llamadas[0]).toBe('move 0,0');

    dispatcher.dispatch(mensaje({ type: 'monitor.select', monitorId: 'segundo' }));
    dispatcher.dispatch(mensaje({ type: 'mouse.move', x: 0, y: 0 }));

    // la esquina del segundo monitor NO es 0: esta a la derecha
    const ultima = backend.llamadas[backend.llamadas.length - 1]!;
    const dx = Number(ultima.replace('move ', '').split(',')[0]);
    expect(dx).toBeGreaterThan(SENDINPUT_MAX * 0.4);
  });

  it('elegir un monitor que no existe se rechaza', () => {
    const resultado = dispatcher.dispatch(mensaje({ type: 'monitor.select', monitorId: 'no-existe' }));
    expect(resultado.ok).toBe(false);
    expect(resultado.reason).toContain('ya no existe');
  });

  it('si el monitor elegido DESAPARECE se vuelve al primario', () => {
    // desconectar un monitor a mitad de sesion no debe dejar el cursor apuntando
    // a la nada
    dispatcher.dispatch(mensaje({ type: 'monitor.select', monitorId: 'segundo' }));
    expect(dispatcher.currentMonitorId()).toBe('segundo');

    dispatcher.updateDisplays([display()]);

    expect(dispatcher.currentMonitorId()).toBeNull();
    expect(dispatcher.dispatch(mensaje({ type: 'mouse.move', x: 0, y: 0 })).ok).toBe(true);
  });

  it('sin monitores no se despacha nada', () => {
    dispatcher.updateDisplays([]);
    const resultado = dispatcher.dispatch(mensaje({ type: 'mouse.move', x: 0.5, y: 0.5 }));

    expect(resultado.ok).toBe(false);
    expect(resultado.reason).toContain('monitor');
  });
});

describe('el fallo silencioso de UIPI', () => {
  it('una ventana elevada se explica, en vez de parecer que Luxy no funciona', () => {
    // SendInput devuelve exito y no pasa nada. La documentacion de Microsoft:
    // "neither GetLastError nor the return value will indicate the failure"
    const aviso = describeElevatedBlock({ title: 'Administrador de tareas', elevated: true });

    expect(aviso).not.toBeNull();
    expect(aviso).toContain('Administrador de tareas');
    expect(aviso).toContain('administrador');
    // y se dice que NO es culpa de Luxy
    expect(aviso).toContain('No es un fallo de Luxy');
  });

  it('una ventana normal no genera aviso', () => {
    expect(describeElevatedBlock({ title: 'Bloc de notas', elevated: false })).toBeNull();
    expect(describeElevatedBlock(null)).toBeNull();
  });

  it('sin titulo el aviso sigue siendo util', () => {
    const aviso = describeElevatedBlock({ title: '   ', elevated: true });
    expect(aviso).toContain('la ventana activa');
  });
});
