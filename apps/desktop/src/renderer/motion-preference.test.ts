import { afterEach, expect, it, vi } from 'vitest';
import { motionPreference } from './motion-preference.js';

afterEach(() => vi.unstubAllGlobals());
it.each([['system',false,'full'],['system',true,'windows'],['reduced',false,'luxy'],['reduced',true,'luxy']] as const)(
  'aplica %s con reducción del sistema %s', (motion,matches,expected) => {
    vi.stubGlobal('document',{documentElement:{dataset:{motion}}});
    vi.stubGlobal('window',{matchMedia:() => ({matches})});
    expect(motionPreference()).toBe(expected);
  },
);
