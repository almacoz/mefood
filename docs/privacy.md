# Privacidad

El inventario de cocina es un dato privado del usuario.

## Qué se guarda y dónde

| Dato | Dónde | Sale del navegador |
| --- | --- | --- |
| Alimentos, fechas, estado FIFO, qué está abierto | `localStorage`, clave `fridgi-pancho-v2` | **No** |
| Resumen de la última regla aplicada por producto (duraciones, sin datos del usuario) | `localStorage`, clave `mefood-reglas-aplicadas-v1`, solo si se aplicaron reglas | **No** |
| Reglas generales de conservación | DynamoDB `mefood-reglas`, us-east-2 (desplegada) | Se descargan, no se suben |
| Datos mínimos para redactar un plan | Lambda `mefood-asistente` y Amazon Bedrock Nova Lite, us-east-2 | Solo cuando se pulsa «¿Qué como hoy?» o «Plan de hoy» |
| Registros de errores | CloudWatch Logs; la retención de 7 días **no está verificada** | Sin datos del cliente |

La clave `fridgi-pancho-v2` conserva el nombre de la marca anterior a propósito: renombrarla borraría los inventarios guardados.

## Qué se envía a AWS

### Reglas generales

```
GET <API_URL>
  sin cuerpo · sin parámetros · sin cabeceras propias
  credentials: 'omit' · referrerPolicy: 'no-referrer'
```

El `GET` no incluye inventario. Buscar, arrastrar, abrir, consumir o avanzar días no generan esta petición ni una solicitud al asistente.

### Plan generado bajo demanda

Al pulsar «¿Qué como hoy?» en casa o «Plan de hoy» en el modo negocio, `js/asistente.js` envía un `POST` a la Function URL de la Lambda `mefood-asistente`. El cuerpo lleva el modo para elegir las instrucciones de redacción y una lista de elementos con solo producto y días restantes. Ejemplo:

```json
{"modo":"casa","items":[{"producto":"Espinaca","dias":2}]}
```

No se envían cantidades, identificadores de lote, costos, fechas absolutas, estados FIFO, el inventario completo ni identificadores de usuario. El inventario ficticio de `negocio.html` también se reduce a producto y días antes de enviarse. La Lambda descarta vencidos y ordena por días restantes; envía a Bedrock Nova Lite la lista de producto y días para redactar el texto. La prioridad se calcula en código, no con IA. La conexión y prueba de Bedrock en `us-east-2` fueron confirmadas por el propietario. Si la solicitud falla, la interfaz conserva la lista por vencimiento.

## Cómo está garantizado

- `js/reglas.js` no importa ni recibe el inventario. Una prueba unitaria comprueba que no contiene referencias a `localStorage`, `state.items` ni a la clave de almacenamiento. La solicitud del asistente está aislada en `js/asistente.js` y solo se activa con el botón.
- La actualización de ítems vive aparte, en `js/inventario.js`, sin red ni almacenamiento. Otra prueba unitaria comprueba que `reglas.js` no lo conoce.
- Las pruebas E2E de la carga de reglas comprueban su petición `GET`. Las llamadas del asistente son explícitas y transmiten únicamente el modo y los campos de producto y días descritos arriba.
- La Lambda de reglas no lee cuerpo, cabeceras ni parámetros, y no registra el evento (contiene la IP del cliente). La Lambda del asistente procesa el cuerpo mínimo descrito arriba; ante un error solo registra el tipo de excepción, no el cuerpo de la solicitud.
- No hay registro, autenticación ni identificadores de usuario. No se crean perfiles en AWS.

## Qué no protege

- La Function URL es **pública** (auth `NONE`). Cualquiera que la conozca puede pedir las reglas. Es aceptable porque solo entrega datos generales.
- **CORS no es un control de acceso.** Solo indica al navegador qué sitios pueden leer la respuesta. Se configura con el origen exacto de Amplify.
- Three.js se descarga de `cdn.jsdelivr.net`, que ve la IP del visitante. Alternativa: copiar la librería al repositorio (decisión D-07, pendiente).
- Las cuentas del Free Plan de AWS no deben usarse para datos sensibles. Aquí no hay ninguno.

## Verificación manual (QA-14)

1. Abre DevTools → Network en el sitio desplegado, con «Preserve log».
2. Recarga y usa la app: añade, arrastra, abre y consume alimentos.
3. Filtra por la Function URL. Debe haber **una** petición `GET`, sin *Request Payload* ni *Query String Parameters*, y sin cabecera `Cookie`.
4. Sin pulsar los botones del asistente, ninguna petición debe contener nombres de alimentos.
5. Al pulsar un botón de plan, verifica el `POST` a la Function URL de `mefood-asistente`: solo modo y objetos con `producto` y `dias`; no debe incluir cantidades, lote, costos, fechas, estados ni identificadores.
