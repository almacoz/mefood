# Revisión de reglas de FoodKeeper (USDA/FSIS)

> Generado por `scripts/revisar_foodkeeper.py` a partir de un `foodkeeper.json` descargado con el navegador. **El archivo original no se publica** (`.gitignore`). Aprobado por el propietario el 2026-12-14. No hay recursos AWS creados.

## Procedencia

- Dataset: **USDA FSIS FoodKeeper**
- Versión interna del archivo: **128** · fecha interna: **2018-09-06** (`FMA-Data-v128.xlsx`)
- Fecha de revisión del conjunto: **2026-12-14**
- Referencia (página del conjunto de datos): <https://catalog.data.gov/dataset/fsis-foodkeeper-data>
- No se inventan URLs por producto. La página del conjunto es la referencia; el **ID de registro más el nombre de la columna** identifican el dato concreto dentro del archivo.
- Data.gov muestra una actualización del catálogo en 2025, pero el archivo descargado contiene internamente la versión 128 de 2018-09-06. No es una edición de 2025.
- El prefijo DOP de las columnas se interpreta como Date of Purchase (desde la fecha de compra). Es una interpretación corroborada externamente, pendiente de confirmación en la documentación oficial de FSIS.
- Son recomendaciones de EE. UU. (jurisdiccion US). No se aplican automáticamente a productos con contexto regional (p. ej. Huevos, Colombia).
- Política de conversión (D-04, aprobada): extremo inferior del rango; 1 semana = 7 días, 1 mes = 30 días, 1 año = 365 días. Valores cualitativos no se convierten.

## Reglas aprobadas

**14 reglas para 12 productos**, con la clave propuesta (producto, condición). Un producto puede tener varias condiciones (cebolla y papa: despensa y refrigerado).

| Producto | Condición | Días | Registro y columna | Rango original | Conversión | Tras abrir | Asociación |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Manzana | refrigerado | **28** | 248 · Manzanas · `DOP_Refrigerate` | 4-6 Semanas | 4 Semanas × 7 = 28 días | — | exacta |
| Pepino | refrigerado | **4** | 283 · Pepinos · `DOP_Refrigerate` | 4-6 Días | 4 Días × 1 = 4 días | — | exacta |
| Fresa | refrigerado | **2** | 481 · fresas, fresón, frutilla · `DOP_Refrigerate` | 2-3 Días | 2 Días × 1 = 2 días | — | exacta |
| Mermelada | ambiente | **180** | 347 · Mermeladas, jaleas, preservas de fruta · `DOP_Pantry` | 6-18 Meses | 6 Meses × 30 = 180 días | 6-12 Meses → 180 d (`Refrigerate_After_Opening`) | agrupada |
| Cebolla | ambiente | **30** | 294 · Cebolla · Seca · `DOP_Pantry` | 1 Meses | 1 Meses × 30 = 30 días | — | exacta |
| Cebolla | refrigerado | **60** | 294 · Cebolla · Seca · `DOP_Refrigerate` | 2 Meses | 2 Meses × 30 = 60 días | — | exacta |
| Papa | ambiente | **30** | 297 · Papas · `DOP_Pantry` | 1-2 Meses | 1 Meses × 30 = 30 días | — | exacta |
| Papa | refrigerado | **7** | 297 · Papas · `DOP_Refrigerate` | 1-2 Semanas | 1 Semanas × 7 = 7 días | — | exacta |
| Zanahoria | refrigerado | **14** | 279 · Zanahorias, chirivía · `DOP_Refrigerate` | 2-3 Semanas | 2 Semanas × 7 = 14 días | — | agrupada |
| Brócoli | refrigerado | **3** | 276 · Brócoli y Grelo (Brócoli Raab o rapini) · `DOP_Refrigerate` | 3-5 Días | 3 Días × 1 = 3 días | — | agrupada |
| Limón | refrigerado | **10** | 256 · Frutas cítricas · Limón, Lima, Naranja, Toronja, Mandarin , Clementinas · `DOP_Refrigerate` | 10-21 Días | 10 Días × 1 = 10 días | — | agrupada |
| Naranja | refrigerado | **10** | 256 · Frutas cítricas · Limón, Lima, Naranja, Toronja, Mandarin , Clementinas · `DOP_Refrigerate` | 10-21 Días | 10 Días × 1 = 10 días | — | agrupada |
| Espinaca | refrigerado | **3** | 291 · Lechuga · Hojas, espinacas · `DOP_Refrigerate` | 3-7 Días | 3 Días × 1 = 3 días | — | agrupada |
| Pan tajado | ambiente | **14** | 195 · Productos de pan, comerciales · Incluyendo pan de molde, pan sin levadura, rollos y panecilloss · `DOP_Pantry` | 14-18 Días | 14 Días × 1 = 14 días | 2-3 Semanas → 14 d (`Refrigerate_After_Opening`) | agrupada |

