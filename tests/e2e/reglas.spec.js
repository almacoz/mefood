// @ts-check
const { test, expect } = require('@playwright/test');
const { APP, ORIGINAL, STORAGE_KEY, vigilar, abrir, abrirDemo, leerAlmacen } = require('./helpers');

const API_BASE = 'https://mefood-test.lambda-url.us-east-2.on.aws';
const REGLAS_KEY = 'mefood-reglas-aplicadas-v1';
const toast = (page) => page.locator('#toast-text');
const estado = (page) => page.locator('#rules-status');

// Reglas de PRUEBA: no son datos alimentarios y nunca se publican.
const regla = (producto, c = {}) => ({ producto, shelfLife: 10, canOpen: true, refrigerateOnOpen: true, daysAfterOpen: 4, condicion: 'refrigerado',
  fuente: 'Fuente de prueba', url: `https://fuente-prueba.test/${encodeURIComponent(producto.toLowerCase())}`, nota: 'Referencia de prueba', ...c });
const REGLAS = [
  regla('Leche'),
  regla('Aguacate', { shelfLife: 9, canOpen: false, refrigerateOnOpen: false, daysAfterOpen: 0, condicion: 'refrigerado' }),   // el aguacate del inventario está en el cajón frío
  regla('Yogur', { shelfLife: 12, daysAfterOpen: 5 }),
  regla('Papa', { shelfLife: 25, canOpen: false, refrigerateOnOpen: false, daysAfterOpen: 0, condicion: 'ambiente' })
];

/** Sirve un config.js con la URL de prueba y responde a la «Function URL» como se indique. Registra las peticiones a ella. */
async function simularApi(page, { cuerpo = { reglas: REGLAS }, status = 200, tipo = 'application/json', demoraMs = 0, abortar = false, sinConfig = false } = {}) {
  const llamadas = [];
  if (!sinConfig) {
    await page.route('**/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.MEFOOD_CONFIG={API_URL:'${API_BASE}',TIMEOUT_MS:3500};` }));
  }
  await page.route(/mefood-test\.lambda-url/, async (route) => {
    const req = route.request();
    llamadas.push({ metodo: req.method(), url: req.url(), cuerpo: req.postData(), cabeceras: await req.allHeaders(), t: Date.now() });
    if (abortar) return route.abort('failed');
    if (demoraMs) await new Promise((ok) => setTimeout(ok, demoraMs));
    try {
      await route.fulfill({ status, contentType: tipo, headers: { 'access-control-allow-origin': '*' }, body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) });
    } catch (_) { /* la página ya se cerró o canceló la petición */ }
  });
  return llamadas;
}

/** Crea con el HTML ORIGINAL un inventario realista: yogur abierto, papaya, y una leche con duración personalizada. */
async function sembrarInventarioOriginal(page) {
  await abrir(page, ORIGINAL);
  await page.locator('#food-input').fill('Yogur');
  await page.locator('#add-form button[type=submit]').click();
  await page.locator('#insp-open').click();
  await page.locator('#food-input').fill('Papaya');
  await page.locator('#add-form button[type=submit]').click();
  await page.waitForTimeout(300);
  // Valor personalizado: una de las leches con 30 días de vida útil.
  await page.evaluate((k) => {
    const d = JSON.parse(localStorage.getItem(k));
    d.items.find((i) => i.name === 'Leche').shelfLife = 30;
    localStorage.setItem(k, JSON.stringify(d));
  }, STORAGE_KEY);
  return leerAlmacen(page);
}

const CAMPOS_REGLA = ['shelfLife', 'daysAfterOpen', 'refrigerateOnOpen', 'canOpen'];

