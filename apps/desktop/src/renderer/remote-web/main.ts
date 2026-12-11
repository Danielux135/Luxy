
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
import { ViewerSession, type Monitors, type ViewerAudioMode } from './session.js';
import { forgetPairing, loadPairing, setRememberedFactor, rememberedFactor, savePairing, viewerIdentity, type Pairing } from './store.js';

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
const attended = element<HTMLButtonElement>('connect-attended');
const enrollAccess = element<HTMLButtonElement>('connect-remember');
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
  const canRemember = () => globalThis.location?.origin === REMOTE_ACCESS_CONTROLLER_ORIGIN && window.isSecureContext &&
    typeof navigator.credentials?.get === 'function' && typeof navigator.credentials.create === 'function';
  const savedFactor = () => canRemember() && pair ? rememberedFactor(pair, gateway, location.origin, identity.publicKey) : undefined;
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
    else (pair ? connect : element<HTMLInputElement>('name')).focus();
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
      ? savedFactor() ? 'Equipo recordado. Conecta con Windows Hello o solicita una sesión atendida.' : 'Equipo emparejado. El host debe aceptar la solicitud.'
      : 'Pide al anfitrión una invitación vigente.';
    controls(!!session);
  }

  function controls(active: boolean) {
    const saved = savedFactor();
    const withFiles = !!(files && askFiles.checked);
    connect.textContent = saved ? 'Conectar' : 'Solicitar sesión atendida';
    connect.disabled = !!(saved && withFiles);
    attended.hidden = active || !saved;
    forgetAccess.hidden = active || !saved;
    enrollAccess.hidden = active || !pair || !canRemember() || !!saved || withFiles;
    const reason = element('access-help');
    reason.textContent = !active && saved && withFiles
      ? 'Para transferir archivos, solicita una sesión atendida.' : accessNote;
    reason.hidden = !reason.textContent;
    connect.hidden = active;
    disconnect.hidden = !active;
    control.disabled = active;
    askAudio.disabled = active;
    askFiles.disabled = active;
    forget.disabled = active;
  }
  askFiles.addEventListener('change', () => controls(!!session));
  forgetAccess.onclick = () => {
    const target = pair;
    if (!target || session || !savedFactor() ||
        !window.confirm('¿Olvidar el acceso con Windows Hello en este visor? El equipo seguirá emparejado para sesiones atendidas.')) return;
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

  function startSession(mode: 'attended' | 'enroll' | 'remembered') {
    if (!pair || session || busy) return;
    const target = pair;
    const saved = savedFactor();
    if (mode !== 'attended' && (!canRemember() || (files && askFiles.checked) ||
        (mode === 'remembered' ? !saved : !!saved))) return;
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
          accessNote = 'El anfitrión autorizó sólo esta sesión. Para recordar este aparato, deberá conceder el alta.';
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
        verifyingEnrollment = challenge.mode === 'enroll';
        prompt.show(challenge, target.name, response => current.submitAccess(challenge, response),
          reason => current.close(reason));
      },
      enrolled: factor => {
        if (session !== current || mode !== 'enroll' || pair !== target) return;
        void setRememberedFactor(target, gateway, location.origin, identity.publicKey, factor).then(updated => {
          if (pair !== target) return;
          if (updated) {
            pair = updated;
            accessNote = 'Este aparato ya puede conectar con Windows Hello. El dueño puede revocarlo en el otro PC.';
            controls(!!session);
          } else throw new Error();
        }).catch(() => {
          if (pair === target) {
            accessNote = 'No se pudo guardar la credencial en este visor. Puedes seguir usando sesiones atendidas.';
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
    }, askFiles.checked ? files : undefined, quality.start(), audioMode,
    mode === 'remembered' ? saved : undefined, mode === 'enroll');
    session = current;
    sound.begin(audioMode);
    expectReceiptFor(current.sid);
    controls(true);
    const inputRequest = requestControl ? 'Solicitud con ratón y teclado.' : 'Solicitud sin ratón ni teclado.';
    status.textContent = inputRequest + (mode === 'remembered'
      ? ' Esperando la verificación con Windows Hello…'
      : ' Esperando la respuesta del otro equipo…');
    void current.start().catch(() => current.close('No se pudo solicitar la sesión al host.', true, 'requestFailed'));
  }
  connect.onclick = () => startSession(savedFactor() ? 'remembered' : 'attended');
  attended.onclick = () => startSession('attended');
  enrollAccess.onclick = () => startSession('enroll');
  disconnect.onclick = () => session?.close('Has desconectado la sesión.');
  monitor.onchange = () => {
    stopPattern();
    const requested = monitor.value;
    monitor.value = activeMonitor;
    session?.send({ type: 'monitor.select', monitorId: requested });
  };
  window.addEventListener('pagehide', () => session?.close('Visor cerrado.'));
  render(pair);
}

void run().catch((error: unknown) => {
  status.textContent = error instanceof ViewerGatewayChanged ? error.message :
    'No se pudo abrir el visor. Comprueba el servidor local y el acceso al almacenamiento del navegador.';
});
