import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import process from 'node:process';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { verifyRenderer } from '../isolated-renderer.mjs';

async function record(win, run, root) {
  const path = join(root, 'Luxy-mariposa-demo.mp4');
  const fps = 30;
  const capture = async () => (await win.webContents.capturePage(undefined,{stayHidden:true})).toJPEG(95);
  const encoder = spawn('ffmpeg', ['-hide_banner','-loglevel','error','-f','image2pipe','-framerate',String(fps),
    '-vcodec','mjpeg','-i','pipe:0','-an','-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p',
    '-movflags','+faststart',path], { shell:false, windowsHide:true, cwd:root, timeout:30000,
    env:{ PATH:process.env.PATH, SystemRoot:process.env.SystemRoot }, stdio:['pipe','ignore','inherit'] });
  await once(encoder, 'spawn');
  const result = once(encoder, 'close');
  const write = async data => {
    if (!encoder.stdin.write(data)) await once(encoder.stdin, 'drain');
  };
  let failure;
  try {
    const opening = await capture();
    for (let frame = 0; frame < 24; frame++) await write(opening);
    await run('demoFlight');
    for (let frame = 0; frame < 20; frame++) {
      await run('demoFrame');
      await write(await capture());
    }
    let done = false;
    const actions = run('demoButterfly').catch(error => { failure = error; }).finally(() => { done = true; });
    const start = performance.now();
    let count = 0;
    do {
      const data = await capture();
      do {
        await write(data);
        count++;
      } while (count < (performance.now() - start) * fps / 1000);
      await delay(Math.max(0, start + count * 1000 / fps - performance.now()));
    } while (!done && performance.now() - start < 20000);
    await actions;
  } finally { encoder.stdin.end(); }
  const [code] = await result;
  if (failure) throw failure;
  if (code !== 0) throw new Error('FFmpeg terminó con código ' + code);
  return path;
}

verifyRenderer(import.meta.dirname, 'butterfly-', 'verifyButterfly', { timeoutMs:110000, offscreen:true, exercise:async ({win,run,root}) => {
  win.webContents.setFrameRate(60);
  win.webContents.on('console-message', details => {
    if (details.level === 'error') process.stderr.write(details.message + '\n');
  });
  const page = win.webContents.getURL();
  const results = [];
  if (process.argv.includes('--demo')) {
    win.setContentSize(1120,720);
    await run('demoReady');
    return record(win,run,root);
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
  } finally { win.webContents.debugger.detach(); }
  return results;
} });