Las duraciones se aplican **únicamente** cuando la condición de la regla coincide con la condición de almacenamiento del alimento (despensa = ambiente; nevera y cajón de verduras = refrigerado). Si no coincide, se conserva el valor local. Las asociaciones agrupadas conservan su observación de procedencia en `nota`.

## Verificación de asociaciones (ambigüedad)

Una asociación se acepta solo si **la fila nombra al producto** (en el nombre o en el subtítulo) y, cuando hay otras filas candidatas, **existe una decisión registrada** que explica la elección. El script aborta sin escribir nada si algo de esto falla.

| Producto | Fila elegida | Nombra al producto en | Otras filas candidatas con días (misma condición) | ¿El valor depende de la elección? | Resolución |
| --- | --- | --- | --- | --- | --- |
| Manzana | 248 · Manzanas | nombre | ninguna | no | Fila «Manzanas» (fruta fresca). Se descartan las filas de derivados y otras presentaciones (jugos, salsas, extractos, enlatados, mezclas). |
| Pepino | 283 · Pepinos | nombre | ninguna | no | Fila «Pepinos» (fresco). Se descartan las filas de derivados y otras presentaciones (jugos, salsas, extractos, enlatados, mezclas). |
| Fresa | 481 · fresas, fresón, frutilla | nombre | ninguna | no | La fila nombra sinónimos de la misma fruta («fresas, fresón, frutilla»). Se descartan las filas de derivados y otras presentaciones (jugos, salsas, extractos, enlatados, mezclas). |
| Mermelada | 347 · Mermeladas, jaleas, preservas de fruta | nombre | ninguna | no | Fila única que incluye mermelada. Cerrado en despensa; tras abrir, refrigerar. |
| Cebolla | 294 · Cebolla · Seca | nombre | 295 Cebolla · Cebollas verdes o cebollines (ambiente, `DOP_Pantry`): **30 d** (igual); 295 Cebolla · Cebollas verdes o cebollines (refrigerado, `DOP_Refrigerate`): **7 d** | **sí** | Aprobada «Cebolla seca» (id 294). La fila 295 es cebolla verde/cebollín y la 475 es cebolla en polvo: otros productos. |
| Papa | 297 · Papas | nombre | ninguna | no | Papa fresca (id 297, «Productos Frescos»). Se descartan congeladas, fritas, instantáneas y ensalada de papas. |
| Zanahoria | 279 · Zanahorias, chirivía | nombre | 491 Mini zanahorias (refrigerado, `DOP_Refrigerate`): **28 d** | **sí** | Se descartan «Mini zanahorias» (id 491) y el jugo de zanahoria (id 538): otras presentaciones. |
| Brócoli | 276 · Brócoli y Grelo (Brócoli Raab o rapini) | nombre | ninguna | no | Única fila de brócoli fresco. |
| Limón | 256 · Frutas cítricas · Limón, Lima, Naranja, Toronja, Mandarin , Clementinas | subtítulo | ninguna | no | La fila «Frutas cítricas» nombra expresamente el limón. Se descartan jugos y extractos. |
| Naranja | 256 · Frutas cítricas · Limón, Lima, Naranja, Toronja, Mandarin , Clementinas | subtítulo | ninguna | no | La fila «Frutas cítricas» nombra expresamente la naranja. Se descartan los jugos (ids 455–457). |
| Espinaca | 291 · Lechuga · Hojas, espinacas | subtítulo | 415 Bolsa de Vegetales · hojas, espinacas, lechuga, etc. (refrigerado, `Refrigerate`): **3 d** (igual) | no | La fila 291 nombra espinacas (subtítulo y palabra clave «spinach»). Se descarta la 415 «Bolsa de Vegetales» (verdura embolsada, otro producto). |
| Pan tajado | 195 · Productos de pan, comerciales · Incluyendo pan de molde, pan sin levadura, rollos y panecilloss | nombre | 460 Pan integral · Hecho en casa, casero (ambiente, `Pantry`): **3 d**; 461 Pan integral · Horneado comercialmente , rebanado (ambiente, `Pantry`): **3 d**; 574 Pan · Hecho en casa (ambiente, `Pantry`): **3 d** | **sí** | Pan comercial de molde (id 195). Se descartan pan integral (460, 461), pan casero (574), pan rallado (643) y mezclas. |

