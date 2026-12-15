# Requisitos · MeFood en AWS

Fuente de verdad del producto: el brief de la misión.
Antecedentes y evidencia: `docs/diagnostico-inicial.md`.

Estado: **decisiones D-01, D-06, D-11 y D-12 aprobadas el 2026-12-13; D-02, D-03, D-04, D-14 y D-15 aprobadas el 2026-12-14.** El resto sigue propuesto.

## Restricciones obligatorias del propietario (2026-12-13)

| ID | Restricción | Cómo se garantiza |
| --- | --- | --- |
| C-01 | La clave `fridgi-pancho-v2` y `v: 2` no se renombran ni se cambian. | Prueba E2E que compara la clave y los campos de cada ítem entre la app original y la nueva. |
| C-02 | El formato de los registros guardados no cambia sin una estrategia de migración aprobada. | No se añaden campos a los ítems. Prueba E2E con un inventario creado por la app original. |
| C-03 | No ejecutar `git init`, `git add`, `git commit`, `git reset` ni limpiar el repositorio. No tocar lo que está en preparación ni el historial. | Solo comandos de lectura con `--no-optional-locks`. El HTML original se conserva además en `tests/fixtures/index.original.html`. |
| C-04 | No intentar eludir el bloqueo HTTP 403 de FoodKeeper. | `data/reglas.json` queda sin publicar reglas hasta tener datos verificados. |
| C-05 | No desplegar recursos AWS todavía. | Ninguna tarea de la fase D se ejecuta. |
| C-06 | Comprobar la integridad de `index.html` antes de cada cambio relevante. | Hash anotado en `docs/integridad.md` en cada paso. |

## Producto

- Nombre: **MeFood**. Eslogan: **Tu cocina con memoria.**
- MeFood es una mascota que recuerda por el usuario qué guardó en su cocina, cuándo, cuánto tiempo lleva almacenado y qué conviene consumir primero.
- La nevera y la alacena son espacios de la cocina 3D. No son personajes ni tienen nombre.
- No se presenta ninguna función como IA mientras Amazon Bedrock no esté conectado y probado.

## Glosario

| Término | Significado |
| --- | --- |
| Regla | Un registro de conservación general de un alimento, con fuente y URL. |
| Catálogo local | `CATALOG` de `index.html`. Es el respaldo cuando AWS no responde. |
| Modo local | La app usa solo el catálogo local. |
| Inventario | Los alimentos que el usuario guarda en `localStorage`. Es privado. |
| API_URL | URL de la Function URL de Lambda. Es pública y no es un secreto. |

---

## R1. Identidad MeFood

**Historia:** Como usuario, veo a MeFood como el personaje que recuerda mi cocina.

Criterios de aceptación:
1. El título de la página, la barra superior y los textos visibles dicen «MeFood». Ningún texto visible menciona «Fridgi» ni «Pancho».
2. La barra superior muestra un único personaje MeFood: la cara naranja existente. El personaje azul desaparece de la identidad visual. La nevera y la alacena no aparecen como personajes ni con nombre.
3. El eslogan «Tu cocina con memoria.» es visible en la interfaz.
4. Los mensajes de MeFood siguen en primera persona y reflejan los estados «al día», «por consumir» y «vencido». La cara cambia de expresión con los vencidos, como hoy.
5. **D-01 aprobada.** Antes de retirar cualquier SVG o identificador, se refactorizan las referencias de `updateHud` en el mismo cambio. Se comparan capturas antes y después de los tres estados.
6. La altura de `#top-bar` y `#bottom-col` no cambia, porque el reencuadre de cámara depende de ellas. Se comprueba con medidas.
7. Se conserva la estética y la geometría de la escena 3D.

## R2. Conservar lo existente

Criterios de aceptación:
1. La cocina 3D, el catálogo (23 productos), las tres zonas, la lógica FIFO, el inspector, los toasts y la persistencia local siguen funcionando igual (QA-01, 02, 04, 05, 06, 11).
2. No se reescribe la aplicación. Los cambios en `index.html` son pequeños, separados por commit y revisables.
3. No se modifica la escena 3D ni la lógica visual sin justificación y revisión previa.
4. El arrastre de alimentos solicitado en el brief no existía en el código original. **D-06 confirmada:** se refiere a arrastrar alimentos, no la cámara. Se implementa como función nueva (R14). Hasta entonces no se afirma que se conservaba.

## R3. Privacidad del inventario

