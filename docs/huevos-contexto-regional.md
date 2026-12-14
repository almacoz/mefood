# Huevos: por qué MeFood no publica una duración automática

**Decisión (2026-12-14).** Se retira la aprobación de «Huevos = 21 días refrigerados» tomada de FoodKeeper. MeFood **no publica ninguna regla numérica para huevos** hasta que exista una regla local específica y validada. Mientras tanto, el catálogo local conserva su valor de siempre y la interfaz marca «Sin fuente verificada · guíate por el empaque o el productor».

## Por qué una cifra de USDA no sirve sin más

FoodKeeper es una guía de EE. UU. (jurisdicción `US`). La conservación del huevo depende de prácticas que cambian entre regiones:

| Aspecto | EE. UU. (FoodKeeper) | Colombia (fuentes consultadas) |
| --- | --- | --- |
| Lavado | El huevo comercial se lava y sanitiza | La guía escolar define el «huevo fresco» como el que **no** se ha lavado ni refrigerado. El INS recomienda lavarlo antes de usarlo en el hogar |
| Refrigeración en la venta | Se mantiene refrigerado en la distribución y venta | En la comercialización no suele ir refrigerado; se refrigera al llegar al consumidor |
| En casa | Refrigerar, con un número de semanas | La guía escolar admite temperatura ambiente (12–20 °C) y recomienda refrigerar (0–4 °C) si no se consume pronto. El INS recomienda refrigerar |
| Vida útil | Un rango fijo | «Definida por el productor o proveedor» |

Las dos fuentes colombianas **no coinciden del todo entre sí** (ambiente frente a refrigerar siempre; lavar frente a conservar sin lavar). Esa tensión es la razón por la que no hay una cifra única.

## Fuentes colombianas (indicadas por el propietario)

1. **Instituto Nacional de Salud (INS)**, *Revisión de literatura: Peligros relacionados al consumo de huevo y ovoproductos*, Grupo ERIA, Bogotá, 2019. <https://www.ins.gov.co/BibliotecaDigital/peligros-relacionados-al-consumo-de-huevo-y-ovoproductos.pdf>
   - Es una **revisión de literatura sobre peligros**, no una guía de almacenamiento para consumidores.
   - En el apartado de recomendaciones para consumidores indica refrigerar los huevos en el hogar (no a temperatura ambiente) y respetar la fecha de vencimiento, y menciona un rango de 1 a 10 °C. Menciona también lavarlos antes de usarlos.
   - Habla de un máximo de 25 días **desde la postura** hasta el consumo. MeFood cuenta los días **desde que el usuario guarda** el alimento, no desde la postura. Esa cifra **no es utilizable** como duración.
2. **Alimentos para Aprender** (guía gubernamental, anexo «Calidad e Inocuidad», 2026). <https://www.alimentosparaaprender.gov.co/sites/default/files/2026-01/Anexo%205.%20Calidad%20e%20Inocuidad.pdf>
   - Es una guía técnica para **programas de alimentación escolar**, no para hogares.
   - Para el huevo de gallina fresco indica conservar a temperatura ambiente (12–20 °C), preferiblemente en su cartón original; si no se va a consumir pronto, refrigerar (0–4 °C). La vida útil la **define el productor o proveedor**.

> La URL indicada tenía `%2520` (doble codificación). La descargué también con `%20` y es el mismo documento. Usa la forma con `%20`.

Las lecturas son mías, hechas sobre el texto extraído de los PDF. No sustituyen una revisión de personal experto en inocuidad.

## Qué cambia en MeFood

- **Modelo de reglas.** Cada regla declara `jurisdiccion` (código de país). Un producto del catálogo puede declarar un `contextoRegional` (`jurisdiccion` + `variante`). Hoy solo Huevos: `CO`, «huevo fresco con cáscara».
- **Regla de aplicación.** A un producto con contexto regional solo se le aplican reglas de **esa misma jurisdicción y variante**. Una regla `US`, una sin jurisdicción o de otra variante se **ignora** (no se «adapta»). Está en `js/reglas.js` (`reglaAplicaA`) y se repite en el validador de Python, que además impide publicar una regla de otra jurisdicción para Huevos.
- **Huevos frescos con cáscara y ovoproductos.** El producto «Huevos» del catálogo es el huevo fresco con cáscara. Los ovoproductos (sustitutos de huevo, ponche, yema cruda, huevo cocido, platos con huevo) son otros alimentos y **no están cubiertos** por esta regla ni por FoodKeeper aquí.
- **Prioridad del empaque.** El mensaje del inspector remite a la fecha y las indicaciones del empaque y del productor.
- **Calidad, frescura y seguridad.** Las duraciones de MeFood son referencias de **frescura y calidad**, no garantías de seguridad alimentaria. Para huevos, la seguridad (grietas, suciedad, refrigeración) depende de cómo se haya manejado, no de un número de días.

## Lo que no se resolvió (decisión pendiente)

El catálogo local conserva **21 días** para huevos: es un valor de la versión original de MeFood, **sin fuente**, que alimenta el orden FIFO y los avisos de «vencido». No es una regla de FoodKeeper, pero es un número automático. Opciones:

| Opción | Efecto |
| --- | --- |
| **A. Mantenerlo como referencia local (estado actual)** | La app sigue ordenando y avisando como siempre. Se muestra «Sin fuente verificada · guíate por el empaque o el productor». El aviso «vencido» para huevos sigue basándose en 21 días sin fuente |
| B. Quitar la duración numérica de Huevos | Habría que permitir «sin duración» en los registros (`shelfLife` vacío) y definir cómo se ordena FIFO y qué dice MeFood. **Cambia el formato de lo guardado**: necesita una estrategia de migración aprobada |

Se implementó la opción A porque la B toca el formato de los inventarios. Para que Huevos tenga una regla numérica hará falta una regla local (`CO`) con su propia fuente, y probablemente ampliar el contrato para fuentes que no son tablas (los campos `source*` están pensados para FoodKeeper).
