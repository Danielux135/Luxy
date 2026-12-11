import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import koffi from 'koffi';
import {
  guardControlMessage,
  newReplayWindow,
  PROTOCOL_VERSION,
  type ControlMessage,
} from '@luxy/remote-protocol';
import { createKoffiInputBackend } from '../../src/main/remote-host/input-backend-koffi.js';
import { InputAuthorizationExpired, InputDispatcher } from '../../src/main/remote-host/input-dispatcher.js';
import { WindowsInputPaused } from '../../src/main/remote-host/windows-input-guard.js';

const attendedFlag = '--attended-elevated';

async function run() {
  const attended = process.argv.includes(attendedFlag);
  const args = process.argv.slice(attended ? process.argv.indexOf(attendedFlag) + 1 : 2);
  const [name, rawHwnd, rawPid, ...values] = args;
  assert.match(name ?? '', attended ? /^Default$/ : /^LuxyInputTest[a-f0-9]{32}$/);
  if (attended) {
    const { app } = await import('electron');
    app.disableHardwareAcceleration();
    await app.whenReady();
  }
  const user = koffi.load('user32.dll');
  const open = user.func('OpenDesktopW', 'void *', ['str16', 'uint32', 'int', 'uint32']);
  const attach = user.func('SetThreadDesktop', 'int', ['void *']);
  const foreground = user.func('GetForegroundWindow', 'intptr', []);
  const pidOf = user.func('GetWindowThreadProcessId', 'uint32', ['intptr', 'uint32 *']);
  const keyState = user.func('GetAsyncKeyState', 'int16', ['int']);
  if (!attended) {
    const desktop = open(name, 0, 0, 0x81);
    assert.ok(desktop && attach(desktop), 'No se pudo asociar el hilo al escritorio exclusivo.');
  }
  if (rawHwnd === '--preflight') {
    console.log('Hilo y ventana física en el escritorio privado inactivo.');
    return;
  }
  assert.ok(rawHwnd && rawPid && values.length === 6);
  const [targetX, targetY, x, y, width, height] = values.map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  assert.ok([targetX, targetY, x, y, width, height].every(Number.isSafeInteger));
  assert.ok(
    width > 1 &&
      height > 1 &&
      targetX >= x &&
      targetX < x + width &&
      targetY >= y &&
      targetY < y + height,
  );
  const pointType = koffi.struct('LUXY_OWN_INPUT_POINT', { x: 'int32', y: 'int32' });
  const atPoint = user.func('WindowFromPhysicalPoint', 'intptr', [pointType]);
  const rootOf = user.func('GetAncestor', 'intptr', ['intptr', 'uint32']);
  const owned = (handle: ReturnType<typeof foreground>) => {
    if (String(handle) !== rawHwnd) return false;
    const pid = new Uint32Array(1);
    return !!pidOf(handle, pid) && pid[0] === Number(rawPid);
  };
  // The fixture only sends while its own HWND and PID still own both focus and
  // the planned pointer location. The native backend checks independently.
  const belongsAt = (screenX: number, screenY: number) => {
    if (!owned(foreground())) return false;
    if (!attended) return true;
    const handle = atPoint({ x: screenX, y: screenY });
    const pid = new Uint32Array(1);
    return !!handle && !!pidOf(handle, pid) && pid[0] === Number(rawPid) &&
      owned(rootOf(handle, 2));
  };
  const belongs = () => belongsAt(targetX, targetY);
  assert.ok(belongs(), 'El foco no pertenece a la ventana propia.');
  assert.ok(
    [1, 2, 4, 0x10, 0x11, 0x12, 0x5b, 0x5c].every((k) => (keyState(k) & 0x8000) === 0),
    'Hay un botón o modificador físico pulsado.',
  );
  let approved = false;
  const result = await createKoffiInputBackend(attended ? () => approved && belongs() : undefined);
  assert.ok(result.ok, result.ok ? '' : result.reason);
  const backend = result.backend;
  const native = new InputDispatcher(backend, [
    {
      id: 'fixture',
      label: 'Fixture',
      primary: true,
      scaleFactor: 1,
      rotation: 0,
      bounds: { x, y, width, height },
    },
  ]);
  const sid = randomUUID(),
    window = newReplayWindow();
  let seq = 0;
  const point = { x: (targetX - x) / (width - 1), y: (targetY - y) / (height - 1) };
  const framed = (msg: ControlMessage) =>
    JSON.stringify({ v: PROTOCOL_VERSION, sid, seq: ++seq, ts: Date.now(), msg });
  const readOnly = guardControlMessage(framed({ type: 'key.text', text: 'q' }), {
    sessionId: sid,
    granted: ['view'],
    active: true,
    window,
  });
  assert.ok(!readOnly.ok && readOnly.code === 'not_permitted');
  if (process.env.LUXY_TEST_EXPECT_ELEVATED === '1') {
    assert.equal(
      result.hostElevated,
      true,
      'La prueba negativa requiere un anfitrión realmente elevado.',
    );
    assert.equal(backend.inputAvailable(), false);
    for (const msg of [
      { type: 'key.text', text: 'ñ' },
      { type: 'mouse.button', button: 'left', action: 'down', ...point },
    ] as const) {
      const permit = guardControlMessage(framed(msg), {
        sessionId: sid,
        granted: ['view', 'control'],
        active: true,
        window,
      });
      assert.ok(permit.ok);
      assert.equal(native.dispatch(permit.message, belongs).protectedInput, true);
    }
    assert.equal(native.pressedCount(), 0);
    console.log(
      'TokenElevation=true: teclado y ratón rechazados por el backend en una ventana propia.',
    );
    return;
  }
  if (attended) {
    assert.equal(result.hostElevated, true, 'La prueba atendida requiere un proceso ya elevado.');
    assert.equal(backend.inputAvailable(), false);
    assert.throws(() => backend.typeText('n', belongs), WindowsInputPaused);
    const absolute = { dx: Math.round(point.x * 65535), dy: Math.round(point.y * 65535) };
    assert.throws(() => backend.mouseButton('left', 'down', absolute, belongs), WindowsInputPaused);
    approved = true;
    assert.ok(backend.inputAvailable(), 'El token o el escritorio real no satisfacen el permiso elevado.');
    const expiredAt = performance.now();
    const expired = () => belongs() && performance.now() < expiredAt;
    assert.throws(() => backend.typeText('x', expired), InputAuthorizationExpired);
    assert.throws(() => backend.mouseButton('left', 'down', absolute, expired), InputAuthorizationExpired);
  }

  assert.ok(
    backend.inputAvailable(),
    'El guard de Windows no autorizó el escritorio ordinario de prueba.',
  );
  const send = (msg: ControlMessage, authorized = belongs) => {
    const allowed = guardControlMessage(framed(msg), {
      sessionId: sid,
      granted: ['view', 'control'],
      active: true,
      window,
    });
    assert.ok(allowed.ok);
    const dispatched = native.dispatch(allowed.message, authorized);
    assert.ok(dispatched.ok, dispatched.reason);
  };
  send({ type: 'mouse.move', ...point });
  if (!attended) {
    send({ type: 'mouse.button', button: 'left', action: 'down', ...point });
    send({ type: 'input.release_all' });
  }
  send({ type: 'mouse.scroll', dx: 0, dy: 1, ...point });
  send({ type: 'key.press', key: 'f8', modifiers: [] });
  send({ type: 'key.text', text: 'ñ' });
  assert.equal(native.pressedCount(), 0);
  if (attended) {
    const pressed = () => (keyState(1) & 0x8000) !== 0;
    const dragX = targetX + 20;
    const dragY = targetY + 10;
    const dragOwn = () => belongs() && belongsAt(dragX, dragY);
    assert.ok(dragOwn(), 'El recorrido del arrastre queda fuera de la ventana propia.');
    try {
      send({ type: 'mouse.button', button: 'left', action: 'down', ...point });
      assert.equal(native.pressedCount(), 1);
      send({ type: 'mouse.move', x: (dragX - x) / (width - 1), y: (dragY - y) / (height - 1) }, dragOwn);
      for (let attempt = 0; attempt < 20 && !pressed(); attempt++) await wait(10);
      assert.ok(pressed() && dragOwn(), 'No se confirmó el DOWN propio al arrastrar.');
      console.log('DOWN de arrastre confirmado por SendInput y Windows.');
    } finally {
      approved = false;
      native.releaseAll();
    }
    assert.equal(native.pressedCount(), 0);
    for (let attempt = 0; attempt < 20 && pressed(); attempt++) await wait(10);
    assert.ok(!pressed(), 'Windows aún muestra el botón pulsado después de la limpieza.');
    console.log('UP local sin movimiento confirmado después de retirar el permiso.');
    assert.throws(() => backend.typeText('r', belongs), WindowsInputPaused);
    const absolute = { dx: Math.round(point.x * 65535), dy: Math.round(point.y * 65535) };
    assert.throws(() => backend.mouseButton('left', 'down', absolute, belongs), WindowsInputPaused);
    console.log('Sin enviar entrada antes del permiso, con autorización caducada y tras revocarlo.');
  }
  await wait(180);
  console.log('Guard Solo ver, control concedido, liberación y guard nativo aprobados.');
}
run().then(() => finish(0), (error) => {
  console.error(error.message);
  return finish(1);
});

async function finish(code: number): Promise<void> {
  if (process.argv.includes(attendedFlag)) (await import('electron')).app.exit(code);
  else process.exitCode = code;
}
