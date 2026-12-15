# Pruebas

## Ejecutar en local

Requisitos: Node 20+, Python 3.10+, Google Chrome instalado y conexión a Internet (la escena carga Three.js desde jsDelivr).

```bash
npm install                       # solo @playwright/test (devDependency). No descarga navegadores.
npm run test:unit                 # Node: catálogo, reconocimiento de productos, carga de reglas
python3 -m pytest tests/py -q     # Python: Lambda, validador y cargador (sin AWS, sin boto3)
npm run test:e2e                  # Playwright en Chrome (arranca solo un servidor en 127.0.0.1:4173)
npm test                          # RÁPIDO (por defecto): unitarias de Node y Python + 6 pruebas de humo en navegador (~1 min)
npm run test:completo             # TODO: unitarias + las 87 pruebas de navegador (~10 min, pesada: dibuja WebGL por software)
```

Un solo archivo: `npx playwright test tests/e2e/dnd.spec.js`.

**Aislamiento de AWS.** `config.js` del repositorio contiene la Function URL real, y `python3 -m http.server` la serviría tal cual: abrir la app así **sí llama a AWS**. Por eso las pruebas E2E no usan ese servidor sino `tests/servidor-estatico.js`, que sirve su propio `/config.js` con `API_URL` vacía, y Chrome arranca con una regla que impide resolver cualquier host `*.on.aws` real. Las pruebas que simulan la API interceptan `/config.js` y una URL ficticia con `page.route`. `reuseExistingServer` está en `false`: si el puerto 4173 lo ocupa otro servidor, las pruebas fallan en vez de reutilizarlo. No lances las pruebas con otro servidor. Con interfaz: `npx playwright test --headed`.

Notas:
- Las pruebas E2E usan WebGL por software (SwiftShader). Son lentas (~4 min la suite) y corren con un solo *worker*.
- Escriben capturas en `docs/evidencia/antes` (desde la copia del HTML original) y `docs/evidencia/despues`.
- `tests/fixtures/index.original.html` es el HTML original, de solo lectura. No lo edites: varias pruebas lo comparan con la versión actual.

## Resultado de las ejecuciones (2026-12-14, tras el rediseño de la cabecera y el panel Demo)

El propietario cambió la app (cabecera con barra de marca y modo Casa/Negocio, cara de MeFood con emoji, indicador «Reglas» en el pie, controles dentro del panel plegable «Demo»). Se actualizaron las pruebas, no la app.

| Suite | Resultado | Nota |
| --- | --- | --- |
| Node | **66 de 66** | |
| Python | **81 de 81** | |
| Navegador, ejecución completa **cortada** | **64 correctas, 0 fallos** | La paré a mano porque pesa. Llegó a completar `base`, `compatibilidad`, `condicion`, `dnd` e `identidad` (incluida la del HUD rediseñado) y 8 de `reglas` |
| Navegador, ejecución dirigida | **17 de 17** (1,2 min) | Las 6 de humo, la de privacidad (que ahora abre Demo) y las 10 de QA-20 reescritas |
| **No repetidas tras el rediseño** | **12 pruebas de `reglas.spec.js`** | Los casos restantes de QA-09, QA-10 y las de D-03 (reglas sobre el inventario). Pasaron antes del rediseño; con el rediseño no se han vuelto a ejecutar. Para hacerlo: `npx playwright test tests/e2e/reglas.spec.js` (~3 min) |

