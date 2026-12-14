'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cargarReglas, aplicarReglas, validarRegla, urlSegura } = require('../../js/reglas.js');
const { CATALOG } = require('../../js/catalogo.js');

// Regla de PRUEBA. Vive solo aquí, nunca en data/reglas.json. Los valores no son datos alimentarios.
const regla = (c = {}) => ({ producto: 'Leche', shelfLife: 4, canOpen: true, refrigerateOnOpen: true, daysAfterOpen: 2,
  condicion: 'refrigerado', fuente: 'Fuente de prueba', url: 'https://ejemplo.test/ref', nota: 'Referencia de prueba', ...c });
const copiaCatalogo = () => CATALOG.map((p) => ({ ...p }));
const resp = (cuerpo, { status = 200, tipo = 'application/json; charset=utf-8' } = {}) => ({
  status, headers: { get: (k) => (k.toLowerCase() === 'content-type' ? tipo : null) },
  text: async () => (typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo))
});
const API = 'https://abc123.lambda-url.us-east-2.on.aws';

test('respuesta válida: modo aws con las reglas limpias', async () => {
  const r = await cargarReglas({ apiUrl: API, fetchFn: async () => resp({ reglas: [regla()] }) });
  assert.equal(r.modo, 'aws');
  assert.equal(r.reglas.length, 1);
});

test('la petición es un GET sin cuerpo, sin cabeceras propias, sin cookies y sin referrer', async () => {
  let visto;
  await cargarReglas({ apiUrl: API, fetchFn: async (url, init) => { visto = { url, init }; return resp({ reglas: [regla()] }); } });
  assert.equal(visto.url, API);
  assert.equal(visto.init.method, 'GET');
  assert.equal(visto.init.credentials, 'omit');
  assert.equal(visto.init.referrerPolicy, 'no-referrer');
  assert.equal(visto.init.body, undefined);
  assert.equal(visto.init.headers, undefined);
  assert.equal(new URL(visto.url).search, '');
});

test('sin API_URL no se hace ninguna petición', async () => {
  const r = await cargarReglas({ apiUrl: '', fetchFn: async () => { throw new Error('no debe llamarse'); } });
  assert.deepEqual([r.modo, r.motivo], ['local', 'sin_api_url']);
});

test('una API_URL que no es https se rechaza sin petición', async () => {
  for (const u of ['http://x.test', 'javascript:alert(1)', 'abc']) {
    const r = await cargarReglas({ apiUrl: u, fetchFn: async () => { throw new Error('no debe llamarse'); } });
    assert.equal(r.modo, 'local');
  }
});

test('fallos → modo local sin lanzar: HTTP 500, 403, JSON roto, tipo incorrecto, formato, red caída, sin reglas válidas', async () => {
  const casos = {
    http_500: async () => resp({}, { status: 500 }),
    http_403: async () => resp({}, { status: 403 }),
    json_roto: async () => resp('{no es json'),
    tipo: async () => resp({ reglas: [regla()] }, { tipo: 'text/html' }),
    formato: async () => resp({ otra: 1 }),
    no_lista: async () => resp({ reglas: 'x' }),
    red: async () => { throw new TypeError('Failed to fetch'); },
    vacias: async () => resp({ reglas: [] }),
    todas_invalidas: async () => resp({ reglas: [regla({ shelfLife: 0 }), regla({ url: 'http://x' })] }),
    enorme: async () => resp('x'.repeat(300000))
  };
  for (const [nombre, fetchFn] of Object.entries(casos)) {
    const r = await cargarReglas({ apiUrl: API, fetchFn });
    assert.equal(r.modo, 'local', nombre);
    assert.deepEqual(r.reglas, [], nombre);
  }
});

test('timeout: la petición se cancela a los 3,5 s configurados y devuelve modo local', async () => {
  let cancelada = false;
  const lento = (url, { signal }) => new Promise((_, rechazar) => signal.addEventListener('abort', () => { cancelada = true; rechazar(new Error('abortado')); }));
  const t0 = Date.now();
  const r = await cargarReglas({ apiUrl: API, timeoutMs: 120, fetchFn: lento });
  const ms = Date.now() - t0;
  assert.deepEqual([r.modo, r.motivo, cancelada], ['local', 'timeout', true]);
  assert.ok(ms >= 100 && ms < 400, `tardó ${ms} ms`);
});

