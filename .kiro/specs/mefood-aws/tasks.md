# Tareas · MeFood en AWS

Estado a 2026-12-13: D-01, D-06, D-11 y D-12 aprobadas. Se autoriza la implementación incremental **sin desplegar recursos AWS** (C-05). Las tareas T-22 a T-29 son las que se ejecutan ahora. T-01 a T-21 conservan su numeración y siguen pendientes.
Requisitos: `requirements.md`. Diseño y decisiones D-01 a D-12: `design.md`.

Reglas de trabajo:

- Un commit por tarea, pequeño y revertible.
- Cada tarea termina con su verificación. Si falla, no se pasa a la siguiente.
- `index.html` solo se toca desde T-08 y siempre con diff revisable.
- Yo no creo recursos AWS ni pido credenciales. Los pasos de AWS los ejecutas tú con la guía `docs/aws-deployment.md`.

Casilla: `[ ]` pendiente · `[~]` en curso · `[x]` hecha y verificada.

---

## Fase 0 · Aprobaciones (bloquea todo lo demás)

- [x] **T-00** Decisiones imprescindibles respondidas el 2026-12-13: D-01 (aprobada), D-06 (arrastrar alimentos), D-11 (Playwright) y D-12 (coincidencia estricta). Siguen abiertas, con recomendación por defecto: D-02 a D-05, D-07 a D-10.

## Fase C0 · Interfaz de MeFood (aprobada, en ejecución)

Cada tarea: integridad de `index.html` antes (hash en `docs/integridad.md`), cambio pequeño, pruebas, y hash después.

- [x] **T-22** Integridad y recuperación del original. Copia inmutable en `tests/fixtures/index.original.html`. Hash y objeto git anotados. *Hecho: ver `docs/integridad.md`; falta registrar cada paso posterior.*
- [x] **T-23** Herramientas de prueba: `package.json`, `@playwright/test` en `devDependencies`, `playwright.config.js` con Chrome instalado y WebGL por software, `.gitignore`. Sin dependencias de ejecución.
  - Verificación: `npm ls --omit=dev` vacío. `npx playwright test --list` encuentra las pruebas.
- [x] **T-24** `js/catalogo.js` (coincidencia estricta, D-12) y `tests/unit/catalogo.test.js`. Gancho mínimo en `index.html`: `<script src>` clásico y reemplazo de `CATALOG`, `QUICK`, `DEFAULT_PROTO`, `findProduct` y `norm` por la desestructuración del módulo. Nombre canónico y aviso del producto genérico en `addPurchasedFood`.
  - Verificación: `node --test` en verde, incluida la igualdad de valores con el original. Captura idéntica a la línea base. La app abre desde `file://`.
- [x] **T-25** Identidad MeFood (D-01): título, `.title`, `.tag`, SVG de un personaje, `mefood-mouth`, `updateHud` y atributos de accesibilidad. En un solo cambio (R-02).
  - Verificación: sin «Fridgi» ni «Pancho» en texto visible. Boca correcta en los tres estados. Alturas de `#top-bar` y `#bottom-col` iguales a las del original a 360, 390, 430 y 1280 px. Capturas antes y después.
- [x] **T-26** Búsqueda y arrastre de alimentos (D-06): fichas, búsqueda, arrastre con puntero, `#drag-ghost`, destino por raycast, `zonaParaDestino`, barra de destino accesible, `addPurchasedFood(raw, destino)`.
  - Verificación: pruebas E2E con ratón y con toque; selección por teclado; destino incompatible; la cámara no se mueve; FIFO y `localStorage` correctos; sin peticiones de red.
- [x] **T-27** Persistencia y compatibilidad: prueba E2E que crea un inventario con la copia del original y lo abre en la versión nueva sin cambios (C-01, C-02).
- [x] **T-28** Pruebas E2E de los flujos críticos y capturas antes y después (`docs/evidencia/antes`, `docs/evidencia/despues`).
- [x] **T-29** `docs/testing.md`: guía de ejecución local, lista de comprobación manual para Three.js y responsive, y estado real de cada QA.

## Fase C1 · Repositorio y datos