Qué cambió en las pruebas por el rediseño (la app no se tocó):
- `helpers.js`: nueva `abrirDemo(page)`. Los controles (+1 Día, Reiniciar, Ordenar, Centrar, «Ver cómo vence») están dentro de `<details id="demo-panel">`, plegado por defecto. Solo se usa con la app actual; el HTML original los muestra siempre (`compatibilidad.spec.js` los pulsa en el original y no cambió).
- `reglas.spec.js` (QA-20): el indicador ya no está bajo el eslogan sino en el pie del panel inferior, en la fila de «▸ Demo». Comprueba estructura, que no solape ni se corte, y que quede debajo del formulario y las fichas.
- `identidad.spec.js`: la expresión de MeFood ahora también es un emoji accesible (`#mascot-face`: 😄 al día, 😮 por consumir, 😱 vencido). El SVG con la boca sigue en el DOM, oculto. La prueba de alturas del HUD ya no exige los límites antiguos sino las medidas actuales.
- Medidas actuales frente al original: barra superior 64,6 → 133,3 px; panel inferior 267 → 249 px; escala de la cocina ×1,000 en pantallas estrechas y **×0,903 en 1280×800** (la cocina se dibuja un 10 % más pequeña en escritorio).

## Matriz QA

PASS = ejecutada con evidencia. Solo se indica PASS lo que se ejecutó.

| ID | Prueba | Estado | Evidencia y alcance |
| --- | --- | --- | --- |
| QA-01 | Carga de la cocina 3D | **PASS** | `base.spec.js`: escena visible, sin errores JS, lienzo con contraste frente a un control negativo, abre desde `file://`. Capturas en `docs/evidencia/`. Solo con WebGL por software. |
| QA-02 | Catálogo de alimentos | **PASS** | Unitarias (23 productos con valores idénticos al original) y `dnd.spec.js` (fichas con icono, búsqueda). |
| QA-03 | Arrastrar y soltar alimentos | **PASS (emulado)** | `dnd.spec.js`: ratón, táctil emulado por CDP, teclado, destino incorrecto, cancelar con Escape. **No probado en un teléfono real.** |
| QA-04 | Abrir y cerrar nevera | **BLOCKED** | Sin prueba propia todavía. El código no cambió respecto al original. Pendiente de una prueba de clic sobre el 3D. |
| QA-05 | Clasificación FIFO | **PASS (parcial)** | Cubierto el frente/fondo tras añadir una segunda unidad. `+1 Día` y «Rotar FIFO» sin prueba propia. |
| QA-06 | Inspector | **PASS (parcial)** | Usado en identidad (consumir y desechar). Abrir y «Al frente» solo en la prueba de compatibilidad (abrir). |
| QA-07 | Fuente y URL visibles | **PASS (reglas simuladas)** | Con reglas de prueba: fuente, URL (`https`, `rel=noopener`) y «Sin fuente verificada» para el resto, incluida «Papaya». No hay reglas reales verificadas. |
| QA-08 | Reglas desde AWS | **PASS, verificada por el propietario** | La tabla de us-east-2 tiene clave `producto` + `condicion` y las 14 reglas, y la Function URL responde: según el propietario (2026-12-14). **Yo no lo he verificado**: no tengo acceso a la cuenta y no llamé a la URL. No hay una prueba automática contra la URL real, a propósito (las pruebas no llaman a AWS). El flujo completo sí está probado contra una API simulada |
| QA-09 | Modo local si AWS falla | **PASS** | `reglas.spec.js`: HTTP 500 y 403, JSON roto, tipo incorrecto, formato inesperado, lista vacía, reglas inválidas, productos inexistentes y red caída. Inventario idéntico. |
| QA-10 | Timeout de 3,5 s | **PASS** | Respuesta a los 6 s: «Modo local» a los 4,6 s y la tardía se ignora. No medido con red real. |
| QA-11 | Persistencia en `localStorage` | **PASS** | `dnd.spec.js` (recarga conserva lo guardado) y `identidad.spec.js` (formato). |
| QA-12 | Inventarios anteriores | **PASS** | `compatibilidad.spec.js`: un inventario de 20 ítems creado por el HTML original se abre idéntico en el nuevo (mismos ids, campos y valores, sin campos nuevos). |
| QA-13 | Responsive | **PASS (parcial)** | Alturas de HUD idénticas al original en 360, 390, 430, 844×390 y 1280. Revisión visual de capturas a 360 y 1280. **Falta revisión en dispositivos reales.** |
| QA-14 | Sin datos personales a AWS | **PASS (API simulada)** | Con la API interceptada: una sola petición `GET`, sin cuerpo, sin parámetros, sin `cookie`, `authorization` ni `referer`, aunque se añadan, consuman y avancen alimentos. Contra la Function URL real queda **BLOCKED**. |
| QA-15 | Red limitada | **BLOCKED** | Sin prueba de estrangulación de red. |
| QA-16 | Sin cuenta | **PASS** | Sin cookies, sin formularios de acceso, almacenamiento solo con `fridgi-pancho-v2`. |
| QA-17 | Identidad MeFood | **PASS** | `identidad.spec.js`: sin «Fridgi» ni «Pancho», un único personaje, boca y avisos idénticos al original en los tres estados, alturas del HUD iguales. Capturas antes y después. |
| QA-18 | Coincidencia estricta | **PASS** | Unitarias, incluida una prueba con 20 000 mutaciones aleatorias con semilla fija y una comprobación de que reintroducir el error original hace fallar 4 pruebas. |
| QA-19 | Reglas sobre inventario existente (D-03) | **PASS** | Unitarias y `reglas.spec.js`: solo cambian los 4 campos derivados; ids, fechas, apertura, zona y cantidad intactos; valores personalizados conservados; sin coincidencia aproximada; idempotente; fuente y URL no se guardan. |
| QA-20 | Disposición del indicador | **PASS** | `reglas.spec.js`: el indicador está en el pie del panel inferior, en la fila de «▸ Demo», a 360, 390, 430, 844×390 y 1280 px, con «Modo local» y con «Reglas: AWS», sin solapar la etiqueta, sin cortarse ni desbordar. Antes (hasta el rediseño) estaba bajo el eslogan |
| QA-21 | Asociación producto + condición | **PASS** | Unitarias y `condicion.spec.js`: la cebolla del cajón recibe la regla refrigerada (60 d) y la de despensa la ambiente (30 d); sin regla de esa condición se conserva el valor local; la zona no cambia |
| QA-22 | Contexto regional (Huevos) | **PASS** | Unitarias, Python y navegador: una regla `US`, sin jurisdicción, de otro país o de otra variante no se aplica a Huevos guardados ni nuevos; solo una regla `CO` con la variante exacta lo haría. El validador y el cargador la rechazan |
| QA-23 | Datos publicados = lista aprobada | **PASS** | `data/reglas.json` coincide exactamente con las 14 reglas aprobadas, sin Huevos ni los 10 pendientes. Las duraciones se recalculan desde el rango original. El script regenera el archivo idéntico |

