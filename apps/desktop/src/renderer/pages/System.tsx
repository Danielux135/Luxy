// ajustes del escritorio y del equipo
import { useEffect, useState, type JSX } from 'react';
import { MACHINE_TOKEN_SECRET, type AppInfo } from '../../shared/ipc.js';
import { Empty, Field, Notice, Panel, Skeleton, Tag } from '../ui/primitives.js';
import type { ConfigSummary } from '../useConfig.js';
import { AppearanceSettings } from '../ui/AppearanceSettings.js';
import { ChoiceRail } from '../ui/ChoiceRail.js';
import { ButterflyTitle } from '../butterfly/ButterflyPerch.js';
import { IslandSettings } from '../ui/IslandSettings.js';

export function SettingsPage({
  summary,
  initialIsland = false,
  onSave,
  onDeleteSecret,
  onOpenSetup,
}: {
  summary: ConfigSummary;
  initialIsland?: boolean;
  onSave: (config: unknown) => Promise<boolean>;
  onDeleteSecret: (name: string) => Promise<boolean>;
  onOpenSetup: () => void;
}): JSX.Element {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [section, setSection] = useState(initialIsland ? 'Isla de Luxy' : 'Apariencia');

  useEffect(() => {
    let active = true;
    void window.luxy.getAppInfo().then((result) => {
      if (active && result.ok) setInfo(result.value);
    });
    return () => {
      active = false;
    };
  }, []);

  const config = summary.config;
  const tokenGuardado = summary.secrets.configured[MACHINE_TOKEN_SECRET] === true;

  return (
    <>
      <div className="page__head">
        <ButterflyTitle scene={section}>Ajustes</ButterflyTitle>
      </div>
      <p className="page__lede">Personaliza Luxy y configura esta máquina.</p>

      {!summary.secrets.encryptionAvailable && (
        <Notice tone="fault">
          Windows no ofrece cifrado para tu cuenta en este equipo. Luxy no guardara secretos hasta
          que se resuelva.
        </Notice>
      )}

      <ChoiceRail label="Secciones de ajustes" options={['Apariencia', 'Isla de Luxy', 'Equipo y arranque', 'Seguridad', 'Acerca de'].map((id) => ({id, label:id}))}
        value={section} change={setSection}/>
      <div key={section} className="settings-content desk-reveal">
      {section === 'Apariencia' && <AppearanceSettings />}
      {section === 'Isla de Luxy' && <IslandSettings />}
      {section === 'Equipo y arranque' && <>
      <Panel
        title="Máquina"
        actions={
          <button className="btn" onClick={onOpenSetup}>
            {summary.configured ? 'Volver a configurar' : 'Configurar'}
          </button>
        }
      >
        {config === null ? (
          <Empty title="Sin configurar">
            Ejecuta la configuracion inicial para registrar esta maquina en tu gateway.
          </Empty>
        ) : (
          <>
            <Field label="Nombre de maquina">
              <input type="text" value={config.machineName} readOnly />
            </Field>
            <Field
              label="ID de maquina"
              hint="La asigna Gateway al registrar este ordenador; no es un secreto."
            >
              <input type="text" value={config.machineId ?? 'no conservada'} readOnly />
            </Field>
            <Field label="URL del gateway">
              <input type="text" value={config.gatewayUrl} readOnly />
            </Field>
            <Field
              label="Token de maquina"
              hint={
                tokenGuardado
                  ? 'Guardado cifrado. Vuelve a registrar la maquina para sustituirlo.'
                  : 'No hay token guardado: la maquina no podra hablar con el gateway.'
              }
            >
              <div className="row">
                <input
                  type="password"
                  value={tokenGuardado ? '••••••••••••' : ''}
                  readOnly
                  style={{ flex: 1 }}
                />
                <Tag tone={tokenGuardado ? 'ok' : 'fault'}>
                  {tokenGuardado ? 'configurado' : 'ausente'}
                </Tag>
              </div>
            </Field>
          </>
        )}
      </Panel>

      <Panel title="Arranque">
        <label className="check">
          <input
            type="checkbox"
            checked={config?.ui.enabled ?? false}
            onChange={(event) =>
              config !== null &&
              void onSave({ ...config, ui: { ...config.ui, enabled: event.target.checked } })
            }
            disabled={config === null}
          />
          <span>
            Interfaz local en el navegador
            <small>
              Sirve la vista antigua en 127.0.0.1. No hace falta con Luxy Desktop; util para
              diagnosticar.
            </small>
          </span>
        </label>
      </Panel></>}

      {section === 'Seguridad' && <Panel title="Seguridad">
        <div className="row">
          <button
            className="btn btn--danger"
            onClick={() => void onDeleteSecret(MACHINE_TOKEN_SECRET)}
            disabled={!tokenGuardado}
          >
            Borrar token guardado
          </button>
        </div>
        <p className="field__hint">
          Al borrarlo, el agente dejara de conectarse hasta que vuelvas a registrar la maquina.
        </p>
      </Panel>}

      {section === 'Acerca de' && <Panel title="Acerca de">
        {info === null ? (
          <Skeleton rows={2} />
        ) : (
          <ul className="list" style={{ margin: -16 }}>
            <li>
              <div className="list__main">
                <div className="list__name">Luxy {info.appVersion}</div>
                <div className="list__meta mono">
                  Electron {info.electronVersion} · Node {info.nodeVersion} · {info.platform}
                </div>
                <div className="list__meta mono scroller">
                  agente: {info.agentBuild ?? 'sin arrancar'}
                </div>
              </div>
              <Tag tone={info.encryptionAvailable ? 'ok' : 'fault'}>
                {info.encryptionAvailable ? 'cifrado disponible' : 'sin cifrado'}
              </Tag>
            </li>
            <li>
              <div className="list__main">
                <div className="list__name">Configuracion</div>
                <div className="list__meta mono scroller">{summary.configPath}</div>
              </div>
            </li>
          </ul>
        )}
      </Panel>}
      </div>
    </>
  );
}
