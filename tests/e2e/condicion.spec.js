// @ts-check
const { test, expect } = require('@playwright/test');
const { APP, ORIGINAL, STORAGE_KEY, abrir, leerAlmacen } = require('./helpers');

const API_BASE = 'https://mefood-test.lambda-url.us-east-2.on.aws';
const toast = (page) => page.locator('#toast-text');
const estado = (page) => page.locator('#rules-status');
const ficha = (page, n) => page.locator(`#quick-chips .chip[data-nombre="${n}"]`);

// Reglas de PRUEBA con jurisdicción US (como las de FoodKeeper). No son datos alimentarios y nunca se publican.
const regla = (producto, condicion, c = {}) => ({ producto, condicion, jurisdiccion: 'US', shelfLife: 10, canOpen: false, refrigerateOnOpen: false, daysAfterOpen: 0,
  fuente: 'Fuente de prueba', url: `https://fuente-prueba.test/${encodeURIComponent(producto.toLowerCase())}`, nota: 'Referencia de prueba', ...c });

async function simularApi(page, reglas, { status = 200 } = {}) {
  await page.route('**/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.MEFOOD_CONFIG={API_URL:'${API_BASE}',TIMEOUT_MS:3500};` }));
  await page.route(/mefood-test\.lambda-url/, (route) =>
    route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ reglas }) }).catch(() => {}));
}

/** Crea con el HTML ORIGINAL un inventario con cebolla (en el cajón frío) y huevos (en la nevera). */
async function sembrar(page) {
  await abrir(page, ORIGINAL);
  for (const nombre of ['Cebolla', 'Huevos']) {
    await page.locator('#food-input').fill(nombre);
    await page.locator('#add-form button[type=submit]').click();
    await page.waitForTimeout(250);
  }
  return leerAlmacen(page);
}
const unico = (g, nombre) => g.items.filter((i) => i.name === nombre);
// `row` (frente o fondo del estante) lo recalcula FIFO cuando cambia cualquier duración: no es un dato del usuario.
// Zona, fechas, identidad y cantidad sí se comparan siempre.
const sinFila = ({ row, ...resto }) => resto;

const REGLAS = [
  regla('Cebolla', 'ambiente', { shelfLife: 30 }),
  regla('Cebolla', 'refrigerado', { shelfLife: 60 }),
  regla('Papa', 'ambiente', { shelfLife: 30 }),
  regla('Papa', 'refrigerado', { shelfLife: 7 }),
  regla('Manzana', 'refrigerado', { shelfLife: 28 }),
  regla('Huevos', 'refrigerado', { shelfLife: 99 })        // USDA: NO debe llegar a los huevos
];

