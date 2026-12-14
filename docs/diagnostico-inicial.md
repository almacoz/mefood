# MeFood · Diagnóstico inicial (Fase A)

- Fecha: 2026-12-13
- Alcance: inspección de solo lectura. No se modificó `index.html` ni se creó ningún recurso AWS.
- Archivo inspeccionado: `index.html`, 1514 líneas, 72 803 bytes.
- SHA-256: `0c4140b0789af819739098a919d573ea353507b4aa9bf99e5b62f7aaaef93b39`

Convención de estados usada en todo el repositorio:

| Estado | Significado |
| --- | --- |
| Implementado y probado | Lo ejecuté y tengo evidencia. |
| Implementado, no probado | Existe en el código, pero no lo ejecuté. |
| Pendiente | No existe todavía. |
| Hipótesis | Lo creo probable, pero no lo pude verificar. |

---

## 1. Diagnóstico del proyecto existente

### 1.1 Qué es

Una sola página, `index.html`, sin build, sin `package.json` y sin archivos auxiliares.

Repositorio git: al empezar la inspección **no existía**. A las 23:13 del 2026-12-13, durante la sesión, apareció un `.git/` en la rama `main`, sin commits, sin remoto y con `index.html` y dos de estos documentos en el área de preparación. No lo creé yo (no ejecuté `git init` ni `git add`). No lo he modificado.

- Estilos: líneas 9–155.
- Import map: líneas 157–164. Three.js `0.160.0` se carga desde `cdn.jsdelivr.net` (el core y `three/addons/`).
- Marcado del HUD: líneas 169–250 (`#app` en la 169, `#hud` en la 174).
- Lógica: un `<script type="module">` inline, líneas 252–1512.
- Sin llamadas de red propias: no hay `fetch`, `XMLHttpRequest`, `WebSocket` ni `sendBeacon`. Las únicas peticiones salientes son las del CDN de Three.js.
- Sin `innerHTML`, `eval` ni `document.write`. El DOM se construye con `textContent` mediante el helper `h()`.

### 1.2 Mapa del código

| Qué | Dónde (línea) |
| --- | --- |
| Constantes de configuración y `STORAGE_KEY` | 259 |
| Catálogo local (`CATALOG`, 23 productos) | 304–328 |
| Accesos rápidos (`QUICK`) y producto por defecto | 329–330 |
| `findProduct` (búsqueda con plurales) | 332 |
| `makeItem` (copia los valores del catálogo al ítem) | 342 |
| Inventario inicial de demostración | 351 |
| `daysLeft`, `statusOf`, `fifoCompare` | 367, 372, 376 |
| `loadSaved` y `persist` | 395, 416 |
| Renderer, cámara y controles | 421–553 |
| Escena 3D: alacena, nevera, cajón | 624–728 |
| `autoPrioritize` (FIFO por zona) | 733 |
| `updateHud` (MeFood hoy) | 1036 |
| `updateInspector` | 1069 |
| `showToast` | 1119 |
| `addPurchasedFood` | 1148 |
| `boot` | 1493 |

### 1.3 Lógica FIFO

- `daysLeft = shelfLife − daysStored`. Si el ítem está abierto, se toma el mínimo con `daysAfterOpen − (daysStored − openedAt)`.
- `statusOf`: `expired` si quedan menos de 0 días, `urgent` si quedan 2 o menos, `ok` en otro caso.
- `fifoCompare` ordena por menos días restantes y, en empate, por más días guardado.
- `autoPrioritize` trabaja por zona y producto. La unidad más urgente va al frente y el resto al fondo. Se muestran como máximo `FRONT_CAP = 3` productos distintos al frente, salvo los vencidos, urgentes o abiertos.

### 1.4 Persistencia local