Criterios de aceptación:
1. El inventario vive solo en `localStorage`. Ninguna operación de inventario se transmite a AWS.
2. La única petición de negocio es `GET API_URL` sin cuerpo, sin parámetros, sin cabeceras personalizadas y sin cookies (`credentials: 'omit'`).
3. En DevTools Network no aparecen nombres de alimentos, fechas de apertura, estados FIFO ni contenido de `localStorage` (QA-14).
4. No hay registro, autenticación, perfiles ni identificadores de usuario, y la app funciona sin cuenta (QA-16).
5. El módulo que llama a la API no recibe ni importa el estado de la aplicación.

## R4. Datos de reglas (`data/reglas.json`)

Cada regla incluye `producto`, `shelfLife`, `canOpen`, `refrigerateOnOpen`, `daysAfterOpen`, `condicion`, `fuente`, `url` y `nota`.

Criterios de aceptación:
1. Cada duración procede de una fuente que se consultó realmente. No se inventan ni se atribuyen valores.
2. Cada URL corresponde a una referencia real, revisada por una persona antes de publicar.
3. Un validador rechaza campos faltantes, tipos incorrectos, valores sin completar, URLs no `https`, productos duplicados y condiciones no permitidas.
4. Los números de las plantillas del brief son ilustrativos y nunca se publican.
5. Objetivo: 12 productos con fuente verificable, si los datos lo permiten. Si hay menos, se publican solo los verificados y se documenta el motivo.
6. Un producto sin regla se identifica como «Sin fuente verificada».
7. Las duraciones se presentan como referencias de frescura y calidad, no como garantías de seguridad alimentaria.

## R5. Backend (Lambda)

Criterios de aceptación:
1. Solo atiende `GET`. Cualquier otro método devuelve 405 y no ejecuta lógica.
2. Lee la tabla indicada en la variable de entorno `TABLE_NAME` (`mefood-reglas`) con `Scan` y sigue `LastEvaluatedKey` hasta agotar páginas.
3. Responde `{"reglas": [...]}` con `Content-Type: application/json`.
4. Ante un error responde un mensaje genérico (500) sin detalles internos, y registra el error técnico en CloudWatch sin datos del cliente.
5. No lee ni registra el cuerpo, los parámetros ni las cabeceras de la petición.
6. No envía cabeceras CORS (las gestiona la Function URL).
7. Python 3.14 (`python3.14`), 128 MB y 5 s de timeout iniciales.

## R6. IAM y datos

Criterios de aceptación:
1. El rol de ejecución tiene permisos de registro (equivalentes a `AWSLambdaBasicExecutionRole`).
2. Además tiene `dynamodb:Scan` únicamente sobre `arn:aws:dynamodb:us-east-2:<ACCOUNT_ID>:table/mefood-reglas`.
3. No hay permisos de escritura ni credenciales codificadas en el proyecto.
4. La tabla `mefood-reglas` tiene clave de partición `producto` (String). El modo de capacidad se decide sin asumir cuotas del antiguo Free Tier (D-09).

## R7. Function URL y CORS

Criterios de aceptación:
1. Auth `NONE`, método `GET`, sin operaciones de escritura.
2. CORS se configura solo en la Function URL, con el origen exacto del dominio de Amplify (sin comodín).
3. CORS no se presenta como control de acceso. La URL es pública y solo expone datos generales.

## R8. Integración en el frontend

Criterios de aceptación:
1. `API_URL` se define en un único archivo de configuración. Si está vacía, la app no hace ninguna petición y arranca en modo local.
2. Al iniciar, la app intenta cargar las reglas con un timeout de 3,5 segundos. La cocina 3D no espera a la red.
3. Se valida el código HTTP, el tipo de contenido, el JSON y cada regla. Las reglas inválidas se descartan una a una.
4. Solo se aplican reglas de productos que existen en el catálogo local, con coincidencia exacta de nombre.
5. Un valor inválido nunca sobrescribe un valor local válido.
6. Ante cualquier fallo, la app queda en modo local sin mensajes técnicos al usuario.
7. La estructura de `localStorage` no cambia (clave `fridgi-pancho-v2`, `v: 2`) y los inventarios anteriores se cargan sin pérdida (QA-12).
8. No hay credenciales en el frontend.

## R9. Estado y fuentes visibles

