/* MeFood · catálogo local y reconocimiento de productos.

   Script clásico con patrón UMD, a propósito:
   - Un <script src> clásico se carga también desde file://, así que index.html sigue
     abriéndose con doble clic (un módulo ES no, por CORS).
   - Node lo carga con require(), de modo que las pruebas unitarias ejecutan el mismo código.

   Regla de oro (D-12): un texto escrito por el usuario solo hereda las propiedades de un
   producto del catálogo si ES ese producto (nombre, sinónimo exacto, o su plural/singular).
   Nunca por coincidencia parcial. Lo demás recibe el producto genérico y se avisa. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MeFoodCatalogo = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const colapsar = (s) => norm(s).replace(/\s+/g, ' ');

  /* shelfLife: días de vida útil cerrado · daysAfterOpen: días tras abrir.
     alias: SOLO sinónimos exactos. Los valores numéricos son los del catálogo original. */
  const P = (name, emoji, zone, type, shelfLife, canOpen, refrigerateOnOpen, daysAfterOpen, shape, color, alias = [], alternas = []) =>
    ({ name, emoji, zone, type, shelfLife, canOpen, refrigerateOnOpen, daysAfterOpen, shape, color, alias, alternas });

  const CATALOG = [
    P('Manzana', '🍎', 'veggie', 'veggie', 7, false, false, 0, 'sphere', 0xef4444),
    P('Tomate', '🍅', 'veggie', 'veggie', 5, false, false, 0, 'sphere', 0xef4444),
    P('Aguacate', '🥑', 'veggie', 'veggie', 4, false, false, 0, 'pear', 0x4d7c0f, ['palta']),
    P('Espinaca', '🥬', 'veggie', 'veggie', 4, false, false, 0, 'leaf', 0x16a34a),
    P('Lechuga', '🥬', 'veggie', 'veggie', 5, false, false, 0, 'leaf', 0x65a30d),
    P('Cilantro', '🌿', 'veggie', 'veggie', 4, false, false, 0, 'leaf', 0x15803d),
    P('Zanahoria', '🥕', 'veggie', 'veggie', 14, false, false, 0, 'pear', 0xf97316),
    P('Pepino', '🥒', 'veggie', 'veggie', 7, false, false, 0, 'pear', 0x65a30d),
    P('Pera', '🍐', 'veggie', 'veggie', 6, false, false, 0, 'pear', 0xa3e635),
    P('Banano', '🍌', 'veggie', 'veggie', 5, false, false, 0, 'pear', 0xfacc15),
    P('Fresa', '🍓', 'veggie', 'veggie', 3, false, false, 0, 'sphere', 0xdc2626),
    P('Limón', '🍋', 'veggie', 'veggie', 14, false, false, 0, 'sphere', 0xfacc15),
    P('Naranja', '🍊', 'veggie', 'veggie', 10, false, false, 0, 'sphere', 0xf97316),
    P('Cebolla', '🧅', 'pantry', 'veggie', 20, false, false, 0, 'sphere', 0xe7c9a0, [], ['veggie']),
    P('Papa', '🥔', 'pantry', 'veggie', 20, false, false, 0, 'sphere', 0xb45309, [], ['veggie']),
    P('Brócoli', '🥦', 'veggie', 'veggie', 5, false, false, 0, 'sphere', 0x16a34a),
    P('Yogur', '🥣', 'fridge', 'packaged', 7, true, true, 3, 'cup', 0xfce7f3, ['yogurt']),
    P('Leche', '🥛', 'fridge', 'packaged', 6, true, true, 3, 'carton', 0xf8fafc),
    P('Queso', '🧀', 'fridge', 'packaged', 14, true, true, 5, 'carton', 0xfde68a),
    P('Huevos', '🥚', 'fridge', 'packaged', 21, false, false, 0, 'carton', 0xfef3c7, ['huevo']),
    P('Pan tajado', '🍞', 'pantry', 'packaged', 5, true, false, 4, 'loaf', 0xd97706),
    P('Mermelada', '🫙', 'pantry', 'packaged', 20, true, true, 14, 'jar', 0xe11d48),
    P('Atún', '🥫', 'pantry', 'packaged', 45, true, true, 3, 'can', 0x0284c7)
  ];
  /* Productos cuya conservación depende de prácticas regionales (lavado, refrigeración en la
     comercialización, vida útil definida por el productor). Una regla solo se aplica a ellos si declara
     la MISMA jurisdicción y variante. Las reglas de USDA (jurisdiccion 'US') nunca se aplican a estos
     productos de forma automática. Para los huevos, el empaque y el productor mandan. */
  const CONTEXTO_REGIONAL = {
    'Huevos': { jurisdiccion: 'CO', variante: 'huevo fresco con cáscara' }
  };
  for (const p of CATALOG) { if (CONTEXTO_REGIONAL[p.name]) p.contextoRegional = CONTEXTO_REGIONAL[p.name]; }

  /* Condición de almacenamiento que corresponde a una zona de la cocina. */
  const condicionDeZona = (zone) => (zone === 'pantry' ? 'ambiente' : 'refrigerado');

  const QUICK = ['Manzana', 'Yogur', 'Pan tajado', 'Mermelada', 'Atún', 'Leche', 'Tomate', 'Aguacate', 'Espinaca'];
  /* Producto genérico: lo reciben los nombres no reconocidos. Sus 5 días NO tienen fuente. */
  const DEFAULT_PROTO = P('', '🥡', 'fridge', 'packaged', 5, true, true, 3, 'carton', 0x38bdf8);

  /* ---------- Índice exacto: nombre normalizado o sinónimo -> producto ---------- */
  const INDICE = new Map();
  for (const proto of CATALOG) {
    const entradas = [[colapsar(proto.name), 'nombre'], ...proto.alias.map((a) => [colapsar(a), 'alias'])];
    for (const [clave, via] of entradas) {
      if (INDICE.has(clave)) throw new Error(`Catálogo ambiguo: "${clave}" aparece dos veces`);
      INDICE.set(clave, { proto, via });
    }
  }

  const MAX_PALABRAS = 4;
  const MAX_LARGO = 60;

  /* Variantes de una palabra por plural/singular: la propia, sin "s" final y sin "es" final. */
  function variantesPalabra(w) {
    const v = new Set([w]);
    if (w.length > 3 && w.endsWith('es')) v.add(w.slice(0, -2));
    if (w.length > 2 && w.endsWith('s')) v.add(w.slice(0, -1));
    return [...v];
  }

  /* Devuelve { proto, exact: true, via } o null. `via`: 'nombre' | 'alias' | 'plural'.
     Compara la frase ENTERA. Nunca acepta una palabra suelta dentro de una frase,
     ni prefijos: "papaya" no es "papa", "leche de almendras" no es "leche". */
  function buscarProducto(raw) {
    if (raw === undefined || raw === null) return null;
    const texto = colapsar(raw);
    if (!texto || texto.length > MAX_LARGO) return null;
    const palabras = texto.split(' ');
    if (palabras.length > MAX_PALABRAS) return null;

    let combos = [''];
    for (const palabra of palabras) {
      const siguientes = [];
      for (const base of combos) for (const v of variantesPalabra(palabra)) siguientes.push(base ? `${base} ${v}` : v);
      combos = siguientes;
    }
    for (const combo of combos) {
      const hit = INDICE.get(combo);
      if (hit) return { proto: hit.proto, exact: true, via: combo === texto ? hit.via : 'plural' };
    }
    return null;
  }

  /* Búsqueda para sugerir fichas mientras se escribe. NO decide qué propiedades hereda un
     texto: solo lista productos para que el usuario elija uno. */
  function buscarCoincidencias(query, limite = 12) {
    const q = colapsar(query === undefined || query === null ? '' : query);
    if (!q) return [];
    const puntuados = [];
    CATALOG.forEach((proto, orden) => {
      const claves = [colapsar(proto.name), ...proto.alias.map(colapsar)];
      let mejor = Infinity;
      for (const c of claves) {
        if (c.startsWith(q)) mejor = Math.min(mejor, 0);
        else if (c.includes(' ' + q)) mejor = Math.min(mejor, 1);
        else if (c.includes(q)) mejor = Math.min(mejor, 2);
      }
      if (mejor !== Infinity) puntuados.push({ proto, mejor, orden });
    });
    const exacto = buscarProducto(q);
    puntuados.sort((a, b) => (exacto ? (b.proto === exacto.proto) - (a.proto === exacto.proto) : 0) || a.mejor - b.mejor || a.orden - b.orden);
    const lista = puntuados.map((x) => x.proto);
    if (exacto && !lista.includes(exacto.proto)) lista.unshift(exacto.proto);
    return lista.slice(0, limite);
  }

  /* ---------- Destinos de guardado (arrastrar o elegir) ---------- */
  const DESTINOS = ['nevera', 'alacena'];
  const lugar = (d) => (d === 'alacena' ? 'la alacena' : 'la nevera');

  /* proto: producto del catálogo, o null si el nombre no se reconoció (genérico).
     destino: 'nevera' | 'alacena' | null/undefined (lugar natural, como el formulario).
     Las duraciones del catálogo suponen el lugar natural: un producto refrigerado no se
     guarda en la alacena con esa duración. */
  function zonaParaDestino(proto, destino) {
    if (destino === undefined || destino === null) {
      return { ok: true, zone: proto ? proto.zone : DEFAULT_PROTO.zone, generico: !proto };
    }
    if (!DESTINOS.includes(destino)) return { ok: false, zone: null, motivo: 'No reconozco ese destino.' };
    if (!proto) return { ok: true, zone: destino === 'alacena' ? 'pantry' : 'fridge', generico: true };
    const natural = proto.zone === 'pantry' ? 'alacena' : 'nevera';
    if (natural === destino) return { ok: true, zone: proto.zone, generico: false };
    // Destino alterno permitido (p. ej. cebolla o papa en el cajón de verduras): se guarda con la condición de ese lugar.
    const zonasDestino = destino === 'alacena' ? ['pantry'] : ['fridge', 'veggie'];
    const alterna = (proto.alternas || []).find((z) => zonasDestino.includes(z));
    if (alterna) return { ok: true, zone: alterna, generico: false, alterna: true };
    return {
      ok: false,
      zone: null,
      natural,
      motivo: `${proto.name} se guarda en ${lugar(natural)}. No lo puse en ${lugar(destino)}.`
    };
  }

  return { norm, CATALOG, CONTEXTO_REGIONAL, condicionDeZona, QUICK, DEFAULT_PROTO, DESTINOS, buscarProducto, findProduct: buscarProducto, buscarCoincidencias, zonaParaDestino };
});
