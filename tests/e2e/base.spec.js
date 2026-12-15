// @ts-check
const { test, expect } = require('@playwright/test');
const { APP, urlArchivo, vigilar, abrir, abrirDemo, leerAlmacen, fraccionContraste, STORAGE_KEY } = require('./helpers');

test.describe('QA-01 · carga de la cocina 3D', () => {
  test('la escena 3D se dibuja sin errores de JavaScript', { tag: '@humo' }, async ({ page }) => {
    const reg = vigilar(page);
    await abrir(page);

    const lienzo = page.locator('#canvas-container canvas');
    await expect(lienzo).toBeVisible();
    const caja = await lienzo.boundingBox();
    expect(caja && caja.width).toBeGreaterThan(300);
    expect(caja && caja.height).toBeGreaterThan(300);
    await expect(page.locator('#webgl-error')).toBeHidden();

    // El inventario de demostración trae productos: debe haber etiquetas 3D.
    expect(await page.locator('.chip3d').count()).toBeGreaterThan(3);
    expect(reg.errores, reg.errores.join('\n')).toEqual([]);
    expect(reg.respuestasMalas, reg.respuestasMalas.join('\n')).toEqual([]);
  });

  test('el lienzo muestra la cocina (no está en blanco)', async ({ page }) => {
    await abrir(page);
    // drawImage sobre un lienzo WebGL sin preserveDrawingBuffer sale en blanco, así que se
    // mide la salida del compositor. El recuadro se limita a la zona libre entre la barra
    // superior y el panel inferior, sin paneles del HUD.
    const top = await page.locator('#top-bar').boundingBox();
    const bottom = await page.locator('#bottom-col').boundingBox();
    const area = { x: 470, y: Math.ceil(top.y + top.height) + 12, width: 340, height: Math.floor(bottom.y - (top.y + top.height)) - 40 };
    expect(area.height).toBeGreaterThan(200);
    await page.locator('#labels-layer').evaluate((c) => { c.style.visibility = 'hidden'; });

    const conEscena = await fraccionContraste(page, await page.screenshot({ clip: area }));
    // Control negativo: sin el lienzo el recuadro es solo el degradado de fondo.
    await page.locator('#canvas-container canvas').evaluate((c) => { c.style.visibility = 'hidden'; });
    const fondo = await fraccionContraste(page, await page.screenshot({ clip: area }));

    expect(fondo, 'el control negativo debería ser casi uniforme').toBeLessThan(0.01);
    expect(conEscena, `con escena ${(conEscena * 100).toFixed(1)} %, fondo ${(fondo * 100).toFixed(2)} %`).toBeGreaterThan(0.1);
  });

  test('también abre desde file:// (doble clic), con el catálogo como script clásico', async ({ page }) => {
    // Desde file:// el config.js sale del disco (con la Function URL real): se sustituye para no llamar a AWS.
    await page.route('**/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.MEFOOD_CONFIG={API_URL:'',TIMEOUT_MS:3500};" }));
    const reg = vigilar(page);
    await abrir(page, urlArchivo('index.html'));
    expect(reg.peticiones.filter((p) => /\.on\.aws|amazonaws/.test(p.url)), 'no debe haber peticiones a AWS').toEqual([]);
    expect(await page.locator('.chip3d').count()).toBeGreaterThan(3);
    expect(reg.errores, reg.errores.join('\n')).toEqual([]);
  });
});

test.describe('QA-14 (línea base) · ninguna operación de inventario sale del navegador', () => {
  test('solo hay peticiones GET a este servidor y al CDN de Three.js; ninguna con cuerpo', async ({ page }) => {
    const reg = vigilar(page);
    await abrir(page);
    // Operaciones de inventario: agregar por texto, +1 día y reiniciar.
    await page.locator('#food-input').fill('Pera');
    await page.locator('#add-form button[type=submit]').click();
    await abrirDemo(page);                        // +1 Día y Reiniciar están dentro del panel «Demo»
    await page.locator('#btn-day').click();
    await page.locator('#btn-reset').click();
    await page.waitForTimeout(600);

    const permitidos = new Set(['127.0.0.1:4173', 'cdn.jsdelivr.net']);
    for (const p of reg.peticiones) {
      const u = new URL(p.url);
      expect(permitidos.has(u.host), `host no previsto: ${p.url}`).toBe(true);
      expect(p.metodo, p.url).toBe('GET');
      expect(p.cuerpo, p.url).toBeNull();
      expect(u.search, `parámetros en ${p.url}`).toBe('');
    }
    expect(reg.fallidas, reg.fallidas.join('\n')).toEqual([]);
  });
});

test.describe('QA-16 · funciona sin cuenta', () => {
  test('arranca en un navegador limpio sin pantalla de acceso, sin cookies y sin formularios de registro', async ({ page, context }) => {
    await abrir(page);
    expect(await context.cookies()).toEqual([]);
    await expect(page.locator('input[type=password], input[type=email]')).toHaveCount(0);
    await expect(page.getByText(/iniciar sesi[oó]n|registr(arse|o)|crear cuenta/i)).toHaveCount(0);
    const guardado = await leerAlmacen(page);
    expect(guardado && guardado.v).toBe(2);
    expect(Object.keys(guardado).sort()).toEqual(['items', 'stamp', 'v']);
  });

  test('la clave de almacenamiento conserva su nombre heredado', async ({ page }) => {
    await abrir(page);
    const claves = await page.evaluate(() => Object.keys(localStorage));
    expect(claves).toEqual([STORAGE_KEY]);
    expect(STORAGE_KEY).toBe('fridgi-pancho-v2');
  });
});

test.describe('Aislamiento: ninguna prueba llama a AWS real', () => {
  test('el servidor de pruebas sirve un config.js con API_URL vacía, no el del repositorio', { tag: '@humo' }, async ({ request }) => {
    const servido = await (await request.get('/config.js')).text();
    expect(servido).toContain("API_URL:''");
    expect(servido).not.toMatch(/lambda-url|amazonaws|\.on\.aws/);
    const enDisco = require('node:fs').readFileSync(require('node:path').resolve(__dirname, '../../config.js'), 'utf8');
    expect(servido, 'las pruebas no deben depender del config.js real').not.toBe(enDisco);
  });

  test('el servidor de pruebas no publica foodkeeper.json, .git ni node_modules', async ({ request }) => {
    for (const ruta of ['/foodkeeper.json', '/.git/config', '/node_modules/@playwright/test/package.json', '/..%2f..%2f..%2f..%2fetc%2fpasswd', '/%2e%2e%2f%2e%2e%2fetc%2fpasswd']) {
      expect((await request.get(ruta)).status(), ruta).toBeGreaterThanOrEqual(400);
    }
  });

  test('red de seguridad: un host *.on.aws real no puede resolverse desde el navegador de pruebas', { tag: '@humo' }, async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded' });
    const resultado = await page.evaluate(() =>
      fetch('https://prueba-bloqueo-12345.lambda-url.us-east-2.on.aws', { mode: 'no-cors' }).then(() => 'llegó', (e) => 'bloqueado: ' + e.name));
    expect(resultado).toMatch(/^bloqueado/);
  });

  test('una prueba sin simulación arranca en «Modo local» y no hace ninguna petición a AWS', async ({ page }) => {
    const reg = vigilar(page);
    await abrir(page);
    await expect(page.locator('#rules-status')).toHaveText('Modo local');
    expect(reg.peticiones.filter((p) => /\.on\.aws|amazonaws/.test(p.url))).toEqual([]);
  });
});

test('el servidor de pruebas sirve la app y el módulo del catálogo', async ({ request }) => {
  expect((await request.get(APP)).status()).toBe(200);
  const js = await request.get('/js/catalogo.js');
  expect(js.status()).toBe(200);
  expect(await js.text()).toContain('MeFoodCatalogo');
});