- [~] **T-01** El repositorio ya existe: alguien lo inicializó el 2026-12-13 a las 23:13 (rama `main`, sin commits, sin remoto, con `index.html` y dos documentos en preparación). **No fui yo y no lo he tocado.** Pendiente: confirmar contigo que es tu repositorio, añadir `.gitignore` (`.venv/`, `node_modules/`, `__pycache__/`, `.DS_Store`) y hacer el primer commit con `index.html` **sin cambios** y los documentos actuales.
  - Verificación: `shasum -a 256 index.html` coincide con `0c4140b0…aef93b39`.
  - Requiere: tu aprobación del nombre y de la cuenta para el repositorio público de GitHub. Crearlo lo haces tú o me autorizas con `gh` ya autenticado. No pido credenciales.
- [x] **T-02** Crear `data/reglas.json` con `{"version": 1, "reglas": []}`, sin datos inventados.
- [x] **T-03** Escribir `scripts/validar_reglas.py` y sus pruebas (`pytest`).
  - Pruebas que deben fallar: campo faltante, tipo incorrecto, `shelfLife` 0, cadena vacía, `TODO`, URL no `https`, producto duplicado, condición no permitida, `daysAfterOpen` 0 con `canOpen` verdadero.
  - Pruebas que deben pasar: una regla de prueba **dentro de las pruebas**, nunca en `data/reglas.json`.
  - Verificación: `python3 -m pytest scripts/tests -q` en verde y `python3 scripts/validar_reglas.py` con salida 0.
- [ ] **T-04** Reunir las reglas reales (cobertura objetivo: 12).
  - Entrada tuya: descargar con un navegador el JSON de FoodKeeper en español y en inglés desde <https://catalog.data.gov/dataset/fsis-foodkeeper-data> y dejarlo fuera del repositorio. Hoy `fsis.usda.gov` devuelve 403 a scripts (R-04).
  - Yo extraigo los productos que coinciden con el catálogo, propongo la conversión a días según D-04 y listo qué productos quedan sin cobertura.
  - Tú abres cada URL en el navegador y confirmas cada valor. Solo entonces se escribe en `data/reglas.json` con `consultado`.
  - Verificación: `validar_reglas.py` en verde. Revisión humana registrada en el commit.
  - Si hay menos de 12 productos verificables, se publican menos. No se rellena.

## Fase C2 · Backend

- [x] **T-05** Escribir `backend/lambda_function.py` y sus pruebas, con un cliente DynamoDB simulado a mano.
  - Cubre: paginación con dos páginas, `Decimal`, método distinto de `GET` (405), `TABLE_NAME` ausente, excepción de DynamoDB (500 genérico), ausencia de cabeceras CORS, que no se registre el evento.
  - Verificación: `python3 -m pytest backend/tests -q` en verde.
  - Prueba de lo que no se puede probar localmente: Python 3.14 y la integración real con DynamoDB se prueban en AWS (T-13).
- [x] **T-06** Escribir `scripts/cargar_reglas.py` (simulación por defecto, `--aplicar` para escribir).
  - Verificación: la simulación imprime región, tabla y elementos sin escribir. Prueba unitaria de que sin `--aplicar` no se llama a `put_item`.
  - Requiere D-10 para ejecutarlo en tu equipo.

## Fase C3 · Frontend (primer contacto con `index.html` en T-08)

- [x] **T-07** Crear `config.js` y `js/reglas.js` con sus pruebas (`node --test`).
  - Cubre: respuesta válida, HTTP 500, JSON inválido, tipo de contenido incorrecto, timeout a 3500 ms, respuesta tardía ignorada, regla inválida descartada sin afectar a las demás, producto desconocido ignorado, valor inválido que no sobrescribe, `API_URL` vacío sin petición, y que la petición no lleve datos.
  - Verificación: `node --test js/` en verde.
- [x] **T-08** Primer gancho en `index.html`: importar `config.js` y `js/reglas.js` y lanzar la carga después de `boot`, sin bloquearlo. Sin cambio visual.
  - Verificación: captura a 1280×800 idéntica a `docs/evidencia/base-escritorio-1280x800.png`. Con `API_URL` vacío, DevTools no muestra ninguna petición nueva. QA-01, 11 y 12 siguen en PASS.
- [x] **T-09** Indicador «Reglas: AWS» / «Modo local» (D-02).
  - Verificación: capturas en ambos modos a 360, 390, 430 y 1280 px. Sin desbordes (R-14).