test.describe('Cebolla y papa: despensa por defecto, y la regla depende de dónde están', () => {
  test('lo ya guardado conserva su ubicación y recibe la regla de SU condición; lo nuevo va a la despensa', async ({ page }) => {
    const sembrado = await sembrar(page);
    const cebollaVieja = unico(sembrado, 'Cebolla')[0];
    expect(cebollaVieja.zone).toBe('veggie');             // el original la guardaba en el cajón de verduras
    expect(cebollaVieja.shelfLife).toBe(20);

    await simularApi(page, REGLAS);
    await abrir(page, APP);
    await expect(estado(page)).toHaveText('Reglas: AWS');
    const g1 = await leerAlmacen(page);
    const vieja = g1.items.find((i) => i.id === cebollaVieja.id);
    expect([vieja.zone, vieja.shelfLife, vieja.daysStored]).toEqual(['veggie', 60, cebollaVieja.daysStored]);
    expect(sinFila(vieja)).toEqual({ ...sinFila(cebollaVieja), shelfLife: 60 });
    expect(g1.items.length).toBe(sembrado.items.length);

    // Nueva cebolla por el formulario: despensa por defecto, regla ambiente.
    await page.locator('#food-input').fill('Cebolla');
    await page.locator('#add-form button[type=submit]').click();
    const g2 = await leerAlmacen(page);
    const nueva = unico(g2, 'Cebolla').find((i) => i.id !== cebollaVieja.id);
    expect([nueva.zone, nueva.shelfLife]).toEqual(['pantry', 30]);
    // El resto de la cebolla no cambió.
    expect(g2.items.find((i) => i.id === cebollaVieja.id)).toEqual(vieja);
  });

  test('una papa que se arrastra o elige para la nevera usa la regla refrigerada (7 d); por el formulario, la de despensa (30 d)', async ({ page }) => {
    await simularApi(page, REGLAS);
    await abrir(page);
    await expect(estado(page)).toHaveText('Reglas: AWS');
    await page.locator('#food-input').fill('Papa');
    await page.locator('#add-form button[type=submit]').click();
    let papas = unico(await leerAlmacen(page), 'Papa');
    expect([papas[0].zone, papas[0].shelfLife]).toEqual(['pantry', 30]);

    await page.locator('#food-input').fill('papa');
    await ficha(page, 'Papa').click();
    await expect(page.locator('#quick-chips [data-destino="nevera"]')).not.toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#quick-chips [data-destino="alacena"]')).not.toHaveAttribute('aria-disabled', 'true');   // ambos destinos son válidos
    await page.locator('#quick-chips [data-destino="nevera"]').click();
    await expect(toast(page)).toHaveText('🛒 Papa guardado en la nevera (×2)');
    papas = unico(await leerAlmacen(page), 'Papa');
    const enNevera = papas.find((i) => i.zone === 'veggie');
    expect(enNevera, 'la papa elegida para la nevera debe quedar en el cajón frío').toBeTruthy();
    expect(enNevera.shelfLife).toBe(7);
    expect(papas.find((i) => i.zone === 'pantry').shelfLife).toBe(30);
  });

  test('sin reglas (modo local) cebolla y papa también van a la despensa y conservan su valor local', async ({ page }) => {
    await abrir(page);
    await expect(estado(page)).toHaveText('Modo local');
    await page.locator('#food-input').fill('Cebolla');
    await page.locator('#add-form button[type=submit]').click();
    const c = unico(await leerAlmacen(page), 'Cebolla')[0];
    expect([c.zone, c.shelfLife]).toEqual(['pantry', 20]);
  });

  test('una regla de otra condición no se aplica: solo hay regla de despensa y la cebolla del cajón conserva su valor', async ({ page }) => {
    const sembrado = await sembrar(page);
    await simularApi(page, [regla('Cebolla', 'ambiente', { shelfLife: 30 }), regla('Manzana', 'refrigerado', { shelfLife: 28 })]);
    await abrir(page, APP);
    await expect(estado(page)).toHaveText('Reglas: AWS');
    const vieja = unico(await leerAlmacen(page), 'Cebolla')[0];
    expect(sinFila(vieja)).toEqual(sinFila(unico(sembrado, 'Cebolla')[0]));
    await page.locator('.chip3d', { hasText: 'Cebolla' }).first().click();
    await expect(page.locator('#insp-source')).toHaveText('Sin fuente verificada');
  });

  test('el inspector muestra fuente solo cuando el valor del ítem es el de la regla de su condición', async ({ page }) => {
    await sembrar(page);
    await simularApi(page, REGLAS);
    await abrir(page, APP);
    await expect(estado(page)).toHaveText('Reglas: AWS');
    await page.locator('.chip3d', { hasText: 'Cebolla' }).first().click();
    await expect(page.locator('#insp-name')).toHaveText('Cebolla');
    await expect(page.locator('#insp-source')).toContainText('Fuente: Fuente de prueba');
    await expect(page.locator('#insp-source a')).toHaveAttribute('href', 'https://fuente-prueba.test/cebolla');
  });
});

