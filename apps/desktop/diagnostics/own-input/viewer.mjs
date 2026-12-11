// Chromium routes each DevTools gesture to this fixture's webContents only.
import assert from 'node:assert/strict';
import { verifyRenderer } from '../isolated-renderer.mjs';
verifyRenderer(import.meta.dirname, 'own-input-viewer-', 'startInputFixture', {
  offscreen: true,
  async exercise({ win, run }) {
    await run('startInputFixture');
    const target = win.webContents.debugger;
    target.attach('1.3');
    const mouse = (type, x, y, options = {}) =>
      target.sendCommand('Input.dispatchMouseEvent', { type, x, y, ...options });
    const key = (key, code) =>
      target.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', key, code });
    try {
      await mouse('mousePressed', 140, 140, { button: 'left', buttons: 1, clickCount: 1 });
      await mouse('mouseReleased', 140, 140, { button: 'left', buttons: 0, clickCount: 1 });
      const denied = await run('readInputFixture');
      assert.equal(denied.accepted.length, 0);
      assert.ok(denied.rejected.includes('not_permitted'));
      await run('grantInputFixture');
      await mouse('mousePressed', 140, 140, { button: 'left', buttons: 1, clickCount: 1 });
      await mouse('mouseMoved', 240, 140, { buttons: 1 });
      await mouse('mouseWheel', 240, 140, { deltaX: 3, deltaY: -5 });
      await key('ñ', 'Semicolon');
      await key('F8', 'F8');
      await key('F6', 'F6');
      assert.ok((await run('readInputFixture')).localFocus);
      await mouse('mouseReleased', 240, 140, { button: 'left', buttons: 0, clickCount: 1 });
      await run('pauseInputFixture');
      await mouse('mousePressed', 240, 140, { button: 'left', buttons: 1, clickCount: 1 });
      await mouse('mouseReleased', 240, 140, { button: 'left', buttons: 0, clickCount: 1 });
      const state = await run('readInputFixture'),
        messages = state.accepted;
      assert.equal(
        messages.filter((m) => m.type === 'mouse.button' && m.action === 'down').length,
        1,
      );
      assert.ok(messages.some((m) => m.type === 'mouse.move' && m.x === 0.5 && m.y === 0.5));
      assert.ok(messages.some((m) => m.type === 'mouse.scroll' && m.dx === 0.03 && m.dy === 0.05));
      assert.ok(messages.some((m) => m.type === 'key.text' && m.text === 'ñ'));
      assert.ok(messages.some((m) => m.type === 'key.press' && m.key === 'f8'));
      assert.equal(messages.filter((m) => m.type === 'input.release_all').length, 1);
      return 'Chromium propio: Solo ver denegado; clic, arrastre, rueda fraccionaria, Unicode, F8, liberación F6 y pausa confirmados.';
    } finally {
      target.detach();
    }
  },
});
