import { PatternMeasurement, patternArea, patternSeconds, readPhysicalPattern } from './pattern-code.js';

export function bindPatternMeasurement(video: HTMLVideoElement, button: HTMLButtonElement, output: HTMLElement) {
  let stop: ((message: string) => void) | undefined;
  button.onclick = () => {
    if (stop) { stop('Medición cancelada.'); return; }
    const stream = video.srcObject;
    if (!stream || document.hidden || !video.videoWidth) {
      output.textContent = 'Espera a que se vea la pantalla del PC y deja este visor visible.';
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 8;
    const ctx = canvas.getContext('2d', { willReadFrequently: false });
    if (!ctx) { output.textContent = 'Este visor no permite leer el patrón.'; return; }
    ctx.imageSmoothingEnabled = false;
    let frames = 0;
    let result: PatternMeasurement | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const done = (message: string) => {
      stop = undefined;
      clearTimeout(timer);
      video.cancelVideoFrameCallback(frames);
      canvas.width = canvas.height = 0;
      button.textContent = 'Medir patrón de prueba';
      output.textContent = message;
    };
    stop = done;
    const finish = () => {
      if (!result || document.hidden || video.srcObject !== stream) { done('Medición interrumpida.'); return; }
      const r = result.result();
      const verdict = r.passed ? 'Objetivo alcanzado.' : 'Objetivo pendiente.';
      done(`${verdict} ${patternSeconds} s · ${r.width} × ${r.height} mín. · ${r.mean.toFixed(1)} fps distintos de media · ${r.percentage} % de segundos a 60 fps o más · peor segundo: ${r.worst} fps · ${r.invalid} muestras sin marca válida.`);
    };
    const sample: VideoFrameRequestCallback = (_now, meta) => {
      if (!stop) return;
      if (document.hidden || video.srcObject !== stream) { done('Medición interrumpida.'); return; }
      let id: ReturnType<typeof readPhysicalPattern>;
      try {
        // Se reducen 64 celdas en memoria. No se conserva ni exporta una imagen del escritorio.
        ctx.drawImage(video, ...patternArea(video.videoWidth, video.videoHeight), 0, 0, 8, 8);
        id = readPhysicalPattern(ctx.getImageData(0, 0, 8, 6).data);
      } catch { done('No se pudo leer el patrón de esta imagen.'); return; }
      if (id === 'source-too-small') { done('El monitor que muestra el patrón está por debajo de 1920 × 1080.'); return; }
      if (!result && id !== null) {
        result = new PatternMeasurement(meta.presentationTime);
        clearTimeout(timer);
        timer = setTimeout(finish, Math.max(0, result.start + patternSeconds * 1000 - performance.now()) + 100);
        output.textContent = `Midiendo ${patternSeconds} s. Mantén el patrón y el visor visibles.`;
      }
      result?.sample(meta.presentationTime, id, Math.min(meta.width, video.videoWidth), Math.min(meta.height, video.videoHeight));
      frames = video.requestVideoFrameCallback(sample);
    };
    timer = setTimeout(() => done('Sin marca de Luxy. En casa, muestra el patrón a pantalla completa en el monitor compartido.'), 4000);
    button.textContent = 'Cancelar medición';
    output.textContent = 'Buscando la marca numerada de Luxy…';
    frames = video.requestVideoFrameCallback(sample);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop?.('Medición cancelada al ocultar el visor.');
  });
  return () => stop?.('Medición interrumpida al cambiar o cerrar la sesión.');
}
