# MeFood · Guía de despliegue manual en AWS

> **Estado: BORRADOR. Ningún paso se ha ejecutado.**
> No hay recursos creados. Los nombres de botones y pantallas de la consola pueden haber cambiado. Cuando ejecutes cada paso, corrige esta guía con lo que veas realmente.
> Los pasos los ejecuta el propietario de la cuenta. Yo no pido credenciales ni crearé recursos.

Región de trabajo: **us-east-2 (Ohio)**. El brief original decía us-east-1, pero la función y su Function URL ya se crearon en us-east-2, y la tabla DynamoDB debe estar **en la misma región** que la Lambda.

Nombres usados:

| Recurso | Nombre |
| --- | --- |
| Tabla DynamoDB | `mefood-reglas` |
| Función Lambda | `mefood-reglas-api` |
| Rol de ejecución | `mefood-reglas-api-role` (el que crea la consola) |
| Variable de entorno | `TABLE_NAME=mefood-reglas` |

Antes de empezar, estado real a 2026-12-14:

| Requisito | Estado |
| --- | --- |
| `backend/lambda_function.py` | Escrito y probado con un DynamoDB simulado (Python 3.12). **No probado en AWS ni en Python 3.14.** |
| `scripts/validar_reglas.py`, `scripts/cargar_reglas.py` | Escritos y probados sin AWS |
| `data/reglas.json` | **Vacío.** El cargador se niega a escribir una lista vacía. Hace falta construir reglas verificadas (T-32) |
| `amplify.yml` | Escrito, **no probado en Amplify** (H-06) |
| Repositorio GitHub público con `main` | **No existe.** El `.git` local no tiene commits y no se ha tocado (T-01) |
| Function URL | `config.js` ya apunta a una Function URL de **us-east-2** que indicó el propietario. **No la he llamado ni probado**: no sé si la tabla existe ni si tiene datos |
| Tabla `mefood-reglas` | **No sé si existe ni con qué clave.** El cargador comprueba que sea `producto` + `condicion` y se niega a escribir si no |
| Frontend | Carga `config.js`. Con `API_URL` vacía arranca en «Modo local». Las pruebas **nunca** usan la URL real (ver `docs/testing.md`) |

No ejecutes los pasos 2 a 13 hasta que `data/reglas.json` tenga reglas verificadas y el repositorio exista.

---

## 1. Comprobar el plan de la cuenta y la región

1. Entra en la consola con el usuario del propietario. No uses claves de acceso.
2. Abre **Billing and Cost Management** y anota qué plan tiene la cuenta (Free Plan o Paid Plan). **No cambies el plan.**
3. Si es Free Plan, anota la fecha de caducidad y el saldo de créditos. La cuenta caduca a los 6 meses o al agotar los créditos (R-17).
4. Comprueba que Amplify Hosting, Lambda, DynamoDB y CloudWatch están disponibles. La página de AWS dice que el Free Plan limita los servicios, y no pude confirmar Amplify (H-05).
5. Selecciona **US East (Ohio) us-east-2** en el selector de región.
6. Opcional y con tu autorización: crea una alerta de presupuesto en AWS Budgets.

Comprobación: anota el plan, la región y la lista de servicios disponibles.

## 2. Crear la tabla DynamoDB

1. **DynamoDB → Tables → Create table**.
2. Table name: `mefood-reglas`.
3. Partition key: `producto`, tipo **String**. **Sort key: `condicion`, tipo String.** (Esquema revisado en `design.md` §17: soporta varias condiciones por producto. **La clave no se puede cambiar después de crear la tabla.** Antes, decide la opción A o B de esa sección.)
4. Table settings: **Customize settings**.
5. Capacity mode: **On-demand** (D-09). Es lo que recomiendo para tráfico pequeño. Revisa el precio actual en la página de DynamoDB antes de aceptar.
6. Deja el resto por defecto. No actives funciones avanzadas.
7. **Create table**.

Comprobación: la tabla aparece en estado **Active**.

## 3. Cargar las reglas

Prerrequisito: `data/reglas.json` pasa `scripts/validar_reglas.py` y cada fuente fue revisada por una persona.

