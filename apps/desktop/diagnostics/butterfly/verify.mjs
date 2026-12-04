import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import process from 'node:process';
import { verifyRenderer } from '../isolated-renderer.mjs';

async function record(win, run, root, entry) {
  const path = join(root, 'Luxy-mariposa-demo.mp4');
  const fps = 30;
  const wc = win.webContents;
  const opening = (await wc.capturePage(undefined,{stayHidden:true})).toJPEG(92);
  const started = Date.now();
  const frames = [{ at:started, data:opening }];
  let bytes = opening.length;
  const limit = 128 * 1024 * 1024;
  const paint = (_event, _dirty, image) => {
    if (bytes > limit) return;
    const at = Date.now();
    const data = image.toJPEG(92);
    bytes += data.length;
    frames.push({ at, data });
  };
  wc.setFrameRate(fps);
  wc.on('paint', paint);
  let flight;
  try { flight = await run(entry); }
  finally { wc.off('paint', paint); }
  if (bytes > limit) throw Error('La grabación supera la memoria reservada.');
  const count = Math.ceil((Date.now() - started) * fps / 1000);
  const paints = frames.filter(frame => frame.at >= flight.started && frame.at <= flight.ended);
  const instants = [flight.started, ...paints.map(frame => frame.at), flight.ended];
  const longestGap = Math.max(...instants.slice(1).map((value,i) => value - instants[i]));
  if (paints.length < flight.elapsed * .015 || longestGap > 160) {
    throw Error('Captura entrecortada: ' + paints.length + ' cuadros en vuelo, intervalo máximo ' + longestGap + ' ms.');
  }

  // el codificador lee los instantes reales después del aterrizaje, fuera del hilo de captura.
  const encoder = spawn('ffmpeg', ['-hide_banner','-loglevel','error','-f','image2pipe','-framerate',String(fps),
    '-vcodec','mjpeg','-i','pipe:0','-an','-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2','-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p',
    '-movflags','+faststart',path], { shell:false, windowsHide:true, cwd:root, timeout:30000,
    env:{ PATH:process.env.PATH, SystemRoot:process.env.SystemRoot }, stdio:['pipe','ignore','inherit'] });
  await once(encoder, 'spawn');
  const result = once(encoder, 'close');
  let sample = 0;
  try {
    for (let i = 0; i < count; i++) {
      const now = started + i*1000/fps;
      while (sample + 1 < frames.length && frames[sample+1].at <= now) sample++;
      if (!encoder.stdin.write(frames[sample].data)) await once(encoder.stdin, 'drain');
    }
  } finally { encoder.stdin.end(); }
  const [code] = await result;
  if (code !== 0) throw new Error('FFmpeg terminó con código ' + code);
  return { path, count, offsetMs:flight.started-started, flightMs:flight.elapsed, flightPaints:paints.length, longestGap,
    ...(entry === 'demoRouteTour' ? {area:flight.area,maxBank:flight.maxBank,folds:flight.folds} : {supports:flight.supports,maxSink:flight.maxSink,lateral:flight.lateral}) };
}

verifyRenderer(import.meta.dirname, 'butterfly-', 'verifyButterfly', { timeoutMs:300000, offscreen:true, exercise:async ({win,run,root}) => {
  win.webContents.setFrameRate(60);
  win.webContents.on('console-message', details => {
    if (details.level === 'error') process.stderr.write(details.message + '\n');
  });
  const page = win.webContents.getURL();
  const results = [];
  if (process.argv.includes('--flight')) {
    for (const [width,height] of [[390,600],[840,640],[1120,720],[1280,820]]) {
      win.setContentSize(width,height);
      await win.loadURL(page);
      await run('demoReady');
      results.push(await run('demoLanding'));
    }
    return results;
  }
  if (process.argv.some(arg => ['--routes','--private','--approach'].includes(arg))) {
    for (const [width,height] of [[1280,820],[390,600]]) {
      win.setContentSize(width,height);
      await win.loadURL(page);
      results.push(await run(process.argv.includes('--private') ? 'privateRoutes' : process.argv.includes('--approach') ? 'verifyApproach' : 'verifyRoutes'));
    }
    return results;
  }
  if (process.argv.some(arg => ['--demo','--tour','--landing'].includes(arg))) {
    win.setContentSize(1120,720);
    const tour = process.argv.includes('--tour');
    await run(tour ? 'tourReady' : 'demoReady');
    return record(win,run,root,tour ? 'demoRouteTour' : process.argv.includes('--landing') ? 'demoLanding' : 'demoButterfly');
  }
  if (!process.argv.includes('--reduced')) {
    for (const [width,height] of [[1280,820],[390,600]]) {
      win.setContentSize(width,height);
      await win.loadURL(page);
      results.push(await run('verifyButterfly'));
    }
    await win.loadURL(page);
    results.push(await run('setupButterfly'));
    await win.loadURL(page);
    results.push(await run('remoteDuringNavigation'));
    await win.loadURL(page);
    await run('resizeStart');
    win.setContentSize(840,640);
    results.push(await run('resizeEnd'));
    await win.loadURL(page);
    await run('nativeMoveStart');
    const [x,y] = win.getPosition();
    win.setPosition(x + 40, y + 20);
    // Electron offscreen mantiene screenX/Y en cero. Proyecta en la fixture la posición que concedió Windows.
    const [left,top] = win.getPosition();
    await win.webContents.executeJavaScript(`Object.defineProperties(window, {
      screenX: {configurable:true,value:${left}}, screenY: {configurable:true,value:${top}}
    }) && true`);
    results.push(await run('nativeMoveEnd'));
  }
  win.webContents.debugger.attach();
  try {
    await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features:[{name:'prefers-reduced-motion',value:'reduce'}] });
    await win.loadURL(page);
    results.push(await run('reducedButterfly'));
    win.setContentSize(840,640);
    await win.loadURL(page);
    await run('keyboardReady');
    for (const [key,code,id] of [['Enter','Enter',13],[' ','Space',32]]) {
      const event = {key,code,windowsVirtualKeyCode:id};
      const focused = await win.webContents.executeJavaScript("document.activeElement?.matches('.butterfly-hit')");
      if (!focused) throw Error('La mascota perdió el foco antes de '+code);
      await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent',{type:'keyDown',...event,text:key === 'Enter' ? '\r' : ' '});
      await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent',{type:'keyUp',...event});
      await run('keyboardGreeted');
    }
    results.push('Saludo estático con Intro y Espacio en la ventana aislada');
  } finally { win.webContents.debugger.detach(); }
  return results;
} });
