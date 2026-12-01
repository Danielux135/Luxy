const sentences = new Intl.Segmenter('es', { granularity: 'sentence' });

export function responsePhraseAt(text: string, offset: number): string {
  if (offset < 0 || offset >= text.length || text[offset] === '\n') return '';
  const lineStart = text.lastIndexOf('\n', Math.max(0, offset - 1)) + 1;
  const nextLine = text.indexOf('\n', offset);
  const line = text.substring(lineStart, nextLine < 0 ? text.length : nextLine);
  const segment = sentences.segment(line).containing(offset - lineStart)?.segment.trim() ?? '';
  return segment;
}

/** las coordenadas se resuelven dentro del párrafo pulsado, no en otra columna ni en un enlace. */
export function pointedResponsePhrase(root: HTMLElement, target: EventTarget, x: number, y: number): string {
  if (!(target instanceof Element) || target.closest('a,button,input,textarea,summary')) return '';
  const block = target.closest('p,li,h1,h2,h3,h4,h5,h6,pre');
  if (!block || !root.contains(block)) return '';
  const point = root.ownerDocument.caretPositionFromPoint(x, y);
  if (!point || point.offsetNode.nodeType !== Node.TEXT_NODE || !block.contains(point.offsetNode)) return '';
  const range = root.ownerDocument.createRange();
  range.selectNodeContents(block);
  range.setEnd(point.offsetNode, point.offset);
  const text = block.textContent ?? '';
  return responsePhraseAt(text, Math.min(range.toString().length, text.length - 1));
}