- Clave `fridgi-pancho-v2`, payload `{ v: 2, stamp, items }`.
- Cada ítem **copia** `shelfLife`, `canOpen`, `refrigerateOnOpen` y `daysAfterOpen` del catálogo en el momento de crearlo. El catálogo no se consulta de nuevo después.
- `loadSaved` devuelve `null` si `v !== 2`, y `boot` llama a `persist()` después. **Cambiar `v` o la clave borraría los inventarios existentes.**
- Los días pasan solos entre visitas: `stamp` guarda el día y `boot` avanza la diferencia, con tope de 365.

### 1.5 Cómo se comunica MeFood hoy

- La barra superior tiene un SVG con **dos personajes**: la alacena naranja ("Pancho") y la nevera azul ("Fridgi"), cada uno con cara. Un punto de color y una etiqueta (`pill`) indican el estado.
- `updateHud` escribe en `#mascot-message` en primera persona ("Lo puse al frente para sacarlo primero"). Cambia la boca de ambos personajes cuando hay vencidos (líneas 1065–1066).
- La voz en primera persona ya encaja con la identidad de MeFood. La marca, el SVG y el título no.

### 1.6 Contraste entre el brief y el código

| El brief dice | El código tiene | Consecuencia |
| --- | --- | --- |
| La marca es MeFood. Nevera y alacena no son personajes. | Marca «Fridgi & Pancho» en `<title>` (línea 7), barra (197) y clave de storage (259). El SVG dibuja nevera y alacena como personajes. | Hace falta rediseñar la barra superior. Decisión D-01. |
| Conservar el drag and drop. | **No existe drag and drop de alimentos.** Solo se arrastra la cámara (OrbitControls, giro limitado a ±45°). Los alimentos se seleccionan con clic o toque. | QA-03 queda BLOQUEADO. Decisión D-06. |
| Conservar las notificaciones. | Existen un toast (`#toast`) y el mensaje de la mascota. No hay Notification API ni service worker. | Se conservan tal cual. No hay notificaciones push. |
| Botón «¿Qué como hoy?» opcional. | No existe. | No se crea en la fase 1. |
| 12 productos con fuente verificable. | 0 productos con fuente. Las duraciones locales no citan nada. | Datos pendientes. |
| El inventario nunca viaja a AWS. | Cierto hoy: no hay red propia. | Línea base de privacidad limpia. Hay que mantenerla. |
| Inspector de productos. | Existe, sin fuente ni URL. | Se añade una fila de referencia. |

### 1.7 Comportamiento detectado que afecta al diseño

`findProduct` asigna duraciones de otro alimento cuando el nombre se parece. Resultado ejecutado con la lógica copiada del HTML:

| Escrito por el usuario | Resultado | Duración asignada |
| --- | --- | --- |
| Papaya | Papa | 20 d |
| Leche de almendras | Leche | 6 d |
| Pan de ajo | Pan tajado | 5 d |
| Queso crema | Queso | 14 d |
| Mango, Panela, Pepinillos | Sin coincidencia | 5 d (producto por defecto, nevera) |

La causa de «Papaya → Papa» es que el código también prueba `token.slice(0, -2)` en palabras largas. Consecuencia: **nunca se debe mostrar una fuente verificada en una coincidencia aproximada**. La fuente solo se asocia cuando el nombre coincide exactamente con un producto con regla.

---

## 2. Estado de las funciones

### Implementado y probado

- La app original carga y dibuja la cocina 3D en Chrome headless a 1280×800 y a 430×932 (tamaños de captura confirmados con `file`). La consola no muestra errores JS (0 coincidencias de `Uncaught`, `TypeError`, `ReferenceError`, `Failed to load` o `net::ERR`). Solo hay 4 avisos de rendimiento de GL por el render por software. Evidencia: `docs/evidencia/base-escritorio-1280x800.png` y `docs/evidencia/base-movil-430x932.png`.
- `findProduct`, con la lógica extraída del HTML y ejecutada en Node (tabla 1.7).
- Ausencia de llamadas de red propias (`grep` de `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`).

### Implementado, no probado

Existe en el código, pero no lo ejecuté:

- Agregar comida, por chips o por texto.
- Abrir y cerrar alacena, nevera y cajón.
- Inspector: abrir producto, pasar al frente, consumir o desechar.
- `+1 Día`, Rotar FIFO y Reiniciar.
- Persistencia y avance de días entre visitas.
- Reencuadre responsive y modo horizontal.

### Pendiente

Todo lo siguiente: `data/reglas.json`, backend, scripts, `config.js`, carga de reglas, indicador «Reglas: AWS» / «Modo local», fuente y URL en el inspector, identidad MeFood en la interfaz, primer commit y remoto de git, `amplify.yml`, recursos AWS, pruebas automáticas, documentación final y matriz QA.

### Hipótesis

| ID | Hipótesis | Cómo se verifica |
| --- | --- | --- |
| H-01 | FoodKeeper (USDA/FSIS) cubre al menos 12 de los 23 productos del catálogo. | Leer el dataset. Hoy `fsis.usda.gov` devuelve 403 a lecturas por script. Hay que descargarlo con un navegador. |
| H-02 | Los datos de FoodKeeper son de uso libre (obra del gobierno federal de EE.UU.). | La ficha de data.gov indica acceso público, pero no vi una licencia explícita. Confirmar y citar. |
| H-03 | FoodKeeper expresa duraciones como rangos y en distintas unidades, y hay que convertirlas a días enteros. | Leer el dataset y su documentación. |
| H-04 | El recorte del HUD en móvil vertical (430 px) es un artefacto de Chrome headless, que tiene un ancho mínimo de ventana. | Probar con emulación de dispositivo (QA-13). |
| H-05 | Amplify Hosting está disponible en el Free Plan. | Comprobarlo en la consola de la cuenta. La página de AWS dice que el plan se limita a servicios seleccionados. |
| H-06 | Amplify publica un sitio estático sin build con un `amplify.yml` mínimo que lista los archivos a publicar. | Primer despliegue. |
| H-07 | El dominio de Amplify tiene la forma `https://<rama>.<appId>.amplifyapp.com`. | Verlo en la consola. |
| H-08 | La cuenta nueva permite fijar concurrencia reservada en la Lambda. | Probarlo en la consola. Una cuota baja de concurrencia en cuentas nuevas podría impedirlo. |
| H-09 | Una Function URL no tiene cargo adicional por sí misma. | Página de precios de Lambda. |
| H-10 | Las URLs de las fuentes funcionan en un navegador aunque respondan 403 a scripts. | Revisión manual de cada URL, registrada en el repositorio. |

### Hechos verificados en documentación oficial (2026-12-13)

- El runtime `python3.14` existe (Amazon Linux 2023, deprecación prevista 30-jun-2029): <https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html>
- Una Function URL con auth `NONE` necesita dos permisos en la política de recursos: `lambda:InvokeFunctionUrl` y `lambda:InvokeFunction`. La consola los crea sola. Con CLI, CloudFormation o API hay que añadirlos: <https://docs.aws.amazon.com/lambda/latest/dg/urls-auth.html>
- Si la Function URL tiene CORS configurado y la función **también** envía cabeceras CORS, en peticiones GET llegan duplicadas y el navegador rechaza la respuesta. AWS recomienda configurar CORS solo en la Function URL: <https://docs.aws.amazon.com/lambda/latest/dg/urls-configuration.html>
- La concurrencia reservada limita el ritmo de peticiones a 10 por cada unidad reservada. Al superarla la URL responde 429. Con valor 0 se desactiva la URL. Borrar una Function URL con auth `NONE` no borra su política de recursos.
- Free Plan: hasta 200 USD en créditos y duración máxima de 6 meses. La cuenta caduca a los 6 meses o al agotar créditos. Después hay 90 días para pasar a Paid, y pasado ese plazo la cuenta se cierra y se borra su contenido. El plan se limita a servicios seleccionados y no está pensado para datos sensibles: <https://aws.amazon.com/free/> y <https://aws.amazon.com/free/terms/>

