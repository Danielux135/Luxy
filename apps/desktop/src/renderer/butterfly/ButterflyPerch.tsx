import { createContext, useContext, useLayoutEffect, useRef, type JSX } from 'react';

export const PerchRegistry = createContext<((node: HTMLElement) => () => void) | null>(null);

export function ButterflyPerch({ place, job, ready = true }: {
  place: 'header' | 'home' | 'composer' | 'approval'; job?: string; ready?: boolean;
}): JSX.Element {
  const register = useContext(PerchRegistry);
  const perch = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (ready && register && perch.current) return register(perch.current);
  }, [register, place, job, ready]);
  return <span ref={perch} data-butterfly-perch={place} data-job={job}/>;
}
