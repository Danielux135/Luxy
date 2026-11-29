import { useLayoutEffect, useRef, useState } from 'react';
import { motionPreference } from '../../motion-preference.js';

/** si ya está leyendo más arriba, una respuesta nueva no le mueve la línea que tenía delante */
export function nearTranscriptEnd(top: number, height: number, content: number): boolean {
  return content - top - height <= 32;
}

export function usePrivateTranscript(id: string | null, last: number | null, visible: boolean) {
  const port = useRef<HTMLDivElement>(null);
  const previous = useRef({ id, visible: false });
  const [atEnd, setAtEnd] = useState(true);
  const follow = useRef(true);
  const track = (): void => {
    const node = port.current;
    if (node === null) return;
    const next = nearTranscriptEnd(node.scrollTop, node.clientHeight, node.scrollHeight);
    follow.current = next;
    setAtEnd(next);
  };
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { id, visible };
    const node = port.current;
    if (!visible || !node) return;
    if (before.id !== id || !before.visible || follow.current) node.scrollTop = node.scrollHeight;
    track();
  }, [id, last, visible]);
  const jump = (): void => {
    const node = port.current;
    if (node) node.scrollTo({ top: node.scrollHeight,
      behavior: motionPreference() === 'full' ? 'smooth' : 'instant' });
  };
  const followReply = (): void => {
    follow.current = true;
    const node = port.current;
    if (node) node.scrollTop = node.scrollHeight;
    setAtEnd(true);
  };
  return { port, atEnd, track, jump, followReply };
}
