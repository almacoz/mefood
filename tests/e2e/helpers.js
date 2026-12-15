// @ts-check
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const APP = '/index.html';
const ORIGINAL = '/tests/fixtures/index.original.html';
const STORAGE_KEY = 'fridgi-pancho-v2';
const RAIZ = path.resolve(__dirname, '../..');
const urlArchivo = (rel) => pathToFileURL(path.join(RAIZ, rel)).href;

/** Marca cada página con listas de errores, peticiones y avisos para las aserciones. */
function vigilar(page) {
  const registro = { errores: [], peticiones: [], fallidas: [], respuestasMalas: [] };
  page.on('pageerror', (e) => registro.errores.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    // «Failed to load resource» no trae la URL: se vigila aparte en `respuestasMalas`.
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) registro.errores.push('console.error: ' + m.text());
  });
  page.on('request', (r) => registro.peticiones.push({ url: r.url(), metodo: r.method(), cuerpo: r.postData() }));
  page.on('requestfailed', (r) => registro.fallidas.push(r.url() + ' ' + (r.failure() && r.failure().errorText)));
  page.on('response', (r) => {
    // El HTML original no declara favicon: el 404 de /favicon.ico existe desde antes de MeFood.
    if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) registro.respuestasMalas.push(`${r.status()} ${r.url()}`);
  });
  return registro;
}

/** Abre la app y espera a que la escena 3D y las etiquetas existan. */
async function abrir(page, url = APP) {
  await page.goto(url);
  await page.waitForSelector('#canvas-container canvas', { state: 'attached' });
  await page.waitForFunction(() => document.querySelectorAll('.chip3d').length > 0, null, { timeout: 30_000 });
  await reposo(page);
}

/** La escena dibuja bajo demanda: espera a que las animaciones de arranque terminen. */
const reposo = (page, ms = 1800) => page.waitForTimeout(ms);

/** Estado guardado en localStorage (objeto o null). */
const leerAlmacen = (page) =>
  page.evaluate((k) => { const r = localStorage.getItem(k); return r ? JSON.parse(r) : null; }, STORAGE_KEY);

const leerAlmacenCrudo = (page) => page.evaluate((k) => localStorage.getItem(k), STORAGE_KEY);

/** Los controles «+1 Día», «Reiniciar», «Ordenar por vencimiento», «Centrar» y «Ver cómo vence» viven dentro del panel
 *  plegable «Demo» (`<details id="demo-panel">`), cerrado por defecto. Solo en la app actual: el HTML original los muestra siempre. */
async function abrirDemo(page) {
  const panel = page.locator('#demo-panel');
  if (!(await panel.evaluate((d) => d.open))) await panel.locator('summary').click();
  await page.locator('#btn-day').waitFor({ state: 'visible' });
}

/** Texto visible del documento (lo que ve una persona, sin atributos ocultos). */
const textoVisible = (page) => page.evaluate(() => document.body.innerText);

/** Fracción (0 a 1) de píxeles de un PNG cuya luminosidad se aleja del valor mediano.
 *  Una imagen casi uniforme (fondo) da ~0; una escena con objetos da mucho más.
 *  El propio navegador decodifica el PNG: no hace falta ninguna librería. */
const fraccionContraste = (page, png, umbral = 25) =>
  page.evaluate(async ({ b64, umbral }) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const lum = new Float32Array(d.length / 4);
    for (let i = 0; i < lum.length; i++) lum[i] = 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2];
    const orden = Float32Array.from(lum).sort();
    const mediana = orden[Math.floor(orden.length / 2)];
    let lejos = 0;
    for (const v of lum) if (Math.abs(v - mediana) > umbral) lejos++;
    return lejos / lum.length;
  }, { b64: png.toString('base64'), umbral });

/** Caja (x, y, ancho, alto) de un elemento; null si no se ve. */
const caja = async (page, selector) => page.locator(selector).first().boundingBox();

module.exports = { APP, ORIGINAL, STORAGE_KEY, urlArchivo, vigilar, abrir, abrirDemo, reposo, leerAlmacen, leerAlmacenCrudo, textoVisible, caja, fraccionContraste };