- [x] **T-10** Fila de fuente y URL en el inspector, con «Sin fuente verificada» y la aclaración de frescura y calidad.
  - Verificación: producto con regla, producto sin regla y «Papaya» (que no debe mostrar fuente). Comparación de capturas del encuadre 3D antes y después. Si el encuadre cambia, **paro y lo revisamos** (R-13).
- [x] **T-11** *(hecha en T-25)* Identidad MeFood (D-01): título, barra superior, eslogan, SVG y las dos líneas que modifican `pancho-mouth` y `fridgi-mouth` (R-02). Mantener `STORAGE_KEY` y `v: 2` (R-01).
  - Va en commit aparte, después de que apruebes una captura de la propuesta.
  - Verificación: sin la cadena «Fridgi» ni «Pancho» en texto visible. `updateHud` sin errores en los tres estados (al día, por consumir, vencido). QA-12 con inventario antiguo.

## Fase C4 · Pruebas de navegador y documentación

- [~] **T-12** Automatizar la matriz QA (D-11) o preparar la lista manual. Guardar evidencia en `docs/evidencia/`.
- [~] **T-13** Escribir `README.md`, `JUDGES.md`, `docs/architecture.md`, `docs/testing.md`, `docs/privacy.md`, y completar `docs/aws-deployment.md` con lo que se haya probado de verdad.
  - El README incluye el diagrama Mermaid, el problema, la solución, los servicios, las decisiones de privacidad, las fuentes y las limitaciones.

## Fase D · Despliegue (lo ejecutas tú en la consola)

Orden detallado en `docs/aws-deployment.md`.

- [ ] **T-14** Crear DynamoDB, cargar reglas y crear Lambda con IAM mínimo y variable de entorno.
- [ ] **T-15** Crear la Function URL con CORS temporal para `http://localhost:8000`, y probar con `curl` y con el navegador local.
- [ ] **T-16** Fijar retención de 7 días en CloudWatch **después de la primera invocación** (R-10).
- [ ] **T-17** Conectar GitHub con Amplify y obtener el dominio real.
- [ ] **T-18** Reemplazar el origen de CORS por el dominio exacto de Amplify.
- [ ] **T-19** **Esperar a que me des la Function URL real y el dominio de Amplify.** Entonces escribo `API_URL` en `config.js`, hago commit y Amplify redespliega.
- [ ] **T-20** Prueba de integración completa en el dominio real.

## Fase E · QA final

- [ ] **T-21** Ejecutar la matriz completa sobre el despliegue real. Documentar PASS, FAIL o BLOCKED con evidencia, defectos conocidos y limitaciones.

---

## Matriz QA

Estados: **PASS**, **FAIL**, **BLOCKED**, **PENDIENTE** (todavía no ejecutada). Solo se escribe PASS con evidencia.