---

## 3. Inventario de archivos y dependencias

### Archivos actuales

| Archivo | Descripción |
| --- | --- |
| `index.html` | Toda la aplicación. No se modifica sin aprobación. |

### Archivos creados en esta primera ejecución (solo documentación)

| Archivo | Contenido |
| --- | --- |
| `docs/diagnostico-inicial.md` | Este documento. |
| `docs/evidencia/` | Capturas de la línea base. |
| `docs/aws-deployment.md` | Borrador de la guía de despliegue. No ejecutada. |
| `.kiro/specs/mefood-aws/requirements.md` | Requisitos. |
| `.kiro/specs/mefood-aws/design.md` | Arquitectura, contratos, decisiones pendientes. |
| `.kiro/specs/mefood-aws/tasks.md` | Plan de implementación y matriz QA. |

### Dependencias de ejecución

| Dependencia | Versión | Origen | Nota |
| --- | --- | --- | --- |
| Three.js (core y addons) | 0.160.0 | `cdn.jsdelivr.net` | Sin SRI. Si el CDN falla, la app no arranca. |

No hay dependencias de build.

### Herramientas locales detectadas

| Herramienta | Estado |
| --- | --- |
| Node | v24.18.0 |
| npm | 11.16.0 |
| Python | 3.12.8 |
| pytest | 9.1.1 |
| git | 2.54.0 |
| gh (GitHub CLI) | 2.96.0 |
| Google Chrome | instalado (se usó headless) |
| AWS CLI | no instalado |
| boto3 | no instalado |
| Playwright | no instalado |

El runtime objetivo de la Lambda es Python 3.14. Localmente hay 3.12, así que las pruebas del backend no deben depender de características exclusivas de 3.13 o 3.14.

---

## 4. Riesgos técnicos

