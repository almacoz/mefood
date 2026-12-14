// @ts-check
const { test, expect } = require('@playwright/test');
const { APP, ORIGINAL, abrir, leerAlmacenCrudo, STORAGE_KEY } = require('./helpers');

/** QA-12 · un inventario creado por el HTML ORIGINAL se abre en la versión nueva sin cambios (C-01, C-02). */
test('QA-12 · inventario creado con la versión original se conserva idéntico en la nueva', async ({ page }) => {
  // Ambas versiones se sirven desde el mismo origen, así comparten localStorage.
  await abrir(page, ORIGINAL);
  const agregar = async (texto) => {
    await page.locator('#food-input').fill(texto);
    await page.locator('#add-form button[type=submit]').click();
    await page.waitForTimeout(250);
  };
  await agregar('Yogur');
  await page.locator('#insp-open').click();            // abierto: openedAt y pinned
  await agregar('Pera');
  await agregar('Papaya');                              // producto genérico del original (hereda de «Papa»)
  await page.locator('#btn-day').click();              // avanza días
  await page.waitForTimeout(250);

  const original = JSON.parse(await leerAlmacenCrudo(page));
  expect(original.v).toBe(2);
  expect(original.items.length).toBe(20);   // 17 de demostración + Yogur, Pera y Papaya

  await abrir(page, APP);                               // misma pestaña, mismo origen: mismos datos
  const nuevo = JSON.parse(await leerAlmacenCrudo(page));

  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([STORAGE_KEY]);
  expect(nuevo.v).toBe(2);
  expect(nuevo.stamp).toBe(original.stamp);
  expect(Object.keys(nuevo).sort()).toEqual(Object.keys(original).sort());
  // Cada ítem conserva exactamente los mismos campos y valores, sin campos nuevos.
  expect(nuevo.items.length).toBe(original.items.length);
  const porId = new Map(nuevo.items.map((i) => [i.id, i]));
  for (const i of original.items) {
    const n = porId.get(i.id);
    expect(n, `se perdió el ítem ${i.name}`).toBeTruthy();
    expect(Object.keys(n).sort(), i.name).toEqual(Object.keys(i).sort());
    for (const k of ['name', 'emoji', 'zone', 'type', 'shelfLife', 'canOpen', 'refrigerateOnOpen', 'daysAfterOpen', 'shape', 'color', 'daysStored', 'openedAt', 'pinned'])
      expect(n[k], `${i.name}.${k}`).toEqual(i[k]);
  }
  // Los ítems heredados con duración de otro producto conservan lo guardado (limitación documentada).
  expect(nuevo.items.find((i) => i.name === 'Papaya').shelfLife).toBe(20);
  // La app nueva los muestra: el yogur abierto sigue abierto.
  expect(nuevo.items.find((i) => i.name === 'Yogur').openedAt).not.toBeNull();
});