| ID | Prueba | Cómo se verifica | Estado | Evidencia / motivo |
| --- | --- | --- | --- | --- |
| QA-01 | Carga de la cocina 3D | Abrir en Chrome. La escena se dibuja y no hay errores JS. | **PASS** (línea base) | `docs/evidencia/base-escritorio-1280x800.png`, `base-movil-430x932.png`. Render por software en Chrome headless. 0 errores JS en consola, solo 4 avisos de rendimiento de GL. Se repite tras cada cambio. |
| QA-02 | Catálogo de alimentos | Los 9 accesos rápidos se muestran con su icono, se pueden seleccionar y se guardan en el destino. La búsqueda por nombre filtra. | PENDIENTE | Cambia respecto al original: antes un toque guardaba al instante. |
| QA-03 | Drag and drop de alimentos | Buscar, arrastrar a nevera o alacena, inventario del destino, FIFO y persistencia. Ratón, toque y alternativa por teclado. La cámara no se mueve. | PENDIENTE | D-06 confirmada. Se implementa en T-26. |
| QA-04 | Apertura y cierre de nevera | Clic en la puerta, la alacena y el cajón alterna el estado y el toast. | PENDIENTE | |
| QA-05 | Clasificación FIFO | Dos unidades del mismo producto: la más urgente al frente. `+1 Día` y `Rotar FIFO` reordenan. | PENDIENTE | |
| QA-06 | Inspector de alimentos | Seleccionar muestra nombre, zona, tiempo y acciones. Abrir, al frente y consumir funcionan. | PENDIENTE | |
| QA-07 | Fuente y URL visibles | **PASS (reglas simuladas)** | Con reglas de prueba interceptadas: fuente, URL (`https`, `rel=noopener`) y «Sin fuente verificada» para el resto, incluida «Papaya». **No hay reglas reales verificadas todavía.** |
| QA-08 | Reglas cargadas desde AWS | Con la API real, indicador «Reglas: AWS» y valores de AWS aplicados. | **PASS (verificada por el propietario)** | según el propietario (2026-12-14). **Yo no lo he verificado**: no tengo acceso a la cuenta y no llamé a la URL. Probado antes contra una API simulada |
| QA-09 | Modo local cuando AWS falla | **PASS** | `reglas.spec.js`: HTTP 500 y 403, JSON roto, tipo incorrecto, formato inesperado, lista vacía, reglas inválidas, productos inexistentes y red caída → «Modo local», inventario idéntico, sin clave de reglas. |
| QA-10 | Timeout de 3,5 s | **PASS** | Con respuesta a los 6 s: «Modo local» a los 4,6 s y la respuesta tardía se ignora. Unitaria con tiempos cortos. No medido con red real. |
| QA-11 | Persistencia en `localStorage` | Añadir, recargar y comprobar que el inventario sigue. | PENDIENTE | |
| QA-12 | Compatibilidad con inventarios anteriores | Un inventario creado por la copia del HTML original se abre en el nuevo. Misma clave, mismos ítems, ningún campo nuevo. | PENDIENTE | Copia original en `tests/fixtures/index.original.html`. Se prueba en T-27. |
| QA-13 | Responsive | 360, 390, 430, 768 y 1280 px, vertical y horizontal. | PENDIENTE | La captura de 430 px muestra el HUD recortado. Hipótesis H-04: artefacto de Chrome headless. Se confirma con emulación de dispositivo. |
| QA-14 | Sin datos personales a AWS | Con un inventario cargado, registrar todas las peticiones: una sola, `GET`, sin cuerpo, sin parámetros, sin cabeceras propias. | BLOCKED | Depende de T-07 y T-08. Hoy: 0 peticiones propias (`grep`). |
| QA-15 | Red limitada | Estrangulación de red a 3G lento y a desconectado: la app sigue usable y el modo local se activa. | PENDIENTE | |
| QA-16 | Funcionamiento sin cuenta | Navegador limpio, sin registro, sin cookies de sesión y sin pantalla de acceso. | PENDIENTE | Hoy no existe ninguna cuenta ni cookie en el código. Falta ejecutarlo. |
| QA-17 | Identidad MeFood | Título y barra dicen MeFood, sin Fridgi ni Pancho. Un único personaje. Expresiones en los tres estados. Alturas de `#top-bar` y `#bottom-col` sin cambio. | PENDIENTE | Se implementa en T-25. |
| QA-18 | Coincidencia estricta de productos | «Papaya» no hereda de «Papa». Ningún texto hereda propiedades de otro producto. Valores del catálogo iguales a los del original. | PENDIENTE | Se implementa en T-24. |
| QA-19 | Reglas sobre inventario existente (D-03) | **PASS** | Unitarias y `reglas.spec.js`: solo cambian los 4 campos derivados; fechas, apertura, zona, cantidad e ids intactos; valores personalizados conservados; «Papaya» no recibe la regla de «Papa»; idempotente; sin fuente en los registros. |
| QA-20 | Disposición del indicador (D-02) | **PENDIENTE** | Reescribí esta prueba para medir también «Reglas: AWS» (antes un `break` impedía medir el texto largo). **La versión nueva no se ha ejecutado.** |

## Criterios de salida

- QA-01 a QA-16 en PASS, o en BLOCKED / FAIL con motivo y plan escritos.
- `shasum` de `index.html` documentado antes y después, con el diff completo disponible.
- Ninguna regla publicada sin `consultado` ni sin revisión humana.
- Retención de CloudWatch en 7 días, comprobada en la consola.
- Ninguna petición con datos personales en DevTools.

---

## Estado a 2026-12-14

