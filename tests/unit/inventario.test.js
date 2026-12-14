'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { actualizarItems, resumenAplicadas, leerAplicadas } = require('../../js/inventario.js');
const { aplicarReglas, instantaneaCatalogo, norm } = require('../../js/reglas.js');
const { CATALOG } = require('../../js/catalogo.js');

// Reglas de PRUEBA. Los valores no son datos alimentarios y nunca se publican.
const regla = (producto, c = {}) => ({ producto, shelfLife: 11, canOpen: true, refrigerateOnOpen: true, daysAfterOpen: 6,
  condicion: 'refrigerado', fuente: 'Fuente de prueba', url: 'https://ejemplo.test/ref', nota: 'Referencia de prueba', ...c });
const copiaCatalogo = () => CATALOG.map((p) => ({ ...p }));
const proto = (n) => CATALOG.find((p) => p.name === n);

/** Ítem tal como lo guardaría la app original (mismos 15 campos). */
function item(nombre, extra = {}) {
  const p = proto(nombre);
  return { id: 'i' + nombre.toLowerCase().replace(/\W/g, '') + Math.random().toString(36).slice(2, 5), name: nombre, emoji: p.emoji, zone: p.zone, type: p.type,
    shelfLife: p.shelfLife, canOpen: p.canOpen, refrigerateOnOpen: p.refrigerateOnOpen, daysAfterOpen: p.daysAfterOpen, shape: p.shape, color: p.color,
    daysStored: 3, openedAt: null, pinned: false, row: 'front', ...extra };
}
/** Prepara catálogo, instantánea y reglas aplicadas como lo hace la app. */
function preparar(reglas) {
  const cat = copiaCatalogo();
  const base = instantaneaCatalogo(cat);
  const aplicadas = aplicarReglas(reglas, cat);
  return { cat, base, aplicadas };
}
const clon = (x) => JSON.parse(JSON.stringify(x));

test('actualiza solo los campos derivados y conserva todo lo del usuario', () => {
  const items = [
    item('Leche', { daysStored: 4, openedAt: 2, pinned: true, row: 'back', id: 'ileche1' }),
    item('Leche', { daysStored: 0, id: 'ileche2' }),
    item('Manzana', { id: 'imanzana1' })
  ];
  const antes = clon(items);
  const { base, aplicadas } = preparar([regla('Leche')]);
  const r = actualizarItems(items, aplicadas, base, null, norm);

  assert.equal(r.cambiados, 2);
  for (let i = 0; i < 2; i++) {
    const { shelfLife, daysAfterOpen, refrigerateOnOpen, canOpen, ...resto } = items[i];
    const { shelfLife: s0, daysAfterOpen: d0, refrigerateOnOpen: r0, canOpen: c0, ...resto0 } = antes[i];
    assert.deepEqual(resto, resto0, 'cambió algo que no es derivado de la regla');
    assert.deepEqual([shelfLife, daysAfterOpen], [11, 6]);
  }
  assert.deepEqual(items[2], antes[2], 'un producto sin regla cambió');
});

test('no se pierden registros, ni se reordenan, ni se tocan fechas, apertura, zona, fila ni identidad', () => {
  const items = [item('Leche', { id: 'a', daysStored: 7, openedAt: 5, zone: 'fridge', row: 'back', pinned: true }), item('Leche', { id: 'b', daysStored: 1 }), item('Yogur', { id: 'c' })];
  const antes = clon(items);
  const { base, aplicadas } = preparar([regla('Leche'), regla('Yogur')]);
  actualizarItems(items, aplicadas, base, null, norm);
  assert.deepEqual(items.map((i) => i.id), ['a', 'b', 'c']);
  items.forEach((it, i) => {
    for (const k of ['id', 'name', 'emoji', 'zone', 'type', 'shape', 'color', 'daysStored', 'openedAt', 'pinned', 'row']) assert.deepEqual(it[k], antes[i][k], `${it.id}.${k}`);
  });
});

