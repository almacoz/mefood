# Para el jurado · MeFood

**Tu cocina con memoria.** MeFood es la mascota que recuerda qué guardaste, desde cuándo y qué conviene consumir primero.

**🔗 Demo pública: <https://mefood.amplify.app/>**

## Qué ver en 2 minutos

1. Abre la [demo](https://mefood.amplify.app/). La cocina 3D muestra una alacena, una nevera y un cajón de verduras.
2. MeFood (arriba) avisa de lo que está vencido o por vencer y cambia de cara.
3. Escribe «pan» en el buscador, arrastra la ficha 🍞 a la alacena. Prueba con 🥛 leche: MeFood explica por qué no va en la alacena.
4. En el móvil, o con el teclado, toca la ficha y elige el destino.
5. Toca un alimento para ver su inspector. Pulsa «+1 Día» y mira cómo cambia el orden FIFO.

## Qué es real y qué no (a 2026-12-14)

| | Estado |
| --- | --- |
| App 3D con FIFO, inspector, persistencia local, arrastrar alimentos | Funciona y tiene pruebas automatizadas |
| Despliegue en AWS | **Amplify (sitio público), Lambda, Function URL y DynamoDB desplegados** (us-east-2) y verificados por el propietario (QA-08). El backend también está probado localmente con un DynamoDB simulado |
| Reglas de conservación con fuente verificable | **14 reglas para 12 productos** (FoodKeeper v128, 2018), cargadas en la tabla. Huevos y diez productos más no tienen regla. No se inventó ningún dato |
| IA / Bedrock | **No hay IA.** No se presenta nada como IA. |

## Decisiones que conviene conocer

- **Privacidad por diseño:** el inventario nunca sale del navegador. No hay cuentas. La única petición a AWS es un `GET` sin datos. Hay pruebas que lo comprueban.
- **Contexto regional:** una recomendación de EE. UU. no se aplica automáticamente a productos cuya conservación depende de la región. Los huevos lo ilustran: lavado y refrigeración al vender distintos, y vida útil definida por el productor. MeFood remite al empaque en lugar de inventar una cifra.
- **Honestidad de datos:** una duración sin fuente se muestra como «Sin fuente verificada». Las duraciones son referencias de frescura, no garantías de seguridad alimentaria.
- **Un error corregido:** el original reconocía «Papaya» como «Papa» (20 días en vez de 5). Ahora solo se reconocen nombres, sinónimos exactos y plurales, con pruebas que lo garantizan.
- **Compatibilidad:** los inventarios guardados con la versión anterior siguen funcionando. Una prueba lo comprueba con el HTML original.

## Servicios AWS previstos

Amplify Hosting, Lambda con Function URL, DynamoDB y CloudWatch Logs, en `us-east-2`. Sin API Gateway, EC2, RDS ni NAT Gateway. Guía manual: [docs/aws-deployment.md](docs/aws-deployment.md) (borrador sin ejecutar).

## Limitaciones

Ver [README.md](README.md#limitaciones-conocidas) y [docs/testing.md](docs/testing.md).
