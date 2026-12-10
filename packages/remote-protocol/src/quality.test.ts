import { describe, expect, it } from 'vitest';
import { controlMessageSchema, qualityOptionsSchema, qualitySetSchema, qualityStateSchema } from './control.js';

describe('perfiles de vídeo y avisos de calidad', () => {
  const request = { type:'quality.set', preset:'custom', maxFps:144, maxBitrateKbps:50000, maxHeight:1080,
    contentHint:'text', degradationPreference:'balanced', adaptiveBitrate:false };
  it('admite solicitudes antiguas, altura nativa y el margen explícito hasta 144', () => {
    expect(qualitySetSchema.parse(request)).toEqual(request);
    expect(qualityOptionsSchema.parse({ preset:'custom', maxHeight:2160 })).toEqual({ preset:'custom', maxHeight:2160 });
    expect(qualitySetSchema.parse({ type:'quality.set', preset:'auto' })).toEqual({ type:'quality.set', preset:'auto' });
    for (const override of [{maxFps:145},{maxFps:0},{maxFps:60.5},{maxBitrateKbps:99},{maxBitrateKbps:50001},
      {maxHeight:239},{maxHeight:2161},{degradationPreference:'arbitrary'},{contentHint:'speech'},{adaptiveBitrate:1}]) {
      expect(qualitySetSchema.safeParse({...request,...override}).success).toBe(false);
    }
  });
  it('mantiene el estado fuera de las órdenes ejecutables del host', () => {
    const ack = { type:'quality.state', status:'applied', requestSeq:3,
      effective:{preset:'custom', maxFps:144, maxBitrateKbps:1999.5, contentHint:'motion', adaptiveBitrate:true} };
    expect(qualityStateSchema.parse(ack)).toEqual(ack);
    expect(controlMessageSchema.safeParse(ack).success).toBe(false);
    expect(qualityStateSchema.safeParse({...ack,requestSeq:-1}).success).toBe(false);
  });
});