Opción A, con el script (requiere `boto3` y credenciales temporales de tu cuenta, D-10):

```bash
python3 scripts/validar_reglas.py
python3 scripts/cargar_reglas.py            # simulación, no escribe
python3 scripts/cargar_reglas.py --aplicar  # escribe en mefood-reglas
```

Opción B, sin instalar nada: en la consola, **DynamoDB → Tables → mefood-reglas → Explore table items → Create item**, y pega cada regla en modo JSON.

Comprobación: **Explore table items** muestra tantos elementos como reglas verificadas (hoy 14, de 12 productos) y ninguno con valores vacíos. Ninguna es de Huevos. Para **retirar** una regla ya cargada hay que borrar el elemento a mano: el cargador solo escribe y la Lambda no puede borrar.

## 4. Crear la función Lambda

1. **Lambda → Create function → Author from scratch**.
2. Function name: `mefood-reglas-api`.
3. Runtime: **Python 3.14** (`python3.14`). Si tu consola no lo ofrece, usa el runtime estable más reciente que ofrezca y anótalo.
4. Architecture: la que ofrezca por defecto.
5. Permissions: **Create a new role with basic Lambda permissions**.
6. **Create function**.
7. En **Code**, pega el contenido de `backend/lambda_function.py` y pulsa **Deploy**.
8. En **Configuration → General configuration → Edit**: Memory **128 MB**, Timeout **5 s**.

Comprobación: la función aparece creada con la configuración anterior.

## 5. Permisos IAM

1. **Configuration → Permissions →** enlace del rol de ejecución.
2. Comprueba que tiene `AWSLambdaBasicExecutionRole` (registros).
3. **Add permissions → Create inline policy → JSON** y pega:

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

4. Sustituye `<ACCOUNT_ID>` por tu número de cuenta. Nómbrala `mefood-reglas-scan`.

Comprobación: el rol tiene exactamente dos políticas. No hay permisos de escritura.

## 6. Variables de entorno

**Configuration → Environment variables → Edit → Add environment variable**: clave `TABLE_NAME`, valor `mefood-reglas`.

Comprobación: la variable aparece y no hay otras con secretos.

## 7. Crear la Function URL

1. **Configuration → Function URL → Create function URL**.
2. Auth type: **NONE**. Es pública porque solo entrega datos generales.
3. Marca **Configure cross-origin resource sharing (CORS)** (paso 8).
4. **Save**. Copia la URL (`https://<id>.lambda-url.us-east-2.on.aws`).

Con la consola, la política de recursos se crea sola. Compruébalo en **Configuration → Permissions → Resource-based policy statements**. Deben existir `lambda:InvokeFunctionUrl` y `lambda:InvokeFunction` (esta última con la condición `lambda:InvokedViaFunctionUrl`).

Comprobación: abre la URL en el navegador. Debe devolver `{"reglas": [...]}`.

## 8. Configurar CORS

Valores iniciales, para probar en local (todavía no conoces el dominio de Amplify):

- Allow origin: `http://localhost:8000`
- Allow methods: `GET`
- Allow headers: vacío
- Allow credentials: desmarcado
- Max age: el valor por defecto

No uses `*`. La función no debe añadir cabeceras CORS por su cuenta. Si lo hace, el navegador recibe valores duplicados y rechaza la respuesta.

Prueba local:

```bash
cd /ruta/a/memoFood && python3 -m http.server 8000
# abrir http://localhost:8000 (no file://, su origen es "null")
```

Comprobación con `curl`:

```bash
curl -i -H "Origin: http://localhost:8000" "<FUNCTION_URL>"
# esperado: 200, content-type: application/json, access-control-allow-origin: http://localhost:8000
curl -i -X POST "<FUNCTION_URL>"
# esperado: 405
```

## 9. Retención de CloudWatch Logs

El grupo de logs se crea con la **primera invocación** y nace sin caducidad.

1. Invoca la función una vez (paso 8).
2. **CloudWatch → Logs → Log groups → `/aws/lambda/mefood-reglas-api` → Actions → Edit retention setting**.
3. Elige **1 week (7 days)**.

