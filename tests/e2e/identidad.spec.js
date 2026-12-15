// @ts-check
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');
const { APP, ORIGINAL, vigilar, abrir, textoVisible, leerAlmacen } = require('./helpers');

const EVIDENCIA = path.resolve(__dirname, '../../docs/evidencia');
const TAMANOS = [
  { nombre: '360x740', width: 360, height: 740 },
  { nombre: '390x844', width: 390, height: 844 },
  { nombre: '430x932', width: 430, height: 932 },
  { nombre: '844x390-horizontal', width: 844, height: 390 },
  { nombre: '1280x800', width: 1280, height: 800 }
];
const BOCA_ALEGRE = 'M17 40 Q20 44.5 23 40';
const BOCA_TRISTE = 'M17 43 Q20 39.5 23 43';

/** Lee lo que muestra MeFood: expresión, aviso, estado y medidas del HUD. */
async function leerMascota(page) {
  return page.evaluate(() => {
    const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return { alto: Math.round(b.height * 100) / 100, ancho: Math.round(b.width * 100) / 100, y: Math.round(b.y * 100) / 100 }; };
    const boca = document.querySelector('#mefood-mouth, #pancho-mouth');
    const cara = document.getElementById('mascot-face');          // emoji accesible: solo existe en la app actual
    return {
      boca: boca ? boca.getAttribute('d') : null,
      pastilla: document.getElementById('mascot-pill').textContent,
      claseP: document.getElementById('mascot-pill').className,
      punto: document.getElementById('mascot-dot').className,
      cara: cara ? cara.textContent : null,
      caraAria: cara ? cara.getAttribute('aria-label') : null,
      mensaje: document.getElementById('mascot-message').textContent,
      barraSuperior: r('top-bar'),
      panelInferior: r('bottom-col')
    };
  });
}

/** Conduce la interfaz por los tres estados de MeFood: vencido, por consumir, al día. */
async function recorrerEstados(page, carpeta, nombre) {
  const resultado = {};
  const foto = async (clave) => {
    // El aviso (toast) dura 2,4 s: se espera a que desaparezca para que las capturas sean comparables.
    await page.waitForTimeout(2800);
    resultado[clave] = await leerMascota(page);
    if (carpeta) {
      fs.mkdirSync(path.join(EVIDENCIA, carpeta), { recursive: true });
      await page.screenshot({ path: path.join(EVIDENCIA, carpeta, `${nombre}-${clave}.png`) });
    }
  };
  await foto('1-vencido');                                            // inventario inicial: aguacate vencido
  await page.locator('#insp-consume').click();                       // desecha el aguacate
  await foto('2-por-consumir');                                      // la espinaca vence hoy
  await page.locator('.chip3d', { hasText: 'Espinaca' }).click();
  await page.locator('#insp-consume').click();
  await foto('3-al-dia');
  return resultado;
}