test('la configuración por defecto usa 8000 ms (arranque en frío de la Lambda)', () => {
  const fuente = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../config.js'), 'utf8');
  assert.match(fuente, /TIMEOUT_MS:\s*8000/);
  // El config.js del repositorio es público: puede estar vacío (modo local) o apuntar a una Function URL https sin parámetros ni credenciales.
  const url = (fuente.match(/API_URL:\s*'([^']*)'/) || [])[1];
  assert.notEqual(url, undefined, 'API_URL debe existir');
  if (url !== '') {
    assert.match(url, /^https:\/\/[a-z0-9]+\.lambda-url\.[a-z0-9-]+\.on\.aws$/, 'debe ser una Function URL https, sin barra final, sin parámetros');
    assert.ok(!/[?@#]|key|secret|token/i.test(url), 'la URL no debe llevar credenciales ni parámetros');
  }
});

test('una respuesta que llega después del timeout se ignora', async () => {
  const tarde = () => new Promise((ok) => setTimeout(() => ok(resp({ reglas: [regla()] })), 250));
  const r = await cargarReglas({ apiUrl: API, timeoutMs: 80, fetchFn: tarde });
  assert.equal(r.modo, 'local');
  await new Promise((ok) => setTimeout(ok, 300));   // deja que llegue la tardía: no cambia nada
  assert.equal(r.modo, 'local');
});

test('una regla inválida se descarta y las demás se conservan', async () => {
  const r = await cargarReglas({ apiUrl: API, fetchFn: async () => resp({ reglas: [regla(), regla({ producto: 'Yogur', shelfLife: -1 }), null, 7, regla({ producto: 'Atún', url: 'javascript:alert(1)' })] }) });
  assert.deepEqual(r.reglas.map((x) => x.producto), ['Leche']);
});

test('aplicarReglas: solo productos existentes, coincidencia exacta, y nunca sobrescribe con inválidos', () => {
  const cat = copiaCatalogo();
  const antes = JSON.stringify(cat);
  const ap = aplicarReglas([regla({ producto: 'Papaya', shelfLife: 99 }), regla({ producto: 'Leche', shelfLife: -5 }), regla({ producto: 'Leche leche' })], cat);
  assert.equal(ap.size, 0);
  assert.equal(JSON.stringify(cat), antes, 'el catálogo cambió con reglas inválidas o de productos inexistentes');
});

test('aplicarReglas: una regla válida actualiza solo los cuatro campos de duración', () => {
  const cat = copiaCatalogo();
  const leche = cat.find((p) => p.name === 'Leche');
  const original = { ...leche };
  const ap = aplicarReglas([regla({ shelfLife: 9, daysAfterOpen: 5 })], cat);
  assert.equal(ap.size, 1);
  assert.deepEqual([leche.shelfLife, leche.daysAfterOpen], [9, 5]);
  for (const k of ['name', 'emoji', 'zone', 'type', 'shape', 'color', 'alias']) assert.deepEqual(leche[k], original[k], k);
  assert.equal(ap.get('leche').fuente, 'Fuente de prueba');
});

test('aplicarReglas: «Papa» y «Papaya» no se mezclan; sin tildes ni mayúsculas sí coincide', () => {
  const cat = copiaCatalogo();
  const ap = aplicarReglas([regla({ producto: 'ATUN', canOpen: true, shelfLife: 30 })], cat);
  assert.equal(ap.has('atun'), true);
  assert.equal(cat.find((p) => p.name === 'Papa').shelfLife, 20);
});

test('validarRegla y urlSegura: solo https con dominio; rechaza javascript:, data:, http: y valores sin completar', () => {
  assert.ok(validarRegla(regla()));
  for (const u of ['javascript:alert(1)', 'data:text/html,x', 'http://a.test', 'https://', 'https://localhost', '//a.test']) assert.equal(urlSegura(u), null, u);
  for (const c of [{ fuente: 'TODO' }, { nota: '' }, { condicion: 'tibio' }, { canOpen: false, daysAfterOpen: 3 }, { shelfLife: 1.5 }, { shelfLife: true }, { url: 'https://example.com/x' }])
    assert.equal(validarRegla(regla(c)), null, JSON.stringify(c));
});

test('el módulo no referencia el inventario ni el almacenamiento local', () => {
  const fuente = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../js/reglas.js'), 'utf8');
  for (const prohibido of ['localStorage', 'sessionStorage', 'document.cookie', 'state.items', 'STORAGE_KEY', 'sendBeacon', 'XMLHttpRequest', 'WebSocket'])
    assert.ok(!fuente.includes(prohibido), prohibido);
});

/* ===== Contexto regional y condición de almacenamiento (decisiones del 2026-12-14) ===== */
const { indexarReglas, reglaAplicaA, condicionDeZona: condRegla } = require('../../js/reglas.js');
const reglaUS = (producto, c = {}) => regla({ producto, jurisdiccion: 'US', ...c });
const copia = () => CATALOG.map((p) => ({ ...p }));
const HUEVOS_CO = { jurisdiccion: 'CO', variante: 'huevo fresco con cáscara' };

test('una regla de USDA (US) NUNCA se aplica a Huevos, que tiene contexto regional colombiano', () => {
  const cat = copia();
  const antes = JSON.stringify(cat.find((p) => p.name === 'Huevos'));
  const usda = [reglaUS('Huevos', { shelfLife: 99, canOpen: false, refrigerateOnOpen: false, daysAfterOpen: 0 })];
  assert.equal(aplicarReglas(usda, cat).size, 0, 'aplicarReglas');
  assert.equal(aplicarReglas(usda, cat, { porCondicion: true }).size, 0, 'aplicarReglas por condición');
  assert.equal(indexarReglas(usda, cat).size, 0, 'indexarReglas');
  assert.equal(JSON.stringify(cat.find((p) => p.name === 'Huevos')), antes, 'el producto Huevos cambió');
  assert.equal(cat.find((p) => p.name === 'Huevos').shelfLife, 21, 'se mantiene el valor local, sin cifra de USDA');
});

test('tampoco entra si la regla no declara jurisdicción, o declara otra variante u otro país', () => {
  const cat = copia();
  const base = { shelfLife: 99, canOpen: false, refrigerateOnOpen: false, daysAfterOpen: 0 };
  for (const c of [{}, { jurisdiccion: 'US' }, { jurisdiccion: 'CO' }, { jurisdiccion: 'CO', variante: 'ovoproducto' }, { jurisdiccion: 'ES', variante: HUEVOS_CO.variante }, { variante: HUEVOS_CO.variante }]) {
    assert.equal(indexarReglas([regla({ producto: 'Huevos', ...base, ...c })], cat).size, 0, JSON.stringify(c));
  }
});

test('solo una regla local (CO) con la variante exacta puede aplicarse a Huevos', () => {
  const cat = copia();
  const local = regla({ producto: 'Huevos', shelfLife: 15, canOpen: false, refrigerateOnOpen: false, daysAfterOpen: 0, ...HUEVOS_CO });
  assert.equal(indexarReglas([local], cat).size, 1);
  assert.equal(reglaAplicaA(validarRegla(local), cat.find((p) => p.name === 'Huevos')), true);
});

test('los productos sin contexto regional siguen aceptando reglas de USDA', () => {
  const cat = copia();
  assert.equal(indexarReglas([reglaUS('Manzana', { shelfLife: 28, canOpen: false, refrigerateOnOpen: false, daysAfterOpen: 0 })], cat).size, 1);
});

test('la regla de una jurisdicción no se mezcla con otro producto del mismo nombre parecido (sin fuzzy)', () => {
  const cat = copia();
  assert.equal(indexarReglas([reglaUS('Huevo')], cat).size, 0);          // «Huevo» no es el nombre canónico «Huevos»
  assert.equal(indexarReglas([reglaUS('Papaya')], cat).size, 0);
});

test('indexarReglas distingue producto Y condición: cebolla y papa admiten dos reglas', () => {
  const cat = copia();
  const r = [
    reglaUS('Cebolla', { condicion: 'ambiente', shelfLife: 30, canOpen: false, refrigerateOnOpen: false, daysAfterOpen: 0 }),
    reglaUS('Cebolla', { condicion: 'refrigerado', shelfLife: 60, canOpen: false, refrigerateOnOpen: false, daysAfterOpen: 0 })
  ];
  const indice = indexarReglas(r, cat);
  assert.deepEqual([...indice.keys()].sort(), ['cebolla|ambiente', 'cebolla|refrigerado']);
  assert.equal(indice.get('cebolla|ambiente').shelfLife, 30);
  assert.equal(indice.get('cebolla|refrigerado').shelfLife, 60);
});

test('aplicarReglas con porCondicion toma, para el catálogo, la regla del lugar natural del producto', () => {
  const cat = copia();
  const r = [
    reglaUS('Cebolla', { condicion: 'refrigerado', shelfLife: 60, canOpen: false, refrigerateOnOpen: false, daysAfterOpen: 0 }),
    reglaUS('Cebolla', { condicion: 'ambiente', shelfLife: 30, canOpen: false, refrigerateOnOpen: false, daysAfterOpen: 0 })
  ];
  aplicarReglas(r, cat, { porCondicion: true });
  assert.equal(cat.find((p) => p.name === 'Cebolla').shelfLife, 30, 'la cebolla es de despensa: aplica la regla ambiente, sin importar el orden');
  // Sin la opción se conserva el comportamiento anterior: gana la primera regla válida.
  const cat2 = copia();
  aplicarReglas(r, cat2);
  assert.equal(cat2.find((p) => p.name === 'Cebolla').shelfLife, 60);
});

test('la condición de cada zona es la misma en los tres módulos', () => {
  const I = require('../../js/inventario.js');
  const C = require('../../js/catalogo.js');
  for (const z of ['pantry', 'fridge', 'veggie']) assert.ok(condRegla(z) === I.condicionDeZona(z) && I.condicionDeZona(z) === C.condicionDeZona(z), z);
  assert.deepEqual(['pantry', 'fridge', 'veggie'].map(condRegla), ['ambiente', 'refrigerado', 'refrigerado']);
});

test('validarRegla conserva la procedencia y el contexto bien tipados, y descarta los mal tipados sin invalidar la regla', () => {
  const r = validarRegla(regla({ jurisdiccion: 'US', sourceRecordId: 248, sourceVersion: 128, sourceField: 'DOP_Refrigerate', sourceRange: '4-6', sourceRecordName: 7, sourceMetric: '' }));
  assert.equal(r.jurisdiccion, 'US');
  assert.equal(r.sourceRecordId, 248);
  assert.equal(r.sourceField, 'DOP_Refrigerate');
  assert.ok(!('sourceRecordName' in r) && !('sourceMetric' in r));
});