## Lista manual de comprobación (Three.js y responsive)

No sustituye a las pruebas automáticas: complementa lo que un script no juzga bien. Abre `docs/evidencia/antes` y `docs/evidencia/despues` y compara.

- [ ] La cocina 3D tiene el mismo aspecto: puertas, estantes, luces y sombras, nevera con puerta abierta.
- [ ] La cara naranja de MeFood se ve nítida y centrada. Cambia a triste con algo vencido.
- [ ] Orientación vertical y horizontal en un teléfono real: la cocina cabe y los paneles no la tapan.
- [ ] Girar la cámara con el dedo sobre la cocina sigue funcionando.
- [ ] Arrastrar una ficha desde la fila no mueve la cámara. Un gesto horizontal sobre la fila la desplaza.
- [ ] La etiqueta «Tu cocina con memoria» no se corta a 360 px.
- [ ] Con VoiceOver o TalkBack: el nombre «MeFood», las fichas y los destinos se anuncian.
- [ ] Rendimiento: sin tirones al abrir puertas ni al arrastrar.

## Límites de estas pruebas

- Chrome headless con WebGL por software: no valida rendimiento ni aspecto en GPU real, ni Safari, Firefox ni móviles reales.
- El toque se emula con eventos de Chrome. No incluye el comportamiento del teclado virtual ni el desplazamiento inercial reales.
- La Lambda se prueba con un DynamoDB simulado a mano, con Python 3.12. No se probó con Python 3.14 ni con AWS.
