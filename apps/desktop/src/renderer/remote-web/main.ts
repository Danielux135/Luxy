
import { bindAdminEnrollment } from './admin-enrollment.js';
import { bindAdminRequest } from './admin-request.js';
import { REMOTE_ACCESS_CONTROLLER_ORIGIN } from '@luxy/remote-crypto';
import { bindAccessPrompt } from './access-prompt.js';
import { bindEnrollmentMailbox } from './enrollment-mailbox.js';
import { claimInvitation, finishPairing, loadViewerGateway, ViewerGatewayChanged, type Pending } from './gateway.js';
import { bindPatternMeasurement } from './pattern-measure.js';
import { bindInput } from './input.js';
import { bindReceiptCheck } from './receipt.js';
import { bindTextComposer } from './text-composer.js';
import { measureVideoRate } from './video-rate.js';
import { mountFullscreen, type ControlAccess } from './fullscreen.js';
import { bindRemoteSound } from './remote-sound.js';
import { bindViewerQuality } from './viewer-quality.js';
import { receivedVideoCodec } from './receive-codec.js';
import { ViewerFiles } from './viewer-files.js';
import type { ViewerFileBridge } from '../../shared/remote-file-wire.js';
import { ViewerSession, type Monitors, type ViewerAccess, type ViewerAudioMode } from './session.js';
import { forgetPairing, loadCurrentRememberedAccess, loadPairing, rememberDeviceKey, setRememberedFactor, rememberedAccess, savePairing, viewerIdentity, type Pairing, type SavedAccess } from './store.js';

function element<T extends HTMLElement>(id: string): T {
  const result = document.getElementById(id);
  if (!result) throw new Error('Falta un control de la interfaz.');
  return result as T;
}

const status = element('status');
const video = element<HTMLVideoElement>('screen');
const empty = element('empty');
const form = element<HTMLFormElement>('claim');
const comparison = element('comparison');
const control = element<HTMLInputElement>('control');
const askAudio = element<HTMLSelectElement>('ask-audio');
const connect = element<HTMLButtonElement>('connect');
const enrollAccess = element<HTMLButtonElement>('connect-remember');
const connectRemembered = element<HTMLButtonElement>('connect-remembered');
const forgetAccess = element<HTMLButtonElement>('forget-access');
const disconnect = element<HTMLButtonElement>('disconnect');
const forget = element<HTMLButtonElement>('forget');
const monitor = element<HTMLSelectElement>('monitor');

