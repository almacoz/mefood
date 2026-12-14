// @ts-check
const { defineConfig } = require('@playwright/test');

const PORT = 4173;

module.exports = defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results',
  // Software GL es lento: un solo worker evita pruebas intermitentes.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // Usa el Google Chrome instalado: no se descarga ningún navegador.
    channel: 'chrome',
    headless: true,
    viewport: { width: 1280, height: 800 },
    launchOptions: {
      // WebGL por software para entornos sin GPU (CI, headless).
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars',
        // Red de seguridad: ningún host *.on.aws REAL (Function URL) resuelve desde las pruebas. Las simuladas se interceptan antes de la red.
        '--host-resolver-rules=MAP *.on.aws ~NOTFOUND']
    },
    trace: 'retain-on-failure'
  },
  webServer: {
    // Servidor propio: sirve un config.js con API_URL vacía (nunca la Function URL real). Ver tests/servidor-estatico.js.
    command: `node tests/servidor-estatico.js ${PORT}`,
    url: `http://127.0.0.1:${PORT}/index.html`,
    // false: si el puerto está ocupado por OTRO servidor (p. ej. uno que sirva el config.js real), fallar en vez de reutilizarlo.
    reuseExistingServer: false,
    timeout: 15_000
  }
});
