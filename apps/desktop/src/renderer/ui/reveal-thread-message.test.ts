import { expect, it, vi } from 'vitest';
import { revealThreadMessage } from './reveal-thread-message.js';

it('desplaza sólo el lector y deja visible el inicio de un mensaje largo', () => {
  const scrollBy = vi.fn();
  const focus = vi.fn();
  const bounds = {top: 350,height: 80};
  const target = { focus, getBoundingClientRect: () => bounds } as unknown as HTMLElement;
  const port = {scrollBy, clientHeight:300, contains:(node:HTMLElement) => node === target,
    getBoundingClientRect: () => ({top:100})} as unknown as HTMLElement;
  revealThreadMessage(port, target);
  expect(focus).toHaveBeenCalledWith({preventScroll:true});
  expect(scrollBy).toHaveBeenLastCalledWith({top:140, behavior:'instant'});
  bounds.height = 420;
  revealThreadMessage(port, target);
  expect(scrollBy).toHaveBeenLastCalledWith({top:250, behavior:'instant'});
  revealThreadMessage(port, target, 48);
  expect(scrollBy).toHaveBeenLastCalledWith({top:202, behavior:'instant'});
  revealThreadMessage(port, null);
  revealThreadMessage(null, target);
  expect(scrollBy).toHaveBeenCalledTimes(3);
});
