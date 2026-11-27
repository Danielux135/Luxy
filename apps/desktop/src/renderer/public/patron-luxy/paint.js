/* global document, requestAnimationFrame, innerWidth, innerHeight, devicePixelRatio, performance */
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d', { alpha: false });
const readout = document.getElementById('reading');
let frame = 0;
let count = 0;
let since = performance.now();
function paint(time) {
  const width = Math.round(innerWidth * devicePixelRatio);
  const height = Math.round(innerHeight * devicePixelRatio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  frame = (frame + 1) & 255;
  ctx.fillStyle = '#122941';
  ctx.fillRect(0, 0, width, height);
  // Bandas que se desplazan en direcciones opuestas en toda la imagen, también fuera de la marca.
  const colours = ['#2390a6', '#edb355', '#516dc0', '#bb6970'];
  for (let row = 0; row < 12; row++) {
    const tile = width / 5;
    const offset = ((row % 2 ? frame : 255 - frame) * (3 + row % 4) + row * 39) % tile;
    ctx.fillStyle = colours[row % colours.length];
    for (let x = offset - tile; x < width; x += tile)
      ctx.fillRect(x, row * height / 12, tile * .57, height / 13);
  }
  // La marca ocupa la banda central. El aviso y Cortar de Luxy quedan visibles arriba a la derecha.
  const markerX = width / 8, markerWidth = width * .75;
  const markerY = height * .42, markerHeight = height * .28;
  for (let bit = 0; bit < 8; bit++) {
    const left = markerX + bit * markerWidth / 8;
    const span = markerWidth / 8;
    const stripe = (value, row, size) => {
      ctx.fillStyle = value ? '#fff' : '#101010';
      ctx.fillRect(left, markerY + row * markerHeight / 8, span, size * markerHeight / 8);
    };
    const value = (frame >> bit) & 1;
    stripe(value, 0, 2);
    stripe(!value, 2, 2);
    const signature = ((width >= 1920 && height >= 1080 ? 0xa6 : 0xa7) >> bit) & 1;
    stripe(signature, 4, 1);
    stripe(!signature, 5, 1);
  }
  ctx.fillStyle = '#efb14d';
  ctx.fillRect(frame * width / 256, height * .75, width / 10, height / 4);
  ctx.font = Math.max(22, Math.floor(height / 16)) + 'px monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff';
  ctx.fillText('#' + String(frame).padStart(3, '0'), width * .97, height * .93);
  count++;
  if (time - since >= 1000) {
    readout.textContent = width + ' × ' + height + ' · ' + (1000 * count / (time - since)).toFixed(1) + ' dibujos/s en este monitor' +
      (width < 1920 || height < 1080 ? ' · se requiere un monitor de 1920 × 1080 o superior' : '');
    count = 0;
    since = time;
  }
  requestAnimationFrame(paint);
}
requestAnimationFrame(paint);
