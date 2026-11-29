import { describe, expect, it } from 'vitest';
import { arrangeDistricts, fileHeight, outline, projection } from './worksite-geometry.js';
import { pathsAt, type FileMoment } from './worksite-model.js';
import { worksiteExample } from './worksite-example.js';

describe('la maqueta reproduce la evidencia disponible', () => {
  it('conserva el solar de cada archivo al avanzar la grabación', () => {
    const positions = (files: FileMoment[]) => arrangeDistricts(files).flatMap(district =>
      district.plots.map(plot => ({ name: district.name, path: plot.file.path, x: plot.x, y: plot.y })));
    expect(positions(pathsAt(worksiteExample,0))).toEqual(positions(pathsAt(worksiteExample,8)));
  });
  it('eleva el edificio con líneas conocidas y deja la altura de base si sólo hubo lecturas o el dato falta', () => {
    const file = pathsAt(worksiteExample,2).find(item=>item.path==='src/units.ts');
    expect(file).toBeDefined();
    if(!file)throw new Error('Falta el archivo de unidades en el ejemplo.');
    const base = fileHeight(file);
    expect(fileHeight({...file, change:{path:file.path,patch:null,added:null,removed:null}})).toBe(base);
    expect(fileHeight({...file, change:{path:file.path,patch:'',added:0,removed:0}})).toBe(base);
    expect(fileHeight({...file, change:{path:file.path,patch:null,added:2,removed:1}})).toBeGreaterThan(base);
  });
  it('gira en el plano sin alterar la altura vertical del archivo', () => {
    const original=projection(0), rotated=projection(90);
    expect(original(10,0).x).toBe(10);
    expect(rotated(10,0).x).toBeCloseTo(0);
    expect(rotated(10,0,7).y-rotated(10,0).y).toBeCloseTo(-7);
    expect(outline([original(10,0),original(20,0)],false)).toBe('M10.00 0.00L20.00 0.00');
  });
});
