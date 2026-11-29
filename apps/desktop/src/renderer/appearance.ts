import { useSyncExternalStore } from 'react';
import { z } from 'zod';

const appearanceSchema = z.object({
  mode: z.enum(['dark', 'light', 'system']),
  accent: z.string().regex(/^#[0-9a-f]{6}$/i),
  theme: z.enum(['ocean', 'ink', 'forest', 'amethyst']).default('ocean'),
  font: z.enum(['theme', 'interface', 'reading', 'technical']).default('theme'),
  motion: z.enum(['system', 'reduced']).default('system'),
  readingSize: z.number().int().min(14).max(22).default(16),
});
export type Appearance = z.infer<typeof appearanceSchema>;

export const ACCENT_PRESETS = [
  { label: 'Azul glaciar', color: '#a4cfff' },
  { label: 'Azul océano', color: '#55b9ea' },
  { label: 'Azul hielo', color: '#87c7ff' },
  { label: 'Azul índigo', color: '#99a4ff' },
] as const;
export const THEMES = [
  { id: 'ocean', label: 'Océano', color: ACCENT_PRESETS[0].color, font: 'interface', description: 'Azul glaciar y gris pizarra' },
  { id: 'ink', label: 'Tinta', color: '#809fe4', font: 'technical', description: 'Azul acero y líneas rectas' },
  { id: 'forest', label: 'Bosque', color: '#82cba3', font: 'interface', description: 'Verde salvia y superficies suaves' },
  { id: 'amethyst', label: 'Amatista', color: '#c4a0ee', font: 'reading', description: 'Violeta con letra de lectura' },
] as const;
export const FONT_OPTIONS = [
  { id: 'theme', label: 'Del tema' },
  { id: 'interface', label: 'Interfaz · Segoe UI' },
  { id: 'reading', label: 'Lectura · Georgia' },
  { id: 'technical', label: 'Técnica · Bahnschrift' },
] as const;
export const DEFAULT_APPEARANCE: Appearance = {
  mode: 'dark', theme: 'ocean', font: 'theme', motion: 'system', readingSize:16, accent: THEMES[0].color,
};
const storageKey = 'luxy.studio.appearance.v1';
let current = DEFAULT_APPEARANCE;
const listeners = new Set<() => void>();

function readAppearance(): Appearance {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored === null) return DEFAULT_APPEARANCE;
    const parsed = appearanceSchema.safeParse(JSON.parse(stored));
    return parsed.success ? parsed.data : DEFAULT_APPEARANCE;
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

function channels(hex: string): number[] {
  return [1, 3, 5].map((start) => Number.parseInt(hex.substring(start, start + 2), 16));
}

function luminance(hex: string): number {
  const weights = [0.2126, 0.7152, 0.0722];
  return channels(hex).reduce((sum, channel, index) => {
    const value = channel / 255;
    const linear = value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    return sum + linear * weights[index]!;
  }, 0);
}

function contrast(first: string, second: string): number {
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** mantiene el matiz elegido y ajusta su luminosidad cuando se usa como texto */
export function readableAccent(accent: string, theme: 'light' | 'dark'): string {
  const background = theme === 'dark' ? '#384a54' : '#d6e2ea';
  const endpoint = theme === 'dark' ? 255 : 0;
  const source = channels(accent);
  for (let step = 0; step <= 20; step++) {
    const color = '#' + source.map((value) =>
      Math.round(value + (endpoint - value) * step / 20).toString(16).padStart(2, '0'),
    ).join('');
    if (contrast(color, background) >= 4.5) return color;
  }
  return theme === 'dark' ? '#ffffff' : '#000000';
}

function applyAppearance(): void {
  const dark = current.mode === 'system'
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : current.mode === 'dark';
  const theme = dark ? 'dark' : 'light';
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.palette = current.theme;
  root.dataset.motion = current.motion;
  root.style.setProperty('--reading-size', current.readingSize + 'px');
  const palette = THEMES.find((entry) => entry.id === current.theme) ?? THEMES[0];
  root.dataset.font = current.font === 'theme' ? palette.font : current.font;
  root.style.setProperty('--accent-fill', current.accent);
  root.style.setProperty('--signal', readableAccent(current.accent, theme));
  root.style.setProperty('--nav-accent', readableAccent(current.accent, 'dark'));
  root.style.setProperty('--on-accent', contrast('#ffffff', current.accent) >= 4.5 ? '#ffffff' : '#000000');
}

function setAppearance(appearance: Appearance): void {
  const parsed = appearanceSchema.safeParse(appearance);
  if (!parsed.success) return;
  current = parsed.data;
  applyAppearance();
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(current));
  } catch {
    // un perfil sin almacenamiento todavía puede cambiar el tema de la ventana abierta
  }
  for (const notify of listeners) notify();
}

export function initializeAppearance(): void {
  current = readAppearance();
  applyAppearance();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (current.mode === 'system') applyAppearance();
  });
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

export function useAppearance(): { appearance: Appearance; setAppearance: typeof setAppearance } {
  const appearance = useSyncExternalStore(subscribe, () => current, () => DEFAULT_APPEARANCE);
  return { appearance, setAppearance };
}
