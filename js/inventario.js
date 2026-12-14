/* MeFood · actualización del inventario ya guardado con reglas verificadas (D-03).

   Funciones puras que trabajan EN MEMORIA, sin red ni almacenamiento. Viven aparte de
   js/reglas.js a propósito: el módulo que habla con AWS nunca recibe el inventario.

   Reglas de la actualización:
   - Solo coincidencia EXACTA entre el nombre del ítem y el producto canónico (sin fuzzy).
   - Con `opciones.porCondicion`, además debe coincidir la CONDICIÓN de almacenamiento del ítem
     (ambiente o refrigerado, según su zona actual). Si no coincide, se conserva el valor local.
   - Solo cambian campos derivados de la regla: shelfLife, daysAfterOpen, refrigerateOnOpen y canOpen.
   - Un campo se actualiza únicamente si su valor es el que ofrecía el catálogo local
     o el de la última regla aplicada. Cualquier otro valor se considera personalizado y se conserva.
   - Nunca se tocan id, name, zone, row, pinned, daysStored, openedAt, emoji, shape, color ni type.
   - Nunca se añaden campos: fuente, URL y nota se derivan al mostrar, no se guardan.

   Script clásico UMD (funciona con file:// y con node --test). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MeFoodInventario = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CAMPOS = ['shelfLife', 'daysAfterOpen', 'refrigerateOnOpen', 'canOpen'];

  /* Condición de almacenamiento de una zona. Misma regla que js/reglas.js (una prueba lo comprueba). */
  const condicionDeZona = (zone) => (zone === 'pantry' ? 'ambiente' : 'refrigerado');

  /* Regla que corresponde a un ítem según su producto Y su condición de almacenamiento actual.
     reglas: Map('nombre normalizado|condicion' -> regla). Devuelve { regla, clave } o null.
     Un alimento abierto que la regla manda refrigerar (p. ej. mermelada, pan) y que ya está en el frío
     usa la regla de su condición de cierre: esa regla también describe su estado tras abrir. */
  function reglaParaItem(it, reglas, norm) {
    if (!it || typeof it.name !== 'string' || !reglas || typeof reglas.get !== 'function') return null;
    const nombre = norm(it.name);
    const condicion = condicionDeZona(it.zone);
    const directa = reglas.get(`${nombre}|${condicion}`);
    if (directa) return { regla: directa, clave: `${nombre}|${condicion}` };
    const abierto = it.openedAt !== null && it.openedAt !== undefined;
    if (abierto && condicion === 'refrigerado') {
      const alAbrir = reglas.get(`${nombre}|ambiente`);
      if (alAbrir && alAbrir.canOpen && alAbrir.refrigerateOnOpen) return { regla: alAbrir, clave: `${nombre}|ambiente` };
    }
    return null;
  }

  /* items: arreglo del inventario (se modifica en sitio, solo los campos de CAMPOS).
     reglas: sin opciones, Map(nombre normalizado -> regla). Con porCondicion, Map('nombre|condicion' -> regla).
     base: Map(nombre normalizado -> valores del catálogo local ANTES de aplicar reglas).
     previas: Map opcional con los valores de la última regla aplicada (misma clave que `reglas`).
     norm: función de normalización (sin tildes, minúsculas).
     Devuelve { cambiados, cambios: [{ id, antes: {campo: valorAnterior} }] }. */
  function actualizarItems(items, reglas, base, previas, norm, opciones) {
    const porCondicion = !!(opciones && opciones.porCondicion);
    const cambios = [];
    if (!Array.isArray(items) || !reglas || !base) return { cambiados: 0, cambios };
    for (const it of items) {
      if (!it || typeof it.name !== 'string') continue;
      const clave = norm(it.name);
      let regla, clavePrevia;
      if (porCondicion) {
        const hit = reglaParaItem(it, reglas, norm);
        if (!hit) continue;                           // otra condición o sin regla: se conserva el valor local
        regla = hit.regla; clavePrevia = hit.clave;
      } else {
        regla = reglas.get(clave); clavePrevia = clave;
      }
      const origen = base.get(clave);
      if (!regla || !origen) continue;
      const ultima = previas && typeof previas.get === 'function' ? previas.get(clavePrevia) : null;
      const abierto = it.openedAt !== null && it.openedAt !== undefined;
      const antes = {};
      for (const campo of CAMPOS) {
        if (it[campo] === regla[campo]) continue;
        // Un alimento ya abierto conserva su estado de apertura: no se le quita canOpen
        // ni se le pone 0 días tras abrir, que lo declararía vencido de golpe.
        if (abierto && campo === 'canOpen') continue;
        if (abierto && campo === 'daysAfterOpen' && regla.daysAfterOpen === 0) continue;
        const derivado = it[campo] === origen[campo] || (ultima && it[campo] === ultima[campo]);
        if (!derivado) continue;                      // valor personalizado: se conserva
        antes[campo] = it[campo];
        it[campo] = regla[campo];
      }
      if (Object.keys(antes).length) cambios.push({ id: it.id, antes });
    }
    return { cambiados: cambios.length, cambios };
  }

  /* Valores de las reglas aplicadas, para recordar «la última regla» (clave aparte del inventario). */
  function resumenAplicadas(aplicadas) {
    const salida = {};
    for (const [clave, r] of aplicadas) {
      salida[clave] = { shelfLife: r.shelfLife, daysAfterOpen: r.daysAfterOpen, refrigerateOnOpen: r.refrigerateOnOpen, canOpen: r.canOpen };
    }
    return salida;
  }

  /* Lee de forma defensiva lo guardado por resumenAplicadas. Nunca lanza. */
  function leerAplicadas(texto) {
    const mapa = new Map();
    try {
      const d = JSON.parse(texto);
      if (!d || d.v !== 1 || !d.aplicadas || typeof d.aplicadas !== 'object') return mapa;
      for (const [k, v] of Object.entries(d.aplicadas)) {
        if (v && Number.isInteger(v.shelfLife) && Number.isInteger(v.daysAfterOpen) &&
            typeof v.refrigerateOnOpen === 'boolean' && typeof v.canOpen === 'boolean') mapa.set(k, v);
      }
    } catch (_) { /* sin datos previos */ }
    return mapa;
  }

  return { actualizarItems, reglaParaItem, condicionDeZona, resumenAplicadas, leerAplicadas, CAMPOS };
});