test.describe('D-02 · indicador «Reglas: AWS» / «Modo local»', () => {
  test('sin API_URL no hay ninguna petición y se muestra «Modo local»', async ({ page }) => {
    const reg = vigilar(page);
    await abrir(page);
    await expect(estado(page)).toHaveText('Modo local');
    await expect(estado(page)).not.toHaveClass(/aws/);
    expect(reg.peticiones.filter((p) => /lambda-url|amazonaws/.test(p.url))).toEqual([]);
  });

  test('«Reglas: AWS» solo aparece tras validar y aplicar reglas válidas', { tag: '@humo' }, async ({ page }) => {
    await simularApi(page);
    await abrir(page);
    await expect(estado(page)).toHaveText('Reglas: AWS');
    await expect(estado(page)).toHaveClass(/aws/);
  });

  for (const [nombre, opciones] of Object.entries({
    'HTTP 500': { status: 500, cuerpo: { error: 'x' } },
    'HTTP 403': { status: 403, cuerpo: {} },
    'JSON roto': { cuerpo: '{no es json' },
    'tipo de contenido incorrecto': { tipo: 'text/html', cuerpo: '<html></html>' },
    'formato inesperado': { cuerpo: { otra: 1 } },
    'lista vacía': { cuerpo: { reglas: [] } },
    'todas las reglas inválidas': { cuerpo: { reglas: [regla('Leche', { shelfLife: 0 }), regla('Yogur', { url: 'http://inseguro.test' })] } },
    'solo productos que no existen': { cuerpo: { reglas: [regla('Papaya'), regla('Mango')] } },
    'red caída': { abortar: true }
  })) {
    test(`QA-09 · ${nombre} → «Modo local», inventario y catálogo intactos`, async ({ page }) => {
      const sembrado = await sembrarInventarioOriginal(page);
      await simularApi(page, opciones);
      await abrir(page, APP);
      await page.waitForTimeout(800);
      await expect(estado(page)).toHaveText('Modo local');
      const despues = await leerAlmacen(page);
      expect(despues.items).toEqual(sembrado.items);
      expect(await page.evaluate((k) => localStorage.getItem(k), REGLAS_KEY)).toBeNull();
      await expect(page.locator('#insp-source')).toHaveText('Sin fuente verificada');
    });
  }

  test('QA-10 · pasados 3,5 s la petición se abandona, «Modo local», y la respuesta tardía se ignora', async ({ page }) => {
    const sembrado = await sembrarInventarioOriginal(page);
    const llamadas = await simularApi(page, { demoraMs: 6000 });
    const t0 = Date.now();
    await abrir(page, APP);
    expect(llamadas.length).toBe(1);
    // A los ~2 s todavía espera; a los ~4,6 s ya renunció.
    await expect(estado(page)).toHaveText('Modo local');
    await page.waitForTimeout(Math.max(0, 4600 - (Date.now() - t0)));
    await expect(estado(page)).toHaveText('Modo local');
    // La respuesta válida llega tarde (a los 6 s): no debe cambiar nada.
    await page.waitForTimeout(2500);
    await expect(estado(page)).toHaveText('Modo local');
    expect((await leerAlmacen(page)).items).toEqual(sembrado.items);
    expect(await page.evaluate((k) => localStorage.getItem(k), REGLAS_KEY)).toBeNull();
  });

  test('la cocina no espera a la red: las etiquetas 3D aparecen mientras la API aún no responde', async ({ page }) => {
    await simularApi(page, { demoraMs: 3000 });
    await page.goto(APP);
    await page.waitForFunction(() => document.querySelectorAll('.chip3d').length > 3, null, { timeout: 15000 });
    await expect(estado(page)).toHaveText('Modo local');
  });
});