Hechas y verificadas: T-00, T-02, T-03, T-05, T-06, T-22 a T-29.
En curso: T-01 (git sin tocar por instrucción), T-07 (módulo y pruebas hechos; falta conectarlo a `index.html`).
Pendientes: T-04 (datos FoodKeeper), T-08 a T-11 (excepto identidad, ya hecha en T-25), T-12, T-13 (documentación final), y todo el despliegue (T-14 a T-21, no se ejecuta sin tu autorización).

Notas: T-05 y T-06 se probaron con un DynamoDB simulado, no en AWS. T-24 y T-25 se verificaron con las suites de `tests/`. La suite E2E completa pasó 42 de 42 el 2026-12-14.

---

## Fase C5 · Decisiones D-02 y D-03 (2026-12-14)

- [x] **T-30** Indicador «Reglas: AWS / Modo local» bajo el eslogan (D-02) y carga de reglas al arrancar sin bloquear la cocina. *Verificado:* nueve tipos de fallo, timeout con respuesta tardía y petición sin datos. *Sin verificar tras reescribirlas:* las pruebas de disposición a 360–1280 px (QA-20).
- [x] **T-31** Reglas verificadas sobre el inventario existente (D-03): `js/inventario.js`, instantánea del catálogo, fuente y URL derivadas en el inspector, clave aparte `mefood-reglas-aplicadas-v1`. *Verificado:* 13 pruebas unitarias de regresión y pruebas de navegador con un inventario creado por el HTML original.
- [x] **T-32** *(reglas generadas, probadas y confirmadas; ver T-38)* Revisión manual de FoodKeeper: cuando descargues `foodkeeper.json` con el navegador (fuera del repositorio), revisamos coincidencias y construimos `data/reglas.json`. La descarga no se automatiza.
- [x] **T-33** *(medido tras el rediseño del propietario)* Escala de la cocina 3D frente al original: ×1,000 en 360–430 px y en horizontal, **×0,903 en 1280×800**. Decisión tuya: si ese 10 % menos en escritorio es aceptable (restricción 10: no cambiar el diseño 3D sin revisión).
- [ ] **T-34** Ejecutar la prueba de disposición reescrita (QA-20) y revisar las capturas `docs/evidencia/despues/indicador-*.png`.

### Estado a 2026-12-14 (noche)

Hechas: T-00, T-02, T-03, T-05 a T-11, T-22 a T-31.
Esperan datos tuyos: T-04 y T-32 (FoodKeeper).
Esperan decisión tuya: T-01 (git) y T-14 a T-21 (despliegue AWS; no se ejecuta sin autorización).
Esperan verificación: T-33 y T-34.

Notas de cierre de documentación (2026-12-14):
- T-12 (matriz QA): en curso. Hay pruebas automáticas y matriz con PASS, BLOCKED y PENDIENTE. Faltan QA-04, QA-15 y QA-20, y todo lo que depende de AWS.
- T-13 (documentación): escrita y al día con el código. `docs/aws-deployment.md` sigue siendo un borrador **sin ejecutar** y `amplify.yml` no está probado.

## Fase C6 · Reglas por condición, contexto regional y datos publicados (2026-12-14)

- [x] **T-35** Modelo de reglas por producto y condición con procedencia (`jurisdiccion`, `sourceRecordId`, `sourceField`, `sourceRange`, `sourceMetric`, `sourceVersion`, `sourceDataDate`, `conversionMethod`, `sourceMatch`). Validador que recalcula la conversión. *Verificado:* Python 75 de 75.
- [x] **T-36** Cebolla y Papa a despensa por defecto con destino alterno (cajón frío); reglas por condición sobre ítems existentes y nuevos. *Verificado:* Node 66 de 66 y `condicion.spec.js` 9 de 9.
- [x] **T-37** Huevos: aprobación de 21 días **retirada**; contexto regional `CO`; USDA nunca se aplica a productos contextualizados. Decisión en `docs/huevos-contexto-regional.md`. *Verificado:* unitarias, Python y navegador.
- [x] **T-39** `data/reglas.json` generado solo con lo aprobado (14 reglas, 12 productos) y script reproducible que verifica asociaciones. `docs/revision-foodkeeper.md` regenerado.
- [x] **T-38** *(confirmadas por el propietario el 2026-12-14)* **Pan tajado** se mantiene en 14 días (criterio del propietario: pan de molde comercial frente a pan integral; el archivo no lo atribuye a eso). **Espinaca** se mantiene en 3 días (fila 291). Cebolla seca y Zanahoria regular: elección ya registrada. Ver `docs/revision-foodkeeper.md`.
- [x] **T-40** *(decidido: opción A)* Esquema de DynamoDB: la tabla se creó con `producto` + `condicion`, según el propietario.
- [ ] **T-41** Decidir qué hacer con el valor local de 21 días de Huevos (`docs/huevos-contexto-regional.md`): mantenerlo como referencia local (implementado) o quitar la duración numérica, lo que exige una migración del formato de los registros.
- [ ] **T-42** Regla local colombiana para Huevos (con su fuente), que probablemente exija ampliar el contrato: los campos `source*` están pensados para tablas como FoodKeeper, no para documentos PDF.

