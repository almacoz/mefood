'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { CATALOG, QUICK, DEFAULT_PROTO, norm, buscarProducto, buscarCoincidencias, zonaParaDestino } = require('../../js/catalogo.js');

const nombre = (r) => (r ? r.proto.name : null);

/* ------------------------------------------------------------------ catálogo */
test('el catálogo tiene 23 productos con nombres únicos tras normalizar', () => {
  assert.equal(CATALOG.length, 23);
  const claves = CATALOG.flatMap((p) => [p.name, ...p.alias]).map((s) => norm(s));
  assert.equal(new Set(claves).size, claves.length, 'un nombre o alias aparece dos veces');
});

test('los alias son solo sinónimos verdaderos y están fijados (cambiarlos exige cambiar esta prueba)', () => {
  const conAlias = Object.fromEntries(CATALOG.filter((p) => p.alias.length).map((p) => [p.name, p.alias]));
  assert.deepEqual(conAlias, { Aguacate: ['palta'], Yogur: ['yogurt'], Huevos: ['huevo'] });
});

test('los accesos rápidos existen en el catálogo', () => {
  for (const q of QUICK) assert.ok(CATALOG.some((p) => p.name === q), `QUICK incluye ${q}, que no está en el catálogo`);
});

test('los valores del catálogo son idénticos a los de la copia del HTML original', () => {
  const html = fs.readFileSync(path.join(__dirname, '../fixtures/index.original.html'), 'utf8');
  const re = /P\('([^']+)', '([^']+)', '(\w+)', '(\w+)', (\d+), (true|false), (true|false), (\d+), '(\w+)', (0x[0-9a-f]+)/g;
  const original = [...html.matchAll(re)].map((m) => ({
    name: m[1], emoji: m[2], zone: m[3], type: m[4], shelfLife: Number(m[5]),
    canOpen: m[6] === 'true', refrigerateOnOpen: m[7] === 'true', daysAfterOpen: Number(m[8]), shape: m[9], color: Number(m[10])
  }));
  assert.equal(original.length, 23, 'el original tiene 23 productos en el catálogo');
  // Campos añadidos después del original (no son valores del catálogo): alias, destinos alternos y contexto regional.
  const sinAlias = (p) => { const { alias, alternas, contextoRegional, ...resto } = p; return resto; };
  // Único cambio aprobado respecto al original (2026-12-14): cebolla y papa pasan a despensa por defecto.
  const aprobados = new Set(['Cebolla', 'Papa']);
  const actual = CATALOG.map(sinAlias);
  actual.forEach((p, i) => { if (aprobados.has(p.name)) assert.equal(p.zone, 'pantry', p.name); });
  const esperado = original.map((o) => (aprobados.has(o.name) ? { ...o, zone: 'pantry' } : o));
  assert.deepEqual(actual, esperado, 'algún valor del catálogo cambió respecto al original, aparte de la zona de cebolla y papa');
  assert.deepEqual(actual.filter((p, i) => JSON.stringify(p) !== JSON.stringify(original[i])).map((p) => p.name), ['Cebolla', 'Papa']);

  // El producto genérico tiene nombre vacío, así que se lee con su propia expresión.
  const g = html.match(/DEFAULT_PROTO = P\(''\s*,\s*'([^']+)', '(\w+)', '(\w+)', (\d+), (true|false), (true|false), (\d+), '(\w+)', (0x[0-9a-f]+)/);
  assert.ok(g, 'no se encontró DEFAULT_PROTO en el original');
  const generico = {
    name: '', emoji: g[1], zone: g[2], type: g[3], shelfLife: Number(g[4]), canOpen: g[5] === 'true',
    refrigerateOnOpen: g[6] === 'true', daysAfterOpen: Number(g[7]), shape: g[8], color: Number(g[9])
  };
  assert.deepEqual(sinAlias(DEFAULT_PROTO), generico, 'el producto genérico cambió');
});

/* ------------------------------------------------------------------ reconocimiento */
test('cada producto se reconoce a sí mismo, con mayúsculas, tildes y espacios de más', () => {
  for (const p of CATALOG) {
    const r = buscarProducto(p.name);
    assert.equal(r.proto, p, `${p.name} no se reconoce`);
    assert.equal(r.via, 'nombre');
    assert.equal(buscarProducto(`  ${p.name.toUpperCase()}  `).proto, p);
    assert.equal(buscarProducto(norm(p.name).replace(/ /g, '   ')).proto, p);
  }
});

test('plurales y singulares naturales se reconocen como el mismo producto', () => {
  const casos = {
    manzanas: 'Manzana', tomates: 'Tomate', aguacates: 'Aguacate', limones: 'Limón', atunes: 'Atún',
    yogures: 'Yogur', quesos: 'Queso', huevo: 'Huevos', huevos: 'Huevos', peras: 'Pera', papas: 'Papa',
    brocolis: 'Brócoli', 'panes tajados': 'Pan tajado', Mermeladas: 'Mermelada', zanahorias: 'Zanahoria'
  };
  for (const [texto, esperado] of Object.entries(casos)) assert.equal(nombre(buscarProducto(texto)), esperado, texto);
  assert.equal(buscarProducto('manzanas').via, 'plural');
});

test('los sinónimos exactos se reconocen', () => {
  assert.equal(nombre(buscarProducto('palta')), 'Aguacate');
  assert.equal(nombre(buscarProducto('Yogurt')), 'Yogur');
  assert.equal(buscarProducto('palta').via, 'alias');
});

test('«Papaya» ya no se confunde con «Papa» y los casos ambiguos no heredan nada', () => {
  const ambiguos = [
    'Papaya', 'Papayas', 'papaya', 'Papa frita', 'Papas fritas', 'Leche de almendras', 'Leche de coco', 'Queso crema',
    'Pan de ajo', 'Pan', 'Pan integral', 'Pepinillos', 'Manzanilla', 'Limonada', 'Tomatillo', 'Atún en lata',
    'Yogur griego', 'Lechuga romana', 'Tomate cherry', 'Perejil', 'Plátano', 'Platano', 'Cilantrillo', 'Huevo duro',
    'Jugo de naranja', 'Naranjada', 'Mango', 'Panela', 'Cebollín', 'Fresón', 'Aguacate hass', 'Banana', 'Peraza'
  ];
  for (const texto of ambiguos) assert.equal(buscarProducto(texto), null, `«${texto}» no debería heredar de ${nombre(buscarProducto(texto))}`);
});

test('entradas vacías, nulas o desmesuradas no reconocen nada', () => {
  for (const v of [undefined, null, '', '   ', 'a b c d e', 'x'.repeat(200)]) assert.equal(buscarProducto(v), null);
});

test('un producto con sufijos o frases añadidas nunca devuelve ningún producto', () => {
  const sufijos = ['ya', 'illo', 'illa', 'ada', 'ita', 'ito', 'ina', 'al', 'ero', 'era', 'oso'];
  const frases = (n) => [`${n} de almendras`, `${n} crema`, `${n} en lata`, `jugo de ${n}`, `${n} ${n}`, `sin ${n}`, `${n} picante`];
  for (const p of CATALOG) {
    const base = norm(p.name);
    for (const s of sufijos) assert.equal(buscarProducto(base + s), null, base + s);
    for (const f of frases(base)) assert.equal(buscarProducto(f), null, f);
  }
});

test('propiedad: ningún texto hereda un producto cuyas formas permitidas no lo incluyan (fuzz con semilla)', () => {
  // Formas permitidas calculadas aparte, de forma independiente al algoritmo.
  const formas = (p) => {
    const set = new Set();
    for (const base of [p.name, ...p.alias]) {
      const b = norm(base).replace(/\s+/g, ' ');
      const w = b.split(' ');
      const ult = w[w.length - 1], ini = w.slice(0, -1).join(' ');
      const cola = [ult, ult + 's', ult + 'es'];
      if (ult.endsWith('s')) cola.push(ult.slice(0, -1));
      if (ult.endsWith('es')) cola.push(ult.slice(0, -2));
      for (const c of cola) set.add(ini ? `${ini} ${c}` : c);
      // plural de cada palabra (p. ej. «panes tajados»)
      if (w.length > 1) set.add(w.map((x) => x + (x.endsWith('n') || x.endsWith('r') ? 'es' : 's')).join(' '));
    }
    return set;
  };
  let semilla = 20261213;
  const azar = () => { semilla = (semilla * 1664525 + 1013904223) % 4294967296; return semilla / 4294967296; };
  const letras = 'abcdefghilmnopqrstuvyzáéíóúñ ';
  const mutar = (s) => {
    let t = s;
    const n = 1 + Math.floor(azar() * 3);
    for (let i = 0; i < n; i++) {
      const pos = Math.floor(azar() * (t.length + 1)), op = Math.floor(azar() * 3), ch = letras[Math.floor(azar() * letras.length)];
      if (op === 0) t = t.slice(0, pos) + ch + t.slice(pos);
      else if (op === 1) t = t.slice(0, pos) + t.slice(pos + 1);
      else t = t.slice(0, pos) + ch + t.slice(pos + 1);
    }
    return t;
  };
  const permitidas = new Map(CATALOG.map((p) => [p, formas(p)]));
  let aciertos = 0;
  for (let i = 0; i < 20000; i++) {
    const base = CATALOG[Math.floor(azar() * CATALOG.length)].name;
    const texto = mutar(norm(base));
    const r = buscarProducto(texto);
    if (!r) continue;
    aciertos++;
    // Las tildes no distinguen productos («fresá» es «fresa»): se compara el texto normalizado.
    const limpio = norm(texto).replace(/\s+/g, ' ');
    assert.ok(permitidas.get(r.proto).has(limpio), `«${texto}» heredó de ${r.proto.name} sin ser una forma permitida`);
  }
  assert.ok(aciertos > 0, 'el fuzz no ejercitó ninguna coincidencia');
});

/* ------------------------------------------------------------------ búsqueda para fichas */
test('la búsqueda por nombre devuelve productos con su icono, ordenados por relevancia', () => {
  assert.deepEqual(buscarCoincidencias('pan').map((p) => p.name), ['Pan tajado']);
  assert.equal(buscarCoincidencias('pan')[0].emoji, '🍞');
  assert.equal(buscarCoincidencias('manzanas')[0].name, 'Manzana');
  assert.equal(buscarCoincidencias('PAP')[0].name, 'Papa');
  assert.deepEqual(buscarCoincidencias('pe').slice(0, 2).map((p) => p.name), ['Pepino', 'Pera']);
  assert.deepEqual(buscarCoincidencias('tajado').map((p) => p.name), ['Pan tajado']);
});

test('la búsqueda no inventa coincidencias: «papaya» y el vacío no devuelven nada', () => {
  for (const q of ['papaya', 'zzz', '', '   ', undefined, null, 'queso crema', 'leche de almendras']) assert.deepEqual(buscarCoincidencias(q), [], String(q));
});

test('la búsqueda respeta el límite', () => {
  assert.ok(buscarCoincidencias('a', 5).length <= 5);
});

/* ------------------------------------------------------------------ destinos */
test('cada producto se guarda en su lugar natural y se rechaza en el contrario (salvo los que admiten destino alterno)', () => {
  for (const p of CATALOG.filter((x) => !(x.alternas || []).length)) {
    const natural = p.zone === 'pantry' ? 'alacena' : 'nevera';
    const contrario = natural === 'alacena' ? 'nevera' : 'alacena';
    const bien = zonaParaDestino(p, natural);
    assert.deepEqual([bien.ok, bien.zone], [true, p.zone], `${p.name} → ${natural}`);
    const mal = zonaParaDestino(p, contrario);
    assert.equal(mal.ok, false, `${p.name} → ${contrario} debería rechazarse`);
    assert.equal(mal.zone, null);
    assert.match(mal.motivo, new RegExp(p.name));
  }
});

test('cebolla y papa: despensa por defecto, y también se pueden guardar en el cajón frío', () => {
  for (const nombre of ['Cebolla', 'Papa']) {
    const p = buscarProducto(nombre).proto;
    assert.equal(p.zone, 'pantry');
    assert.deepEqual(zonaParaDestino(p, undefined), { ok: true, zone: 'pantry', generico: false });
    assert.deepEqual(zonaParaDestino(p, 'alacena'), { ok: true, zone: 'pantry', generico: false });
    assert.deepEqual(zonaParaDestino(p, 'nevera'), { ok: true, zone: 'veggie', generico: false, alterna: true });
  }
  // Los demás productos no ganan destinos alternos por accidente.
  assert.deepEqual(CATALOG.filter((p) => (p.alternas || []).length).map((p) => p.name), ['Cebolla', 'Papa']);
});

test('contexto regional: solo Huevos lo tiene, y es colombiano (huevo fresco con cáscara)', () => {
  const { CONTEXTO_REGIONAL } = require('../../js/catalogo.js');
  assert.deepEqual(CONTEXTO_REGIONAL, { Huevos: { jurisdiccion: 'CO', variante: 'huevo fresco con cáscara' } });
  assert.deepEqual(CATALOG.filter((p) => p.contextoRegional).map((p) => p.name), ['Huevos']);
});

test('un producto de verdura conserva su cajón al elegir «nevera»', () => {
  assert.equal(zonaParaDestino(buscarProducto('manzana').proto, 'nevera').zone, 'veggie');
  assert.equal(zonaParaDestino(buscarProducto('leche').proto, 'nevera').zone, 'fridge');
});

test('un nombre desconocido (genérico) se guarda en cualquiera de los dos destinos', () => {
  assert.deepEqual(zonaParaDestino(null, 'alacena'), { ok: true, zone: 'pantry', generico: true });
  assert.deepEqual(zonaParaDestino(null, 'nevera'), { ok: true, zone: 'fridge', generico: true });
  assert.deepEqual(zonaParaDestino(null, null), { ok: true, zone: 'fridge', generico: true });
});

test('sin destino se usa la zona natural, como el formulario de texto', () => {
  assert.deepEqual(zonaParaDestino(buscarProducto('pan tajado').proto, undefined), { ok: true, zone: 'pantry', generico: false });
});

test('un destino desconocido se rechaza', () => {
  assert.equal(zonaParaDestino(buscarProducto('pera').proto, 'garaje').ok, false);
});

test('el mensaje de rechazo nombra el lugar correcto', () => {
  assert.equal(zonaParaDestino(buscarProducto('yogur').proto, 'alacena').motivo, 'Yogur se guarda en la nevera. No lo puse en la alacena.');
  assert.equal(zonaParaDestino(buscarProducto('atún').proto, 'nevera').motivo, 'Atún se guarda en la alacena. No lo puse en la nevera.');
});
