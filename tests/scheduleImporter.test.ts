import assert from 'node:assert/strict';
import {
  addDaysToDateKey,
  parseScheduleText,
  tryParseSpanishOrIsoDate,
} from '../lib/scheduleImporter';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`✓ ${name}`);
}

const USER_APPIAN_SAMPLE = `Cronograma diario (máx. 2h/día)DíaFechaMódulosDuraciónEnfoque del bloqueDía 1Mié 9 dic011h 30mFundamentos de la plataforma Appian y objetos principales.Día 2Jue 10 dic021h 40mArquitectura, planificación de objetivos, grupos y registros.Día 3Vie 11 dic03, 04, 052h 00mCreación de app, seguridad por capas y Lab Paso a Paso #1.Día 4Sáb 12 dic06, 071h 45mIntroducción a expresiones y modelado de Record Types.Día 5Dom 13 dic082h 00mLab Paso a Paso #2 completo.Día 6Lun 14 dic091h 30mInterfaces 101: campos, layouts y variables locales.Día 7Mar 15 dic10, 11 (Parte 1)2h 00mModelado de procesos (45m) + primera mitad del Lab #3 (1h 15m).Día 8Mié 16 dic11 (Parte 2), 121h 45mCierre del Lab #3 (45m) + integración de Appian IA (1h).Día 9Jue 17 dic13, 14 (Parte 1)2h 00mSitios y portales (1h) + expresiones avanzadas/rendimiento (1h).Día 10Vie 18 dic14 (Parte 2), 15 (Parte 1)2h 00mPruebas de reglas de expresión (30m) + inicio del Lab #4 (1h 30m).Día 11Sáb 19 dic15 (Parte 2), 16 (Parte 1)2h 00mCierre del Lab #4 (30m) + Query Editor en Record Types (1h 30m).Día 12Dom 20 dic16 (Parte 2)1h 30mFiltros avanzados, ordenamiento y límites de consulta.Día 13Lun 21 dic172h 00mInterfaces 102: enlaces, dinamismo y cuadrículas editables.Día 14Mar 22 dic18, 192h 00mInformes y paneles dinámicos (1h) + Lab Paso a Paso #5 (1h).Día 15Mié 23 dic20 (Parte 1)2h 00mProyecto TI: Estructura, seguridad y Record Types.Día 16Jue 24 dic20 (Parte 2)2h 00mProyecto TI: Modelos de proceso y lógica de negocio.Día 17Vie 25 dic20 (Parte 3)2h 00mProyecto TI: Interfaces dinámicas y reglas de expresión.Día 18Sáb 26 dic20 (Parte 4)2h 00mProyecto TI: Sitios, informes y paneles de control.Día 19Dom 27 dic20 (Parte 5)2h 00mProyecto TI: Pruebas integrales y depuración final.`;

test('1. Parses exact 19-day concatenated Appian schedule with glued modules & durations', () => {
  const res = parseScheduleText(USER_APPIAN_SAMPLE, {
    startDate: '2026-12-09',
    dateMode: 'sequential',
    defaultPriority: 'media',
    defaultStatus: 'iniciado',
    defaultAssignedTo: 'user-admin',
  });

  assert.equal(res.format, 'day_blocks');
  assert.equal(res.drafts.length, 19);

  assert.equal(res.drafts[0].dayLabel, 'Día 1');
  assert.equal(res.drafts[0].modulesLabel, '01');
  assert.equal(res.drafts[0].durationLabel, '1h 30m');
  assert.equal(res.drafts[0].dueDate, '2026-12-09');
  assert.ok(res.drafts[0].title.includes('Fundamentos de la plataforma Appian'));

  assert.equal(res.drafts[2].modulesLabel, '03, 04, 05');
  assert.equal(res.drafts[2].durationLabel, '2h 00m');
  assert.equal(res.drafts[2].dueDate, '2026-12-11');

  assert.equal(res.drafts[6].modulesLabel, '10, 11 (Parte 1)');
  assert.equal(res.drafts[6].durationLabel, '2h 00m');

  assert.equal(res.drafts[18].dayLabel, 'Día 19');
  assert.equal(res.drafts[18].modulesLabel, '20 (Parte 5)');
  assert.equal(res.drafts[18].durationLabel, '2h 00m');
  assert.equal(res.drafts[18].dueDate, '2026-12-27');
});

test('2. Respects detected Spanish dates when dateMode is "detected"', () => {
  const res = parseScheduleText(USER_APPIAN_SAMPLE, {
    startDate: '2026-01-01',
    dateMode: 'detected',
    defaultPriority: 'alta',
    defaultStatus: 'iniciado',
    defaultAssignedTo: 'user-admin',
    referenceYear: 2026,
  });

  assert.equal(res.drafts[0].dueDate, '2026-12-09');
  assert.equal(res.drafts[1].dueDate, '2026-12-10');
  assert.equal(res.drafts[18].dueDate, '2026-12-27');
  assert.equal(res.drafts[0].priority, 'alta');
});

