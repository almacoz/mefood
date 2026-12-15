# Diseño · MeFood en AWS

Estado: decisiones D-01, D-06, D-11 y D-12 **aprobadas el 2026-12-13** (secciones 9 a 12). El diseño de AWS (secciones 1 a 6) sigue **propuesto y sin implementar**.
Requisitos: `requirements.md`. Evidencia del estado actual: `docs/diagnostico-inicial.md`.

## 1. Arquitectura propuesta

```mermaid
flowchart LR
    U[Navegador del usuario]
    subgraph Local["Dispositivo del usuario"]
        LS[(localStorage<br/>inventario privado)]
        APP[MeFood<br/>index.html + Three.js]
    end
    subgraph AWS["AWS · us-east-2"]
        AMP[Amplify Hosting<br/>sitio estático]
        FURL[Lambda Function URL<br/>GET, auth NONE, CORS exacto]
        LAM[Lambda Python 3.14<br/>128 MB · 5 s]
        DDB[(DynamoDB<br/>mefood-reglas)]
        CWL[CloudWatch Logs<br/>retención 7 días]
    end
    GH[GitHub<br/>repositorio público]
    CDN[jsDelivr<br/>Three.js 0.160.0]

    GH -- push a main --> AMP
    U -- carga la app --> AMP
    AMP -- HTML, JS, config --> APP
    APP -- importmap --> CDN
    APP <-- lee y escribe --> LS
    APP -- "GET reglas (sin datos)" --> FURL
    FURL --> LAM
    LAM -- Scan paginado --> DDB
    LAM -. errores técnicos .-> CWL
```

Flujo de datos:

- **Hacia AWS:** una sola petición `GET` sin cuerpo, sin parámetros y sin cookies.
- **Desde AWS:** reglas generales de conservación con fuente y URL.
- **Nunca viaja:** el inventario, sus fechas, el estado FIFO ni el contenido de `localStorage`.

### Servicios

| Servicio | Uso | Configuración |
| --- | --- | --- |
| Amplify Hosting | Sitio estático desde `main` | Sin framework. Build vacío. Publica una lista explícita de archivos (H-06). |
| Lambda | Lectura de reglas | `python3.14`, 128 MB, 5 s, variable `TABLE_NAME=mefood-reglas` |
| Function URL | Endpoint HTTPS | Auth `NONE`, método `GET`, CORS con el origen exacto de Amplify |
| DynamoDB | Reglas | Tabla `mefood-reglas`, clave `producto` (String) |
| CloudWatch Logs | Errores y ejecuciones | Retención 7 días |

No se usan API Gateway, EC2, RDS ni NAT Gateway. No se conecta Bedrock.

## 2. Contrato de datos

### 2.1 Regla (`data/reglas.json`)

```json
{
  "producto": "Nombre del alimento",
  "shelfLife": 0,
  "canOpen": true,
  "refrigerateOnOpen": true,
  "daysAfterOpen": 0,
  "condicion": "refrigerado",
  "fuente": "Nombre de la fuente",
  "url": "https://...",
  "nota": "Referencia de frescura y calidad"
}
```

Los valores de arriba son ilustrativos y no se publican.

El archivo completo es `{ "version": 1, "reglas": [ ... ] }`. La lista se mantiene vacía hasta que haya datos verificados.

| Campo | Tipo | Validación |
| --- | --- | --- |
| `producto` | texto | Obligatorio. Debe coincidir, sin tildes ni mayúsculas, con un nombre de `CATALOG`. Único. |
| `shelfLife` | entero | Obligatorio. 1 a 3650. Días con el envase cerrado, en la condición indicada. |
| `canOpen` | booleano | Obligatorio. |
| `refrigerateOnOpen` | booleano | Obligatorio. |
| `daysAfterOpen` | entero | Obligatorio. 0 a 3650. Debe ser mayor que 0 si `canOpen` es `true`. |
| `condicion` | texto | Obligatorio. Uno de: `ambiente`, `refrigerado`, `congelado`. |
| `fuente` | texto | Obligatorio, no vacío. |
| `url` | texto | Obligatorio. `https://` y URL válida. |
| `nota` | texto | Obligatorio. Debe aclarar que es referencia de frescura y calidad. |

Campo opcional propuesto (decisión D-05): `consultado` (`AAAA-MM-DD`). Registra el día en que una persona abrió la fuente y comprobó el valor. Sin él, el validador no puede comprobar que la fuente se consultó de verdad.

Rechazo explícito de valores sin completar: cadenas vacías, `TODO`, `N/A`, `...`, `0` en `shelfLife`, URLs con `example`.

### 2.2 Respuesta de la API

```json
{ "reglas": [ { "...regla...": "..." } ] }
```

`Content-Type: application/json`. Ante un error: `{ "error": "servicio_no_disponible" }` con 500. No hay más detalle.

### 2.3 Política de conversión de FoodKeeper (hipótesis H-03, decisión D-04)

Mientras no pueda leer el dataset, esto es una propuesta sin verificar:

- Cada duración se pasa a días enteros.
- Si la fuente da un rango, se usa **el extremo inferior**, que es el más prudente.
- La conversión y el rango original quedan en `nota` (por ejemplo, el valor original y su unidad).
- Si la fuente no cubre un campo (por ejemplo, días tras abrir), el producto **no se publica** como completo. No se rellena con estimaciones.