test('nunca añade campos: fuente, URL y nota no se guardan en el inventario', () => {
  const items = [item('Leche')];
  const claves = Object.keys(items[0]).sort();
  const { base, aplicadas } = preparar([regla('Leche')]);
  actualizarItems(items, aplicadas, base, null, norm);
  assert.deepEqual(Object.keys(items[0]).sort(), claves);
  for (const prohibido of ['fuente', 'url', 'nota', 'condicion', 'producto', 'consultado']) assert.ok(!(prohibido in items[0]), prohibido);
  assert.ok(!JSON.stringify(items).includes('ejemplo.test'));
});

test('solo coincidencia exacta con el producto canónico: sin fuzzy', () => {
  const extra = [
    { ...item('Papa', { id: 'p1' }), name: 'Papaya' },            // el caso original: «Papaya» con propiedades de «Papa»
    { ...item('Leche', { id: 'p2' }), name: 'Leche de almendras' },
    { ...item('Queso', { id: 'p3' }), name: 'Queso crema' },
    { ...item('Manzana', { id: 'p4' }), name: 'Manzanas' },        // el original guardaba lo escrito: no es el nombre canónico
    { ...item('Papa', { id: 'p5' }), name: 'Papas' },
    item('Papa', { id: 'p6' })
  ];
  const antes = clon(extra);
  const { base, aplicadas } = preparar([regla('Papa'), regla('Leche'), regla('Queso'), regla('Manzana')]);
  const r = actualizarItems(extra, aplicadas, base, null, norm);
  assert.deepEqual(extra.slice(0, 5), antes.slice(0, 5), 'un nombre parecido recibió una regla ajena');
  assert.deepEqual(r.cambios.map((c) => c.id), ['p6']);
});

test('sin tildes ni mayúsculas el nombre canónico sí coincide', () => {
  const items = [{ ...item('Atún', { id: 'x' }), name: 'ATÚN' }, { ...item('Limón', { id: 'y' }), name: 'limon' }];
  const { base, aplicadas } = preparar([regla('Atun'), regla('LIMÓN')]);
  assert.equal(actualizarItems(items, aplicadas, base, null, norm).cambiados, 2);
});

test('un valor personalizado por el usuario se conserva, aunque haya regla', () => {
  const items = [item('Leche', { id: 'mia', shelfLife: 30 }), item('Leche', { id: 'normal' })];
  const { base, aplicadas } = preparar([regla('Leche')]);
  const r = actualizarItems(items, aplicadas, base, null, norm);
  assert.equal(items[0].shelfLife, 30, 'se pisó un valor personalizado');
  assert.equal(items[0].daysAfterOpen, 6, 'los campos no personalizados del mismo ítem sí se actualizan');
  assert.equal(items[1].shelfLife, 11);
  assert.deepEqual(r.cambios.find((c) => c.id === 'mia').antes, { daysAfterOpen: proto('Leche').daysAfterOpen });
});

test('un ítem con la duración heredada de otro producto no se toca (valor distinto al del catálogo)', () => {
  const items = [{ ...item('Leche', { id: 'raro', shelfLife: 20 }) }];     // 20 = duración de «Papa»
  const { base, aplicadas } = preparar([regla('Leche')]);
  actualizarItems(items, aplicadas, base, null, norm);
  assert.equal(items[0].shelfLife, 20);
});

test('alimento abierto: conserva apertura y fechas, y no queda con 0 días tras abrir', () => {
  const items = [item('Pan tajado', { id: 'pan', daysStored: 5, openedAt: 3, pinned: true })];
  const { base, aplicadas } = preparar([regla('Pan tajado', { canOpen: false, daysAfterOpen: 0, refrigerateOnOpen: false, shelfLife: 8 })]);
  actualizarItems(items, aplicadas, base, null, norm);
  assert.equal(items[0].openedAt, 3);
  assert.equal(items[0].daysStored, 5);
  assert.equal(items[0].pinned, true);
  assert.equal(items[0].canOpen, true, 'un alimento ya abierto no pierde canOpen');
  assert.equal(items[0].daysAfterOpen, proto('Pan tajado').daysAfterOpen, 'no debe quedar en 0 días tras abrir');
  assert.equal(items[0].shelfLife, 8);
});

