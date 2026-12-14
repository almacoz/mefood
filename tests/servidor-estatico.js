#!/usr/bin/env node
/* Servidor estático SOLO para las pruebas E2E. Sin dependencias.

   Qué hace distinto de `python3 -m http.server`:
   - Sirve su propio /config.js con API_URL VACÍA: ninguna prueba llama a la Function URL real de AWS.
     Las pruebas que simulan la API interceptan /config.js y la URL simulada con page.route.
   - Nunca sirve foodkeeper*.json, .git ni node_modules.
   - Solo escucha en 127.0.0.1. Solo GET y HEAD. No sale de la carpeta del proyecto.

   Uso: node tests/servidor-estatico.js [puerto]   (por defecto 4173) */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..');
const PUERTO = Number(process.argv[2] || 4173);
const CONFIG_PRUEBAS = "window.MEFOOD_CONFIG={API_URL:'',TIMEOUT_MS:3500};\n";
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.md': 'text/markdown; charset=utf-8'
};
const PRIVADO = /(^|\/)(\.git|node_modules|test-results)(\/|$)|(^|\/)foodkeeper[^/]*$/i;

const servidor = http.createServer((req, res) => {
  const responder = (codigo, tipo, cuerpo) => {
    res.writeHead(codigo, { 'Content-Type': tipo, 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : cuerpo);
  };
  if (req.method !== 'GET' && req.method !== 'HEAD') return responder(405, 'text/plain', 'Método no permitido');
  let ruta;
  try { ruta = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch (_) { return responder(400, 'text/plain', 'Petición inválida'); }
  if (ruta === '/config.js') return responder(200, TIPOS['.js'], CONFIG_PRUEBAS);
  if (ruta.endsWith('/')) ruta += 'index.html';
  if (PRIVADO.test(ruta)) return responder(404, 'text/plain', 'No encontrado');
  const archivo = path.resolve(RAIZ, '.' + ruta);
  if (archivo !== RAIZ && !archivo.startsWith(RAIZ + path.sep)) return responder(403, 'text/plain', 'Prohibido');
  fs.readFile(archivo, (err, datos) => {
    if (err) return responder(404, 'text/plain', 'No encontrado');
    responder(200, TIPOS[path.extname(archivo).toLowerCase()] || 'application/octet-stream', datos);
  });
});
servidor.listen(PUERTO, '127.0.0.1', () => console.log(`Servidor de pruebas en http://127.0.0.1:${PUERTO} (config.js con API_URL vacía)`));