test.describe('D-03 · las reglas verificadas se aplican al inventario existente sin perder nada', () => {
  test('actualiza solo los campos derivados, preserva todo lo del usuario y no cambia el formato', async ({ page }) => {
    const sembrado = await sembrarInventarioOriginal(page);
    expect(sembrado.items.find((i) => i.name === 'Yogur').openedAt).not.toBeNull();
    await simularApi(page);
    await abrir(page, APP);
    await expect(estado(page)).toHaveText('Reglas: AWS');
    await expect(toast(page)).toContainText('Actualicé');

    const despues = await leerAlmacen(page);
    // Formato intacto: misma clave, v: 2, mismas claves de nivel superior y mismos campos por ítem.
    expect(despues.v).toBe(2);
    expect(Object.keys(despues).sort()).toEqual(Object.keys(sembrado).sort());
    expect(despues.items.length).toBe(sembrado.items.length);
    expect(despues.items.map((i) => i.id)).toEqual(sembrado.items.map((i) => i.id));

    const reglaDe = (n) => REGLAS.find((r) => r.producto === n);
    let actualizados = 0;
    for (const antes of sembrado.items) {
      const ahora = despues.items.find((i) => i.id === antes.id);
      expect(Object.keys(ahora).sort(), antes.name).toEqual(Object.keys(antes).sort());
      for (const k of Object.keys(antes)) {
        if (CAMPOS_REGLA.includes(k)) continue;
        expect(ahora[k], `${antes.name}.${k} no debe cambiar`).toEqual(antes[k]);
      }
      const r = reglaDe(antes.name);
      if (!r) { for (const k of CAMPOS_REGLA) expect(ahora[k], `${antes.name}.${k} sin regla`).toEqual(antes[k]); continue; }
      actualizados++;
    }
    expect(actualizados, 'ítems con regla exacta: Aguacate, Leche y Yogur (no hay «Papa» y «Papaya» no cuenta)').toBe(3);

    const una = (n, extra = () => true) => despues.items.find((i) => i.name === n && extra(i));
    // Aguacate (vencido en el inventario de demostración): nueva duración, mismas fechas.
    const aguacate = una('Aguacate');
    expect([aguacate.shelfLife, aguacate.canOpen, aguacate.daysAfterOpen]).toEqual([9, false, 0]);
    expect(aguacate.daysStored).toBe(6);
    // Yogur abierto: conserva apertura; actualiza duración y días tras abrir.
    const yogur = una('Yogur');
    const yogurAntes = sembrado.items.find((i) => i.name === 'Yogur');
    expect([yogur.shelfLife, yogur.daysAfterOpen]).toEqual([12, 5]);
    expect([yogur.openedAt, yogur.daysStored, yogur.pinned, yogur.zone]).toEqual([yogurAntes.openedAt, yogurAntes.daysStored, yogurAntes.pinned, yogurAntes.zone]);
    // Leche personalizada (30 d): se conserva, pero lo no personalizado de ese mismo ítem sí se actualiza.
    const lechePersonal = una('Leche', (i) => i.id === sembrado.items.find((x) => x.name === 'Leche').id);
    expect(lechePersonal.shelfLife).toBe(30);
    expect(lechePersonal.daysAfterOpen).toBe(4);
    // Coincidencia exacta, sin fuzzy: «Papaya» no recibe la regla de «Papa».
    expect(una('Papaya').shelfLife).toBe(sembrado.items.find((i) => i.name === 'Papaya').shelfLife);
    // Cantidad: las 10 manzanas siguen siendo 10.
    expect(despues.items.filter((i) => i.name === 'Manzana').length).toBe(10);
    // Fuente, URL y nota NO se guardan en los registros.
    expect(JSON.stringify(despues)).not.toMatch(/fuente-prueba|Fuente de prueba|Referencia de prueba/);
    // Solo existe la clave original, más la clave aparte de «reglas aplicadas» (sin datos personales).
    const claves = await page.evaluate(() => Object.keys(localStorage).sort());
    expect(claves).toEqual([REGLAS_KEY, STORAGE_KEY].sort());
    const aparte = JSON.parse(await page.evaluate((k) => localStorage.getItem(k), REGLAS_KEY));
    expect(Object.keys(aparte).sort()).toEqual(['aplicadas', 'v']);
    expect(Object.keys(aparte.aplicadas).sort()).toEqual(['aguacate|refrigerado', 'leche|refrigerado', 'papa|ambiente', 'yogur|refrigerado']);
    expect(JSON.stringify(aparte)).not.toMatch(/id|daysStored|openedAt|Papaya/);
  });

  test('el inspector muestra fuente y URL con la regla exacta; «Sin fuente verificada» en el resto', async ({ page }) => {
    await sembrarInventarioOriginal(page);
    await simularApi(page);
    await abrir(page, APP);
    await expect(estado(page)).toHaveText('Reglas: AWS');
    // Aguacate está seleccionado al arrancar (el más urgente).
    await expect(page.locator('#insp-name')).toHaveText('Aguacate');
    await expect(page.locator('#insp-source')).toContainText('Fuente: Fuente de prueba');
    await expect(page.locator('#insp-source a')).toHaveAttribute('href', 'https://fuente-prueba.test/aguacate');
    await expect(page.locator('#insp-source a')).toHaveAttribute('rel', /noopener/);
    await expect(page.locator('#insp-source a')).toHaveAttribute('target', '_blank');
    await expect(page.locator('#insp-source a')).toHaveText('fuente-prueba.test');
    await expect(page.locator('#insp-source')).toHaveAttribute('title', /no garantía de seguridad alimentaria/);
    // MeFood ya no ve el aguacate como vencido: la duración verificada es mayor.
    await expect(page.locator('#mascot-pill')).not.toHaveText(/vencido/);

    await page.locator('.chip3d', { hasText: 'Manzana' }).first().click();       // sin regla
    await expect(page.locator('#insp-name')).toHaveText('Manzana');
    await expect(page.locator('#insp-source')).toHaveText('Sin fuente verificada');
    await page.locator('.chip3d', { hasText: 'Papaya' }).first().click();        // casi «Papa», sin fuente
    await expect(page.locator('#insp-name')).toHaveText('Papaya');
    await expect(page.locator('#insp-source')).toHaveText('Sin fuente verificada');
    await expect(page.locator('#insp-source a')).toHaveCount(0);
  });

  test('un alimento personalizado no lleva la fuente de la regla', async ({ page }) => {
    await sembrarInventarioOriginal(page);
    await simularApi(page);
    await abrir(page, APP);
    await page.locator('.chip3d', { hasText: 'Leche' }).first().click();
    await expect(page.locator('#insp-name')).toHaveText('Leche');
    // Esa leche (30 d) es la personalizada: conserva su valor y no se presenta como verificada.
    await expect(page.locator('#insp-source')).toHaveText('Sin fuente verificada');
  });

  test('los valores aplicados persisten: recargar sin AWS conserva las duraciones y el inventario', async ({ page }) => {
    await sembrarInventarioOriginal(page);
    await simularApi(page);
    await abrir(page, APP);
    await expect(estado(page)).toHaveText('Reglas: AWS');
    const conReglas = await leerAlmacen(page);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await simularApi(page, { status: 500, cuerpo: {} });          // en la visita siguiente AWS falla
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll('.chip3d').length > 3);
    await page.waitForTimeout(800);
    await expect(estado(page)).toHaveText('Modo local');
    expect((await leerAlmacen(page)).items).toEqual(conReglas.items);
  });

  test('es idempotente: cargar las mismas reglas otra vez no cambia nada ni avisa', async ({ page }) => {
    await sembrarInventarioOriginal(page);
    await simularApi(page);
    await abrir(page, APP);
    await expect(estado(page)).toHaveText('Reglas: AWS');
    const primera = await leerAlmacen(page);
    await page.waitForTimeout(2800);                              // deja apagarse el aviso
    await page.reload();
    await expect(estado(page)).toHaveText('Reglas: AWS');
    expect((await leerAlmacen(page)).items).toEqual(primera.items);
    await expect(toast(page)).not.toContainText('Actualicé');
  });

  test('una regla nueva vuelve a actualizar lo aplicado antes, pero respeta lo personalizado', async ({ page }) => {
    await sembrarInventarioOriginal(page);
    await simularApi(page);
    await abrir(page, APP);
    await expect(estado(page)).toHaveText('Reglas: AWS');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await simularApi(page, { cuerpo: { reglas: [regla('Yogur', { shelfLife: 15, daysAfterOpen: 6 })] } });
    await page.reload();
    await expect(estado(page)).toHaveText('Reglas: AWS');
    const d = await leerAlmacen(page);
    expect([d.items.find((i) => i.name === 'Yogur').shelfLife, d.items.find((i) => i.name === 'Yogur').daysAfterOpen]).toEqual([15, 6]);
    expect(d.items.find((i) => i.name === 'Aguacate').shelfLife).toBe(9);     // no estaba en la regla nueva: queda como estaba
  });

  test('un alimento añadido después de cargar las reglas nace con la duración verificada y su fuente', async ({ page }) => {
    await simularApi(page);
    await abrir(page);
    await expect(estado(page)).toHaveText('Reglas: AWS');
    await page.locator('#food-input').fill('Yogur');
    await page.locator('#add-form button[type=submit]').click();
    await expect(page.locator('#insp-source')).toContainText('Fuente: Fuente de prueba');
    const yogur = (await leerAlmacen(page)).items.filter((i) => i.name === 'Yogur').pop();
    expect([yogur.shelfLife, yogur.daysAfterOpen]).toEqual([12, 5]);
    await page.locator('#food-input').fill('Papaya');
    await page.locator('#add-form button[type=submit]').click();
    expect((await leerAlmacen(page)).items.filter((i) => i.name === 'Papaya').pop().shelfLife).toBe(5);   // genérico: no hereda de «Papa» (25)
    await expect(page.locator('#insp-source')).toHaveText('Sin fuente verificada');
  });
});

