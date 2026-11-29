import { describe, expect, it, vi } from 'vitest';
import { selectedPassageText } from './ThreadQuoteText.js';

describe('selección para citar parte de un pasaje', () => {
  const source = { textContent: 'Los faroles son de cobre.', contains: (node: unknown) => node === source } as unknown as HTMLElement;
  const range = (node: unknown, value: string, collapsed = false): Selection => ({
    isCollapsed: collapsed, rangeCount: 1, getRangeAt: vi.fn(() => ({ commonAncestorContainer: node, toString: () => value })),
  }) as unknown as Selection;
  it('extrae las palabras del pasaje incluso si la selección toca el marcado de la búsqueda', () => {
    expect(selectedPassageText(source, range(source,' de cobre'))).toBe('de cobre');
  });
  it('descarta lo que empieza o termina fuera, lo que ya no aparece y un mero clic', () => {
    expect(selectedPassageText(source, range({}, 'cobre'))).toBe('');
    expect(selectedPassageText(source, range(source,'fuera'))).toBe('');
    expect(selectedPassageText(source, range(source,'',true))).toBe('');
    expect(selectedPassageText(source, null)).toBe('');
  });
});