## 3. Backend

### 3.1 Lambda (`backend/lambda_function.py`)

Formato de evento: Function URL, payload v2.0. El método está en `event["requestContext"]["http"]["method"]`.

Comportamiento:

1. Lee `TABLE_NAME` del entorno. Si falta, responde 500 genérico.
2. Si el método no es `GET`, responde 405 con `Allow: GET`. No toca DynamoDB.
3. Hace `Scan` y sigue `LastEvaluatedKey` hasta terminar.
4. Convierte `Decimal` a `int` o `float` antes de `json.dumps` (R-11).
5. Descarta con un aviso (solo el nombre del producto) los elementos que no cumplan el contrato mínimo.
6. Devuelve `{"reglas": [...]}` con `Content-Type: application/json` y `Cache-Control: public, max-age=300`.
7. Mantiene una caché en memoria del resultado durante 300 s para reducir lecturas.
8. En cualquier excepción: `logger.exception` con un mensaje fijo, sin el evento, y respuesta 500 genérica.

Reglas de seguridad del código:

- No lee `event["body"]`, `queryStringParameters` ni `headers`.
- No registra el evento (contiene la IP del cliente, R-12).
- No envía cabeceras CORS (R-08).
- No hay credenciales en el código. El cliente `boto3` usa el rol de ejecución.
- `boto3` viene incluido en el runtime. Se usa la versión incluida para mantener un único archivo, sin dependencias empaquetadas. Es un compromiso aceptado.

### 3.2 IAM

Rol de ejecución:

- Política administrada `AWSLambdaBasicExecutionRole` (registros).
- Política en línea, solo lectura sobre una tabla:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "dynamodb:Scan",
      "Resource": "arn:aws:dynamodb:us-east-2:<ACCOUNT_ID>:table/mefood-reglas"
    }
  ]
}
```

Política de recursos de la Function URL (auth `NONE`): la consola crea las dos sentencias necesarias, `lambda:InvokeFunctionUrl` y `lambda:InvokeFunction`. Esta última debe llevar la condición `lambda:InvokedViaFunctionUrl = true`. Se comprueba al crearla.

### 3.3 Scripts

| Script | Función | Seguridad |
| --- | --- | --- |
| `scripts/validar_reglas.py` | Valida `data/reglas.json` contra el contrato. Sin red por defecto. Código de salida distinto de cero si algo falla. | Solo lectura. Sin dependencias fuera de la biblioteca estándar. |
| `scripts/cargar_reglas.py` | Carga las reglas en DynamoDB con `boto3`. | Ejecuta primero el validador. Por defecto es **simulación** (`--dry-run`). Solo escribe con `--aplicar`. Usa la cadena de credenciales estándar de AWS. No acepta claves por argumento. Muestra región y tabla antes de escribir. |

`cargar_reglas.py` necesita `boto3` en el equipo del propietario (D-10). La identidad que lo ejecuta necesita permiso de escritura en la tabla. La Lambda nunca lo tiene.

## 4. Frontend

### 4.1 Principio: cambios mínimos en `index.html`

La lógica nueva va en módulos separados, probables sin navegador. `index.html` recibe solo los ganchos mínimos.

| Archivo | Responsabilidad |
| --- | --- |
| `config.js` | `API_URL` y `TIMEOUT_MS = 8000`. Archivo público, sin secretos. `API_URL` vacío significa modo local sin petición. |
| `js/reglas.js` | Funciones puras: `validarRespuesta`, `validarRegla`, `aplicarReglas` y `cargarReglas` (con `AbortController`). No importa estado de la app. |
| `index.html` | Ganchos: importar los módulos, arrancar la carga sin bloquear el `boot`, actualizar el indicador y la fila de fuente del inspector. |

Se usa un archivo estático `config.js` porque el sitio no tiene build y la URL de una Function URL no es un secreto. Alternativa descartada: inyectar una variable de entorno de Amplify con un paso de build. Añade complejidad sin ganar seguridad.

### 4.2 Secuencia de arranque

```mermaid
sequenceDiagram
    participant B as boot()
    participant UI as Cocina 3D y HUD
    participant R as js/reglas.js
    participant F as Function URL
    B->>UI: carga localStorage, catálogo local, render
    B->>R: cargarReglas(API_URL, 8000 ms)
    R->>F: GET (sin datos)
    alt Respuesta válida a tiempo
        F-->>R: {"reglas": [...]}
        R->>UI: aplica reglas válidas, indicador «Reglas: AWS»
    else Error, timeout o JSON inválido
        R->>UI: mantiene catálogo local, indicador «Modo local»
    end
