import { createContext, useContext, useLayoutEffect, useRef, type JSX } from 'react';

type Place = 'header' | 'home' | 'composer' | 'approval' | 'section' | 'panel' | 'dialog';
export const PerchRegistry = createContext<((node: HTMLElement, scene: string) => () => void) | null>(null);

export function ButterflyPerch({ place, job, ready = true, scene = '' }: {
  place: Place; job?: string; ready?: boolean; scene?: string;
}): JSX.Element {
  const register = useContext(PerchRegistry);
  const perch = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (ready && register && perch.current) return register(perch.current, scene);
  }, [register, place, job, ready, scene]);
  return <span ref={perch} data-butterfly-perch={place} data-job={job}/>;
}

export function ButterflyTitle({ children, scene, className = 'page__title' }: {
  children: string; scene?: string; className?: string;
}): JSX.Element {
  return <div className="butterfly-heading"><h1 className={className}>{children}</h1>
    <ButterflyPerch place="section" scene={scene ?? ''}/></div>;
}