| ID | Riesgo | Impacto | Mitigación |
| --- | --- | --- | --- |
| R-01 | Renombrar `STORAGE_KEY` o `v` borra los inventarios guardados. | Pérdida de datos del usuario. | Mantener `fridgi-pancho-v2` y `v: 2`. QA-12 con un inventario antiguo real. |
| R-02 | Quitar el SVG de Fridgi sin tocar el JS: `$('fridgi-mouth')` devuelve `null` y `updateHud` lanza `TypeError` (línea 1066). | La barra de MeFood deja de actualizarse. | Cambiar SVG y JS en el mismo commit. Probar con inventario vencido. |
| R-03 | Coincidencias aproximadas asignan duraciones de otro alimento (1.7). | Una fuente verificada aplicada a un producto distinto. | Fuente y URL solo con coincidencia exacta. El resto muestra «Sin fuente verificada». |
| R-04 | FoodKeeper devuelve 403 a scripts. No puedo leer el dataset desde aquí. | No puedo garantizar 12 productos. | El propietario descarga el JSON con su navegador. Si hay menos de 12, se publican menos y se documenta. |
| R-05 | Conversión de rangos y unidades de FoodKeeper a un único `shelfLife` en días. | Un número sin criterio explícito sería una invención. | Política de conversión aprobada (D-04) y escrita en `nota`. |
| R-06 | La zona de la app y la condición de la fuente pueden discrepar (por ejemplo, un alimento que la app guarda en el cajón frío y la fuente indica a temperatura ambiente). | Confusión del usuario. | No se mueve ningún alimento de zona (protege el 3D). La fuente se muestra como texto. |
| R-07 | CORS: un origen exacto de Amplify solo se conoce tras crear Amplify. Desde `file://` el origen es `null` y falla. | Pruebas bloqueadas. | Lambda primero con `http://localhost:8000` temporal. Probar con servidor local. Reemplazar por el dominio real. |
| R-08 | CORS duplicado si la Lambda también envía cabeceras CORS. | El navegador bloquea la respuesta. | La Lambda no envía ninguna cabecera CORS. |
| R-09 | La Function URL pública puede recibir abuso. | Invocaciones y lecturas de DynamoDB no previstas. | Caché en memoria de la Lambda, concurrencia reservada si la cuenta lo permite (H-08), alerta de presupuesto (requiere autorización). |
| R-10 | El grupo de logs de Lambda nace con retención «nunca expira» y solo existe tras la primera invocación. | Logs acumulados sin límite. | Fijar 7 días después de la primera invocación. Añadirlo a la lista de comprobación final. |
| R-11 | DynamoDB devuelve números como `Decimal`, que `json.dumps` no serializa. | Error 500 en cada petición. | Convertir en la Lambda. Prueba unitaria específica. |
| R-12 | El evento de Function URL incluye la IP del cliente. | Dato personal en logs. | No registrar nunca el evento completo. |
| R-13 | Añadir una fila al inspector cambia su altura. El reencuadre automático de cámara reacciona a cambios de más de 12 px o 3 %. | Cambio visual del 3D sin revisión (restricción 10). | Comparar capturas antes y después. Si cambia el encuadre, parar y revisar contigo. |
| R-14 | La etiqueta nueva en la barra superior puede desbordar en pantallas estrechas. | HUD recortado. | Probar a 360, 390 y 430 px. |
| R-15 | Tres.js se carga desde un CDN de terceros sin SRI. | Disponibilidad y privacidad (el CDN ve la IP del usuario). | Aceptado en la fase 1. Documentado en `docs/privacy.md`. Alternativa pendiente de decisión (D-07). |
| R-16 | La respuesta de la API se muestra en el DOM. Una tabla comprometida podría inyectar un enlace malicioso. | XSS o enlaces `javascript:`. | Solo `textContent`. Solo URLs `https:` válidas, con `rel="noopener noreferrer"`. |
| R-17 | Free Plan caduca a los 6 meses o al agotar créditos. | La demo desaparece. | Documentarlo en README y JUDGES. No cambiar de plan sin tu decisión. |
| R-18 | El repositorio local existe pero no tiene commits ni remoto. | Amplify no puede desplegar. | Primer commit y repositorio público en GitHub, con tu aprobación del nombre y la cuenta. |
| R-19 | Las interacciones (clic, arrastre, responsive) requieren automatizar un navegador. Playwright no está instalado. | Evidencia QA manual. | Decisión D-11: instalar Playwright como dependencia de desarrollo, o checklist manual con capturas. |

---

## 5. Estimación cualitativa de riesgo de costo

Supuesto: tráfico de hackathon, algunas decenas a cientos de visitas. Sin Bedrock, sin API Gateway, sin NAT, sin EC2 ni RDS.

| Servicio | Riesgo | Por qué |
| --- | --- | --- |
| Amplify Hosting | Bajo | Sirve un HTML de ~75 KB. Three.js sale de jsDelivr, no de Amplify. Cada despliegue consume minutos de build, que aquí son mínimos. |
| Lambda | Bajo | 128 MB, menos de 5 s y respuestas pequeñas. El riesgo real es abuso de la URL pública, no el uso normal. |
| Function URL | Bajo | Sin cargo adicional propio (H-09, por confirmar). |
| DynamoDB | Bajo | Menos de ~20 elementos. En modo bajo demanda se paga por lectura, y la caché de la Lambda reduce los Scan. |
| CloudWatch Logs | Bajo a medio | Se paga ingesta y almacenamiento. Con 7 días y sin registrar eventos completos es mínimo. Sin la retención se acumula. |
| Cuenta (Free Plan) | Medio, de otro tipo | En el Free Plan no hay factura. El riesgo es que la cuenta caduque y se cierre (R-17). En un Paid Plan sí habría cargos. |

No se hacen estimaciones en dólares porque no verifiqué las páginas de precios vigentes. Antes del despliegue conviene revisar los precios de us-east-2 y crear una alerta de presupuesto con tu autorización.
