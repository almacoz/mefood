# MeFood · Una cocina con memoria, en casa o en tu negocio

**La comida se bota porque nos enteramos tarde de que se va a dañar.** MeFood te dice cuánta plata está en riesgo antes de perderla y qué usar primero.

| | |
| --- | --- |
| **Demo para negocios (la principal)** | <https://mefood.amplify.app/negocio.html> |
| **Modo hogar** | <https://mefood.amplify.app/> |
| **Reto** | Reto 2: Inteligencia de Datos · Hackathon AWS desde Cero 2026 |
| **Pregunta que responde** | ¿Cuánta plata voy a botar y qué hago primero? |

## En una frase

Anotas lo que guardas (producto, cantidad, costo y fecha de vencimiento) y MeFood te dice **qué se alcanza a usar, qué se va a perder y cuánto dinero representa**, con alertas para lo urgente.

## El problema

El desperdicio de comida ocurre en todas las cocinas, las de las casas y las de los negocios. En 2022 el mundo desperdició unas 1.050 millones de toneladas de comida: cerca del 60 % salió de los hogares y 290 millones de toneladas (28 %) del servicio de comidas, es decir, restaurantes y similares ([UNEP Food Waste Index 2024](https://wedocs.unep.org/bitstream/handle/20.500.11822/45275/Food-Waste-Index-2024-key-messages.pdf?sequence=8)). En Colombia se pierden o desperdician 9,76 millones de toneladas al año en toda la cadena ([DNP, 2016](https://www.minsalud.gov.co/sites/rid/Lists/BibliotecaDigital/RIDE/INEC/IGUB/perdida-y-desperdicio-de-alimentos-en-colombia-2016.pdf?ID=18402)).

Hay una causa que se repite en casa y en el negocio: **nadie recuerda qué vence primero.** De ahí nace MeFood.

En un negocio el golpe es más fuerte, porque cada producto perdido es plata que no vuelve. Por eso la demo principal está pensada para ahí.

**Ejemplo:** María administra la cocina de un restaurante pequeño (personaje ilustrativo). Se entera de que la fresa se dañó cuando ya va para la caneca. Con MeFood lo habría visto días antes.

## Qué hace

1. **Recibe tus lotes.** Un lote es una compra de un producto: qué es, cuántas unidades, cuánto costó, cuándo vence y cuánto se consume por día.
2. **Calcula qué se alcanza a usar** (gastando primero lo que vence antes) y **cuánto dinero queda en riesgo**.
3. **Alerta lo urgente y lo vencido.**
4. **Si lo pides**, una IA (Amazon Bedrock) redacta recomendaciones de prevención, riesgo y gasto.
5. **«Demo: pasa el tiempo»** avanza los días y muestra la pérdida acumulada si no se cambia nada.

**Modo hogar:** la misma lógica funciona en una casa, como una cocina 3D que recuerda qué guardaste y qué consumir primero (<https://mefood.amplify.app/>).

## Pruébalo en 1 minuto

1. Abre la [demo para negocios](https://mefood.amplify.app/negocio.html). Ya trae datos de ejemplo.
2. Mira la lista priorizada y el dinero en riesgo.
3. Pulsa **«Demo: pasa el tiempo»** para ver cuánto se pierde si no se actúa.
4. Pide la recomendación para ver el texto que redacta la IA.

> Los datos son **sintéticos** (de un restaurante ficticio). Las cifras son una **proyección** a partir del consumo que se declara: no son una predicción ni un ahorro logrado.

## ¿Funciona? Evidencia, con sus límites

Medimos cuánto valor vence sin usarse en el ejemplo (sin contar lo que ya estaba vencido). Se reproduce con `node scripts/comparar.mjs`.

| Escenario | En riesgo (COP) | Qué significa |
| --- | --- | --- |
| **MeFood:** usar primero lo que vence antes | 141.000 | Lo que proyecta la app |
| Referencia: usar primero lo que vence último | 180.000 | El peor orden posible, para comparar |
| Consumo real **20 % menor** que el declarado | 204.000 | Si el negocio vende menos de lo que dijo |
| Consumo real 20 % mayor | 96.800 | Si vende más de lo que dijo |

**Cómo leerlo:** en este ejemplo, usar primero lo que vence antes deja en riesgo 141.000 COP, frente a 180.000 con el peor orden.

**Dónde falla (lo decimos nosotros):**
- Todo depende del consumo declarado. Si se consume 20 % menos, en la simulación la pérdida es 45 % mayor que la proyectada.
- Si cada producto tiene un solo lote, cambiar el orden no ahorra nada.
- La referencia es el peor caso, no el promedio de un restaurante.
- **No hemos medido con datos de un restaurante real.**

## Cómo está construido (AWS)

```mermaid
flowchart LR
    GH[GitHub] --> AMP[Amplify Hosting]
    AMP --> WEB[Navegador]
    WEB -- reglas de conservación --> L1[Lambda de reglas] --> DDB[(DynamoDB)]
    WEB -- nombre y días --> L2[Lambda asistente] --> BR[Amazon Bedrock<br/>Nova Lite]
```

| Servicio | Para qué sirve aquí |
| --- | --- |
| Amplify Hosting | Publica el sitio con cada push a `main` |
| Lambda (con Function URL) | Una entrega las reglas de conservación; otra llama al asistente de IA |
| DynamoDB | Guarda 14 reglas de conservación, con fuente, para 12 productos |
| Amazon Bedrock (Nova Lite) | Redacta la recomendación en texto |
| IAM y CloudWatch Logs | Permisos acotados por función y registro de errores |

Región `us-east-2`.

## Decisiones de diseño

- **Los números los calcula el código, no la IA.** El riesgo y la prioridad salen de reglas fijas, así que son reproducibles. La IA solo redacta.
- **Si la IA falla, la app sigue funcionando.** Queda la lista priorizada.
- **Bajo consumo de recursos.** El modelo se llama solo cuando el usuario pide la recomendación.
- **Sin servidores que mantener.** Sitio estático, funciones bajo demanda y DynamoDB.

## Retos que encontramos

- Bedrock negó el acceso mientras AWS verificaba la cuenta.
- La primera llamada a la Lambda de reglas tardaba más que el tiempo de espera de la app («arranque en frío»).
- El modelo proponía productos que no estaban en el inventario. Ahora recibe instrucciones más estrictas y la prioridad se calcula en código.

## Privacidad

- No hay cuentas ni registro.
- El inventario se guarda **solo en tu navegador** (`localStorage`).
- Al pedir una recomendación se envían únicamente el modo (casa o negocio), los **nombres de producto** y los **días restantes**. Nunca cantidades ni costos.

## Límites

- La recomendación la escribe un modelo de IA: hay que revisarla, y no reemplaza las normas sanitarias.
- Las duraciones de conservación son referencias de frescura de [FoodKeeper (USDA FSIS)](https://catalog.data.gov/dataset/fsis-foodkeeper-data), versión 128 de 2018. No garantizan seguridad alimentaria.
- Los lotes no se sincronizan entre dispositivos.
- Las Function URLs son públicas; CORS no es control de acceso.

## Próximos pasos

1. Abrirla a negocios y personas, y probar IA local y aprendizaje automático que aprenda del consumo real de cada uno (Bajo la premisa de sistemas inteligentes para todos)
2. Conectar ventas y facturas para que el consumo se calcule solo, sin digitarlo.
3. Hardware que convierta cualquier nevera en un seguimiento en vivo mediante monitoreo.


## Ejecutar en local

```bash
python3 -m http.server 4173 --bind 127.0.0.1   # abre http://127.0.0.1:4173/negocio.html
```

Pruebas unitarias: `node --test "tests/unit/**/*.test.js"`. El archivo `config.js` apunta a las funciones reales en AWS, que solo aceptan el sitio publicado y esa dirección local.

Todas las pruebas: `npm test` (rápido, ~1 min: unitarias y 6 pruebas de humo en navegador) y `npm run test:completo` (todo, ~10 min; pesada porque dibuja WebGL por software). Las de navegador **no llaman a AWS**: usan su propio servidor con `API_URL` vacía.
Más detalle: [arquitectura](docs/architecture.md) · [despliegue](docs/aws-deployment.md) · [privacidad](docs/privacy.md) · [pruebas](docs/testing.md)

## Licencia

© 2026 Alex. Todos los derechos reservados. Ver [LICENSE](LICENSE).