test.describe('QA-17 · identidad MeFood', () => {
  test('título, nombre y eslogan dicen MeFood; no queda Fridgi ni Pancho a la vista', { tag: '@humo' }, async ({ page }) => {
    const reg = vigilar(page);
    await abrir(page);
    await expect(page).toHaveTitle(/MeFood/);
    await expect(page.locator('#top-bar .title')).toHaveText('MeFood');
    await expect(page.locator('#top-bar .tag')).toHaveText('Tu cocina con memoria');

    const visible = await textoVisible(page);
    expect(visible).not.toMatch(/fridgi|pancho/i);
    expect(await page.title()).not.toMatch(/fridgi|pancho/i);
    // Tampoco en atributos ni identificadores del DOM (la clave de almacenamiento es lo único heredado).
    const html = await page.content();
    expect(html.replace(/fridgi-pancho-v2/g, '')).not.toMatch(/fridgi|pancho/i);
    expect(reg.errores, reg.errores.join('\n')).toEqual([]);
  });

  test('la barra muestra un único personaje: MeFood (cara accesible), sin la nevera azul ni el SVG a la vista', async ({ page }) => {
    await abrir(page);
    const cara = page.locator('#top-bar #mascot-face');
    await expect(cara).toHaveCount(1);
    await expect(cara).toBeVisible();
    await expect(cara).toHaveAttribute('role', 'img');
    await expect(cara).toHaveAttribute('aria-label', /MeFood/);
    await expect(page.locator('#top-bar .mascot')).toHaveCount(1);
    await expect(page.locator('#top-bar .mascot')).toHaveAttribute('aria-label', 'MeFood');

    // El SVG con las dos formas y la boca sigue en el DOM (updateHud lo actualiza) pero oculto: no se ve ningún segundo personaje.
    const svg = page.locator('#top-bar .mascot svg');
    await expect(svg).toHaveCount(1);
    await expect(svg).toBeHidden();
    const rasgos = await svg.evaluate((el) => ({
      bocas: el.querySelectorAll('path[id$="-mouth"]').length,
      ojos: el.querySelectorAll('circle').length,
      azules: [...el.querySelectorAll('[fill]')].filter((n) => /#38bdf8|#e0f2fe|#0f172a/i.test(n.getAttribute('fill'))).length,
      naranjas: [...el.querySelectorAll('[fill]')].filter((n) => /#f59e0b|#fef3c7/i.test(n.getAttribute('fill'))).length
    }));
    expect(rasgos).toEqual({ bocas: 1, ojos: 2, azules: 0, naranjas: 2 });
    await expect(page.locator('#mefood-mouth')).toHaveCount(1);
    // Nada de «Fridgi» ni «Pancho» en el DOM (la clave de almacenamiento es lo único heredado).
    expect((await page.content()).replace(/fridgi-pancho-v2/g, '')).not.toMatch(/fridgi|pancho/i);
  });

  test('MeFood conserva sus expresiones y avisos en los tres estados, idénticos a la versión original', async ({ browser }) => {
    const contexto = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const original = await contexto.newPage();
    await abrir(original, ORIGINAL);
    const antes = await recorrerEstados(original, 'antes', 'escritorio-1280x800');
    await original.close();
    await contexto.clearCookies();

    const ctxNuevo = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const nueva = await ctxNuevo.newPage();
    const reg = vigilar(nueva);
    await abrir(nueva, APP);
    const despues = await recorrerEstados(nueva, 'despues', 'escritorio-1280x800');

    for (const estado of Object.keys(antes)) {
      expect(despues[estado].boca, `boca en ${estado}`).toBe(antes[estado].boca);
      expect(despues[estado].pastilla, `pastilla en ${estado}`).toBe(antes[estado].pastilla);
      expect(despues[estado].claseP, `clase de pastilla en ${estado}`).toBe(antes[estado].claseP);
      expect(despues[estado].punto, `punto en ${estado}`).toBe(antes[estado].punto);
      expect(despues[estado].mensaje, `mensaje en ${estado}`).toBe(antes[estado].mensaje);
    }
    // Y los valores concretos, para que la prueba no dependa solo de la comparación.
    expect(despues['1-vencido']).toMatchObject({ boca: BOCA_TRISTE, pastilla: '1 vencido', claseP: 'pill bad', punto: 'dot bad' });
    expect(despues['1-vencido'].mensaje).toMatch(/^¡Ojo! Aguacate lleva 6 días guardado y ya está vencido/);
    expect(despues['2-por-consumir']).toMatchObject({ boca: BOCA_ALEGRE, pastilla: '1 por consumir', claseP: 'pill warn', punto: 'dot warn' });
    expect(despues['2-por-consumir'].mensaje).toBe('Espinaca vence hoy. Mejor consúmelo primero.');
    expect(despues['3-al-dia']).toMatchObject({ boca: BOCA_ALEGRE, pastilla: 'Al día', claseP: 'pill ok', punto: 'dot' });
    // La cara de MeFood (emoji accesible) cambia con el estado, como antes la boca.
    expect(despues['1-vencido']).toMatchObject({ cara: '😱', caraAria: 'MeFood está preocupado por alimentos vencidos' });
    expect(despues['2-por-consumir']).toMatchObject({ cara: '😮', caraAria: 'MeFood está atento a alimentos por vencer' });
    expect(despues['3-al-dia']).toMatchObject({ cara: '😄', caraAria: 'MeFood está contento' });
    expect(reg.errores, reg.errores.join('\n')).toEqual([]);
    await ctxNuevo.close();
  });

  test('el HUD rediseñado (cabecera con marca, panel con Demo) mantiene la cocina 3D en un tamaño razonable frente al original', async ({ browser }) => {
    // La cabecera ahora tiene una barra de marca (logo, nombre, eslogan y modo Casa/Negocio) además de la barra de MeFood, y el panel
    // inferior lleva el indicador de reglas y el panel plegable «Demo». Medido el 2026-12-14 frente al HTML original:
    //   barra superior 64,6 → 133,3 px · panel inferior 267 → 249 px · escala de la cocina ×1,000 en pantallas estrechas y ×0,903 en 1280×800.
    // Esta prueba fija esas medidas con un margen para detectar que la cocina se encoja MÁS de lo que ya lo hace.
    const informe = [];
    for (const t of TAMANOS) {
      const medidas = {};
      for (const [version, url] of [['original', ORIGINAL], ['nueva', APP]]) {
        const ctx = await browser.newContext({ viewport: { width: t.width, height: t.height } });
        const page = await ctx.newPage();
        await abrir(page, url);
        medidas[version] = await leerMascota(page);
        medidas[version].etiquetas = await page.evaluate(() => {
          const y = (txt) => { const b = [...document.querySelectorAll('.chip3d')].find((c) => c.textContent.includes(txt)).getBoundingClientRect(); return b.y + b.height / 2; };
          return { arriba: y('Pan tajado'), abajo: y('Aguacate') };
        });
        fs.mkdirSync(path.join(EVIDENCIA, version === 'original' ? 'antes' : 'despues'), { recursive: true });
        await page.screenshot({ path: path.join(EVIDENCIA, version === 'original' ? 'antes' : 'despues', `responsive-${t.nombre}.png`) });
        await ctx.close();
      }
      const barra = medidas.nueva.barraSuperior.alto;
      expect(barra, `barra superior a ${t.nombre}`).toBeGreaterThan(125);
      expect(barra, `barra superior a ${t.nombre}`).toBeLessThan(142);
      const horizontal = t.nombre.includes('horizontal');   // solo el teléfono en horizontal reparte el HUD en dos columnas
      if (!horizontal) {
        const panel = medidas.nueva.panelInferior.alto;
        expect(panel, `panel inferior a ${t.nombre}`).toBeGreaterThan(238);
        expect(panel, `panel inferior a ${t.nombre}`).toBeLessThan(260);
      }
      // Escala de la cocina: separación vertical entre dos etiquetas (alacena arriba, cajón abajo), respecto al original.
      const sep = (m) => m.etiquetas.abajo - m.etiquetas.arriba;
      const escala = sep(medidas.nueva) / sep(medidas.original);
      informe.push(`${t.nombre}: barra ${medidas.original.barraSuperior.alto}→${barra}, panel ${medidas.original.panelInferior.alto}→${medidas.nueva.panelInferior.alto}, escala 3D ×${escala.toFixed(3)}`);
      expect(escala, `escala de la cocina a ${t.nombre}`).toBeGreaterThan(0.88);
      expect(escala, `escala de la cocina a ${t.nombre}`).toBeLessThanOrEqual(1.02);
    }
    test.info().annotations.push({ type: 'medidas', description: informe.join(' | ') });
    console.log('MEDIDAS-HUD ' + informe.join(' | '));
  });

  test('seleccionar o cerrar un alimento no cambia la altura del panel (la cámara no se reencuadra)', async ({ page }) => {
    await abrir(page);
    const alto = async () => (await page.locator('#bottom-col').boundingBox()).height;
    const conDetalle = await alto();
    await page.locator('#insp-close').click();
    await page.waitForTimeout(300);
    const vacio = await alto();
    expect(Math.abs(conDetalle - vacio), 'el original saltaba 10 px').toBeLessThanOrEqual(10);
  });

  test('el inventario guardado no cambia de formato por el cambio de marca', async ({ page }) => {
    await abrir(page);
    const g = await leerAlmacen(page);
    expect(g.v).toBe(2);
    expect(Object.keys(g.items[0]).sort()).toEqual(
      ['canOpen', 'color', 'daysAfterOpen', 'daysStored', 'emoji', 'id', 'name', 'openedAt', 'pinned', 'refrigerateOnOpen', 'row', 'shape', 'shelfLife', 'type', 'zone'].sort()
    );
  });
});
