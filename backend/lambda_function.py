"""MeFood · Lambda de solo lectura que entrega reglas generales de conservación.

- Solo atiende GET (Function URL, payload v2). Cualquier otro método devuelve 405.
- Lee la tabla indicada en TABLE_NAME con Scan paginado.
- No lee cuerpo, parámetros ni cabeceras de la petición. No registra el evento
  (contiene la IP del cliente).
- No envía cabeceras CORS: las gestiona la Function URL (si ambas lo hacen, el navegador
  rechaza la respuesta por valores duplicados).
- Los errores se registran sin datos del cliente y se responden con un mensaje genérico.
"""
import json
import logging
import os
import time
from decimal import Decimal

logger = logging.getLogger()
logger.setLevel(logging.INFO)

CACHE_SEGUNDOS = 300
CAMPOS_TEXTO = ("producto", "condicion", "fuente", "url", "nota")
CAMPOS_ENTERO = ("shelfLife", "daysAfterOpen")
CAMPOS_BOOL = ("canOpen", "refrigerateOnOpen")
# Contexto y procedencia: se entregan si vienen, para que la app muestre el origen de cada dato.
OPCIONALES_TEXTO = ("consultado", "jurisdiccion", "variante", "condicionDetalle", "sourceRecordName", "sourceField",
                    "sourceRange", "sourceMetric", "sourceDataDate", "conversionMethod", "sourceMatch",
                    "sourceFieldAfterOpen", "sourceRangeAfterOpen", "sourceMetricAfterOpen",
                    "sourceRecordId", "sourceVersion")
# Procedencia y contexto regional: se conservan si vienen bien tipados; si no, se omiten (la regla sigue siendo válida).
EXTRA_TEXTO = ("jurisdiccion", "variante", "condicionDetalle", "sourceRecordName", "sourceField", "sourceRange", "sourceMetric",
               "sourceDataDate", "conversionMethod", "sourceMatch", "sourceFieldAfterOpen", "sourceRangeAfterOpen", "sourceMetricAfterOpen")
EXTRA_ENTERO = ("sourceRecordId", "sourceVersion")

_cache = {"hasta": 0.0, "reglas": None}
_tabla = None


def _tabla_dynamodb():
    """Cliente creado una vez por entorno de ejecución. Usa el rol de la función, sin claves."""
    global _tabla
    if _tabla is None:
        import boto3  # incluido en el runtime de Lambda
        _tabla = boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"])
    return _tabla


def _numero(valor):
    if isinstance(valor, Decimal):
        return int(valor) if valor == valor.to_integral_value() else float(valor)
    return valor


def _normalizar(item):
    """Devuelve la regla con tipos JSON o None si no cumple el contrato mínimo."""
    regla = {k: _numero(v) for k, v in item.items()}
    for c in CAMPOS_TEXTO:
        if not isinstance(regla.get(c), str) or not regla[c].strip():
            return None
    for c in CAMPOS_ENTERO:
        if not isinstance(regla.get(c), int) or isinstance(regla.get(c), bool):
            return None
    for c in CAMPOS_BOOL:
        if not isinstance(regla.get(c), bool):
            return None
    if not regla["url"].startswith("https://"):
        return None
    salida = {k: regla[k] for k in CAMPOS_TEXTO + CAMPOS_ENTERO + CAMPOS_BOOL}
    for c in OPCIONALES_TEXTO + EXTRA_TEXTO:
        if isinstance(regla.get(c), str) and regla[c].strip():
            salida[c] = regla[c]
    for c in EXTRA_ENTERO:
        if isinstance(regla.get(c), int) and not isinstance(regla.get(c), bool):
            salida[c] = regla[c]
    return salida


def leer_reglas(scan):
    """Recorre todas las páginas del Scan. `scan(**kwargs)` devuelve la respuesta de DynamoDB."""
    reglas, descartadas, kwargs = [], 0, {}
    while True:
        respuesta = scan(**kwargs)
        for item in respuesta.get("Items", []):
            regla = _normalizar(item)
            if regla is None:
                descartadas += 1
                # Solo el nombre del producto (dato general), nunca el evento ni el cliente.
                logger.warning("Regla descartada por no cumplir el contrato: %s", str(item.get("producto", "?"))[:60])
            else:
                reglas.append(regla)
        siguiente = respuesta.get("LastEvaluatedKey")
        if not siguiente:
            return sorted(reglas, key=lambda r: (r["producto"].lower(), r["condicion"])), descartadas
        kwargs = {"ExclusiveStartKey": siguiente}


def _respuesta(codigo, cuerpo, extra=None):
    cabeceras = {"Content-Type": "application/json"}
    cabeceras.update(extra or {})
    return {"statusCode": codigo, "headers": cabeceras, "body": json.dumps(cuerpo, ensure_ascii=False, separators=(",", ":"))}


def lambda_handler(event, context):
    try:
        metodo = ((event or {}).get("requestContext", {}).get("http", {}).get("method") or "").upper()
    except AttributeError:
        metodo = ""
    if metodo != "GET":
        return _respuesta(405, {"error": "metodo_no_permitido"}, {"Allow": "GET"})

    try:
        ahora = time.monotonic()
        if _cache["reglas"] is None or ahora >= _cache["hasta"]:
            reglas, _ = leer_reglas(_tabla_dynamodb().scan)
            _cache.update(reglas=reglas, hasta=ahora + CACHE_SEGUNDOS)
        return _respuesta(200, {"reglas": _cache["reglas"]}, {"Cache-Control": f"public, max-age={CACHE_SEGUNDOS}"})
    except Exception:  # noqa: BLE001 - cualquier fallo: registro técnico + respuesta genérica
        logger.exception("Error al leer las reglas de conservación")
        return _respuesta(500, {"error": "servicio_no_disponible"}, {"Cache-Control": "no-store"})
