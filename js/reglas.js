/* MeFood · carga de reglas generales de conservación.

   Privacidad: este módulo NO importa ni recibe el inventario. La única petición es un GET
   sin cuerpo, sin parámetros, sin cabeceras propias y sin cookies. Nunca lanza excepciones:
   ante cualquier fallo devuelve modo local y el catálogo queda intacto.

   Contexto regional: una regla lleva su `jurisdiccion` (p. ej. 'US' para USDA). Si un producto del
   catálogo tiene `contextoRegional` (p. ej. Huevos → 'CO'), solo se le aplican reglas de esa misma
   jurisdicción y variante. Las de otra jurisdicción se ignoran, nunca se «adaptan» en silencio.

   Script clásico (UMD) para abrirse desde file:// y probarse con node --test. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MeFoodReglas = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_BYTES = 200000;
  const CONDICIONES = ['ambiente', 'refrigerado', 'congelado'];
  const SIN_COMPLETAR = ['', 'todo', 'tbd', 'n/a', 'na', '...', '…', 'xxx', 'pendiente', 'null', 'none'];
  // Campos de procedencia y contexto que se conservan si vienen bien tipados (no cambian los cálculos).
  const TEXTOS_EXTRA = ['jurisdiccion', 'variante', 'condicionDetalle', 'consultado', 'sourceRecordName', 'sourceField', 'sourceRange',
    'sourceMetric', 'sourceDataDate', 'conversionMethod', 'sourceMatch', 'sourceFieldAfterOpen', 'sourceRangeAfterOpen', 'sourceMetricAfterOpen'];
  const ENTEROS_EXTRA = ['sourceRecordId', 'sourceVersion'];
  const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

  const texto = (v) => typeof v === 'string' && !SIN_COMPLETAR.includes(v.trim().toLowerCase()) && !/example/i.test(v);
  const entero = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

  /* Condición de almacenamiento de una zona. Misma regla que js/inventario.js (hay una prueba que lo comprueba). */
  const condicionDeZona = (zone) => (zone === 'pantry' ? 'ambiente' : 'refrigerado');

  /* URL https válida para mostrar como enlace (nunca javascript:, http: ni data:). */
  function urlSegura(valor) {
    try {
      const u = new URL(valor);
      return u.protocol === 'https:' && u.hostname.includes('.') ? u.href : null;
    } catch (_) { return null; }
  }

  /* Devuelve la regla limpia o null si es inválida. */
  function validarRegla(r) {
    if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
    if (![r.producto, r.condicion, r.fuente, r.nota].every(texto)) return null;
    if (!entero(r.shelfLife, 1, 3650) || !entero(r.daysAfterOpen, 0, 3650)) return null;
    if (typeof r.canOpen !== 'boolean' || typeof r.refrigerateOnOpen !== 'boolean') return null;
    if (r.canOpen && r.daysAfterOpen === 0) return null;
    if (!r.canOpen && (r.daysAfterOpen !== 0 || r.refrigerateOnOpen)) return null;
    if (!CONDICIONES.includes(r.condicion)) return null;
    const url = /example/i.test(String(r.url)) ? null : urlSegura(r.url);   // igual que scripts/validar_reglas.py
    if (!url) return null;
    const limpia = {
      producto: r.producto.trim(), shelfLife: r.shelfLife, canOpen: r.canOpen, refrigerateOnOpen: r.refrigerateOnOpen,
      daysAfterOpen: r.daysAfterOpen, condicion: r.condicion, fuente: r.fuente.trim(), url, nota: r.nota.trim()
    };
    for (const c of TEXTOS_EXTRA) if (typeof r[c] === 'string' && r[c].trim() && r[c].length <= 400) limpia[c] = r[c].trim();
    for (const c of ENTEROS_EXTRA) if (Number.isInteger(r[c])) limpia[c] = r[c];
    return limpia;
  }

  /* ¿Puede esta regla aplicarse a este producto del catálogo?
     Sin contexto regional: sí. Con contexto regional: solo si la regla declara la misma jurisdicción y variante.
     Una regla sin jurisdicción NO se aplica a un producto con contexto regional (origen desconocido). */
  function reglaAplicaA(regla, proto) {
    const ctx = proto && proto.contextoRegional;
    if (!ctx) return true;
    return regla.jurisdiccion === ctx.jurisdiccion && regla.variante === ctx.variante;
  }

  /* Aplica reglas al CATÁLOGO en memoria (valores para productos nuevos).
     Solo productos existentes (coincidencia exacta). Los valores inválidos se descartan sin tocar nada.
     opciones.porCondicion: solo la regla cuya condición es la del lugar natural del producto.
     Devuelve Map(nombre normalizado -> regla aplicada). */
  function aplicarReglas(reglas, catalogo, opciones = {}) {
    const aplicadas = new Map();
    if (!Array.isArray(reglas)) return aplicadas;
    for (const bruta of reglas) {
      const r = validarRegla(bruta);
      if (!r) continue;
      const clave = norm(r.producto);
      const proto = catalogo.find((p) => norm(p.name) === clave);
      if (!proto || !reglaAplicaA(r, proto)) continue;
      if (opciones.porCondicion && r.condicion !== condicionDeZona(proto.zone)) continue;
      if (aplicadas.has(clave)) continue;
      proto.shelfLife = r.shelfLife;
      proto.canOpen = r.canOpen;
      proto.refrigerateOnOpen = r.refrigerateOnOpen;
      proto.daysAfterOpen = r.daysAfterOpen;
      aplicadas.set(clave, r);
    }
    return aplicadas;
  }

  /* Índice de reglas válidas por producto Y condición: Map('nombre normalizado|condicion' -> regla).
     Respeta el contexto regional. No modifica el catálogo. */
  function indexarReglas(reglas, catalogo) {
    const indice = new Map();
    if (!Array.isArray(reglas)) return indice;
    for (const bruta of reglas) {
      const r = validarRegla(bruta);
      if (!r) continue;
      const clave = norm(r.producto);
      const proto = catalogo.find((p) => norm(p.name) === clave);
      if (!proto || !reglaAplicaA(r, proto)) continue;
      const k = `${clave}|${r.condicion}`;
      if (!indice.has(k)) indice.set(k, r);
    }
    return indice;
  }

  /* Pide las reglas. Nunca lanza. Devuelve { modo: 'aws' | 'local', reglas: Array, motivo }. */
  async function cargarReglas({ apiUrl, timeoutMs = 3500, fetchFn = (typeof fetch === 'function' ? fetch : null) } = {}) {
    const local = (motivo) => ({ modo: 'local', reglas: [], motivo });
    if (!apiUrl) return local('sin_api_url');
    if (!urlSegura(apiUrl)) return local('api_url_invalida');
    if (!fetchFn) return local('sin_fetch');

    const control = typeof AbortController === 'function' ? new AbortController() : null;
    let vencido = false;
    let temporizador;
    const limite = new Promise((resolve) => {
      temporizador = setTimeout(() => { vencido = true; if (control) control.abort(); resolve(local('timeout')); }, timeoutMs);
    });
    const peticion = (async () => {
      try {
        const resp = await fetchFn(apiUrl, {
          method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'default',
          ...(control ? { signal: control.signal } : {})
        });
        if (vencido) return local('timeout');
        if (!resp || resp.status !== 200) return local('http_' + (resp && resp.status));
        const tipo = (resp.headers && resp.headers.get && resp.headers.get('content-type')) || '';
        if (!/application\/json/i.test(tipo)) return local('tipo_incorrecto');
        const cuerpo = await resp.text();
        if (vencido) return local('timeout');
        if (cuerpo.length > MAX_BYTES) return local('demasiado_grande');
        const json = JSON.parse(cuerpo);
        if (!json || !Array.isArray(json.reglas)) return local('formato_invalido');
        const validas = json.reglas.map(validarRegla).filter(Boolean);
        if (!validas.length) return local('sin_reglas_validas');
        return { modo: 'aws', reglas: validas, motivo: 'ok' };
      } catch (_) {
        return local(vencido ? 'timeout' : 'error_de_red');
      }
    })();
    try { return await Promise.race([peticion, limite]); } finally { clearTimeout(temporizador); }
  }

  /* Copia de los valores de duración del catálogo ANTES de aplicar reglas.
     Sirve para distinguir un valor derivado del catálogo de uno personalizado (D-03). */
  function instantaneaCatalogo(catalogo) {
    const base = new Map();
    for (const p of catalogo) {
      base.set(norm(p.name), { shelfLife: p.shelfLife, daysAfterOpen: p.daysAfterOpen, refrigerateOnOpen: p.refrigerateOnOpen, canOpen: p.canOpen });
    }
    return base;
  }

  return { validarRegla, aplicarReglas, indexarReglas, reglaAplicaA, condicionDeZona, cargarReglas, urlSegura, norm, instantaneaCatalogo };
});
