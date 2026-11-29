import type { WorksiteFrame, WorksiteRecording } from '@luxy/shared';

const units = 'src/units.ts';
const spec = 'tests/units.test.ts';
const original = '@@ -8,3 +8,3 @@\n export function displaySize(mm: number) {\n-  return String(mm);\n+  return mm.toFixed(1);\n }';
const corrected = '@@ -8,3 +8,4 @@\n export function displaySize(mm: number) {\n-  return String(mm);\n+  const size = mm.toFixed(1);\n+  return size + " mm";\n }';
const tests = '@@ -4,2 +4,5 @@\n describe("displaySize", () => {\n+  it("incluye la unidad de corte", () => {\n+    expect(displaySize(8)).toBe("8.0 mm");\n+  });\n });';

function moment(seconds: number, kind: WorksiteFrame['kind'], label: string, path?: string, changes?: WorksiteFrame['changes']): WorksiteFrame {
  return { at: new Date(Date.UTC(2026, 0, 1, 12, 0, seconds)).toISOString(), kind, label, ...(path ? {path} : {}), ...(changes ? {changes} : {}) };
}

export const worksiteExample: WorksiteRecording = {
  version: 1, limited: false, catalogOmitted: 0,
  catalog: ['README.md','package.json','src/main.ts',units,'src/cutting.ts','src/layout.ts','src/sheet.ts','src/format.ts',
    'tests/layout.test.ts',spec,'tests/cutting.test.ts','tests/fixtures.ts','docs/corte.md','docs/formato.md','docs/medidas.md','docs/planos.md'],
  frames: [
    moment(0,'start','El trabajo abre el proyecto de corte.'),
    moment(4,'read','Consulta el formato de las medidas.','docs/medidas.md'),
    moment(9,'read','Lee el cálculo de las unidades.',units),
    moment(14,'read','Comprueba las pruebas de medidas.',spec),
    moment(21,'edit','Añade un decimal a la medida.',units,[{path:units,patch:original,added:1,removed:1}]),
    moment(27,'edit','Añade la prueba de la unidad de corte.',spec,[{path:spec,patch:tests,added:3,removed:0}]),
    moment(31,'test','Ejecuta las pruebas de medidas.',spec),
    moment(34,'error','La medida sale sin «mm».',units),
    moment(42,'edit','Conserva la unidad junto al valor.',units,[{path:units,patch:corrected,added:2,removed:1}]),
    moment(47,'test','La prueba de medidas pasa.',spec),
    moment(52,'finish','Cambios preparados para revisión.'),
  ],
};
