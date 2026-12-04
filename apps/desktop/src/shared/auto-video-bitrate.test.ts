import { describe, expect, it } from 'vitest';
import { AutoVideoBitrate, type VideoPathSample } from './auto-video-bitrate.js';

const ceiling = 5_000_000;
const floor = 1_250_000;

function report(timestamp: number, rttMs: number, packetsLost: number, streamId = 'video'): VideoPathSample {
  return { streamId, timestamp, rttMs, packetsLost };
}

function congest(controller: AutoVideoBitrate): void {
  controller.observe(report(0, 40, 0));
  controller.observe(report(2_000, 42, 0));
  controller.observe(report(4_000, 600, 80));
  controller.observe(report(7_000, 500, 140));
  controller.observe(report(10_000, 700, 200));
}

describe('ajuste automático del bitrate de vídeo', () => {
  it('reproduce el descenso acotado en el patrón de pérdidas y RTT de LA-094', () => {
    const bitrate = new AutoVideoBitrate(ceiling);
    const trace = [
      [0, 33, 0], [6_000, 42, 0], [10_000, 39, 0], [16_000, 255, 327],
      [22_000, 953, 655], [28_000, 1508, 1464], [34_000, 349, 6573],
      [38_000, 1051, 7031], [42_000, 2561, 8030], [46_000, 1236, 10338],
      [52_000, 1733, 14839], [56_000, 138, 17228], [62_000, 1401, 18581],
      [66_000, 399, 22381], [72_000, 802, 23487], [76_000, 870, 24615],
      [82_000, 1176, 29459], [88_000, 213, 34186], [92_000, 797, 36572],
      [98_000, 1262, 39484], [104_000, 2220, 42210], [108_000, 1058, 44161],
      [112_000, 734, 48900], [116_000, 62, 51130], [122_000, 77, 51890],
    ] as const;
    const changes = trace.flatMap(([time, rtt, loss]) => {
      const applied = bitrate.observe(report(time, rtt, loss));
      return applied === undefined ? [] : [[time, applied]];
    });
    expect(changes).toEqual([
      [28_000, 3_750_000], [42_000, 2_812_500], [72_000, 2_109_375],
      [88_000, 1_582_031], [104_000, floor],
    ]);
    expect(bitrate.bitrateBps).toBe(floor);
  });

  it('espera una referencia sin pérdidas nuevas y descarta la presión aislada', () => {
    const bitrate = new AutoVideoBitrate(ceiling);
    bitrate.observe(report(0, 250, 10));
    bitrate.observe(report(3_000, 800, 200));
    bitrate.observe(report(6_000, 850, 300));
    bitrate.observe(report(9_000, 900, 400));
    expect(bitrate.bitrateBps).toBe(ceiling);

    bitrate.observe(report(12_000, 45, 400));
    bitrate.observe(report(15_000, 700, 500)); // ambas señales, un solo informe
    bitrate.observe(report(18_000, 70, 600)); // solo pérdidas
    bitrate.observe(report(21_000, 700, 600)); // solo latencia
    bitrate.observe(report(24_000, 800, 600));
    bitrate.observe(report(27_000, 40, 650));
    expect(bitrate.bitrateBps).toBe(ceiling);
  });

  it('ignora muestras repetidas y necesita informes sostenidos tras un hueco', () => {
    const bitrate = new AutoVideoBitrate(ceiling);
    bitrate.observe(report(0, 40, 0));
    bitrate.observe(report(2_000, 40, 0));
    bitrate.observe(report(4_000, 600, 40));
    bitrate.observe(report(4_000, 600, 41));
    bitrate.observe(report(3_900, 600, 42));
    bitrate.observe(report(5_000, Number.NaN, 900));
    bitrate.observe(undefined);
    bitrate.observe(report(14_000, 600, 100));
    bitrate.observe(report(17_000, 600, 150));
    bitrate.observe(report(20_000, 600, 200));
    expect(bitrate.bitrateBps).toBe(ceiling);
    expect(bitrate.observe(report(23_000, 600, 250))).toBe(3_750_000);
  });

  it('un descenso del contador de pérdidas corta la racha de congestión', () => {
    const bitrate = new AutoVideoBitrate(ceiling);
    bitrate.observe(report(0, 40, 0));
    bitrate.observe(report(2_000, 40, 0));
    bitrate.observe(report(4_000, 600, 40));
    bitrate.observe(report(7_000, 600, 60));
    bitrate.observe(report(10_000, 600, 20));
    bitrate.observe(report(13_000, 600, 35));
    bitrate.observe(report(16_000, 600, 50));
    expect(bitrate.bitrateBps).toBe(ceiling);
    expect(bitrate.observe(report(19_000, 600, 70))).toBe(3_750_000);
  });

  it('recupera despacio después de pérdidas estables y un RTT cercano al sano', () => {
    const bitrate = new AutoVideoBitrate(ceiling);
    congest(bitrate);
    expect(bitrate.bitrateBps).toBe(3_750_000);

    for (let time = 12_000; time <= 42_000; time += 3_000) {
      expect(bitrate.observe(report(time, 180, 200))).toBeUndefined();
    }
    for (let time = 45_000; time < 75_000; time += 3_000) {
      expect(bitrate.observe(report(time, 50, 200))).toBeUndefined();
    }
    expect(bitrate.observe(report(75_000, 50, 200))).toBe(4_000_000);
    for (let time = 78_000; time < 215_000; time += 3_000) bitrate.observe(report(time, 50, 200));
    expect(bitrate.bitrateBps).toBe(ceiling);
    expect(bitrate.observe(report(216_000, 50, 200))).toBeUndefined();
  });

  it('reinicia la evidencia al cambiar de flujo sin aumentar el límite de golpe', () => {
    const bitrate = new AutoVideoBitrate(ceiling);
    congest(bitrate);
    bitrate.observe(report(12_000, 800, 1000, 'nuevo'));
    bitrate.observe(report(11_000, 50, 200)); // informe atrasado del anterior
    for (let time = 15_000; time <= 36_000; time += 3_000) {
      expect(bitrate.observe(report(time, 800, time, 'nuevo'))).toBeUndefined();
    }
    expect(bitrate.bitrateBps).toBe(3_750_000);
  });

  it('frena la recuperación al volver la pérdida incluso si ya está en el suelo', () => {
    const bitrate = new AutoVideoBitrate(1_500_000);
    congest(bitrate);
    expect(bitrate.bitrateBps).toBe(floor);
    for (let time = 12_000; time <= 36_000; time += 3_000) bitrate.observe(report(time, 50, 200));
    bitrate.observe(report(39_000, 600, 210));
    expect(bitrate.observe(report(42_000, 50, 210))).toBeUndefined();
    expect(bitrate.bitrateBps).toBe(floor);
  });

  it('respeta un techo menor que el suelo del ensayo', () => {
    const bitrate = new AutoVideoBitrate(900_000);
    congest(bitrate);
    expect(bitrate.bitrateBps).toBe(900_000);
    expect(() => new AutoVideoBitrate(0)).toThrow(RangeError);
  });
});