test('3. Weekdays-only mode skips Saturday and Sunday and shifts weekend starts', () => {
  // 2026-12-11 is Friday
  assert.equal(addDaysToDateKey('2026-12-11', 0, true), '2026-12-11'); // Fri
  assert.equal(addDaysToDateKey('2026-12-11', 1, true), '2026-12-14'); // Mon
  assert.equal(addDaysToDateKey('2026-12-11', 2, true), '2026-12-15'); // Tue

  // 2026-12-12 is Saturday -> shifts to Monday 2026-12-14
  assert.equal(addDaysToDateKey('2026-12-12', 0, true), '2026-12-14');
});

test('4. Parses Markdown pipe tables accurately', () => {
  const md = `
| Día | Fecha | Módulos | Duración | Enfoque del bloque |
| --- | --- | --- | --- | --- |
| Día 1 | 2026-12-09 | M1 | 1h 30m | Diseño base |
| Día 2 | 2026-12-10 | M2 | 2h 00m | API y pruebas |
`;
  const res = parseScheduleText(md, {
    startDate: '2026-12-20',
    dateMode: 'sequential',
    defaultPriority: 'media',
    defaultStatus: 'iniciado',
    defaultAssignedTo: 'user-alex',
  });

  assert.equal(res.format, 'table');
  assert.equal(res.drafts.length, 2);
  assert.equal(res.drafts[0].modulesLabel, 'M1');
  assert.equal(res.drafts[0].durationLabel, '1h 30m');
  assert.equal(res.drafts[0].dueDate, '2026-12-20');
  assert.equal(res.drafts[1].dueDate, '2026-12-21');
});

test('5. Parses TSV tables (Excel / Google Sheets copy-paste)', () => {
  const tsv = [
    'Día\tFecha\tMódulos\tDuración\tEnfoque del bloque',
    'Día 1\tMié 9 dic\t01\t1h 30m\tFundamentos',
    'Día 2\tJue 10 dic\t02\t1h 40m\tArquitectura',
  ].join('\n');

  const res = parseScheduleText(tsv, {
    startDate: '2026-12-09',
    dateMode: 'detected',
    defaultPriority: 'baja',
    defaultStatus: 'iniciado',
    defaultAssignedTo: 'user-admin',
    referenceYear: 2026,
  });

  assert.equal(res.format, 'table');
  assert.equal(res.drafts.length, 2);
  assert.equal(res.drafts[0].dueDate, '2026-12-09');
  assert.equal(res.drafts[1].dueDate, '2026-12-10');
});

test('6. Parses simple bulleted/numbered lists sequentially from startDate', () => {
  const list = `
- Configurar entorno local
- Crear modelos de datos
3. Validar despliegue
`;
  const res = parseScheduleText(list, {
    startDate: '2026-12-09',
    dateMode: 'sequential',
    defaultPriority: 'media',
    defaultStatus: 'iniciado',
    defaultAssignedTo: 'user-admin',
  });

  assert.equal(res.format, 'list');
  assert.equal(res.drafts.length, 3);
  assert.equal(res.drafts[0].title, 'Configurar entorno local');
  assert.equal(res.drafts[0].dueDate, '2026-12-09');
  assert.equal(res.drafts[1].dueDate, '2026-12-10');
  assert.equal(res.drafts[2].dueDate, '2026-12-11');
});

test('7. Handles Spanish and ISO date parsing edge cases', () => {
  assert.equal(tryParseSpanishOrIsoDate('Mié 9 dic', 2026), '2026-12-09');
  assert.equal(tryParseSpanishOrIsoDate('14 de enero', 2026), '2026-01-14');
  assert.equal(tryParseSpanishOrIsoDate('25/12/2026', 2026), '2026-12-25');
  assert.equal(tryParseSpanishOrIsoDate('2026-12-31', 2026), '2026-12-31');
  assert.equal(tryParseSpanishOrIsoDate('sin fecha', 2026), null);
});

test('8. Empty input returns empty drafts and a warning', () => {
  const res = parseScheduleText('   ', {
    startDate: '2026-12-09',
    dateMode: 'sequential',
    defaultPriority: 'media',
    defaultStatus: 'iniciado',
    defaultAssignedTo: 'user-admin',
  });
  assert.equal(res.drafts.length, 0);
  assert.ok(res.warnings.length > 0);
});

console.log(`\nAll ${passed} schedule importer tests passed!`);
