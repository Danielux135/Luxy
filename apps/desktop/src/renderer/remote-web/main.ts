
import { bindAdminEnrollment } from './admin-enrollment.js';
import { bindAdminRequest } from './admin-request.js';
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
import { forgetPairing, loadPairing, savePairing, viewerIdentity, type Pairing } from './store.js';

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
      ? 'Equipo emparejado. El host debe aceptar cada sesión.'
      : 'Pide al anfitrión una invitación vigente.';
  }

  function controls(active: boolean) {
    connect.hidden = active;
    disconnect.hidden = !active;
    control.disabled = active;
    askAudio.disabled = active;
    askFiles.disabled = active;
    forget.disabled = active;
  }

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

  connect.onclick = () => {
    if (!pair || session || busy) return;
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
    }, askFiles.checked ? files : undefined, quality.start(), audioMode);
    session = current;
    sound.begin(audioMode);
    expectReceiptFor(current.sid);
    controls(true);
    status.textContent = 'Esperando que el host acepte la solicitud…';
    void current.start().catch(() => current.close('No se pudo solicitar la sesión al host.', true, 'requestFailed'));
  };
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
