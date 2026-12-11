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
import { InputDispatcher } from '../../src/main/remote-host/input-dispatcher.js';

async function run() {
  const [name, rawHwnd, rawPid, ...values] = process.argv.slice(2);
  assert.match(name ?? '', /^LuxyInputTest[a-f0-9]{32}$/);
  const user = koffi.load('user32.dll');
  const open = user.func('OpenDesktopW', 'void *', ['str16', 'uint32', 'int', 'uint32']);
  const attach = user.func('SetThreadDesktop', 'int', ['void *']);
  const foreground = user.func('GetForegroundWindow', 'intptr', []);
  const pidOf = user.func('GetWindowThreadProcessId', 'uint32', ['intptr', 'uint32 *']);
  const keyState = user.func('GetAsyncKeyState', 'int16', ['int']);
  const desktop = open(name, 0, 0, 0x81);
  assert.ok(desktop && attach(desktop), 'No se pudo asociar el hilo al escritorio exclusivo.');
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
  // The Koffi backend separately checks UOI_IO on this thread's desktop before
  // every SendInput. Never attach this driver to the user's Default desktop.
  const belongs = () => {
    const handle = foreground();
    if (String(handle) !== rawHwnd) return false;
    const pid = new Uint32Array(1);
    return !!pidOf(handle, pid) && pid[0] === Number(rawPid);
  };
  assert.ok(belongs(), 'El foco no pertenece a la ventana propia.');
  assert.ok(
    [1, 2, 4, 0x10, 0x11, 0x12, 0x5b, 0x5c].every((k) => (keyState(k) & 0x8000) === 0),
    'Hay un botón o modificador físico pulsado.',
  );
  const result = await createKoffiInputBackend();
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
  assert.ok(
    backend.inputAvailable(),
    'El guard de Windows no autorizó el escritorio ordinario de prueba.',
  );
  const send = (msg: ControlMessage) => {
    const allowed = guardControlMessage(framed(msg), {
      sessionId: sid,
      granted: ['view', 'control'],
      active: true,
      window,
    });
    assert.ok(allowed.ok);
    const dispatched = native.dispatch(allowed.message, belongs);
    assert.ok(dispatched.ok, dispatched.reason);
  };
  send({ type: 'mouse.move', ...point });
  send({ type: 'mouse.button', button: 'left', action: 'down', ...point });
  send({ type: 'input.release_all' });
  send({ type: 'mouse.scroll', dx: 0, dy: 1, ...point });
  send({ type: 'key.press', key: 'f8', modifiers: [] });
  send({ type: 'key.text', text: 'ñ' });
  assert.equal(native.pressedCount(), 0);
  await wait(180);
  console.log('Guard Solo ver, control concedido, liberación y guard nativo aprobados.');
}
run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