```

La cocina 3D no espera a la red. El primer dibujo usa el catálogo local, y las reglas se aplican al llegar. Se descarta el bloqueo del arranque porque añadiría hasta 3,5 s de espera.

### 4.3 Reglas de aplicación

1. Solo se aplica una regla si `norm(producto)` coincide **exactamente** con el nombre de un producto del catálogo. Se aplica a los campos `shelfLife`, `canOpen`, `refrigerateOnOpen` y `daysAfterOpen`.
2. Nunca se cambian `zone`, `shape`, `color` ni `emoji`. La zona 3D no depende de la fuente (R-06).
3. Una regla inválida se descarta sola y las demás se aplican. Si no queda ninguna válida, el modo es «Modo local».
4. Fuente y URL no se guardan en `localStorage`. Se buscan en memoria por nombre exacto, así el formato de almacenamiento no cambia.
5. Un ítem muestra fuente solo si `norm(item.name)` coincide exactamente con una regla. «Papaya» no hereda la fuente de «Papa» (R-03).

### 4.4 Interfaz

| Elemento | Propuesta |
| --- | --- |
| Título de la página | «MeFood · Tu cocina con memoria» |
| Barra superior | Un solo personaje MeFood. Nombre «MeFood» y eslogan. Sin «Fridgi» ni «Pancho». |
| Indicador de reglas | Etiqueta pequeña: «Reglas: AWS» o «Modo local» (D-02). |
| Inspector, fila nueva | Fuente y enlace, o «Sin fuente verificada». Línea breve: «Referencia de frescura y calidad, no garantía de seguridad». |

Seguridad al pintar:

- Todo texto con `textContent` (el patrón actual de la app).
- El enlace solo se crea si la URL es `https:` y se parsea con `new URL()`. Lleva `rel="noopener noreferrer"` y `target="_blank"`.

### 4.5 Petición

```
GET <API_URL>
  sin cuerpo · sin parámetros · sin cabeceras personalizadas
  credentials: 'omit' · signal: AbortController (8000 ms)
