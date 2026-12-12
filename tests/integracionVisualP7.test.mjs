import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../src/ProgramacionesD2.jsx', import.meta.url),'utf8');
test('panel P7 es lectura y no ofrece activar ni aprobar',()=>{
 assert.match(source,/P7 · Control de aprobación \(diagnóstico de solo lectura\)/);
 assert.match(source,/puedeAprobar:false/);
 assert.match(source,/Ver controles P7/);
 assert.doesNotMatch(source,/tx\.update\(.*estado:'aprobada'/);
});
test('desglose presenta nombre tienda cuando existe',()=>{
 assert.match(source,/nombreTiendaPorId\.get\(String\(t\.tiendaId\)\)/);
});