test('es idempotente: aplicar dos veces la misma regla no cambia nada más', () => {
  const items = [item('Leche'), item('Yogur')];
  const { base, aplicadas } = preparar([regla('Leche'), regla('Yogur')]);
  assert.equal(actualizarItems(items, aplicadas, base, null, norm).cambiados, 2);
  const tras = clon(items);
  assert.equal(actualizarItems(items, aplicadas, base, null, norm).cambiados, 0);
  assert.deepEqual(items, tras);
});

test('una regla nueva vuelve a actualizar lo que aplicó la anterior, pero no lo personalizado', () => {
  const items = [item('Leche', { id: 'a' }), item('Leche', { id: 'b' })];
  const v1 = preparar([regla('Leche', { shelfLife: 11 })]);
  actualizarItems(items, v1.aplicadas, v1.base, null, norm);
  items[1].shelfLife = 40;                                                     // el usuario lo personaliza después
  const previas = leerAplicadas(JSON.stringify({ v: 1, aplicadas: resumenAplicadas(v1.aplicadas) }));
  const v2 = preparar([regla('Leche', { shelfLife: 13 })]);
  actualizarItems(items, v2.aplicadas, v2.base, previas, norm);
  assert.equal(items[0].shelfLife, 13, 'no se actualizó con la regla nueva');
  assert.equal(items[1].shelfLife, 40, 'se pisó lo personalizado');
  // Sin recordar la regla anterior, un valor ya aplicado se tomaría por personalizado (limitación que motiva guardarla aparte).
  const sinPrevias = [item('Leche', { shelfLife: 11 })];
  actualizarItems(sinPrevias, v2.aplicadas, v2.base, null, norm);
  assert.equal(sinPrevias[0].shelfLife, 11);
});

test('entradas vacías, nulas o extrañas no lanzan ni cambian nada', () => {
  const { base, aplicadas } = preparar([regla('Leche')]);
  assert.deepEqual(actualizarItems([], aplicadas, base, null, norm), { cambiados: 0, cambios: [] });
  assert.deepEqual(actualizarItems(null, aplicadas, base, null, norm), { cambiados: 0, cambios: [] });
  const raros = [null, undefined, 7, {}, { name: 5 }];
  assert.doesNotThrow(() => actualizarItems(raros, aplicadas, base, null, norm));
  assert.deepEqual(actualizarItems([item('Leche')], new Map(), base, null, norm).cambios, []);
});

test('leerAplicadas rechaza datos corruptos sin lanzar', () => {
  for (const t of [null, '', 'no json', '{"v":2}', '{"v":1}', '{"v":1,"aplicadas":{"leche":{"shelfLife":"x"}}}', '[]']) assert.equal(leerAplicadas(t).size, 0, String(t));
  assert.equal(leerAplicadas('{"v":1,"aplicadas":{"leche":{"shelfLife":3,"daysAfterOpen":1,"refrigerateOnOpen":true,"canOpen":true}}}').size, 1);
});