**Resultado.** El valor depende de la fila elegida en: Cebolla, Zanahoria, Pan tajado. En cada caso la elección está registrada como decisión del propietario (arriba).

**Asociaciones confirmadas por el propietario (2026-12-14):**

- **Espinaca**: Confirmado por el propietario (2026-12-14): se mantiene en 3 días con la fila 291. La fila 415 (verdura embolsada) también da 3 días como extremo inferior, pero sus 3–5 días cuentan desde la fecha impresa en la bolsa, no desde la compra: coincide el número, no la base, así que no es una segunda fuente del mismo dato.
- **Pan tajado**: Confirmado por el propietario (2026-12-14): se mantiene Pan tajado en 14 días. Criterio del propietario: la fila 195 es pan de molde comercial y la 461 es pan integral. El archivo no atribuye la diferencia a ese motivo (solo dice que el pan casero dura menos por la falta de conservantes): es un juicio del propietario, no un dato de FoodKeeper.

**Advertencias abiertas (no cambian ningún número):**

- **Pan tajado**: Abierta: las filas 461 y 460 aconsejan NO refrigerar el pan (se seca y se pone rancio). La 195, la que usa la regla, da 2–3 semanas refrigerado tras abrir, y por eso la regla tiene `refrigerateOnOpen` verdadero: MeFood mueve el pan abierto a la nevera. Es un asunto de calidad, no de seguridad. Pendiente de decisión del propietario.

## Retirada: Huevos (contexto regional)

**La aprobación anterior de Huevos = 21 días refrigerados queda retirada** (2026-12-14). No se publica ninguna regla numérica de FoodKeeper para Huevos.

- Dato de FoodKeeper que NO se publica: registro 21 «Huevos · En el cascarón», columna `DOP_Refrigerate`: 3-5 Semanas (jurisdicción US).
- Motivo: son prácticas de EE. UU. (huevo comercial lavado y sanitizado, refrigerado en la distribución), distintas de otras regiones. En Colombia hay recomendaciones locales con matices y la vida útil la define el productor o proveedor. Detalle en `docs/huevos-contexto-regional.md`.
- Modelo: Huevos es un producto con `contextoRegional` (`CO`, «huevo fresco con cáscara»). Una regla solo se aplica a él si declara esa misma jurisdicción y variante. Una regla `US` se ignora y el validador la rechaza.
- Interfaz: Huevos muestra «Sin fuente verificada · guíate por el empaque o el productor».

## Pendientes (sin regla numérica)

Se mantiene el catálogo local y el indicador «Sin fuente verificada».

| Producto | Motivo |
| --- | --- |
| Aguacate | Pendiente por decisión del propietario. FoodKeeper (id 250) indica madurar fuera de la nevera y refrigerar ya maduro. |
| Cilantro | Pendiente por decisión del propietario. |
| Pera | Pendiente. La fila (id 266) agrupa melocotones, nectarinas, ciruelas, peras y zapote. |
| Banano | Pendiente. La fila «Guineos» (id 251, palabra clave Bananas) no es «Plátano» (id 268, Plantains). |
| Lechuga | Pendiente. Hay dos filas: iceberg y romana (id 290) y hojas (id 291), y el catálogo no distingue variedad. |
| Tomate | Sin número publicable: la fila (id 306) solo dice «Cuando madure», un valor cualitativo que no se convierte en días. |
| Leche | Sin número publicable: la fila (id 27) solo dice «Fecha de uso» (use by date). |
| Yogur | Pendiente: la fila (id 33) no trae días tras abrir, y una regla con la apertura vacía sería incompleta. |
| Queso | Pendiente: hay 13 filas por tipo de queso y ninguna representa un «Queso» genérico. |
| Atún | Pendiente: la fila enlatada (id 618) no trae días tras abrir; la de «Paquete» (id 617) es otro envase. |
| Huevos | Retirada por contexto regional (ver arriba). Espera una regla local específica. |

## Reproducir

```bash
python3 scripts/revisar_foodkeeper.py foodkeeper.json --escribir-reglas
python3 scripts/validar_reglas.py
```