Criterios de aceptación:
1. Con reglas cargadas se muestra «Reglas: AWS». En modo local se muestra «Modo local» (QA-08, QA-09).
2. El inspector muestra fuente y URL clicable (`https` válido) cuando existe regla para el producto exacto (QA-07).
3. Si no existe regla, el inspector muestra «Sin fuente verificada».
4. El inspector aclara que las duraciones son referencias de frescura y calidad.

## R10. Resiliencia

Criterios de aceptación:
1. Si la petición supera 3,5 s, se cancela y se activa el modo local (QA-10).
2. Con red limitada, la app sigue usable y la cocina 3D no se retrasa (QA-15).
3. Una respuesta tardía tras el timeout se ignora.

## R11. Registros (CloudWatch)

Criterios de aceptación:
1. La retención del grupo de logs es de 7 días.
2. Nunca se registran inventarios, datos personales, IP ni el evento completo.

## R12. Hosting y despliegue

Criterios de aceptación:
1. Amplify Hosting publica un sitio estático desde la rama principal de un repositorio público de GitHub, sin introducir frameworks.
2. Cada recurso AWS lo crea el propietario de la cuenta, con autorización explícita. Yo no pido credenciales ni creo recursos.
3. La guía manual (`docs/aws-deployment.md`) cubre los 13 pasos del brief y se prueba de extremo a extremo antes de darla por buena.
4. No se usan API Gateway, EC2, RDS, NAT Gateway ni Bedrock en la fase 1.

## R13. Calidad y documentación

Criterios de aceptación:
1. Existe una matriz QA con QA-01 a QA-16, cada una con PASS, FAIL o BLOCKED y su evidencia.
2. Los defectos conocidos y las limitaciones quedan documentados.
3. Documentación final: `README.md`, `JUDGES.md`, `docs/architecture.md`, `docs/aws-deployment.md`, `docs/testing.md`, `docs/privacy.md`. El README incluye un diagrama Mermaid.
4. Cada afirmación se etiqueta como implementada y probada, implementada y no probada, pendiente o hipótesis.

## R14. Arrastrar alimentos a la nevera o a la alacena (D-06)

**Historia:** Como usuario, busco un alimento, lo arrastro a la nevera o a la alacena y MeFood lo recuerda en ese lugar.

Criterios de aceptación:
1. Escribir en el campo de búsqueda filtra el catálogo por nombre y muestra el icono (emoji) de cada coincidencia. Con el campo vacío se muestran los accesos rápidos de hoy.
2. Un alimento se puede arrastrar desde su ficha hasta la escena 3D. Soltarlo sobre la nevera, el cajón de verduras o un alimento de la nevera lo guarda en la nevera. Soltarlo sobre la alacena o un alimento de la alacena lo guarda en la alacena.
3. El alimento se incorpora al inventario de la zona de destino, se reorganiza con la lógica FIFO existente, se guarda en `localStorage` y se muestra con la animación y el enfoque de cámara que ya tiene la acción de agregar.
4. Si el destino no corresponde al alimento (por ejemplo, yogur en la alacena), no se guarda nada y MeFood explica por qué. Las duraciones del catálogo suponen su lugar natural de guardado.
5. Un alimento que no está en el catálogo se puede guardar en cualquiera de los dos destinos. Queda con duración genérica y se avisa de ello.
6. El gesto de arrastrar un alimento no mueve la cámara. El arrastre empieza en la ficha del alimento, fuera del lienzo 3D, y el lienzo no recibe esos eventos. Arrastrar sobre el lienzo sigue girando la cámara como hoy.
7. En pantallas táctiles funciona con un arrastre vertical desde la ficha. El movimiento horizontal sigue desplazando la fila de fichas.
8. **Alternativa accesible sin arrastre:** tocar o activar con el teclado una ficha la selecciona y muestra los destinos «Nevera» y «Alacena». Elegir uno guarda el alimento. Escape cancela. El foco pasa al destino recomendado. El destino incompatible se anuncia con `aria-disabled` y el motivo.
9. Durante el arrastre se muestra el alimento junto al puntero con el destino que se alcanzaría o el motivo del rechazo. No se añaden objetos a la escena 3D.
10. Escribir texto y pulsar «Guardar» sigue guardando el alimento en su zona natural, como hoy.
11. No se envía ninguna petición de red en ninguno de estos flujos.
12. Seleccionar un alimento no cambia la altura de `#bottom-col`: la barra de destinos ocupa el lugar de la fila de fichas. Así el reencuadre automático de la cámara no se dispara.

## R15. Coincidencia estricta de productos (corrección de `findProduct`)

**Historia:** Como usuario, no quiero que MeFood me asigne en silencio las propiedades de otro alimento.

