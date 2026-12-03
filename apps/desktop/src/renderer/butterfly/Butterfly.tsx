import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type JSX, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { DesktopLocation, DesktopSection } from '../desktop-navigation.js';
import { useMotionPreference } from '../motion-preference.js';
import { ButterflyArt } from './ButterflyArt.js';
import { PerchRegistry } from './ButterflyPerch.js';
import { PerchLayout } from './perch-layout.js';
import type { ButterflyActivity } from './activity.js';
import { ButterflyJobs, useRemoteFlightActivity } from './use-butterfly-jobs.js';
import './butterfly.css';

const greetings = ['wave', 'bow', 'hop', 'curious', 'stretch', 'twirl'] as const;
type Greeting = typeof greetings[number] | 'welcome' | 'arrival' | 'still';
const duration = { welcome: 700, arrival:820, wave: 520, bow: 520, hop: 520, curious:780, stretch:920, twirl:960, still:400, success: 700, error: 2000, cancelled: 360 } as const;

export function Butterfly({ activity, route, location, children }: {
  activity: ButterflyActivity; route: DesktopSection | 'setup'; location?: DesktopLocation; children: ReactNode;
}): JSX.Element {
  const visual = useRef<HTMLSpanElement>(null);
  const [carrier] = useState(() => document.createElement('span'));
  const [landing, land] = useState<{ flying: boolean; place: string | null; visit: number }>({ flying: false, place: null, visit:0 });
  const [layout] = useState(() => new PerchLayout(land));
  const [gesture, setGesture] = useState<Greeting | null>(null);
  const welcomed = useRef(false);
  const arrived = useRef(0);
  const greetingIndex = useRef(0);
  const greetingActive = useRef(false);
  const previousLanding = useRef(landing);
  const [hidden, setHidden] = useState(document.hidden);
  const signal = useSyncExternalStore(activity.subscribe, activity.snapshot);
  const reduced = useMotionPreference() !== 'full';
  useRemoteFlightActivity(activity);

  useLayoutEffect(() => {
    if (visual.current) return layout.attach(visual.current, carrier);
  }, [layout, carrier]);
  useLayoutEffect(() => {
    layout.configure(signal.pose === 'approval' ? signal.key : '', reduced, JSON.stringify(location ?? route), signal.pose === 'idle');
  }, [layout, signal, reduced, route, location]);
  useEffect(() => {
    const changed = (): void => setHidden(document.hidden);
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, []);
  useLayoutEffect(() => {
    const changed = landing !== previousLanding.current;
    previousLanding.current = landing;
    if (landing.flying || reduced || signal.pose !== 'idle' || landing.place === 'approval' || (changed && greetingActive.current)) {
      greetingActive.current = false;
      setGesture(null);
    }
    if (!welcomed.current && landing.place === 'home') {
      welcomed.current = true;
      if (!landing.flying && !reduced && signal.pose === 'idle') setGesture('welcome');
    }
    if (!landing.flying && landing.place && arrived.current !== landing.visit) {
      arrived.current = landing.visit;
      if (!reduced && signal.pose === 'idle' && !['approval','header','home'].includes(landing.place)) setGesture('arrival');
    }
  }, [landing, reduced, signal.pose]);

  const pose = landing.flying ? 'flying' : signal.pose === 'idle' ? (landing.place === 'approval' ? 'approval' : gesture ?? 'idle') : signal.pose;
  // si ya empezó un gesto terminal, navegar lo consume. Si llegó en vuelo se estrena al posarse.
  const playing = useRef<{ key: string; activity: ButterflyActivity } | null>(null);
  useLayoutEffect(() => {
    if (landing.flying && playing.current) {
      playing.current.activity.settled(playing.current.key);
      playing.current = null;
    } else if (!landing.flying && (pose === 'success' || pose === 'cancelled' || pose === 'error')) {
      playing.current = { key: signal.key, activity };
    } else playing.current = null;
  }, [activity, landing.flying, pose, signal.key]);

  useEffect(() => {
    if (!(pose in duration)) return;
    let remaining = duration[pose as keyof typeof duration] as number;
    let started = 0;
    let timer = 0;
    const finish = (): void => {
      if (pose === 'success' || pose === 'error' || pose === 'cancelled') activity.settled(signal.key);
      else { greetingActive.current = false; setGesture(null); }
    };
    const sync = (): void => {
      if (timer) { clearTimeout(timer); remaining -= performance.now() - started; timer = 0; }
      if (!document.hidden) {
        started = performance.now();
        timer = window.setTimeout(finish, Math.max(0, remaining));
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', sync); };
  }, [activity, pose, signal.key]);

  const greet = (): void => {
    if (greetingActive.current || (pose !== 'idle' && pose !== 'arrival') || hidden || !landing.place) return;
    greetingActive.current = true;
    if (reduced) { setGesture('still'); return; }
    const next = greetings[greetingIndex.current]!;
    greetingIndex.current = (greetingIndex.current + 1) % greetings.length;
    if (next === 'twirl' && visual.current) {
      const rect = visual.current.getBoundingClientRect();
      visual.current.style.setProperty('--butterfly-side', rect.x + rect.width/2 < innerWidth/2 ? '1' : '-1');
      visual.current.style.setProperty('--butterfly-rise', rect.top < rect.width/3 ? '-.3' : '1');
    }
    setGesture(next);
  };
  const interactive = !hidden && !landing.flying && signal.pose === 'idle' && landing.place !== 'approval' && !!landing.place;
  return <ButterflyJobs.Provider value={activity}>
    <PerchRegistry.Provider value={layout.register}>{children}</PerchRegistry.Provider>
    {createPortal(<span className="butterfly" ref={visual} data-pose={pose} data-paused={hidden} data-place={landing.place} data-section={route}>
      <span key={pose === 'success' || pose === 'error' || pose === 'cancelled' ? signal.key : 'butterfly'}
        className="butterfly-figure" aria-hidden="true">
        <ButterflyArt/>
        {(pose === 'approval' || pose === 'error') && <span className="butterfly-sign">{pose === 'approval' ? '?' : '!'}</span>}
        {(pose === 'success' || pose === 'twirl') && <i className="butterfly-glint"/>}
      </span>
      <button className="butterfly-hit" type="button" disabled={!interactive} aria-hidden={!interactive}
        aria-label="Saludar a la mariposa de Luxy" onMouseDown={event => event.preventDefault()} onClick={greet}/>
    </span>, carrier)}
  </ButterflyJobs.Provider>;
}