```

Sin cabeceras personalizadas, el navegador no hace petición preflight. La validación incluye código HTTP 200, `Content-Type` JSON, `{ reglas: [...] }` y un límite de tamaño razonable.

### 4.6 Compatibilidad con `localStorage`

- Se conservan la clave `fridgi-pancho-v2` y `v: 2`. **No se renombran**, aunque la marca cambie.
- No se añaden campos a los ítems.
- Los ítems antiguos conservan lo que tienen guardado. Qué ocurre con la duración de un ítem existente al llegar una regla es la decisión D-03.

## 5. Privacidad y seguridad

| Medida | Dónde |
| --- | --- |
| Sin datos de inventario en peticiones | El módulo `reglas.js` no importa estado. Prueba que lo verifica (QA-14). |
| Sin identificadores, cookies ni cabeceras propias | `credentials: 'omit'`, `GET` sin parámetros |
| Sin registro de eventos en la Lambda | Revisión de código y prueba unitaria |
| CORS exacto | Configuración de la Function URL |
| Escritura imposible desde la Lambda | IAM solo con `dynamodb:Scan` |
| URL pública, solo datos generales | Aceptado y documentado. CORS no sustituye el control de acceso. |
| Escritura de datos externos al DOM | Solo `textContent` y enlaces `https:` validados |

Endurecimiento opcional (D-08), no incluido por defecto: cabecera `Content-Security-Policy` con `connect-src` limitado a la Function URL, definida en el archivo de cabeceras personalizadas de Amplify. La app usa scripts y estilos en línea, así que la política necesitaría `'unsafe-inline'`. El valor real sería restringir los destinos de red.

Limitación conocida: Three.js se descarga de jsDelivr, que ve la IP del usuario. Se documenta en `docs/privacy.md`.

## 6. Hosting

- Repositorio público de GitHub, rama `main`.
- `amplify.yml` mínimo, sin comandos de build, que publica solo: `index.html`, `config.js`, `js/**` y `data/reglas.json`. Así `backend/`, `scripts/`, `docs/` y `.kiro/` no se sirven en el sitio (aunque sí son públicos en GitHub). Hipótesis H-06, se confirma en el primer despliegue.
- `data/reglas.json` es la fuente de la que se cargan las reglas a DynamoDB. La app no lo lee directamente.

## 7. Decisiones pendientes de aprobación

| ID | Decisión | Opciones | Recomendación |
| --- | --- | --- | --- |
| D-01 | Cómo se ve MeFood en la barra superior | **A.** Conservar la cara naranja existente y quitar la azul. Mismo mecanismo de boca triste. **B.** Dibujar un personaje nuevo. **C.** No cambiar nada hasta ver una propuesta visual. | **APROBADA: A.** Capturas antes y después. Es HUD, no escena 3D. Ver §9. |
| D-02 | Dónde va «Reglas: AWS / Modo local» | **A.** Sustituir la etiqueta «FIFO 3D». **B.** Añadir una etiqueta más. | **APROBADA (variante del propietario):** justo debajo del eslogan. Ver §14. |
| D-03 | Qué pasa con ítems ya guardados cuando llega una regla | **A.** Actualizar los ítems con coincidencia exacta. **B.** Solo ítems nuevos. | **APROBADA: A**, con las precisiones del propietario. Ver §15. |
| D-04 | Conversión de rangos a días | Extremo inferior, o el que prefieras | **APROBADA:** extremo inferior; 1 semana = 7 d, 1 mes = 30 d, 1 año = 365 d; se conservan rango, unidad y método. Ver §16. |
| D-05 | Campo opcional `consultado` | Añadir o no | **ADOPTADA y obligatoria:** `consultado` = fecha de revisión del conjunto (2026-12-14). |
| D-06 | Drag and drop | **A.** Se refería a arrastrar la cámara (ya existe). **B.** Hay otra versión con arrastre de alimentos. **C.** Implementarlo (función nueva). | **CONFIRMADA: arrastrar alimentos** (opción C, función nueva). Ver §10. |
| D-07 | Three.js desde CDN o copiado en el repositorio | **A.** Mantener CDN. **B.** Copiar los archivos al repositorio. | A en la fase 1. Revisar si el CDN molesta a la privacidad o la disponibilidad. |
| D-08 | Cabecera CSP en Amplify | Añadir o no | Opcional, tras el primer despliegue. |
| D-09 | Capacidad de DynamoDB | **A.** Bajo demanda. **B.** Aprovisionada con valores mínimos. | A. Con tráfico pequeño e impredecible no hay que dimensionar nada y el coste es mínimo. Confirmar en la consola. |
| D-10 | Instalar `boto3` en tu equipo para `cargar_reglas.py` | Instalar, o cargar desde la consola | Instalar en un entorno virtual dentro del proyecto. Es una dependencia de operación, no de la app. |
| D-11 | Herramienta para las pruebas de navegador | **A.** Playwright como dependencia de desarrollo. **B.** Lista manual con capturas. | **APROBADA: A**, solo `devDependencies`, más pruebas visuales manuales. Ver §12. |
| D-12 | Corregir la búsqueda aproximada (R-03) | Dejarla o restringirla | **APROBADA y ampliada a la fase 1:** coincidencia estricta. Ver §11. |

## 8. Pruebas del diseño

| Capa | Herramienta | Qué cubre |
| --- | --- | --- |
| Datos | `scripts/validar_reglas.py` y `pytest` | Contrato, rechazo de valores vacíos, duplicados, URLs |
| Backend | `pytest` con un DynamoDB simulado a mano (sin dependencias) | Paginación, `Decimal`, 405, errores genéricos, sin CORS, sin logs del evento |
| Módulo de reglas | `node --test` (incluido en Node, sin dependencias) | Validación, aplicación, timeout, respuesta tardía, JSON inválido |
| Navegador | Playwright (D-11) o checklist manual | QA-01 a QA-16 |
| Red | DevTools o `page.on('request')` | QA-14: una sola petición, un solo `GET`, sin datos |
| Integración real | `curl` y navegador contra la Function URL | QA-08 |

---

## 9. Identidad MeFood en la barra superior (D-01, aprobada)

### Cambios en el marcado

| Elemento | Antes | Después |
| --- | --- | --- |
| `<title>` | `Fridgi y Pancho · Cocina Inteligente 3D` | `MeFood · Tu cocina con memoria` |
| `.title` | `Fridgi & Pancho` | `MeFood` |
| `.tag` | `FIFO 3D` | `Tu cocina con memoria` |
| SVG de la mascota | Dos personajes: alacena naranja y nevera azul | Un personaje: la cara naranja |
| Id de la boca | `pancho-mouth` y `fridgi-mouth` | `mefood-mouth` |
| Accesibilidad del SVG | `aria-hidden` | `role="img"` con `aria-label="MeFood"` |
| `#mascot-message` | sin región viva | `aria-live="polite"` |

### Orden seguro del cambio (R-02)

El cambio de SVG y de JavaScript va en un solo paso. Si se retirara la nevera azul sin actualizar `updateHud`, la línea `$('fridgi-mouth').setAttribute(...)` lanzaría `TypeError` y la barra dejaría de actualizarse.

1. Dejar el SVG con una sola boca con id `mefood-mouth`.
2. En `updateHud`, apuntar a `mefood-mouth` y eliminar la línea de `fridgi-mouth`.
3. Comprobar que no queda ninguna referencia a `pancho`, `fridgi` ni `Fridgi` salvo la clave de almacenamiento (que se conserva, C-01).
4. Probar los tres estados y la expresión de la boca.

### Geometría del SVG

La cara naranja ocupa x de 6 a 30 e y de 20 a 48 dentro de un `viewBox` de 64×54 pensado para dos personajes. Con un solo personaje se ajusta el `viewBox` para centrarlo en el contenedor existente, que no cambia de tamaño (46×40 px). No se dibuja ninguna forma nueva.

### Eslogan y el indicador de reglas

El eslogan ocupa el lugar de la etiqueta «FIFO 3D». Cuando se implemente el indicador «Reglas: AWS / Modo local» (T-09), tendrá que convivir con el eslogan. Se decidirá con capturas a 360 px.

### Comprobaciones

- Altura de `#top-bar` y de `#bottom-col` idéntica antes y después en 360, 390, 430 y 1280 px (el reencuadre de la cámara depende de ellas).
- Capturas antes y después de los estados «al día», «por consumir» y «vencido».
- La boca de MeFood cambia de forma con los vencidos y vuelve al desaparecer.

## 10. Arrastrar alimentos (D-06, confirmada)

### Principios

- Mínimo y compatible con Three.js: todo lo nuevo es HTML y JavaScript del HUD. La escena no recibe objetos, materiales ni luces nuevos.
- El gesto de arrastrar un alimento es distinto del de controlar la cámara **por construcción**: empieza en una ficha HTML fuera del lienzo y captura el puntero con `setPointerCapture`. OrbitControls solo escucha eventos del lienzo, así que no ve el gesto.
- Un único camino de guardado: arrastre, selección accesible y formulario terminan en `addPurchasedFood`, que ya reorganiza FIFO, persiste y enfoca la cámara.

### Flujo

```mermaid
sequenceDiagram
    participant U as Usuario
    participant F as Ficha (HTML)
    participant D as Arrastre
    participant S as Escena 3D (raycast)
    participant A as addPurchasedFood
    U->>F: escribe «pan» (búsqueda)
    F-->>U: ficha 🍞 pan tajado
    U->>F: pointerdown y mueve más de 6 px
    F->>D: inicia arrastre, captura el puntero
    D-->>U: muestra 🍞 junto al puntero
    D->>S: raycast en cada movimiento
    S-->>D: destino: alacena
    U->>D: pointerup sobre la alacena
    D->>A: addPurchasedFood('Pan tajado', 'alacena')
    A-->>U: zona abierta, FIFO, persistencia, enfoque, aviso
```

### Búsqueda

- Campo existente `#food-input`. Evento `input` filtra el catálogo por nombre normalizado (sin tildes ni mayúsculas): primero los que empiezan por el texto, después los que lo contienen.
- Sin texto, se muestran los accesos rápidos de hoy (`QUICK`).
- Si no hay ninguna coincidencia y el texto tiene al menos 2 caracteres, aparece una ficha genérica con el texto escrito (🥡).
- Las fichas viven en `#quick-chips`. No se añade ninguna fila nueva.

### Destinos y compatibilidad

| Producto | Alacena | Nevera |
| --- | --- | --- |
| Zona natural `pantry` | Guarda | Rechaza |
| Zona natural `fridge` o `veggie` | Rechaza | Guarda en su zona natural (nevera o cajón) |
| Genérico (no está en el catálogo) | Guarda en `pantry` | Guarda en `fridge` |

Motivo del rechazo: las duraciones del catálogo se calcularon para su zona natural. Guardar un alimento refrigerado en la alacena con esa duración sería engañoso. **Decisión del equipo, reversible:** si prefieres permitirlo, se cambia en `zonaParaDestino` y su prueba.

El destino se determina con `raycaster.intersectObjects` sobre `rootGroup`, igual que el clic actual:

| Primer objeto etiquetado que se alcanza | Destino |
| --- | --- |
| `interactiveDoor: 'pantry'` | alacena |
| `interactiveDoor: 'fridge'` o `'drawer'` | nevera |
| Un alimento (`entryKey`) | el destino de su zona |
| Nada, o el puntero sobre un panel del HUD | sin destino |

### Gesto táctil

- `.chip` usa `touch-action: pan-x`. El movimiento horizontal desplaza la fila (como hoy) y el navegador cancela el gesto. El movimiento vertical llega como eventos de puntero y inicia el arrastre.
- Umbral: 6 px con ratón, 8 px y |Δy| ≥ |Δx| con dedo.

### Alternativa accesible

- Una ficha es un `<button>`. Tocarla o pulsar Enter o Espacio la selecciona.
- La fila de fichas se sustituye por la barra de destino: `🍎 Manzana →  [❄️ Nevera] [🪵 Alacena] [✕]`.
- El destino recomendado lleva el foco. Escape cancela y devuelve el foco a la ficha.
- El destino incompatible lleva `aria-disabled="true"`. Al activarlo, MeFood explica el motivo con el aviso existente.
- La altura de `#bottom-col` no cambia porque la barra de destino usa las mismas clases que las fichas.
- El aviso (`#toast`) pasa a tener `role="status"`.

### Retroalimentación

- Durante el arrastre, un elemento flotante (`#drag-ghost`, `pointer-events: none`) sigue al puntero y muestra `🍞 pan tajado → Alacena` o el motivo del rechazo.
- No se resalta la nevera ni la alacena con objetos 3D (restricción 10).
- Al soltar fuera de un destino se muestra una indicación breve.

### Qué cambia respecto al comportamiento actual

| Antes | Después |
| --- | --- |
| Tocar una ficha rápida guardaba el alimento al instante en su zona | Tocar una ficha la selecciona y pide destino (dos toques). El formulario de texto sigue guardando al instante. |
| Fichas con prefijo «+» | Sin «+», porque ya no añaden directamente |
| Un nombre reconocido por plural se guardaba con lo escrito («Manzanas») | Se guarda con el nombre canónico («Manzana») |

## 11. Coincidencia estricta de productos (D-12, aprobada)

Módulo nuevo `js/catalogo.js`, script clásico con patrón UMD:

- Un script clásico se carga desde `file://`, así que `index.html` sigue abriéndose con doble clic. Un módulo ES no lo permitiría por CORS.
- Node lo carga con `require`, de modo que las pruebas unitarias ejercitan el mismo código que el navegador.

Contenido: `norm`, `CATALOG` (23 productos, **mismos valores**), `QUICK`, `DEFAULT_PROTO`, `buscarProducto`, `buscarCoincidencias` y `zonaParaDestino`.

### Algoritmo

1. Normalizar el texto (sin tildes, minúsculas, espacios colapsados).
2. Separar en palabras. Si hay más de 4, no hay coincidencia.
3. Para cada palabra generar sus variantes: la propia, sin `s` final y sin `es` final.
4. Combinar las variantes de todas las palabras.
5. Hay coincidencia si alguna combinación es **igual** al nombre normalizado o a un alias de un producto. Nunca se acepta una coincidencia parcial ni una palabra suelta dentro de una frase.

Se elimina la comparación de prefijos (`slice(0, -2)`), que causaba «Papaya → Papa».

### Alias conservados y retirados

| Alias | Producto | Decisión | Motivo |
| --- | --- | --- | --- |
| `palta` | Aguacate | Se conserva | Sinónimo regional exacto |
| `yogurt` | Yogur | Se conserva | Variante ortográfica |
| `huevo` | Huevos | Se conserva | Singular del nombre |
| `perejil` | Cilantro | **Se retira** | Es otra hierba |
| `platano` | Banano | **Se retira** | Banana o plátano macho según el país |
| `pan` | Pan tajado | **Se retira** | Genérico. El catálogo describe pan tajado envasado |

Añadir de nuevo un alias es una línea y una prueba. Es una decisión de producto reversible.

### Garantía por pruebas

- Cada nombre del catálogo se reconoce a sí mismo.
- Los plurales naturales se reconocen (manzanas, limones, atunes, yogures, huevos, panes tajados).
- Una lista de casos ambiguos no devuelve ningún producto: Papaya, Papayas, Leche de almendras, Queso crema, Pan de ajo, Pepinillos, Manzanilla, Limonada, Tomatillo, Atún en lata y similares.
- Propiedad: para cada producto, el nombre con sufijos no plurales (`ya`, `illo`, `ada`, `ita`) no devuelve nada.
- Ninguna entrada reconoce a dos productos. Los alias están fijados y cambiarlos exige cambiar la prueba.
- Los valores numéricos del catálogo coinciden con los de `tests/fixtures/index.original.html`.

### Efecto sobre los datos guardados

No hay migración. Un ítem ya guardado como «Papaya» con la duración de «Papa» la conserva. Es una limitación conocida. Una regla futura de AWS solo se aplica a coincidencias exactas, así que ese ítem aparecería como «Sin fuente verificada».

## 12. Pruebas automatizadas y verificación visual (D-11, aprobada)

### Herramientas

| Elemento | Decisión |
| --- | --- |
| Playwright | `@playwright/test`, solo `devDependencies` |
| Navegador | Google Chrome instalado (`channel: 'chrome'`), sin descargar binarios |
| WebGL | `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader` |
| Servidor | `python3 -m http.server 4173 --bind 127.0.0.1` (sin dependencias nuevas) |
| Unitarias | `node --test`, sin dependencias |
| Three.js | Se descarga del CDN. Las pruebas E2E necesitan Internet. |

### Estructura

```
package.json              scripts y devDependencies
playwright.config.js
tests/unit/catalogo.test.js
tests/e2e/*.spec.js
tests/fixtures/index.original.html   copia inmutable del HTML original
docs/testing.md           guía de ejecución local y lista manual
docs/evidencia/antes|despues/        capturas
```

### Qué cubre cada capa

| Capa | Cubre |
| --- | --- |
| Unitaria | Coincidencia de productos, compatibilidad de destinos, igualdad del catálogo con el original |
| E2E | QA-01, 02, 03, 04, 05, 06, 11, 12, 14 (línea base), 16 y la identidad |
| Manual | Apariencia de la escena 3D, responsive en dispositivos reales, comparación visual con las capturas de antes |

### Compatibilidad con inventarios anteriores (C-01, C-02)

La prueba usa el mismo origen para las dos versiones: abre la copia del original, crea un inventario real con la interfaz (añadir, abrir, avanzar un día, producto genérico), lee `localStorage`, abre la versión nueva y comprueba que cada ítem conserva exactamente los mismos campos y valores, y que ningún ítem gana campos nuevos.

## 13. Restricciones sobre git (C-03)

- Solo se usan comandos de lectura con `git --no-optional-locks` (no refrescan el índice).
- El HTML original es recuperable con `git cat-file -p 014a4603594a894def0d71772a10035a188da066`, mientras ese objeto exista, y siempre desde `tests/fixtures/index.original.html`.
- La integridad se anota en `docs/integridad.md` antes de cada cambio relevante.

---

## 14. Indicador «Reglas: AWS / Modo local» (D-02, aprobada)

> **Actualización 2026-12-14:** el propietario movió el indicador al pie del panel inferior, dentro del resumen del panel plegable «Demo», y rediseñó la cabecera. La ubicación y el cálculo de alturas descritos abajo corresponden al diseño anterior; el comportamiento (máquina de estados) no cambió. Medidas actuales en `docs/testing.md`.

Ubicación: la barra superior agrupa eslogan e indicador en una columna a la derecha de «MeFood». El indicador queda justo debajo del eslogan y alineado con su borde.

```
MeFood  [Tu cocina con memoria]              [1 vencido]
        ● Modo local
¡Ojo! Aguacate lleva 6 días guardado…
```

- Texto 10 px, gris con punto gris en «Modo local». Verde con punto verde en «Reglas: AWS». `role="status"`, con `title` explicativo.
- Máquina de estados: `local` (inicio) → `aws` solo tras `cargarReglas` correcto **y** `aplicarReglas` con al menos una regla aplicada. Cualquier otro resultado, incluida una excepción, deja `local`.
- La carga se lanza al final de `boot`, sin esperar: la cocina 3D se dibuja con el catálogo local.

### Costo en altura y por qué se acepta

Añadir una línea bajo el eslogan y una fila de fuente en el inspector reduce el espacio de la cocina. Medido frente al HTML original, sin compensar: +14,0 px en la barra y +20,3 px en el panel. Se compactó el espaciado (padding del eslogan 2→1 px, interlineados, margen de acciones 8→6 px) hasta **+9,5 px y +13,6 px** (+14,0 px en la última ejecución completa). En 360, 390 y 430 px la escala de la cocina quedó en ×1,000. El efecto en escritorio, donde el encuadre lo limita la altura, **está sin medir**: la estimación de ≈5 % es un cálculo, no una medición. Además, `.inspector { min-height: 124px }` iguala la altura con y sin detalle: sin eso, seleccionar un alimento cambiaría el panel 23,6 px (el original, 10 px), superaría el umbral del reencuadre y la cámara se movería sola.

Alternativas descartadas: poner el indicador en la misma línea del eslogan (contradice «debajo»), y reemplazar el eslogan (lo pidió visible).

## 15. Reglas verificadas sobre el inventario existente (D-03, aprobada)

Flujo: `iniciarReglas` toma una **instantánea** de los valores del catálogo, pide y valida las reglas, las aplica al catálogo en memoria y llama a `MeFoodInventario.actualizarItems(items, aplicadas, instantánea, previas, norm)`.

| Pregunta | Respuesta |
| --- | --- |
| ¿Qué ítems? | Los que cumplen `norm(item.name) === norm(producto)`. Sin fuzzy. |
| ¿Qué campos? | `shelfLife`, `daysAfterOpen`, `refrigerateOnOpen`, `canOpen`. |
| ¿Cuándo se cambia un campo? | Si su valor es el del catálogo local (instantánea) o el de la última regla aplicada (`previas`). Si no, es personalizado y se conserva. |
| ¿Y si el ítem está abierto? | Conserva `canOpen` y `openedAt`, y no recibe `daysAfterOpen = 0`. |
| ¿Dónde se ven fuente, URL y nota? | En el inspector, derivadas por coincidencia exacta. No se guardan. |
| ¿Qué se persiste? | `persist()` con el mismo formato (`v: 2`, mismos campos). Más una clave aparte con el resumen de la última regla aplicada. |

### Decisión nueva: clave aparte `mefood-reglas-aplicadas-v1` (D-13, a revisar)

Sin ninguna marca, un valor aplicado por una regla es indistinguible de uno personalizado. La primera regla funcionaría, pero una **segunda versión** de la regla no se aplicaría a lo ya actualizado. Se evaluaron tres opciones:

| Opción | Efecto |
| --- | --- |
| Añadir un campo `origen` a cada ítem | Cambia el formato de los registros: prohibido sin migración aprobada (C-02). |
| No recordar nada | Las reglas nuevas nunca actualizan lo ya aplicado. |
| **Clave aparte con los valores de la última regla** | `fridgi-pancho-v2` no cambia. Solo guarda valores generales por producto. **Elegida.** |

Si prefieres no tener esa clave, se quita en una línea y se acepta la limitación de la segunda opción.

### Limitaciones conocidas de D-03

- Los ítems que la **versión original** guardó con lo que el usuario escribió («Manzanas», «Papas») no tienen el nombre canónico. Por la exigencia de coincidencia exacta no se actualizan y muestran «Sin fuente verificada».
- Un ítem guardado como «Papaya» con la duración de «Papa» no se toca (no es «Papa»).
- La fuente solo se muestra en sesiones en las que AWS respondió. Offline, los valores aplicados siguen, pero el inspector indica «Sin fuente verificada».

---

## 16. Modelo de reglas v2: condición, jurisdicción y procedencia (2026-12-14)

### Contrato

Una regla = un producto en una condición. El documento `data/reglas.json` lleva `version: 1` (formato del archivo), un bloque `dataset` con la procedencia del conjunto y la lista `reglas`.

| Grupo | Campos | Notas |
| --- | --- | --- |
| Clave | `producto`, `condicion` | `condicion`: `ambiente`, `refrigerado` o `congelado`. Única por producto |
| Contexto | `jurisdiccion` (obligatorio), `variante`, `condicionDetalle` (opcionales) | `jurisdiccion`: código de país, p. ej. `US`, `CO` |
| Aplicación | `shelfLife`, `canOpen`, `refrigerateOnOpen`, `daysAfterOpen` | Sin cambios respecto al catálogo y a los ítems |
| Referencia | `fuente`, `url`, `nota`, `consultado` | `url` = página del conjunto de datos |
| Procedencia | `sourceRecordId`, `sourceRecordName`, `sourceField`, `sourceRange`, `sourceMetric`, `sourceVersion`, `sourceDataDate`, `conversionMethod`, `sourceMatch` | `sourceMatch`: `exacta` o `agrupada` |
| Tras abrir | `sourceFieldAfterOpen`, `sourceRangeAfterOpen`, `sourceMetricAfterOpen` | Obligatorios si `canOpen`; prohibidos si no |

`sourceRange` es el rango original como texto (`4-6` o `2`), `sourceMetric` la unidad original (`Días`, `Semanas`, `Meses`, `Años`), y `conversionMethod` deja la cuenta a la vista (`extremo inferior del rango: 4 Semanas × 7 = 28 días`). El validador **recalcula** `shelfLife` y `daysAfterOpen` desde esos campos y rechaza cualquier desajuste, unidad no numérica o rango invertido.

**Por qué los campos «tras abrir» son extra.** El pedido listaba un único `sourceField` por registro, pero mermelada y pan tajado traen dos valores de dos columnas distintas (cerrado y tras abrir). Se añadieron tres campos paralelos para no ocultar el segundo origen. Si prefieres otra forma (p. ej. dos registros), se cambia ahora, antes de crear la tabla.

### Aplicación

```mermaid
flowchart TD
    R[Regla recibida de AWS] --> V{¿válida?}
    V -- no --> X1[se descarta]
    V -- sí --> P{¿producto exacto del catálogo?}
    P -- no --> X2[se ignora]
    P -- sí --> C{¿el producto tiene contexto regional?}
    C -- sí, otra jurisdicción o variante --> X3[se ignora: nunca se adapta]
    C -- no, o coincide --> I[índice producto + condición]
    I --> L[alimentos NUEVOS en su lugar natural: valores del catálogo]
    I --> E[ítems existentes: solo si coincide la condición de su zona]
    E --> K[se conserva zona, fechas, cantidades, identidad]
```

- **Alimentos nuevos:** `aplicarReglas(..., { porCondicion: true })` actualiza el catálogo con la regla de la condición natural del producto; al guardar en otro lugar (cebolla o papa en el cajón frío) se toma la regla de **ese** lugar.
- **Ítems existentes:** `actualizarItems(..., { porCondicion: true })` usa `reglaParaItem(item)`, que mira producto exacto y condición de la zona actual. Sin regla de esa condición, no se toca.
- **Valores personalizados:** igual que D-03: solo se actualiza un campo si vale lo que ofrecía el catálogo local o lo que aplicó la regla anterior.
- **Clave de «reglas aplicadas»:** pasa a ser `producto|condicion`.

### Catálogo

- Cebolla y papa: `zone: 'pantry'` (antes `veggie`), `alternas: ['veggie']`. Valores numéricos locales intactos.
- Huevos: `contextoRegional: { jurisdiccion: 'CO', variante: 'huevo fresco con cáscara' }`, definido en `CONTEXTO_REGIONAL` dentro de `js/catalogo.js`. El validador de Python lee ese mismo literal, así que hay una sola fuente.

## 17. Revisión del esquema de DynamoDB (antes de crear la tabla)

**Propuesta del propietario:** partición `producto` (String) + orden `condicion` (String).

**Conclusión: sirve para lo que hace falta hoy.** Soporta varias condiciones por producto (cebolla y papa tienen dos), y mermelada y pan caben en un solo registro porque el valor tras abrir viaja dentro de la regla de cierre.

| Punto | Revisión |
| --- | --- |
| Claves | `producto` = nombre canónico del catálogo, con tildes y mayúsculas (`Limón`, `Brócoli`). La app normaliza al comparar, pero la clave debe escribirse siempre igual. El validador exige que exista en el catálogo |
| Unicidad | El validador rechaza dos reglas con el mismo (producto, condición) |
| Lectura | La Lambda sigue usando `Scan` sin filtros: 14 elementos de ~1 KB, muy por debajo del límite de 1 MB por página. No se necesitan índices secundarios |
| Escritura | `put_item` por clave es **idempotente**: cargar dos veces no duplica |
| **Retirar una regla** | El cargador **solo escribe**; no borra. Si una regla se retira (como Huevos), hay que eliminar el elemento a mano desde la cuenta del propietario. La Lambda no tiene permiso de borrado, a propósito |
| Tipos | Enteros (`shelfLife`, `daysAfterOpen`, `sourceRecordId`, `sourceVersion`) y booleanos. La Lambda convierte los `Decimal` de DynamoDB |
| Capacidad | Bajo demanda (D-09), sin asumir cuotas del antiguo Free Tier |
| IAM | Sin cambios: solo `dynamodb:Scan` sobre la tabla |

**Un riesgo que decidir antes de crearla (la clave no se puede cambiar después):** con (producto, condición) **no pueden coexistir una regla `US` y una `CO` del mismo producto y la misma condición**. Hoy no choca, porque el contexto regional impide mezclarlas (Huevos solo aceptará `CO`) y los demás productos solo tienen reglas `US`. Si más adelante quisieras guardar dos jurisdicciones para el mismo producto y condición, haría falta una clave de orden compuesta, p. ej. `jurisdiccion#condicion` (`US#refrigerado`).

| Opción | Cuándo conviene |
| --- | --- |
| **A. Orden = `condicion` (tu propuesta, la implementada)** | Una sola jurisdicción por producto y condición. Más simple. El validador impide el choque |
| B. Orden = `jurisdiccion#condicion` | Si prevés reglas de varios países para un mismo producto. Obliga a añadir un atributo de clave calculado y a cambiar el cargador |

Recomendación: **A**, que es lo que ya está implementado y probado, aceptando la limitación. **Decisión tomada (2026-12-14): A.** El propietario creó la tabla con `producto` + `condicion` y cargó las 14 reglas. Cambiarla ahora exigiría crear otra tabla.

### Modelo de datos y privacidad

La tabla guarda solo reglas generales y su procedencia. Nada del inventario ni de los usuarios.