Criterios de aceptación:
1. Un nombre escrito hereda las propiedades de un producto del catálogo solo si coincide, sin mayúsculas ni tildes, con su nombre, con un alias de sinónimo verdadero, o con el plural o singular de cualquiera de los dos.
2. «Papaya» no se reconoce como «Papa». «Leche de almendras» no se reconoce como «Leche». «Queso crema» no se reconoce como «Queso». «Pepinillos» no se reconoce como «Pepino». Ninguna coincidencia parcial hereda duraciones.
3. Un nombre no reconocido recibe el producto genérico y MeFood avisa en el mensaje de confirmación.
4. Se retiran los alias ambiguos: `perejil` (otra hierba), `platano` (banana o plátano macho según el país) y `pan` (genérico, distinto del pan tajado envasado). Se conservan `palta`, `yogurt` y `huevo`.
5. Un nombre reconocido se guarda con el nombre canónico del catálogo («manzanas» se guarda como «Manzana»), para que agrupe con las unidades existentes en FIFO y para que la fuente de una regla futura coincida exactamente.
6. Las duraciones del catálogo no cambian. Una prueba compara el catálogo nuevo con el de la copia del original.
7. Los ítems ya guardados no se migran. Un ítem guardado como «Papaya» con duraciones de «Papa» las conserva, y queda documentado como limitación.
8. Pruebas unitarias garantizan que ningún texto hereda propiedades de un producto distinto del que nombra.

## R16. Pruebas automatizadas y verificación visual (D-11)

Criterios de aceptación:
1. Playwright es una dependencia de desarrollo (`devDependencies`). No hay dependencias de ejecución. El sitio sigue siendo estático y sin build.
2. Las pruebas usan Google Chrome instalado (`channel: 'chrome'`), sin descargar navegadores.
3. Pruebas unitarias con `node --test`: catálogo y búsqueda de productos.
4. Pruebas E2E con Playwright para los flujos críticos: carga 3D, identidad, expresiones, persistencia, compatibilidad con el inventario de la versión original, FIFO, búsqueda, arrastre, selección accesible y ausencia de peticiones con datos.
5. Existe una guía para ejecutarlas en local (`docs/testing.md`).
6. Existen listas de comprobación manual para la apariencia de Three.js y el responsive, con las capturas de antes y después.
7. Las pruebas que dependen de la red (CDN de Three.js) lo declaran.

## R17. Indicador del estado de las reglas (D-02, aprobada)

**Historia:** Como usuario, veo de un vistazo si las duraciones vienen de reglas verificadas o del catálogo local.

Criterios de aceptación:
1. ~~El indicador está justo debajo del eslogan.~~ **Cambiado por el propietario (2026-12-14):** el indicador está en el **pie del panel inferior**, en la fila del panel plegable «Demo» (`#demo-panel > summary`), discreto y legible.
2. Muestra «Modo local» al arrancar y mientras no haya reglas aplicadas. Muestra «Reglas: AWS» **solo después** de recibir, validar y aplicar al menos una regla.
3. Cualquier fallo (red, tiempo agotado, HTTP distinto de 200, tipo o JSON inválido, sin reglas válidas, sin productos coincidentes) deja «Modo local». Una respuesta que llega después de los 3,5 s se ignora.
4. A 360 px (y en los demás tamaños) permanece en esa fila, sin solapar «▸ Demo», sin cortarse y sin desbordar, tanto con «Modo local» como con «Reglas: AWS». Cubierto por QA-20.
5. La cabecera rediseñada por el propietario ocupa más: barra superior 64,6 → 133,3 px y panel inferior 267 → 249 px frente al original. La escala de la cocina 3D es ×1,000 en pantallas estrechas y **×0,903 en 1280×800** (un 10 % más pequeña). La estética y la geometría de la escena no cambian. Una prueba fija esas medidas para detectar que se encoja más.
6. Seleccionar o cerrar un alimento no cambia la altura del panel más de lo que lo hacía el original (10 px), para que la cámara no se reencuadre.

## R18. Reglas verificadas sobre el inventario existente (D-03, aprobada)

**Historia:** Como usuario, quiero que lo que ya guardé se beneficie de las reglas verificadas sin perder nada.

