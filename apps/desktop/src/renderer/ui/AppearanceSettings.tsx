import type { CSSProperties, JSX } from 'react';
import { ACCENT_PRESETS, DEFAULT_APPEARANCE, FONT_OPTIONS, THEMES, useAppearance } from '../appearance.js';
import { MotionPreview } from './MotionPreview.js';
import './appearance-settings.css';

const modes = [
  { value: 'dark', label: 'Oscuro' },
  { value: 'light', label: 'Claro' },
  { value: 'system', label: 'Según el sistema' },
] as const;

export function AppearanceSettings(): JSX.Element {
  const { appearance, setAppearance } = useAppearance();
  const isDefault =
    appearance.mode === DEFAULT_APPEARANCE.mode &&
    appearance.theme === DEFAULT_APPEARANCE.theme &&
    appearance.font === DEFAULT_APPEARANCE.font &&
    appearance.motion === DEFAULT_APPEARANCE.motion &&
    appearance.readingSize === DEFAULT_APPEARANCE.readingSize &&
    appearance.accent.toLowerCase() === DEFAULT_APPEARANCE.accent.toLowerCase();
  return (
    <section className="panel appearance-settings" aria-labelledby="appearance-title">
      <div className="panel__head appearance-heading">
        <h2 id="appearance-title">Apariencia</h2>
        <button
          className="btn btn--quiet"
          type="button"
          disabled={isDefault}
          onClick={() => setAppearance(DEFAULT_APPEARANCE)}
        >
          Restablecer apariencia
        </button>
      </div>
      <div className="panel__body">
        <div className="reading-proof">
          <div><span>Vista previa de lectura</span><p>Una buena pregunta merece espacio para pensar.</p></div>
          <label>Tamaño del texto en conversaciones <strong>{appearance.readingSize} px</strong>
            <input type="range" min={14} max={22} step={1} value={appearance.readingSize}
              onChange={(event)=>setAppearance({...appearance,readingSize:Number(event.currentTarget.value)})}/></label>
        </div>
        <fieldset className="appearance-group">
          <legend>Fondo</legend>
          <div className="appearance-modes">
            {modes.map(({ value, label }) => (
              <label className="appearance-mode" key={value}>
                <span className="appearance-mode__label">
                  <input
                    type="radio"
                    name="luxy-appearance-mode"
                    value={value}
                    checked={appearance.mode === value}
                    onChange={() => setAppearance({ ...appearance, mode: value })}
                  />
                  {label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="appearance-group">
          <legend>Tema</legend>
          <div className="appearance-themes">
            {THEMES.map((item) => (
              <label className="appearance-theme" key={item.id}>
                <span className="appearance-sample" data-preview={item.id} aria-hidden="true"
                  style={{ '--sample-accent': item.color } as CSSProperties}><span /></span>
                <span className="appearance-mode__label">
                  <input type="radio" name="luxy-appearance-theme" value={item.id}
                    aria-label={item.label} aria-describedby={`preview-${item.id}`}
                    checked={appearance.theme === item.id}
                    onChange={() => setAppearance({ ...appearance, theme: item.id, accent: item.color })} />
                  {item.label}
                </span>
                <span className="appearance-description" id={`preview-${item.id}`}>{item.description}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="appearance-font">
          <span>Tipografía</span>
          <select value={appearance.font} onChange={(event) => {
            const font = FONT_OPTIONS.find((item) => item.id === event.currentTarget.value);
            if (font) setAppearance({ ...appearance, font: font.id });
          }}>
            {FONT_OPTIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <fieldset className="appearance-group">
          <legend>Color de acento</legend>
          <div className="appearance-accents">
            {ACCENT_PRESETS.map(({ color, label }) => (
              <button
                type="button"
                className="appearance-preset"
                key={color}
                aria-pressed={appearance.accent.toLowerCase() === color.toLowerCase()}
                onClick={() => setAppearance({ ...appearance, accent: color })}
              >
                <span
                  aria-hidden="true"
                  className="appearance-swatch"
                  style={{ backgroundColor: color }}
                />
                {label}
              </button>
            ))}
          </div>
          <label className="appearance-custom">
            <span>Color personalizado</span>
            <input
              type="color"
              value={appearance.accent}
              onChange={(event) =>
                setAppearance({ ...appearance, accent: event.currentTarget.value })
              }
            />
            <code aria-hidden="true">{appearance.accent.toUpperCase()}</code>
          </label>
        </fieldset>
        <label className="appearance-font"><span>Movimiento</span>
          <select value={appearance.motion} onChange={(event) =>
            setAppearance({ ...appearance, motion:event.currentTarget.value==='reduced' ? 'reduced' : 'system' })}>
            <option value="system">Seguir la preferencia de Windows</option>
            <option value="reduced">Reducir animaciones</option>
          </select>
        </label>
        <MotionPreview choice={appearance.motion}/>
        <p className="appearance-hint">
          Los cambios se aplican al instante y se guardan en este equipo.
        </p>
      </div>
    </section>
  );
}
