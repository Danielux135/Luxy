import { useSyncExternalStore } from 'react';

const query = '(prefers-reduced-motion: reduce)';
type MotionState = 'full' | 'windows' | 'luxy';

export function motionPreference(): MotionState {
  if (document.documentElement.dataset.motion === 'reduced') return 'luxy';
  return window.matchMedia(query).matches ? 'windows' : 'full';
}

function subscribe(notify: () => void): () => void {
  const media = window.matchMedia(query);
  media.addEventListener('change', notify);
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  return () => { observer.disconnect(); media.removeEventListener('change', notify); };
}

export function useMotionPreference(): MotionState {
  return useSyncExternalStore(subscribe, motionPreference, () => 'windows');
}
