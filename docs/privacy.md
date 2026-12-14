# Privacidad

El inventario de cocina es un dato privado del usuario.

## Qué se guarda y dónde

| Dato | Dónde | Sale del navegador |
| --- | --- | --- |
| Alimentos, fechas, estado FIFO, qué está abierto | `localStorage`, clave `fridgi-pancho-v2` | **No** |
| Resumen de la última regla aplicada por producto (duraciones, sin datos del usuario) | `localStorage`, clave `mefood-reglas-aplicadas-v1`, solo si se aplicaron reglas | **No** |
| Reglas generales de conservación | DynamoDB `mefood-reglas`, us-east-2 (desplegada) | Se descargan, no se suben |
| Registros de errores | CloudWatch Logs; la retención de 7 días **no está verificada** | Sin datos del cliente |

La clave `fridgi-pancho-v2` conserva el nombre de la marca anterior a propósito: renombrarla borraría los inventarios guardados.

## Qué se envía a AWS

Una sola petición de negocio:

```
GET <API_URL>
  sin cuerpo · sin parámetros · sin cabeceras propias
  credentials: 'omit' · referrerPolicy: 'no-referrer'
```

No se envían nombres de alimentos, fechas, estados FIFO ni el contenido de `localStorage`. Buscar, arrastrar, abrir, consumir o avanzar días no generan ninguna petición.

## Cómo está garantizado

- `js/reglas.js` (el único módulo con red) no importa ni recibe el inventario. Una prueba unitaria comprueba que no contiene referencias a `localStorage`, `state.items` ni a la clave de almacenamiento.
- La actualización de ítems vive aparte, en `js/inventario.js`, sin red ni almacenamiento. Otra prueba unitaria comprueba que `reglas.js` no lo conoce.
- Una prueba E2E registra todas las peticiones durante una sesión con operaciones de inventario y comprueba que solo hay `GET` al servidor y al CDN, sin cuerpo ni parámetros.
- La Lambda no lee cuerpo, cabeceras ni parámetros, y no registra el evento (contiene la IP del cliente). Hay pruebas de ello.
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
4. Ninguna otra petición debe contener nombres de alimentos.