Criterios de aceptación:
1. Las reglas se aplican a los ítems guardados solo con **coincidencia exacta** entre el nombre del ítem y el producto canónico (sin tildes ni mayúsculas). No hay coincidencia aproximada: «Papaya», «Papas», «Manzanas» o «Leche de almendras» no reciben la regla de otro producto.
2. Solo cambian campos derivados de la regla: `shelfLife`, `daysAfterOpen`, `refrigerateOnOpen` y `canOpen`.
3. Se conservan intactos: `id`, `name`, `zone`, `row`, `pinned`, `daysStored` (fecha de incorporación), `openedAt` (fecha de apertura), `emoji`, `shape`, `color`, `type`, el orden y la cantidad de ítems. No se reinician fechas ni contadores.
4. Un campo se actualiza solo si su valor es el que ofrecía el catálogo local o el de la última regla aplicada. Cualquier otro valor se considera personalizado y se conserva.
5. Un alimento ya abierto conserva `canOpen` y no queda con 0 días tras abrir.
6. La fuente, la URL y la nota **no se guardan en los registros**: se derivan al mostrar el inspector, por coincidencia exacta con la regla de la sesión. El formato de `fridgi-pancho-v2` no cambia. Un ítem con valores personalizados no muestra la fuente.
7. La actualización es idempotente. Una regla posterior vuelve a actualizar lo aplicado antes, pero no lo personalizado.
8. Para cumplir 7 se guarda, en una **clave aparte** (`mefood-reglas-aplicadas-v1`), un resumen de los valores de la última regla aplicada (sin ids, fechas ni nombres de alimentos del usuario). `fridgi-pancho-v2` no se toca. Sin reglas aplicadas, esa clave no existe.
9. `js/reglas.js` (el que usa la red) no recibe ni importa el inventario. La actualización de ítems vive en `js/inventario.js`, sin red ni almacenamiento.
10. Pruebas de regresión demuestran la actualización sin pérdida de información (unitarias y de navegador, con un inventario creado por el HTML original).

## R19. Obtención y revisión de las reglas de FoodKeeper (proceso manual)

Criterios de aceptación:
1. El archivo `https://www.fsis.usda.gov/shared/data/ES/foodkeeper.json` se descarga **a mano con el navegador** y se guarda **fuera del repositorio**. No se automatiza la descarga ni se eluden controles de acceso (el servidor devuelve 403 a scripts).
2. Con el archivo disponible se revisan las coincidencias producto por producto con el catálogo local y se construye `data/reglas.json` con valores y fuentes verificados por una persona, con el campo `consultado`.
3. **Hecho el 2026-12-14:** el archivo era la versión interna 128 del 2018-09-06 (no una edición de 2025). Se generó `data/reglas.json` con **14 reglas para 12 productos**, solo las aprobadas por el propietario. Los otros 10 productos pendientes y Huevos no tienen regla numérica. Detalle en `docs/revision-foodkeeper.md`.
4. Las asociaciones por confirmar (R22.8) quedaron **confirmadas por el propietario el 2026-12-14**. Sigue abierta una advertencia sobre refrigerar el pan (R22.9).

## R20. Reglas por producto y condición de almacenamiento (D-14, aprobada)

**Historia:** Como usuario, quiero que la duración dependa de dónde guardo el alimento.

Criterios de aceptación:
1. Una regla es **un producto en una condición** (`ambiente` o `refrigerado`; `congelado` admitido por el contrato). La clave propuesta en DynamoDB es `producto` (partición) + `condicion` (orden).
2. La condición de un alimento guardado sale de su zona: despensa = `ambiente`; nevera y cajón de verduras = `refrigerado`.
3. Una regla se aplica a un ítem solo si coinciden el **producto canónico** (sin fuzzy) y la **condición**. Si no coincide, se conserva el valor local.
4. Excepción acotada: un alimento **abierto** que su regla manda refrigerar (mermelada, pan) y que ya está en el frío usa la regla de su condición de cierre, porque esa misma regla describe lo que ocurre tras abrir.
5. Cebolla y papa son de **despensa por defecto** para alimentos nuevos, y también pueden guardarse en el cajón frío (destino alterno), donde usan su regla refrigerada. Los inventarios existentes conservan su ubicación; no se mueve nada.
6. Los valores locales del catálogo no cambian (los de cebolla y papa siguen siendo 20 días); solo cambia su zona por defecto.
7. Mermelada y pan tajado guardan en **un solo registro** el valor cerrado (despensa) y el de después de abrir (refrigerado).

## R21. Contexto regional y productos sensibles (D-15, aprobada)

**Historia:** Como usuario colombiano, no quiero que MeFood me aplique sin más una recomendación pensada para otro país.

