import { useState, type JSX } from 'react';
import type { Appearance } from '../appearance.js';
import { useMotionPreference } from '../motion-preference.js';

export function motionDescription(choice: Appearance['motion'], systemReduced: boolean): string {
  if (choice === 'reduced') return 'Movimiento reducido en Luxy.';
  return systemReduced ? 'Windows solicita movimiento reducido.' : 'Windows permite las animaciones.';
}

export function MotionPreview({ choice }: { choice: Appearance['motion'] }): JSX.Element {
  const systemReduced = useMotionPreference() === 'windows';
  const [raised, setRaised] = useState(false);
  return <div className="appearance-motion-proof">
    <span className="appearance-motion-stack" aria-hidden="true" data-raised={raised}>
      <i/><i/><i/>
    </span>
    <div><p role="status">{motionDescription(choice,systemReduced)}</p>
      <button type="button" className="btn btn--quiet" aria-pressed={raised} onClick={() => setRaised(!raised)}>Probar movimiento</button>
    </div>
  </div>;
}
