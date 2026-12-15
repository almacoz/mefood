// @ts-check
const { test, expect } = require('@playwright/test');
const { vigilar, abrir, leerAlmacen, caja } = require('./helpers');

/** Centro de un elemento. */
const centro = (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/** Puntos de la escena que pertenecen a cada destino: el centro de la etiqueta de un alimento que ya está ahí. */
async function puntoDe(page, destino) {
  const etiqueta = destino === 'alacena' ? 'Pan tajado' : 'Leche';
  const b = await page.locator('.chip3d', { hasText: etiqueta }).first().boundingBox();
  return centro(b);
}

const ficha = (page, nombre) => page.locator(`#quick-chips .chip[data-nombre="${nombre}"]`);

/** Arrastra una ficha con el ratón hasta (x, y). Devuelve sin soltar si `soltar` es false. */
async function arrastrar(page, nombre, destino, { soltar = true, pasos = 14 } = {}) {
  // La fila de fichas se desplaza: una ficha fuera de la vista tiene coordenadas recortadas por el desbordamiento.
  await ficha(page, nombre).scrollIntoViewIfNeeded();
  const o = centro(await ficha(page, nombre).boundingBox());
  await page.mouse.move(o.x, o.y);
  await page.mouse.down();
  await page.mouse.move(destino.x, destino.y, { steps: pasos });
  if (soltar) await page.mouse.up();
}

const zonasDe = async (page, nombre) => (await leerAlmacen(page)).items.filter((i) => i.name === nombre).map((i) => i.zone);
const totalItems = async (page) => (await leerAlmacen(page)).items.length;
const toast = (page) => page.locator('#toast-text');

/** Captura SOLO la escena (lienzo + etiquetas), sin los paneles del HUD. La fila de fichas se
 *  desplaza al buscar una ficha, y eso no debe contar como «la cámara cambió». */
async function escenaSola(page) {
  // El ratón puede quedar sobre una etiqueta 3D y su :hover cambia la sombra: se aparta a una esquina vacía.
  await page.mouse.move(4, 4);
  await page.waitForTimeout(350);
  const top = await page.locator('#top-bar').boundingBox();
  const bottom = await page.locator('#bottom-col').boundingBox();
  const y = Math.ceil(top.y + top.height) + 6;
  return page.screenshot({ clip: { x: 0, y, width: page.viewportSize().width, height: Math.floor(bottom.y) - y - 6 } });
}
const esperarToastApagado = (page) => page.waitForTimeout(3000);

test.describe('QA-03 · búsqueda y arrastre de alimentos (ratón)', () => {
  test.beforeEach(async ({ page }) => { await abrir(page); });

  test('buscar por nombre muestra la ficha con su icono; sin texto vuelven los accesos rápidos', async ({ page }) => {
    expect(await page.locator('#quick-chips .chip').count()).toBe(9);
    await page.locator('#food-input').fill('pan');
    const fichas = page.locator('#quick-chips .chip');
    await expect(fichas).toHaveCount(1);
    await expect(fichas.first()).toContainText('🍞');
    await expect(fichas.first()).toContainText('pan tajado');
    await page.locator('#food-input').fill('');
    await expect(page.locator('#quick-chips .chip')).toHaveCount(9);
  });

  test('un nombre desconocido ofrece una ficha genérica; «papaya» no sugiere «papa»', async ({ page }) => {
    await page.locator('#food-input').fill('papaya');
    const fichas = page.locator('#quick-chips .chip');
    await expect(fichas).toHaveCount(1);
    await expect(fichas.first()).toContainText('🥡');
    await expect(fichas.first()).toContainText('papaya');
    await expect(page.locator('#quick-chips .chip[data-nombre="Papa"]')).toHaveCount(0);
  });

  test('con una sola letra sin coincidencias la fila no desaparece (no cambia la altura del panel)', async ({ page }) => {
    const antes = (await caja(page, '#bottom-col')).height;
    await page.locator('#food-input').fill('w');   // ningún producto del catálogo contiene «w»
    await expect(page.locator('#quick-chips')).toContainText('Sin coincidencias');
    expect((await caja(page, '#bottom-col')).height).toBe(antes);
  });

  test('arrastrar «pan tajado» a la alacena lo guarda allí, aplica FIFO y persiste', async ({ page }) => {
    await page.locator('#food-input').fill('pan');
    const antes = await totalItems(page);
    await arrastrar(page, 'Pan tajado', await puntoDe(page, 'alacena'));
    await expect(toast(page)).toHaveText('🛒 Pan tajado guardado en la alacena (×2)');

    const g = await leerAlmacen(page);
    expect(g.items.length).toBe(antes + 1);
    const panes = g.items.filter((i) => i.name === 'Pan tajado');
    expect(panes.map((i) => i.zone)).toEqual(['pantry', 'pantry']);
    // FIFO: el que lleva más días guardado (1 d) queda al frente y el nuevo (0 d) al fondo.
    const viejo = panes.find((i) => i.daysStored === 1), nuevo = panes.find((i) => i.daysStored === 0);
    expect([viejo.row, nuevo.row]).toEqual(['front', 'back']);
    // La búsqueda se limpia y vuelven los accesos rápidos.
    await expect(page.locator('#food-input')).toHaveValue('');
    await expect(page.locator('#quick-chips .chip')).toHaveCount(9);

    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll('.chip3d').length > 0);
    expect((await zonasDe(page, 'Pan tajado'))).toEqual(['pantry', 'pantry']);
  });

  test('arrastrar «yogur» a la nevera lo guarda en la nevera', { tag: '@humo' }, async ({ page }) => {
    await arrastrar(page, 'Yogur', await puntoDe(page, 'nevera'));
    await expect(toast(page)).toHaveText('🛒 Yogur guardado en la nevera');
    expect(await zonasDe(page, 'Yogur')).toEqual(['fridge']);
  });

  test('una verdura arrastrada a la nevera va a su cajón de verduras', async ({ page }) => {
    await arrastrar(page, 'Tomate', await puntoDe(page, 'nevera'));
    expect(await zonasDe(page, 'Tomate')).toEqual(['veggie']);
  });

  test('un alimento refrigerado no se guarda en la alacena: MeFood explica el motivo y no guarda nada', async ({ page }) => {
    const antes = await leerAlmacen(page);
    await arrastrar(page, 'Leche', await puntoDe(page, 'alacena'));
    await expect(toast(page)).toHaveText('⚠️ Leche se guarda en la nevera. No lo puse en la alacena.');
    expect(await leerAlmacen(page)).toEqual(antes);
  });

  test('«atún» no se guarda en la nevera', async ({ page }) => {
    const antes = await totalItems(page);
    await arrastrar(page, 'Atún', await puntoDe(page, 'nevera'));
    await expect(toast(page)).toContainText('Atún se guarda en la alacena');
    expect(await totalItems(page)).toBe(antes);
  });

  test('un producto desconocido (genérico) se acepta en cualquiera de los dos destinos y avisa', async ({ page }) => {
    await page.locator('#food-input').fill('papaya');
    await arrastrar(page, 'Papaya', await puntoDe(page, 'alacena'));
    await expect(toast(page)).toHaveText('🛒 Papaya guardado en la alacena · duración genérica, sin fuente');
    const g = await leerAlmacen(page);
    const p = g.items.find((i) => i.name === 'Papaya');
    expect(p.zone).toBe('pantry');
    expect(p.shelfLife).toBe(5);          // la duración genérica, NO la de «Papa» (20 d)
  });

  test('soltar fuera de la nevera y la alacena no guarda nada y lo indica', async ({ page }) => {
    const antes = await totalItems(page);
    const sobrePanel = centro(await caja(page, '#insp-empty').then((b) => b || caja(page, '#inspector')));
    await arrastrar(page, 'Manzana', sobrePanel);
    await expect(toast(page)).toHaveText('Suéltalo sobre la nevera o la alacena');
    expect(await totalItems(page)).toBe(antes);
  });

  test('Escape durante el arrastre lo cancela sin guardar ni seleccionar', async ({ page }) => {
    const antes = await totalItems(page);
    await arrastrar(page, 'Yogur', await puntoDe(page, 'nevera'), { soltar: false });
    await expect(page.locator('#drag-ghost')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#drag-ghost')).toBeHidden();
    await page.mouse.up();
    await page.waitForTimeout(200);
    expect(await totalItems(page)).toBe(antes);
    await expect(page.locator('#quick-chips .chip.dest')).toHaveCount(0);   // el clic posterior no selecciona
  });

  test('mientras se arrastra se ve el alimento con el destino que alcanzaría', async ({ page }) => {
    await arrastrar(page, 'Pan tajado', await puntoDe(page, 'alacena'), { soltar: false });
    await expect(page.locator('#drag-ghost')).toHaveText('🍞 pan tajado → Alacena');
    const sobreNevera = await puntoDe(page, 'nevera');
    await page.mouse.move(sobreNevera.x, sobreNevera.y, { steps: 8 });
    await expect(page.locator('#drag-ghost')).toHaveText('✕ Pan tajado se guarda en la alacena. No lo puse en la nevera.');
    await expect(page.locator('#drag-ghost')).toHaveClass(/mal/);
    await page.mouse.up();
  });
});

test.describe('QA-03 · arrastrar un alimento no mueve la cámara', () => {
  test.beforeEach(async ({ page }) => { await abrir(page); });

  const escena = escenaSola;

  test('control positivo: arrastrar sobre el lienzo SÍ gira la cámara (la prueba detecta movimiento)', async ({ page }) => {
    const antes = await escena(page);
    await page.mouse.move(640, 330);
    await page.mouse.down();
    await page.mouse.move(520, 330, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(1500);
    expect((await escena(page)).equals(antes), 'la cámara debería haber girado').toBe(false);
  });

  test('un arrastre de alimento rechazado deja la escena idéntica, píxel a píxel', async ({ page }) => {
    await esperarToastApagado(page);
    const antes = await escena(page);
    await arrastrar(page, 'Leche', await puntoDe(page, 'alacena'));
    await esperarToastApagado(page);
    expect((await escena(page)).equals(antes), 'la cámara o la escena cambiaron').toBe(true);
  });

  test('soltar fuera de los destinos tampoco mueve la cámara', async ({ page }) => {
    await esperarToastApagado(page);
    const antes = await escena(page);
    await arrastrar(page, 'Manzana', centro(await caja(page, '#inspector')));
    await esperarToastApagado(page);
    expect((await escena(page)).equals(antes)).toBe(true);
  });
});

test.describe('QA-03 · alternativa accesible: elegir producto y destino sin arrastrar', () => {
  test.beforeEach(async ({ page }) => { await abrir(page); });

  test('tocar una ficha muestra los destinos, recomienda el correcto y no cambia la altura del panel', async ({ page }) => {
    const alto = (await caja(page, '#bottom-col')).height;
    await ficha(page, 'Pan tajado').click();
    const barra = page.locator('#quick-chips');
    await expect(barra).toContainText('🍞 pan tajado →');
    const nevera = barra.locator('[data-destino="nevera"]'), alacena = barra.locator('[data-destino="alacena"]');
    await expect(alacena).toHaveClass(/rec/);
    await expect(nevera).toHaveAttribute('aria-disabled', 'true');
    await expect(alacena).not.toHaveAttribute('aria-disabled', 'true');
    await expect(alacena).toBeFocused();
    expect((await caja(page, '#bottom-col')).height, 'la barra de destino no debe alterar la altura').toBe(alto);
  });

  test('con el teclado: Tab hasta la ficha, Enter, Enter en el destino recomendado', async ({ page }) => {
    const antes = await totalItems(page);
    await ficha(page, 'Yogur').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#quick-chips [data-destino="nevera"]')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(toast(page)).toHaveText('🛒 Yogur guardado en la nevera');
    expect(await zonasDe(page, 'Yogur')).toEqual(['fridge']);
    expect(await totalItems(page)).toBe(antes + 1);
    await expect(ficha(page, 'Yogur')).toBeFocused();   // el foco vuelve a la ficha elegida, no se pierde
  });

  test('elegir el destino incorrecto explica el motivo, no guarda y permite elegir el otro', async ({ page }) => {
    const antes = await totalItems(page);
    await ficha(page, 'Leche').click();
    await page.locator('#quick-chips [data-destino="alacena"]').click({ force: true });   // aria-disabled: una persona sí puede pulsarlo
    await expect(toast(page)).toHaveText('⚠️ Leche se guarda en la nevera. No lo puse en la alacena.');
    expect(await totalItems(page)).toBe(antes);
    await page.locator('#quick-chips [data-destino="nevera"]').click();
    expect(await zonasDe(page, 'Leche')).toEqual(['fridge', 'fridge']);
  });

  test('Escape cancela la selección y devuelve el foco a la ficha', async ({ page }) => {
    await ficha(page, 'Atún').click();
    await expect(page.locator('#quick-chips .chip.dest')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(page.locator('#quick-chips .chip.dest')).toHaveCount(0);
    await expect(ficha(page, 'Atún')).toBeFocused();
  });

  test('el botón ✕ cancela', async ({ page }) => {
    await ficha(page, 'Atún').click();
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.locator('#quick-chips .chip')).toHaveCount(9);
  });

  test('las fichas y la barra de destino exponen nombres accesibles', async ({ page }) => {
    await expect(page.locator('#quick-chips')).toHaveAttribute('role', 'group');
    await expect(page.locator('#quick-chips')).toHaveAttribute('aria-label', /Arrastra uno a la nevera o a la alacena/);
  });
});

test.describe('Flujos que no deben cambiar', () => {
  test.beforeEach(async ({ page }) => { await abrir(page); });

  test('escribir y pulsar «Guardar» guarda el alimento en su zona natural, como antes', async ({ page }) => {
    await page.locator('#food-input').fill('Pera');
    await page.locator('#add-form button[type=submit]').click();
    await expect(toast(page)).toHaveText('🛒 Pera agregado');
    expect(await zonasDe(page, 'Pera')).toEqual(['veggie']);
    await expect(page.locator('#food-input')).toHaveValue('');
    await expect(page.locator('#quick-chips .chip')).toHaveCount(9);
  });

  test('un plural se guarda con el nombre canónico y agrupa con las unidades existentes', async ({ page }) => {
    await page.locator('#food-input').fill('manzanas');
    await page.locator('#add-form button[type=submit]').click();
    const g = await leerAlmacen(page);
    expect(g.items.filter((i) => i.name === 'Manzana').length).toBe(11);   // 10 de demostración + 1
    expect(g.items.some((i) => i.name === 'Manzanas')).toBe(false);
  });

  test('«Papaya» escrita a mano no hereda la duración de «Papa» y avisa', async ({ page }) => {
    await page.locator('#food-input').fill('Papaya');
    await page.locator('#add-form button[type=submit]').click();
    await expect(toast(page)).toHaveText('🛒 Papaya agregado · duración genérica, sin fuente');
    const p = (await leerAlmacen(page)).items.find((i) => i.name === 'Papaya');
    expect([p.shelfLife, p.zone]).toEqual([5, 'fridge']);
  });

  test('ninguna acción de búsqueda ni arrastre envía peticiones: solo GET al servidor y al CDN, sin datos', async ({ page }) => {
    const reg = vigilar(page);
    await page.locator('#food-input').fill('pan');
    await arrastrar(page, 'Pan tajado', await puntoDe(page, 'alacena'));
    await ficha(page, 'Yogur').click();
    await page.locator('#quick-chips [data-destino="nevera"]').click();
    await page.waitForTimeout(500);
    const nuevas = reg.peticiones.filter((p) => !/^data:/.test(p.url));
    for (const p of nuevas) {
      expect(['127.0.0.1', 'cdn.jsdelivr.net']).toContain(new URL(p.url).hostname);
      expect(p.metodo).toBe('GET');
      expect(p.cuerpo).toBeNull();
    }
    expect(reg.errores, reg.errores.join('\n')).toEqual([]);
  });
});

test.describe('QA-03 · táctil (móvil)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  /** Dedo: pulsa en (x0,y0), se mueve a (x1,y1) en pasos y suelta. */
  async function dedo(page, de, a, { soltar = true, pasos = 12 } = {}) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: de.x, y: de.y }] });
    for (let i = 1; i <= pasos; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: de.x + ((a.x - de.x) * i) / pasos, y: de.y + ((a.y - de.y) * i) / pasos }] });
      await page.waitForTimeout(16);
    }
    if (soltar) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return cdp;
  }

  test('un arrastre vertical con el dedo desde la ficha hasta la alacena guarda el alimento', async ({ page }) => {
    const reg = vigilar(page);
    await abrir(page);
    const antes = await totalItems(page);
    await ficha(page, 'Pan tajado').scrollIntoViewIfNeeded();
    const origen = centro(await ficha(page, 'Pan tajado').boundingBox());
    await dedo(page, origen, await puntoDe(page, 'alacena'));
    await expect(toast(page)).toHaveText('🛒 Pan tajado guardado en la alacena (×2)');
    expect(await totalItems(page)).toBe(antes + 1);
    expect(await zonasDe(page, 'Pan tajado')).toEqual(['pantry', 'pantry']);
    expect(reg.errores, reg.errores.join('\n')).toEqual([]);
  });

  test('un arrastre horizontal desplaza la fila de fichas y NO inicia el arrastre de un alimento', async ({ page }) => {
    await abrir(page);
    const antes = await totalItems(page);
    await ficha(page, 'Yogur').scrollIntoViewIfNeeded();
    const origen = centro(await ficha(page, 'Yogur').boundingBox());
    const cdp = await dedo(page, origen, { x: origen.x - 140, y: origen.y }, { soltar: false });
    await expect(page.locator('#drag-ghost')).toBeHidden();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(300);
    expect(await totalItems(page)).toBe(antes);
    await expect(page.locator('#quick-chips .chip.dest')).toHaveCount(0);
  });

  test('tocar una ficha selecciona y permite elegir el destino con el dedo', async ({ page }) => {
    await abrir(page);
    await ficha(page, 'Yogur').tap();
    await page.locator('#quick-chips [data-destino="nevera"]').tap();
    expect(await zonasDe(page, 'Yogur')).toEqual(['fridge']);
  });

  test('en móvil el arrastre tampoco mueve la cámara', async ({ page }) => {
    await abrir(page);
    await page.waitForTimeout(3000);
    const antes = await escenaSola(page);
    await ficha(page, 'Leche').scrollIntoViewIfNeeded();
    const origen = centro(await ficha(page, 'Leche').boundingBox());
    await dedo(page, origen, await puntoDe(page, 'alacena'));      // destino incorrecto: no cambia el inventario
    await page.waitForTimeout(3200);
    expect((await escenaSola(page)).equals(antes)).toBe(true);
  });
});
