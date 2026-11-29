import { expect, it } from 'vitest';
import { motionDescription } from './MotionPreview.js';

it('explica si el movimiento se reduce en Luxy o por la preferencia del sistema', () => {
  expect(motionDescription('system',false)).toBe('Windows permite las animaciones.');
  expect(motionDescription('system',true)).toBe('Windows solicita movimiento reducido.');
  expect(motionDescription('reduced',false)).toBe('Movimiento reducido en Luxy.');
  expect(motionDescription('reduced',true)).toBe('Movimiento reducido en Luxy.');
});