test.describe('QA-14 · privacidad de la petición a AWS', () => {
  test('una sola petición GET sin cuerpo, sin parámetros, sin cookies ni credenciales, aunque se use la app', async ({ page }) => {
    await sembrarInventarioOriginal(page);
    const llamadas = await simularApi(page);
    await abrir(page, APP);
    await expect(estado(page)).toHaveText('Reglas: AWS');
    // Operaciones de inventario: ninguna debe producir otra petición.
    await page.locator('#food-input').fill('Pera');
    await page.locator('#add-form button[type=submit]').click();
    await abrirDemo(page);
    await page.locator('#btn-day').click();
    await page.locator('#insp-consume').click();
    await page.locator('#btn-fifo').click();
    await page.waitForTimeout(600);
    expect(llamadas.length).toBe(1);
    const c = llamadas[0];
    expect(c.metodo).toBe('GET');
    expect(c.cuerpo).toBeNull();
    expect(new URL(c.url).search).toBe('');
    expect(new URL(c.url).hash).toBe('');
    for (const prohibida of ['cookie', 'authorization', 'referer', 'x-api-key', 'content-type']) expect(c.cabeceras[prohibida], prohibida).toBeUndefined();
    // Nada del inventario aparece en la URL ni en las cabeceras.
    const huella = JSON.stringify({ url: c.url, cabeceras: c.cabeceras });
    for (const nombre of ['Yogur', 'Papaya', 'Pera', 'Manzana', 'Leche', 'daysStored', 'openedAt', STORAGE_KEY]) expect(huella).not.toContain(nombre);
  });
});

