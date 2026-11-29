/** centra un mensaje corto y alinea el principio de uno largo sin desplazar el compositor. */
export function revealThreadMessage(port: HTMLElement | null, target: HTMLElement | null | undefined, insetTop = 0): void {
  if (!port || !target || !port.contains(target)) return;
  const bounds = target.getBoundingClientRect();
  target.focus({ preventScroll: true });
  port.scrollBy({
    top: bounds.top - port.getBoundingClientRect().top - insetTop - Math.max(0, (port.clientHeight - insetTop - bounds.height) / 2),
    behavior: 'instant',
  });
}
