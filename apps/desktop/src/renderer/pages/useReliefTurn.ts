import { useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { reliefTurn } from './relief-desk.js';

export function useReliefTurn(folded: boolean) {
  const stage = useRef<HTMLDivElement>(null);
  const rotation = useRef({ yaw: 0, pitch: 0 });
  const drag = useRef<{ id: number; x: number; y: number; yaw: number; pitch: number; moved: boolean } | null>(null);
  const ignoreClick = useRef(false);
  const [turned, setTurned] = useState(false);
  const write = (yaw: number, pitch: number): void => {
    rotation.current = { yaw, pitch };
    stage.current?.style.setProperty('--drag-yaw', yaw + 'deg');
    stage.current?.style.setProperty('--drag-pitch', pitch + 'deg');
  };
  function reset(): void { write(0, 0); setTurned(false); }
  function onPointerDown(event: PointerEvent<HTMLDivElement>): void {
    ignoreClick.current = false;
    if (!folded || !event.isPrimary || event.button !== 0) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, ...rotation.current, moved: false };
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>): void {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    const next = reliefTurn(start, event.clientX - start.x, event.clientY - start.y, event.pointerType === 'touch', start.moved);
    if (!next) return;
    if (!start.moved) {
      start.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.dataset.dragging = 'true';
      setTurned(true);
      ignoreClick.current = true;
    }
    write(next.yaw, next.pitch);
  }
  function finish(event: PointerEvent<HTMLDivElement>): void {
    if (drag.current?.id !== event.pointerId) return;
    delete event.currentTarget.dataset.dragging;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function onClickCapture(event: MouseEvent<HTMLDivElement>): void {
    if (!ignoreClick.current) return;
    ignoreClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }
  return { turned, reset, stage, events: {
    onPointerDown, onPointerMove, onPointerUp: finish, onPointerCancel: finish, onLostPointerCapture: finish, onClickCapture,
    onPointerLeave: (event: PointerEvent<HTMLDivElement>) => { if (!drag.current?.moved) finish(event); },
  } };
}