test.describe('D-02 · disposición del indicador «Reglas» (ahora en el pie, junto a «Demo»)', () => {
  // El indicador pasó de la barra superior (bajo el eslogan) al pie del panel inferior, dentro del resumen del panel plegable «Demo».
  const tamanos = [
    { n: '360x740', width: 360, height: 740 }, { n: '390x844', width: 390, height: 844 },
    { n: '430x932', width: 430, height: 932 }, { n: '844x390', width: 844, height: 390 }, { n: '1280x800', width: 1280, height: 800 }
  ];
  for (const t of tamanos) {
    for (const modo of ['local', 'aws']) {
      test(`a ${t.n} el indicador «${modo === 'aws' ? 'Reglas: AWS' : 'Modo local'}» queda en el pie del panel, junto a «Demo», sin solapar ni desbordar`, async ({ browser }) => {
        const ctx = await browser.newContext({ viewport: { width: t.width, height: t.height } });
        const page = await ctx.newPage();
        if (modo === 'aws') await simularApi(page);              // sin simular la API, la app queda en «Modo local»
        await abrir(page);
        const esperado = modo === 'aws' ? 'Reglas: AWS' : 'Modo local';
        await expect(estado(page)).toHaveText(esperado, { timeout: 8000 });

        // Estructura: dentro del resumen del panel «Demo», que está en el panel inferior, y ya no en la barra superior.
        await expect(page.locator('#bottom-col #demo-panel > summary #rules-status')).toHaveCount(1);
        await expect(page.locator('#top-bar #rules-status')).toHaveCount(0);
        await expect(page.locator('#demo-panel')).not.toHaveAttribute('open', '');   // plegado por defecto: el indicador se ve igualmente
        await expect(estado(page)).toBeVisible();

        const m = await page.evaluate(() => {
          const caja = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
          const reg = document.getElementById('rules-status');
          const resumen = document.querySelector('#demo-panel > summary');
          const etiqueta = resumen.lastElementChild;                    // «▸ Demo»
          const panel = document.querySelector('#bottom-col .panel');
          const formulario = document.getElementById('add-form');
          const chips = document.getElementById('quick-chips');
          return { reg: caja(reg), etiqueta: caja(etiqueta), etiquetaTexto: etiqueta.textContent, resumen: caja(resumen), panel: caja(panel),
                   formulario: caja(formulario), chips: caja(chips), texto: reg.textContent,
                   truncado: reg.scrollWidth > reg.clientWidth + 1, desborda: document.documentElement.scrollWidth > window.innerWidth };
        });
        expect(m.texto).toBe(esperado);
        expect(m.etiquetaTexto).toContain('Demo');
        expect(m.reg.r, 'no invade «▸ Demo»').toBeLessThanOrEqual(m.etiqueta.x + 1);
        expect(Math.abs((m.reg.y + m.reg.h / 2) - (m.etiqueta.y + m.etiqueta.h / 2)), 'misma línea que «▸ Demo»').toBeLessThanOrEqual(6);
        expect(m.reg.x, 'dentro del panel').toBeGreaterThanOrEqual(m.panel.x);
        expect(m.reg.b, 'dentro del panel').toBeLessThanOrEqual(m.panel.b);
        expect(m.reg.y, 'al pie: debajo del formulario y de las fichas').toBeGreaterThanOrEqual(m.formulario.b - 1);
        expect(m.reg.y).toBeGreaterThanOrEqual(m.chips.b - 1);
        expect(m.truncado, `«${m.texto}» no debe cortarse`).toBe(false);
        expect(m.desborda, 'sin desbordar horizontalmente').toBe(false);

        // La barra superior sigue entera con el peor caso de pastilla («12 por consumir»).
        await page.evaluate(() => { document.getElementById('mascot-pill').textContent = '12 por consumir'; });
        const barra = await page.evaluate(() => {
          const c = (s) => document.querySelector(s).getBoundingClientRect();
          return { pastilla: c('#mascot-pill'), barra: c('#top-bar'), desborda: document.documentElement.scrollWidth > window.innerWidth };
        });
        expect(barra.pastilla.right, 'la pastilla cabe en la barra superior').toBeLessThanOrEqual(barra.barra.right + 1);
        expect(barra.desborda).toBe(false);

        const carpeta = require('node:path').resolve(__dirname, '../../docs/evidencia/despues');
        require('node:fs').mkdirSync(carpeta, { recursive: true });
        await page.locator('#bottom-col').screenshot({ path: `${carpeta}/indicador-${t.n}-${modo === 'aws' ? 'reglas-aws' : 'modo-local'}.png` });
        await ctx.close();
      });
    }
  }
});