Criterios de aceptación:
1. Toda regla declara su `jurisdiccion` (código de país). Las de FoodKeeper son `US`.
2. Un producto del catálogo puede declarar `contextoRegional` (`jurisdiccion` + `variante`). Hoy solo **Huevos**: `CO`, «huevo fresco con cáscara».
3. A un producto con contexto regional solo se le aplican reglas de **esa misma jurisdicción y variante**. Una regla `US`, sin jurisdicción, de otro país o de otra variante **se ignora**, tanto en el catálogo como en los ítems guardados y en los nuevos.
4. El validador y el cargador **rechazan publicar** una regla de otra jurisdicción para un producto con contexto regional.
5. **Huevos no tiene ninguna regla numérica publicada.** La aprobación anterior (21 días, FoodKeeper) queda **retirada**. Se espera una regla local específica, validada, que priorice el empaque y el productor.
6. El inspector de Huevos muestra «Sin fuente verificada · guíate por el empaque o el productor».
7. «Huevos» es el huevo fresco con cáscara. Los ovoproductos son otros alimentos y no están cubiertos.
8. La documentación distingue calidad, frescura y seguridad alimentaria (R4.7) y registra la decisión en `docs/huevos-contexto-regional.md`.
9. **Pendiente de decisión:** el valor local de 21 días de Huevos (sin fuente) sigue alimentando FIFO y los avisos. Quitarlo exige cambiar el formato de los registros.

## R22. Procedencia de cada regla (D-04, aprobada)

Criterios de aceptación:
1. Cada regla conserva: `sourceRecordId`, `sourceRecordName`, `sourceField`, `sourceRange`, `sourceMetric`, `sourceVersion`, `sourceDataDate`, `conversionMethod`, `sourceMatch`, `fuente`, `url` y `consultado`. Las reglas con valor tras abrir añaden `sourceFieldAfterOpen`, `sourceRangeAfterOpen` y `sourceMetricAfterOpen`.
2. **Conversión (D-04):** extremo inferior del rango; 1 semana = 7 días, 1 mes = 30 días, 1 año = 365 días. Se conservan el rango y la unidad originales y el método. Los valores cualitativos («Cuando Madure», «Fecha de uso») **no se convierten en números**.
3. La URL de cada regla es la **página del conjunto de datos**. No se inventan URLs por producto: el ID del registro y la columna identifican el dato.
4. Dataset: USDA FSIS FoodKeeper, versión interna 128, fecha interna 2018-09-06, revisado el 2026-12-14, <https://catalog.data.gov/dataset/fsis-foodkeeper-data>.
5. Se documenta que Data.gov muestra una actualización del catálogo en 2025 pero el archivo es de 2018. **No se describe como una edición de 2025.**
6. La interpretación de «DOP» como *Date of Purchase* se registra como interpretación corroborada externamente, **pendiente de confirmación en la documentación oficial de FSIS**.
7. El script reproducible verifica cada asociación producto-fila (la fila debe nombrar al producto; si hay otras filas candidatas debe existir una decisión registrada) y aborta sin escribir si falla. Informa cuándo el valor depende de la fila elegida.
8. **Asociaciones confirmadas por el propietario el 2026-12-14:** Pan tajado se mantiene en 14 días (fila 195, pan de molde comercial; la 461 es pan integral y da 3 días: criterio del propietario, no del archivo) y Espinaca en 3 días (fila 291; la 415 coincide en el número pero cuenta desde la fecha de la bolsa). Cebolla seca y Zanahoria regular dependen de la presentación elegida y esa elección está registrada.
9. **Advertencia abierta (no cambia números):** las filas 460 y 461 aconsejan no refrigerar el pan (se seca y se pone rancio), y la regla de Pan tajado manda el pan abierto a la nevera (`refrigerateOnOpen`), como indica la fila 195. Es un asunto de calidad. Decisión del propietario pendiente.

## Fuera de alcance en la fase 1

- Registro, autenticación o perfiles de usuario.
- Cualquier dato personal en AWS.
- Amazon Bedrock y el botón «¿Qué como hoy?» presentado como IA.
- API Gateway, EC2, RDS, NAT Gateway.
- Reconstruir o rediseñar la escena 3D, o añadirle objetos de resalte para el arrastre.
- Migrar ítems guardados con duraciones heredadas por error.
- Cualquier operación de git que modifique el repositorio (C-03).
- Desplegar recursos AWS (C-05).