async function run() {
  const gateway = await loadViewerGateway();
  const identity = await viewerIdentity(gateway);
  let pair = await loadPairing(gateway);
  const expectReceiptFor = bindReceiptCheck(
    element<HTMLTextAreaElement>('cut-receipt'),
    element<HTMLButtonElement>('check-cut-receipt'),
    element('receipt-result'),
    () => pair,
  );
  let pending: Pending | null = null;
  let session: ViewerSession | null = null;
  const quality = bindViewerQuality(element('quality-panel'), gateway, () => session);
  await quality.load(pair);
  const bridge = (window as Window & { luxyFiles?: ViewerFileBridge }).luxyFiles;
  const askFiles = element<HTMLInputElement>('ask-files');
  const prompt = bindAccessPrompt(element);
  let accessNote = '';
  let rememberedCheck: AbortController | 'stale' | null = null;
  const secureOrigin = () => globalThis.location?.origin === REMOTE_ACCESS_CONTROLLER_ORIGIN && window.isSecureContext;
  const canRemember = () => secureOrigin() &&
    typeof navigator.credentials?.get === 'function' && typeof navigator.credentials.create === 'function';
  // El factor Hello necesita WebAuthn para responder; la reconexión sólo-clave (factor null) no.
  const savedAccess = (): SavedAccess | undefined => {
    if (!pair || !secureOrigin()) return undefined;
    const access = rememberedAccess(pair, gateway, location.origin, identity.publicKey);
    return access && (access.factor === null || canRemember()) ? access : undefined;
  };
  const sendFile = element<HTMLButtonElement>('send-file');
  const requestFile = element<HTMLButtonElement>('request-file');
  const cancelFile = element<HTMLButtonElement>('cancel-file');
  const progress = element<HTMLProgressElement>('file-progress');
  element('ask-file-tools').hidden = !bridge;
  const files = bridge ? new ViewerFiles(bridge, (state, send, receive) => {
    element('file-tools').hidden = !(send || receive);
    sendFile.disabled = state.busy || !send;
    requestFile.disabled = state.busy || !receive;
    cancelFile.hidden = !state.busy;
    progress.hidden = !state.busy || !state.size;
    progress.max = state.size || 1;
    progress.value = state.bytes;
    element('file-status').textContent = state.message;
  }) : undefined;
  sendFile.onclick = () => files?.action('send');
  requestFile.onclick = () => files?.action('request');
  cancelFile.onclick = () => files?.action('cancel');
  let activeMonitor = '';
  let busy = false;
  let frames = 0;
  let stopRate: (() => void) | undefined;
  const rate = element('video-rate');
  let videoReceiver: RTCRtpReceiver | undefined;
  const stopPattern = bindPatternMeasurement(video, element<HTMLButtonElement>('measure-pattern'),
    element('pattern-result'), () => videoReceiver);
  const textForm = element<HTMLFormElement>('remote-text');
  const textComposer = bindTextComposer(
    textForm,
    element<HTMLTextAreaElement>('remote-draft'),
    textForm.querySelector('button')!,
    text => session?.send({ type: 'key.text', text }) ?? false,
    message => { status.textContent = message; },
  );

  let controlAccess: ControlAccess = 'view-only';
  let inputProtected = false;
  let inputOn = false;
  let textReady = false;
  let videoReady = false;
  const input = bindInput(video, message => session?.send(message) ?? false, () => {
    releaseInput();
    if (session) toolbar.focusLocal();
    else if (pair) (connectRemembered.disabled ? connect : connectRemembered).focus();
    else element<HTMLInputElement>('name').focus();
  }, takeControl);
  const sound = bindRemoteSound(video, refreshToolbar);
  const toolbar = mountFullscreen(element('remote-screen'), {
    toggleMuted: () => sound.toggle(),
    toggleControl: takeControl,
    disconnect: () => session?.close('Has desconectado la sesión.'),
    releaseInput,
  });
  input.setEnabled(false);
  function takeControl() {
    if (controlAccess !== 'available' || !videoReady) return false;
    inputOn = true;
    input.setEnabled(true);
    textComposer(textReady);
    video.focus({ preventScroll: true });
    refreshToolbar();
    return true;
  }
  function releaseInput() {
    inputOn = false;
    input.setEnabled(false);
    textComposer(false);
    refreshToolbar();
  }
  function refreshToolbar() {
    const inputActive = inputOn && document.activeElement === video && document.hasFocus();
    toolbar.setState({ sessionActive: !!session, videoReady, controlAccess, inputProtected, inputActive, ...sound.state });
  }
  video.addEventListener('focus', refreshToolbar);
  video.addEventListener('blur', refreshToolbar);
  window.addEventListener('focus', refreshToolbar);
  window.addEventListener('blur', refreshToolbar);
  refreshToolbar();

  bindAdminEnrollment(element, gateway, identity, () => pair);
  const clearMailbox = bindEnrollmentMailbox(element, gateway, identity, () => pair);
  const forgetAdminRequest = bindAdminRequest(element, gateway, identity, () => pair);

  function render(target: Pairing | null) {
    element('enroll').hidden = !!target;
    element('paired').hidden = !target;
    element('hostname').textContent = target?.name ?? '';
    form.hidden = !!pending;
    comparison.hidden = !pending;
    status.textContent = target
      ? savedAccess() ? 'Equipo recordado. Elige cómo conectar.' : 'Equipo emparejado. La asistencia puntual requiere confirmación en el anfitrión.'
      : 'Pide al anfitrión una invitación vigente.';
    controls(!!session);
  }

  function controls(active: boolean) {
    const saved = savedAccess();
    const withFiles = !!(files && askFiles.checked);
    const available = canRemember();
    const reading = rememberedCheck instanceof AbortController;
    connectRemembered.hidden = active;
    connectRemembered.disabled = !saved || withFiles || rememberedCheck !== null;
    forgetAccess.hidden = active || !saved || rememberedCheck === 'stale';
    forgetAccess.disabled = reading;
    enrollAccess.hidden = active || !pair || !available || !!saved || withFiles;
    enrollAccess.disabled = reading;
    const reason = element('access-help');
    reason.textContent = accessNote;
    if (!active && pair && !accessNote) {
      if (withFiles) reason.textContent = 'Para transferir archivos, solicita asistencia puntual.';
      else if (!available) reason.textContent = 'El acceso recordado requiere el visor integrado con Windows Hello.';
      else if (rememberedCheck === 'stale') reason.textContent = 'El acceso guardado cambió. Vuelve a abrir el visor para actualizarlo.';
      else if (!saved) reason.textContent = 'El anfitrión debe conceder el alta y tú debes verificarte con Windows Hello.';
    }
    reason.hidden = !reason.textContent;
    connect.hidden = active;
    connect.disabled = reading;
    disconnect.hidden = !active;
    control.disabled = active;
    askAudio.disabled = active;
    askFiles.disabled = active;
    forget.disabled = active || reading;
  }
  askFiles.addEventListener('change', () => controls(!!session));
  forgetAccess.onclick = () => {
    const target = pair;
    if (!target || session || rememberedCheck !== null || !savedAccess() ||
        !window.confirm('¿Olvidar el acceso recordado en este visor? El equipo seguirá emparejado para sesiones atendidas.')) return;
    void task(async () => {
      const updated = await setRememberedFactor(target, gateway, location.origin, identity.publicKey, null);
      if (!updated) throw new Error('Cambió el emparejamiento. Vuelve a abrir el visor.');
      pair = updated;
      accessNote = 'Para registrarlo de nuevo, revoca el permiso anterior en el otro PC.';
      render(pair);
      status.textContent = 'Acceso olvidado en este visor. El equipo sigue emparejado.';
    });
  };

  async function task(action: () => Promise<void>) {
    if (busy) return;
    busy = true;
    for (const button of document.querySelectorAll<HTMLButtonElement>('#enroll button'))
      button.disabled = true;
    try {
      await action();
    } catch (error) {
      status.textContent =
        error instanceof Error ? error.message : 'No se pudo completar la acción.';
    } finally {
      busy = false;
      for (const button of document.querySelectorAll<HTMLButtonElement>('#enroll button'))
        button.disabled = false;
    }
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    void task(async () => {
      const raw = element<HTMLTextAreaElement>('invitation');
      const name = element<HTMLInputElement>('name').value.trim();
      if (!name) throw new Error('Pon un nombre a este controlador.');
      pending = await claimInvitation(raw.value.trim(), name, gateway, identity);
      raw.value = '';
      render(null);
      element('words').textContent = pending.words;
      status.textContent = 'Confirma la comparación con ' + pending.name + '.';
    });
  };

  function confirm(accept: boolean) {
    void task(async () => {
      if (!pending) return;
      status.textContent = accept
        ? 'Esperando la confirmación del host…'
        : 'Rechazando la invitación…';
      const attempt = pending;
      try {
        const confirmed = await finishPairing(attempt, identity, accept);
        if (confirmed) {
          await savePairing(gateway, confirmed);
          pair = confirmed;
          rememberedCheck = null;
          await quality.load(pair);
        }
      } finally {
        pending = null;
        render(pair);
      }
    });
  }
  element('approve').onclick = () => confirm(true);
  element('decline').onclick = () => confirm(false);
  forget.onclick = () => {
    if (rememberedCheck instanceof AbortController) return;
    void task(async () => {
      if (
        session ||
        !window.confirm(
          '¿Borrar este emparejamiento y su identidad local? También puedes revocar el controlador en el host.',
        )
      )
        return;
      clearMailbox();
      forgetAdminRequest();
      await forgetPairing(gateway, pair?.hostId);
      location.reload();
    });
  };

  function showMonitors(data: Monitors) {
    activeMonitor = data.selectedId;
    monitor.replaceChildren(...data.monitors.map(({ id, label }) => new Option(label, id)));
    monitor.value = activeMonitor;
    element('monitor-tools').hidden = false;
  }

  function startSession(access: ViewerAccess) {
    if (!pair || session || busy || rememberedCheck instanceof AbortController) return;
    const target = pair;
    const { mode } = access;
    if (mode === 'remembered' && (!secureOrigin() || (files && askFiles.checked))) return;
    if (mode === 'enroll' && (!canRemember() || (files && askFiles.checked))) return;
    if (mode === 'enroll' && savedAccess()) return;
    accessNote = '';
    let verifyingEnrollment = false;
    prompt.reset();
    const requestControl = control.checked;
    controlAccess = requestControl ? 'requested' : 'view-only';
    rate.hidden = true;
    const audioMode: ViewerAudioMode = askAudio.value === 'viewer-only' || askAudio.value === 'both'
      ? askAudio.value : 'off';
    const current = new ViewerSession(pair, identity, gateway, requestControl, {
      diagnostic: (report) => {
        if (session !== current) return;
        element('connection-diagnostic').hidden = false;
        element('connection-report').textContent = report;
      },
      status: (message) => {
        status.textContent = message;
      },
      monitors: showMonitors,
      permissions: granted => {
        if (session !== current) return;
        if (mode === 'enroll' && !verifyingEnrollment) {
          accessNote = 'El anfitrión autorizó sólo esta sesión. Todavía no ha concedido acceso recordado.';
          controls(true);
        }
        if (granted.includes('control')) controlAccess = 'connecting';
        else if (requestControl) controlAccess = 'declined';
        sound.authorize(granted.includes('audio'));
      },
      audio: track => { if (session === current) sound.setAudio(track); },
      audioStatus: value => { if (session === current) sound.setStatus(value); },
      qualityReady: () => {
        if (session !== current) return;
        if (controlAccess === 'connecting') controlAccess = 'available';
        inputOn = controlAccess === 'available';
        input.setEnabled(inputOn);
        textComposer(inputOn && textReady);
        refreshToolbar();
        quality.ready();
      },
      qualityState: state => { if (session === current) quality.acknowledge(state); },
      inputProtection: paused => {
        if (session !== current) return;
        inputProtected = paused;
        refreshToolbar();
      },
      inputRevoked: () => {
        if (session !== current) return;
        controlAccess = 'withdrawn';
        inputProtected = false;
        releaseInput();
      },
      accessChallenge: challenge => {
        if (session !== current) return;
        // Un reto en un alta —enroll (Hello) o connect sin factor (sólo-clave)— es alta en curso.
        verifyingEnrollment = mode === 'enroll';
        if (challenge.mode === 'connect' && challenge.factor === null) {
          // Reconexión sólo-clave: un clic. Se responde con la firma del par, sin panel de Hello.
          void current.submitAccess(challenge, {}).catch(() => current.close('No se pudo completar la reconexión de un clic.'));
          return;
        }
        prompt.show(challenge, target.name, response => current.submitAccess(challenge, response),
          reason => current.close(reason));
      },
      enrolled: factor => {
        if (session !== current || mode !== 'enroll' || pair !== target) return;
        // Con Hello se guarda el factor; sin Hello (sólo-clave) sólo el marcador del par.
        const stored = factor
          ? setRememberedFactor(target, gateway, location.origin, identity.publicKey, factor)
          : rememberDeviceKey(target, gateway, location.origin, identity.publicKey);
        void stored.then(updated => {
          if (pair !== target) return;
          if (updated) {
            pair = updated;
            accessNote = factor
              ? 'Este aparato ya puede conectar con Windows Hello. El dueño puede revocarlo en el otro PC.'
              : 'Este aparato ya puede reconectar con un clic, sin Hello. El dueño puede retirarlo en el otro PC.';
            controls(!!session);
          } else throw new Error();
        }).catch(() => {
          if (pair === target) {
            accessNote = 'No se pudo guardar el acceso en este visor. Puedes seguir usando sesiones atendidas.';
            controls(!!session);
          }
        });
      },
      textAvailable: available => {
        if (session !== current) return;
        textReady = available;
        textComposer(inputOn && textReady);
      },
      media: (stream, firstFrame, receiver) => {
        if (session !== current) return;
        stopPattern();
        videoReceiver = receiver;
        stopRate?.();
        stopRate = undefined;
        rate.hidden = true;
        sound.setVideo(stream);
        if (frames) video.cancelVideoFrameCallback(frames);
        frames = video.requestVideoFrameCallback(() => {
          if (session !== current) return;
          firstFrame();
          videoReady = true;
          refreshToolbar();
          empty.hidden = true;
          let codec: string | undefined;
          let readingCodec = false;
          stopRate = measureVideoRate(video, fps => {
            if (receiver && !codec && !readingCodec) {
              readingCodec = true;
              void receivedVideoCodec(receiver).then(value => { codec = value; readingCodec = false; });
            }
            rate.textContent = `Última medición del visor · ${video.videoWidth} × ${video.videoHeight} · ${fps} fps` + (codec ? ' · ' + codec : '');
            rate.hidden = false;
          });
        });
      },
      ended: (message) => {
        if (session !== current) return;
        prompt.reset();
        stopPattern();
        videoReceiver = undefined;
        session = null;
        controlAccess = 'view-only';
        inputProtected = inputOn = textReady = videoReady = false;
        input.setEnabled(false);
        sound.end();
        quality.end();
        textComposer(false);
        if (frames) video.cancelVideoFrameCallback(frames);
        frames = 0;
        stopRate?.();
        stopRate = undefined;
        empty.hidden = false;
        element('monitor-tools').hidden = true;
        controls(false);
        status.textContent = message;
      },
    }, askFiles.checked ? files : undefined, quality.start(), audioMode, access);
    session = current;
    sound.begin(audioMode);
    expectReceiptFor(current.sid);
    controls(true);
    const inputRequest = requestControl ? 'Solicitud con ratón y teclado.' : 'Solicitud sin ratón ni teclado.';
    const waiting = access.mode === 'remembered'
      ? access.factor === null ? ' Reconectando con la clave guardada…' : ' Esperando la verificación con Windows Hello…'
      : access.mode === 'enroll' ? ' Esperando la aprobación del acceso recordado en el otro equipo…'
        : ' Esperando la aceptación del otro equipo…';
    status.textContent = inputRequest + waiting;
    void current.start().catch(() => current.close('No se pudo solicitar la sesión al host.', true, 'requestFailed'));
  }
  connect.onclick = () => startSession({ mode: 'attended' });
  connectRemembered.onclick = async () => {
    const target = pair;
    if (!target || session || busy || connectRemembered.disabled) return;
    const origin = location.origin;
    const check = new AbortController();
    rememberedCheck = check;
    controls(false);
    status.textContent = 'Comprobando el acceso guardado en este visor…';
    let access: SavedAccess | undefined;
    try {
      access = await loadCurrentRememberedAccess(target, gateway, origin, identity.publicKey);
      if (check.signal.aborted) return;
      if (!access) {
        rememberedCheck = 'stale';
        status.textContent = 'El acceso guardado ya no coincide con este visor.';
      }
    } catch {
      if (check.signal.aborted) return;
      status.textContent = 'No se pudo leer el acceso guardado en este visor.';
    } finally {
      if (!check.signal.aborted) {
        if (rememberedCheck === check) rememberedCheck = null;
        controls(!!session);
      }
    }
    if (access && pair === target && location.origin === origin) startSession({ mode: 'remembered', factor: access.factor });
  };
  enrollAccess.onclick = () => startSession({ mode: 'enroll' });
  disconnect.onclick = () => session?.close('Has desconectado la sesión.');
  monitor.onchange = () => {
    stopPattern();
    const requested = monitor.value;
    monitor.value = activeMonitor;
    session?.send({ type: 'monitor.select', monitorId: requested });
  };
  window.addEventListener('pagehide', () => {
    if (rememberedCheck instanceof AbortController) {
      rememberedCheck.abort();
      rememberedCheck = null;
      controls(false);
      status.textContent = 'Se canceló la comprobación del acceso guardado.';
    }
    session?.close('Visor cerrado.');
  });
  render(pair);
}

void run().catch((error: unknown) => {
  status.textContent = error instanceof ViewerGatewayChanged ? error.message :
    'No se pudo abrir el visor. Comprueba el servidor local y el acceso al almacenamiento del navegador.';
});
