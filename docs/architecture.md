# Arquitectura

Resumen: un sitio estático con la app 3D, un navegador que guarda el inventario, y un backend mínimo de solo lectura que entrega reglas generales de conservación. Decisiones y alternativas en `.kiro/specs/mefood-aws/design.md`.

## Componentes

```mermaid
flowchart TB
    subgraph Cliente["Navegador"]
        HTML["index.html<br/>escena Three.js, FIFO, inspector"]
        CAT["js/catalogo.js<br/>catálogo local, reconocimiento estricto"]
        REG["js/reglas.js<br/>validación y aplicación de reglas"]
        ASIS["js/asistente.js<br/>solicitud explícita de plan"]
        CFG["config.js<br/>API_URL, TIMEOUT_MS"]
        LS[("localStorage")]
        HTML --> CAT
        HTML --> REG
        HTML --> INV["js/inventario.js<br/>actualiza ítems en memoria, sin red"]
        REG --> CFG
        HTML <--> LS
    end
    subgraph Nube["AWS"]
        FURL["Function URL<br/>GET, auth NONE, CORS exacto"]
        LAM["lambda_function.py<br/>Scan paginado, caché 300 s"]
        DDB[("mefood-reglas")]
        AFURL["Function URL<br/>asistente POST"]
        ALAM["mefood-asistente<br/>filtra y ordena"]
        BR["Amazon Bedrock<br/>Nova Lite · us-east-2"]
        FURL --> LAM --> DDB
        AFURL --> ALAM --> BR
    end
    REG -- "GET, 3,5 s de límite" --> FURL
    HTML -- "solo al pulsar botón<br/>modo + producto y días" --> ASIS --> AFURL
    BR -- "texto del plan" --> ALAM --> AFURL --> ASIS
```

`js/reglas.js` solicita las reglas generales y **no recibe el inventario**. `js/asistente.js` realiza la solicitud puntual del plan. `js/inventario.js` aplica las reglas a los ítems guardados, en memoria, sin red ni almacenamiento propio. La Function URL de reglas entrega datos generales; la Function URL de asistente recibe un modo (`casa` o `negocio`) y una lista de `producto` y `dias` solo cuando la persona pulsa «¿Qué como hoy?» o «Plan de hoy».

La Lambda `mefood-asistente` valida la entrada, elimina elementos vencidos y ordena los vigentes por días restantes. Envía a Amazon Bedrock Nova Lite la lista con producto y días y devuelve el texto. La prioridad la resuelve el código; el modelo solo redacta. La conexión y prueba en AWS us-east-2 fueron confirmadas por el propietario. Si la llamada falla, el navegador presenta la lista priorizada local.

## Flujo de arranque

1. `index.html` carga el catálogo local y el inventario de `localStorage` y dibuja la cocina. No espera a la red.
2. Si `API_URL` está definida, `js/reglas.js` pide las reglas con un límite de 3,5 s.
3. Si la respuesta es válida, aplica solo las reglas de productos existentes (coincidencia exacta), actualiza los ítems ya guardados según D-03 y muestra «Reglas: AWS». Si no queda ninguna regla aplicada, muestra «Modo local».
4. Ante cualquier fallo, la app sigue con el catálogo local y muestra «Modo local».

## Decisiones principales

| Decisión | Motivo |
| --- | --- |
| Sitio estático sin build ni framework | La app ya existe y funciona. Menos piezas, menos riesgo. |
| Scripts clásicos UMD (`catalogo.js`, `reglas.js`) | Funcionan con doble clic (`file://`) y se prueban con `node --test`, con el mismo código. |
| El catálogo no cambia de valores | Los ítems guardados copian sus duraciones del catálogo. Cambiarlas rompería la coherencia. |
| Reconocimiento exacto de productos | Una coincidencia aproximada heredaba duraciones de otro alimento («Papaya» → «Papa»). |
| Fuente solo en coincidencia exacta | Nunca se muestra una fuente verificada para un producto distinto. |
| `localStorage` sin cambios de formato | Conserva los inventarios existentes (`fridgi-pancho-v2`, `v: 2`). Fuente, URL y nota no se guardan en los registros: se derivan al mostrar. |
| Clave aparte `mefood-reglas-aplicadas-v1` | Recuerda los valores de la última regla aplicada para poder actualizarlos de nuevo sin pisar valores personalizados. Sin ids, fechas ni nombres de alimentos del usuario. Decisión D-13, a revisar (ver `design.md` §15). |
| Lambda sin CORS propio | Si la función y la Function URL envían CORS, el navegador recibe valores duplicados y rechaza la respuesta. |
| Lambda con `Scan` y caché | La tabla es pequeña. La caché de 300 s reduce lecturas. |
| IAM solo `dynamodb:Scan` | La función no puede escribir. La carga de datos se hace desde la cuenta del propietario. |

## Arrastrar alimentos

El arrastre empieza en una ficha HTML, fuera del lienzo, y captura el puntero. OrbitControls solo escucha el lienzo, así que arrastrar un alimento no mueve la cámara. El destino se averigua con el mismo raycast que ya usa el clic sobre el 3D, y no se añade ningún objeto a la escena. Todos los caminos (arrastre, selección accesible, formulario) terminan en `addPurchasedFood`, que ya reorganiza FIFO y persiste.

## Datos

Contrato de reglas y validaciones: `design.md` §2. Contrato del asistente: `backend/asistente_function.py`.

## No incluido

Registro de usuarios, API Gateway, EC2, RDS, NAT Gateway y el inventario completo en AWS. Bedrock se usa únicamente para redactar planes a solicitud explícita.