test('js/inventario.js no usa red ni almacenamiento, y js/reglas.js no importa inventario.js', () => {
  const fs = require('node:fs'), path = require('node:path');
  const inv = fs.readFileSync(path.join(__dirname, '../../js/inventario.js'), 'utf8');
  const codigo = inv.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const p of ['fetch', 'XMLHttpRequest', 'localStorage', 'sendBeacon', 'WebSocket']) assert.ok(!codigo.includes(p), p);
  const red = fs.readFileSync(path.join(__dirname, '../../js/reglas.js'), 'utf8');
  assert.ok(!/MeFoodInventario|inventario\.js|actualizarItems/.test(red.replace(/\/\*[\s\S]*?\*\//g, '')), 'el módulo de red no debe conocer el inventario');
});

/* ===== Asociación producto + condición de almacenamiento (decisiones del 2026-12-14) ===== */
const { reglaParaItem, condicionDeZona } = require('../../js/inventario.js');
const { indexarReglas } = require('../../js/reglas.js');
const reglaC = (producto, condicion, c = {}) => regla(producto, { condicion, jurisdiccion: 'US', canOpen: false, refrigerateOnOpen: false, daysAfterOpen: 0, ...c });
const itemEn = (nombre, zone, extra = {}) => item(nombre, { zone, ...extra });
/** Flujo real: instantánea → índice por condición (con filtro regional) → actualización por condición. */
function flujo(reglasBrutas, items, previas = null) {
  const cat = copiaCatalogo();
  const base = instantaneaCatalogo(cat);
  const indice = indexarReglas(reglasBrutas, cat);
  const res = actualizarItems(items, indice, base, previas, norm, { porCondicion: true });
  return { res, indice, cat };
}

test('condicionDeZona: despensa es ambiente; nevera y cajón de verduras son refrigerado', () => {
  assert.deepEqual(['pantry', 'fridge', 'veggie'].map(condicionDeZona), ['ambiente', 'refrigerado', 'refrigerado']);
});

test('cebolla: la regla depende de DÓNDE está guardada (ambiente 30 d, refrigerada 60 d); la zona no cambia', () => {
  const reglas = [reglaC('Cebolla', 'ambiente', { shelfLife: 30 }), reglaC('Cebolla', 'refrigerado', { shelfLife: 60 })];
  const items = [itemEn('Cebolla', 'pantry', { id: 'despensa' }), itemEn('Cebolla', 'veggie', { id: 'cajon' })];
  // El inventario original guardaba la cebolla en el cajón con la duración del catálogo local.
  const { res } = flujo(reglas, items);
  const por = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.equal(por.despensa.shelfLife, 30);
  assert.equal(por.cajon.shelfLife, 60);
  assert.deepEqual([por.despensa.zone, por.cajon.zone], ['pantry', 'veggie'], 'la ubicación no debe cambiar');
  assert.equal(res.cambiados, 2);
});

test('papa: refrigerada 7 d y de despensa 30 d, cada una solo con su condición', () => {
  const reglas = [reglaC('Papa', 'ambiente', { shelfLife: 30 }), reglaC('Papa', 'refrigerado', { shelfLife: 7 })];
  const items = [itemEn('Papa', 'pantry', { id: 'a' }), itemEn('Papa', 'veggie', { id: 'b' }), itemEn('Papa', 'fridge', { id: 'c' })];
  flujo(reglas, items);
  assert.deepEqual(items.map((i) => i.shelfLife), [30, 7, 7]);
});

test('si no coincide la condición, se conserva el valor local (no se «adapta» otra condición)', () => {
  // Solo existe la regla de despensa: la cebolla del cajón frío no recibe nada.
  const items = [itemEn('Cebolla', 'veggie', { id: 'cajon' }), itemEn('Cebolla', 'pantry', { id: 'despensa' })];
  const antes = JSON.stringify(items[0]);
  flujo([reglaC('Cebolla', 'ambiente', { shelfLife: 30 })], items);
  assert.equal(JSON.stringify(items[0]), antes);
  assert.equal(items[1].shelfLife, 30);
  // Y al revés.
  const solo = [itemEn('Manzana', 'veggie', { id: 'm' })];
  const m0 = JSON.stringify(solo[0]);
  flujo([reglaC('Manzana', 'ambiente', { shelfLife: 99 })], solo);
  assert.equal(JSON.stringify(solo[0]), m0, 'una regla de condición ambiente no se aplica a una manzana refrigerada');
});

test('mermelada abierta y ya en la nevera usa su regla de despensa también para el valor tras abrir', () => {
  const regla_ = reglaC('Mermelada', 'ambiente', { shelfLife: 180, canOpen: true, refrigerateOnOpen: true, daysAfterOpen: 180 });
  const abierta = itemEn('Mermelada', 'fridge', { id: 'abierta', openedAt: 2, daysStored: 5, pinned: true });
  const cerradaEnNevera = itemEn('Mermelada', 'fridge', { id: 'cerrada' });
  const enDespensa = itemEn('Mermelada', 'pantry', { id: 'despensa' });
  const antesCerrada = JSON.stringify(cerradaEnNevera);
  flujo([regla_], [abierta, cerradaEnNevera, enDespensa]);
  assert.deepEqual([abierta.shelfLife, abierta.daysAfterOpen], [180, 180]);
  assert.deepEqual([abierta.openedAt, abierta.daysStored, abierta.pinned, abierta.zone], [2, 5, true, 'fridge']);
  assert.equal(JSON.stringify(cerradaEnNevera), antesCerrada, 'cerrada y en la nevera: otra condición, se conserva lo local');
  assert.deepEqual([enDespensa.shelfLife, enDespensa.daysAfterOpen], [180, 180]);
});

test('reglaParaItem: coincidencia exacta de producto + condición, con la excepción del alimento abierto que se refrigera', () => {
  const reglas = new Map([['pan tajado|ambiente', reglaC('Pan tajado', 'ambiente', { canOpen: true, refrigerateOnOpen: true, daysAfterOpen: 14, shelfLife: 14 })]]);
  assert.ok(reglaParaItem(itemEn('Pan tajado', 'pantry'), reglas, norm));
  assert.equal(reglaParaItem(itemEn('Pan tajado', 'fridge'), reglas, norm), null);
  assert.ok(reglaParaItem(itemEn('Pan tajado', 'fridge', { openedAt: 1 }), reglas, norm));
  assert.equal(reglaParaItem({ ...itemEn('Pan tajado', 'pantry'), name: 'Pan tajados' }, reglas, norm), null, 'sin fuzzy');
  assert.equal(reglaParaItem(null, reglas, norm), null);
});

test('HUEVOS: una regla de USDA nunca llega a los huevos ya guardados ni a los nuevos (contexto Colombia)', () => {
  const huevos = [itemEn('Huevos', 'fridge', { id: 'h1', daysStored: 9, pinned: true }), itemEn('Huevos', 'fridge', { id: 'h2' })];
  const antes = clon(huevos);
  const usda = reglaC('Huevos', 'refrigerado', { shelfLife: 99 });
  const { res, indice, cat } = flujo([usda, reglaC('Manzana', 'refrigerado', { shelfLife: 28 })], huevos);
  assert.deepEqual(huevos, antes, 'los huevos guardados cambiaron');
  assert.equal(res.cambiados, 0);
  assert.equal(indice.has('huevos|refrigerado'), false);
  assert.equal(cat.find((p) => p.name === 'Huevos').shelfLife, 21);
  // Aunque alguien forzara la entrada en el índice a mano, el filtro vive en la indexación, no en el ítem:
  // por eso la regla debe pasar siempre por indexarReglas (la app no tiene otro camino).
});

test('una regla local (CO, huevo fresco con cáscara) sí puede actualizar los huevos, sin tocar fechas ni cantidades', () => {
  const huevos = [itemEn('Huevos', 'fridge', { id: 'h1', daysStored: 9 }), itemEn('Huevos', 'fridge', { id: 'h2', daysStored: 1 })];
  const antes = clon(huevos);
  const local = reglaC('Huevos', 'refrigerado', { shelfLife: 15, jurisdiccion: 'CO', variante: 'huevo fresco con cáscara' });
  const { res } = flujo([local], huevos);
  assert.equal(res.cambiados, 2);
  assert.deepEqual(huevos.map((h) => h.shelfLife), [15, 15]);
  assert.deepEqual(huevos.map((h) => [h.daysStored, h.id, h.zone]), antes.map((h) => [h.daysStored, h.id, h.zone]));
});