test.describe('Huevos: contexto regional colombiano, sin cifra automática de USDA', () => {
  test('una regla de USDA para Huevos se ignora: ni los guardados ni los nuevos cambian, y la interfaz remite al empaque', async ({ page }) => {
    const sembrado = await sembrar(page);
    const huevoViejo = unico(sembrado, 'Huevos')[0];
    await simularApi(page, REGLAS);
    await abrir(page, APP);
    await expect(estado(page)).toHaveText('Reglas: AWS');         // otras reglas sí se aplicaron
    expect(sinFila(unico(await leerAlmacen(page), 'Huevos')[0])).toEqual(sinFila(huevoViejo));

    await page.locator('#food-input').fill('Huevos');
    await page.locator('#add-form button[type=submit]').click();
    const nuevos = unico(await leerAlmacen(page), 'Huevos');
    expect(nuevos.length).toBe(2);
    for (const h of nuevos) expect(h.shelfLife, 'no debe valer 99 (USDA)').toBe(21);   // valor local del catálogo, sin fuente

    await expect(page.locator('#insp-name')).toHaveText('Huevos');
    await expect(page.locator('#insp-source')).toHaveText('Sin fuente verificada · guíate por el empaque o el productor');
    await expect(page.locator('#insp-source a')).toHaveCount(0);
    await expect(page.locator('#insp-source')).toHaveAttribute('title', /productor/);
  });

  test('con la API caída, Huevos muestra el mismo mensaje (no depende de las reglas)', async ({ page }) => {
    await page.route('**/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.MEFOOD_CONFIG={API_URL:'${API_BASE}',TIMEOUT_MS:3500};` }));
    await page.route(/mefood-test\.lambda-url/, (r) => r.abort('failed'));
    await abrir(page);
    await page.locator('#food-input').fill('Huevos');
    await page.locator('#add-form button[type=submit]').click();
    await expect(estado(page)).toHaveText('Modo local');
    await expect(page.locator('#insp-source')).toHaveText('Sin fuente verificada · guíate por el empaque o el productor');
  });

  test('solo una regla local colombiana con la variante exacta puede actualizar Huevos', async ({ page }) => {
    const sembrado = await sembrar(page);
    const viejo = unico(sembrado, 'Huevos')[0];
    await simularApi(page, [
      regla('Huevos', 'refrigerado', { shelfLife: 99 }),                                                            // US: ignorada
      regla('Huevos', 'refrigerado', { shelfLife: 99, jurisdiccion: 'CO' }),                                         // CO sin variante: ignorada
      regla('Huevos', 'refrigerado', { shelfLife: 99, jurisdiccion: 'CO', variante: 'ovoproducto' }),                // variante distinta: ignorada
      regla('Manzana', 'refrigerado', { shelfLife: 28 })
    ]);
    await abrir(page, APP);
    await expect(estado(page)).toHaveText('Reglas: AWS');
    expect(sinFila(unico(await leerAlmacen(page), 'Huevos')[0])).toEqual(sinFila(viejo));

    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await simularApi(page, [regla('Huevos', 'refrigerado', { shelfLife: 15, jurisdiccion: 'CO', variante: 'huevo fresco con cáscara' })]);
    await page.reload();
    await expect(estado(page)).toHaveText('Reglas: AWS');
    const h = unico(await leerAlmacen(page), 'Huevos')[0];
    expect([h.shelfLife, h.daysStored, h.id, h.zone]).toEqual([15, viejo.daysStored, viejo.id, viejo.zone]);
  });

  test('el formato de lo guardado no cambia al aplicar reglas por condición', async ({ page }) => {
    const sembrado = await sembrar(page);
    await simularApi(page, REGLAS);
    await abrir(page, APP);
    await expect(estado(page)).toHaveText('Reglas: AWS');
    const g = await leerAlmacen(page);
    expect(Object.keys(g).sort()).toEqual(Object.keys(sembrado).sort());
    for (const i of g.items) expect(Object.keys(i).sort()).toEqual(Object.keys(sembrado.items[0]).sort());
    expect(JSON.stringify(g)).not.toMatch(/fuente-prueba|jurisdiccion|sourceRecord|Fuente de prueba/);
    expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(['fridgi-pancho-v2', 'mefood-reglas-aplicadas-v1']);
  });
});