Comprobación: la columna **Retention** muestra 1 week. Revisa que los logs no contengan IP, cabeceras ni el evento completo.

## 10. Conectar GitHub con Amplify

Prerrequisito: repositorio público de GitHub con `index.html`, `config.js`, `js/` y `data/` en la rama `main` (T-01).

1. **AWS Amplify → Create new app → GitHub**.
2. Autoriza la aplicación de GitHub de Amplify **solo para este repositorio**.
3. Elige el repositorio y la rama `main`.
4. Revisa la configuración de build. El sitio no tiene build: usa el `amplify.yml` de la raíz del repositorio, que publica solo `index.html`, `config.js` y `js/` (hipótesis H-06, se confirma aquí). Si Amplify publica una página vacía o un 404, revisa esa lista de archivos.
5. **Save and deploy**.

Comprobación: el despliegue termina en verde y un `push` a `main` lanza un despliegue nuevo.

## 11. Obtener el dominio de la aplicación

En la página de la app en Amplify copia el dominio (esperado: `https://main.<appId>.amplifyapp.com`, H-07). Ábrelo.

Comprobación: la cocina 3D carga. Con `API_URL` vacía debe aparecer «Modo local».

**Dame aquí la Function URL y el dominio de Amplify (T-19).** Con ellos escribo la URL en `config.js` (`API_URL`, sin barra final) y haces el commit. Mientras `API_URL` esté vacía, la app no hace ninguna petición.

## 12. Actualizar CORS con el dominio real

1. **Lambda → Configuration → Function URL → Edit → CORS**.
2. Sustituye `http://localhost:8000` por el dominio **exacto** de Amplify. Sin barra final y sin comodines. Si quieres seguir probando en local, añade `http://localhost:8000` como segundo origen y quítalo antes de la entrega.
3. **Save**.

Comprobación:

```bash
curl -i -H "Origin: https://<tu-dominio-amplify>" "<FUNCTION_URL>"
# esperado: access-control-allow-origin con ese origen exacto
curl -i -H "Origin: https://otro-origen.example" "<FUNCTION_URL>"
# esperado: sin access-control-allow-origin
```

## 13. Probar la integración completa

En el dominio de Amplify, con DevTools → Network abierto:

| Comprobación | Resultado esperado |
| --- | --- |
| Hay una sola petición a la Function URL | `GET`, estado 200, sin cuerpo ni parámetros |
| Indicador de reglas | «Reglas: AWS» |
| Inspector de un producto con regla | Fuente y URL visibles |
| Inspector de un producto sin regla | «Sin fuente verificada» |
| Añadir, consumir y abrir alimentos | Ninguna petición nueva |
| Bloquear la Function URL en DevTools y recargar | «Modo local», la app funciona |
| Throttling «Offline» | «Modo local», la app funciona |

Después ejecuta la matriz de `.kiro/specs/mefood-aws/tasks.md` y guarda la evidencia en `docs/evidencia/`.

---

## Qué hacer si algo falla

| Síntoma | Causa probable |
| --- | --- |
| 403 al abrir la Function URL | Falta la política de recursos con los dos permisos (paso 7). |
| Error CORS en la consola del navegador | El origen no coincide exactamente (esquema, subdominio, barra final), o la función también envía cabeceras CORS. |
| 500 con `{"error": "servicio_no_disponible"}` | Mira CloudWatch. Causas habituales: variable `TABLE_NAME` ausente, tabla con otro nombre, política IAM sin `dynamodb:Scan`. |
| `{"reglas": []}` | La tabla está vacía (paso 3). |
| 429 | Concurrencia reservada superada o limitada a 0. |
| Amplify publica una página vacía o 404 | `amplify.yml` no incluye los archivos (H-06). |

## Plan de retirada

Para cerrar el despliegue: Lambda → Function URL → **Delete**, y elimina también la sentencia de política de recursos (la consola no la borra sola con auth `NONE`). Después borra la función, la tabla, el grupo de logs y la app de Amplify.
