# MeFood · Tu cocina con memoria

MeFood es una mascota que recuerda por ti qué guardaste en tu cocina, cuándo lo guardaste, cuánto tiempo lleva almacenado y qué conviene consumir primero.

**🔗 Demo pública: <https://mefood.amplify.app/>**

> **Estado honesto (2026-12-14).** La app 3D funciona y se prueba con pruebas automáticas. El sitio está publicado en Amplify y el backend (Lambda, Function URL y tabla de DynamoDB con 14 reglas, en us-east-2) está desplegado; lo verificó el propietario. Yo comprobé que el enlace devuelve la página, **pero no la escena 3D ni la carga de reglas en ese dominio**. Hay reglas con fuente para 12 productos; diez productos y Huevos siguen sin regla numérica. Ver [Estado](#estado-de-cada-pieza).

## El problema

Compramos comida, la guardamos y se nos olvida. Nadie recuerda qué abrió ni cuántos días lleva cada cosa en la nevera. El resultado es comida desperdiciada.

## La solución

Un agente, un asistente que muestra de una forma divertida un cajón de verduras y una alacena. MeFood recuerda cada alimento y avisa de lo que conviene consumir primero (lógica FIFO: primero en entrar, primero en salir).

- Busca un alimento por nombre, mira su icono y **arrástralo a la nevera o a la alacena**. En el móvil funciona con el dedo, y también puedes tocar la ficha y elegir el destino (teclado y lectores de pantalla incluidos).
- Inspector con el estado de cada alimento, abrir, pasar al frente, consumir o desechar.
- Avisos de MeFood y cara que cambia cuando hay algo vencido.
- Todo se guarda **solo en tu navegador** (`localStorage`).


## Arquitectura

```mermaid
flowchart LR
    subgraph Navegador["Tu navegador (privado)"]
        APP["MeFood<br/>index.html + Three.js"]
        LS[("localStorage<br/>tu inventario")]
        APP <--> LS
    end
    subgraph AWS["AWS us-east-2"]
        AMP["Amplify Hosting<br/>sitio estático"]
        FURL["Lambda Function URL<br/>GET · CORS exacto"]
        LAM["Lambda Python 3.14<br/>solo lectura"]
        DDB[("DynamoDB<br/>mefood-reglas")]
        CWL["CloudWatch Logs<br/>7 días"]
    end
    GH["GitHub (repositorio público)"] --> AMP
    AMP --> APP
    APP -- "GET reglas generales<br/>sin datos tuyos" --> FURL
    FURL --> LAM --> DDB
    LAM -.-> CWL
```

Detalle en [docs/architecture.md](docs/architecture.md).

## Servicios AWS (fase 1)

| Servicio | Para qué |
| --- | --- |
| Amplify Hosting | Sirve el sitio estático desde `main` en GitHub |
| Lambda + Function URL | Devuelve las reglas generales de conservación (solo `GET`) |
| DynamoDB `mefood-reglas` | Guarda las reglas y sus fuentes |
| CloudWatch Logs | Errores técnicos, con retención de 7 días |

No se usan API Gateway, EC2, RDS, NAT Gateway ni Bedrock. **No hay IA**: el botón «¿Qué como hoy?» no existe y solo se presentaría como IA cuando Amazon Bedrock esté conectado y probado.

## Privacidad

- Sin registro, sin cuentas, sin perfiles.
- Tu inventario nunca sale del navegador. La única petición a AWS es un `GET` sin cuerpo, sin parámetros y sin cookies.
- La Function URL es pública y solo entrega reglas generales. CORS no es un control de acceso.

Detalle en [docs/privacy.md](docs/privacy.md).

## Fuentes de las reglas

Las duraciones son **referencias de frescura y calidad, no garantías de seguridad alimentaria**. Cada regla debe llevar su fuente y URL, y un validador (`scripts/validar_reglas.py`) rechaza las que no.

Fuente: **FoodKeeper (USDA FSIS)**, <https://catalog.data.gov/dataset/fsis-foodkeeper-data>. Se revisó el archivo descargado a mano (no se publica): contiene internamente la **versión 128 de 2018-09-06**, aunque Data.gov muestra una actualización del catálogo en 2025. No es una edición de 2025. Hay **14 reglas para 12 productos** en `data/reglas.json`, cada una con su rango original, unidad, método de conversión y el registro y columna de origen. Son recomendaciones de EE. UU.: **no se aplican automáticamente a productos con contexto regional** (Huevos, Colombia). Detalle y asociaciones por confirmar en `docs/revision-foodkeeper.md`; la decisión sobre huevos en `docs/huevos-contexto-regional.md`.

## Estado de cada pieza

| Pieza | Estado |
| --- | --- |
| Cocina 3D, FIFO, inspector, persistencia | Implementada y probada (pruebas E2E en Chrome con WebGL por software) |
| Identidad MeFood (un solo personaje) | Implementada y probada, con capturas antes y después |
| Búsqueda y arrastre de alimentos | Implementada y probada con ratón, táctil emulado y teclado. **No probada en un teléfono real.** |
| Coincidencia estricta de productos (`Papaya` ≠ `Papa`) | Implementada y probada (pruebas unitarias) |
| Lambda, scripts de validación y carga | Implementados y probados **localmente con un DynamoDB simulado**. Sin probar en AWS ni con Python 3.14. |
| Carga de reglas, indicador «Reglas: AWS / Modo local», fuente y URL en el inspector | Implementados y probados contra una **API simulada**. No hay reglas reales ni API real. La disposición del indicador a 360 px está **sin verificar** tras reescribir su prueba. |
| Reglas verificadas sobre el inventario ya guardado (D-03) | Implementado y probado (unitarias y navegador). Ver `docs/testing.md` |
| Reglas con fuente (FoodKeeper) | 14 reglas para 12 productos, probadas con una API simulada. Cargadas en la tabla y verificadas contra la Function URL real por el propietario (QA-08; no por mí). Dos asociaciones confirmadas por el propietario (Pan tajado, Espinaca); queda una advertencia abierta sobre refrigerar el pan. 10 productos y Huevos siguen sin regla numérica |
| Recursos en AWS | Lambda, Function URL (us-east-2) y tabla `mefood-reglas` (clave `producto` + `condicion`, 14 reglas) desplegadas y verificadas por el propietario. **Sitio publicado en Amplify: <https://mefood.amplify.app/>**, desplegado por el propietario. Yo solo comprobé que devuelve la página |

## Ejecutar en local

```bash
npm install                      # solo herramientas de prueba (devDependencies)
python3 -m http.server 8000      # abre http://localhost:8000
npm test                         # pruebas unitarias y E2E (necesita Google Chrome e Internet para Three.js)
python3 -m pytest tests/py -q    # pruebas del backend y los scripts
```

También se puede abrir `index.html` con doble clic. **Ojo:** `config.js` apunta a la Function URL real; abrir la app así (o con `http.server`) sí hace una petición `GET` a AWS. Las pruebas no lo hacen: usan su propio servidor con `API_URL` vacía. Guía de pruebas: [docs/testing.md](docs/testing.md).

## Limitaciones conocidas

- Las reglas de FoodKeeper son de EE. UU. y de una versión de 2018. Diez productos y Huevos no tienen regla numérica y se muestran como «Sin fuente verificada».
- **Huevos:** no hay duración de USDA porque las prácticas (lavado, refrigeración al vender) difieren de las de Colombia. Su valor local de 21 días no tiene fuente y sigue usándose para FIFO y avisos hasta decidir qué hacer (`docs/huevos-contexto-regional.md`).
- Los ítems guardados antes del cambio de reconocimiento conservan lo que tenían (por ejemplo, una «Papaya» guardada con la duración de «Papa»). No se migran por restricción de compatibilidad.
- Three.js se carga desde un CDN (jsDelivr), que ve la IP del visitante.
- Un alimento refrigerado no se puede guardar en la alacena con duraciones del catálogo; MeFood lo explica.
- El Free Plan de AWS caduca a los 6 meses o al agotar los créditos.
- Las pruebas visuales de Three.js y el responsive en dispositivos reales son manuales.

## Estructura

```
index.html            la app (escena 3D y lógica)
config.js             API_URL y timeout (público, sin secretos)
js/catalogo.js        catálogo local y reconocimiento estricto de productos
js/reglas.js          carga y validación de reglas (único módulo con red; no recibe el inventario)
js/inventario.js      aplica reglas a los ítems guardados, en memoria, sin red
amplify.yml           build de Amplify: copia index.html, config.js y js/ (y negocio.html si existe) a dist/
data/reglas.json      reglas con fuente (vacío hasta verificar)
backend/              Lambda de solo lectura
scripts/              validar y cargar reglas
tests/                unitarias (Node y Python) y E2E (Playwright)
docs/                 arquitectura, despliegue, pruebas, privacidad, evidencia
.kiro/specs/          requisitos, diseño y tareas
```