### Estado a 2026-12-14 (cierre de esta fase)

Hechas y verificadas: T-00, T-02, T-03, T-05 a T-11, T-22 a T-31, T-34 (QA-20 ejecutada), T-35 a T-37 y T-39.
Esperan confirmación tuya: T-38, T-40 y T-41. Espera una fuente: T-42.
Siguen pendientes: T-33 (escala 3D en escritorio sin medir), T-01 (git, sin tocar), y todo el despliegue en AWS (T-14 a T-21, no se ejecuta sin tu autorización).

### Aislamiento de las pruebas frente a AWS real (2026-12-14, noche)

- [x] **T-43** `config.js` ya apunta a la Function URL real (us-east-2). Las pruebas E2E usan `tests/servidor-estatico.js`, que sirve un `config.js` con `API_URL` vacía, y Chrome no resuelve `*.on.aws`. Región corregida a us-east-2 en README, JUDGES, docs y especificaciones. *Verificado:* Node 66/66, Python 81/81, navegador 87/87 en una sola ejecución, incluida QA-20.
- [x] **T-44** El cargador verifica que la tabla tenga la clave `producto` + `condicion` antes de escribir; si no, se niega (evita que cebolla y papa se sobrescriban).
- [x] **T-45** *(según el propietario, 2026-12-14; yo no lo verifiqué)* La tabla de us-east-2 tiene clave `producto` + `condicion` y las 14 reglas, y la Function URL está verificada (QA-08). No hace falta cargar nada.
- [ ] **T-46** **Decidir qué hacer con la refrigeración del pan tajado abierto.** La regla (fila 195 de FoodKeeper) manda el pan abierto a la nevera; las filas 460 y 461 aconsejan no refrigerar el pan porque se seca y se pone rancio. Opciones: dejarlo como está (la regla es de la fila aprobada); poner `refrigerateOnOpen` en falso para el pan, con su propia fuente y número tras abrir; o no aplicar la parte «tras abrir». Es calidad, no seguridad. No se cambió ningún dato.
- [~] **T-47** *(según el propietario)* Commit hecho y sitio publicado en Amplify: <https://mefood.amplify.app/>. Yo comprobé que el enlace devuelve la página. **Sin verificar por mí:** que la escena 3D cargue en ese dominio, que la Function URL tenga CORS con el origen exacto `https://mefood.amplify.app` (si el indicador muestra «Modo local» en el sitio público, es lo primero que hay que revisar), y que el commit incluya mis últimas ediciones de documentación (10 archivos estaban sin commit). `foodkeeper.json` no está en el historial.

### Estado a 2026-12-14 (después de las confirmaciones)

Esperan decisión tuya: T-41 (21 días de Huevos), T-46 (pan abierto en la nevera). Espera una fuente: T-42. Pendientes: T-33 (escala 3D en escritorio), T-47 (GitHub y Amplify), T-01 (git).

### Cierre de pruebas (2026-12-14, noche)

- [x] **T-48** Pruebas de navegador actualizadas al rediseño (indicador en el pie, controles en «Demo», cara con emoji). `npm test` ahora es rápido; `npm run test:completo` ejecuta todo.
- [ ] **T-49** Repetir las 12 pruebas de `reglas.spec.js` que no se ejecutaron tras el rediseño (`npx playwright test tests/e2e/reglas.spec.js`).
