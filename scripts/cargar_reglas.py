#!/usr/bin/env python3
"""Carga data/reglas.json en la tabla DynamoDB mefood-reglas.

Seguro por defecto:
  - Valida primero. Si hay un problema, no escribe nada.
  - Sin --aplicar solo simula (muestra región, tabla y elementos).
  - No acepta claves por argumento: usa la cadena de credenciales estándar de AWS
    (perfil, SSO o variables de entorno de TU sesión).
  - No escribe una lista vacía.
  - Antes de escribir comprueba la CLAVE de la tabla: debe ser producto (partición) + condicion (orden).
    Con otra clave (p. ej. solo producto), dos reglas del mismo producto se sobrescribirían en silencio.
    Necesita el permiso dynamodb:DescribeTable en TU sesión (la Lambda no lo necesita).

Uso:
  python3 scripts/cargar_reglas.py                  # simulación
  python3 scripts/cargar_reglas.py --aplicar        # escribe de verdad
Requiere boto3 solo con --aplicar.
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from validar_reglas import RUTA_REGLAS, nombres_catalogo, validar_documento  # noqa: E402


ESQUEMA_ESPERADO = {"producto": "HASH", "condicion": "RANGE"}


def verificar_esquema(tabla):
    """Falla si la clave de la tabla no es producto (partición) + condicion (orden)."""
    esquema = {k["AttributeName"]: k["KeyType"] for k in tabla.key_schema}
    if esquema != ESQUEMA_ESPERADO:
        raise ValueError(
            f"La tabla tiene la clave {esquema}, y se esperaba producto (HASH) + condicion (RANGE). "
            "Con otra clave, dos reglas del mismo producto (p. ej. cebolla en despensa y refrigerada) se sobrescribirían. No se escribió nada."
        )


def cargar(reglas, tabla, aplicar, crear_tabla=None, verificar=None):
    """Escribe (o simula) las reglas. `crear_tabla()` devuelve un objeto con put_item.
    `verificar(tabla)` puede lanzar ValueError para impedir la escritura."""
    if not reglas:
        raise ValueError("No hay reglas que cargar. No se escribe una lista vacía.")
    if not aplicar:
        return {"escritas": 0, "simuladas": len(reglas)}
    destino = crear_tabla()
    if verificar is not None:
        verificar(destino)
    for regla in reglas:
        destino.put_item(Item=regla)
    return {"escritas": len(reglas), "simuladas": 0}


def _tabla_real(nombre, region):
    import boto3  # importación tardía: solo se necesita con --aplicar
    return boto3.resource("dynamodb", region_name=region).Table(nombre)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--archivo", default=str(RUTA_REGLAS))
    ap.add_argument("--tabla", default="mefood-reglas")
    ap.add_argument("--region", default="us-east-2")
    ap.add_argument("--aplicar", action="store_true", help="escribe en DynamoDB (por defecto solo simula)")
    args = ap.parse_args(argv)

    try:
        doc = json.loads(Path(args.archivo).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"ERROR: no se pudo leer {args.archivo}: {exc}", file=sys.stderr)
        return 2
    errores = validar_documento(doc, nombres_catalogo())
    if errores:
        print("ERROR: las reglas no son válidas. No se escribe nada:", file=sys.stderr)
        for e in errores:
            print(f"  - {e}", file=sys.stderr)
        return 1

    reglas = doc["reglas"]
    print(f"Región: {args.region} · Tabla: {args.tabla} · Reglas: {len(reglas)} · Modo: {'ESCRITURA' if args.aplicar else 'simulación'}")
    for r in reglas:
        print(f"  - {r['producto']} [{r['condicion']}, {r['jurisdiccion']}]: {r['shelfLife']} d · {r['fuente']}")
    try:
        res = cargar(reglas, args.tabla, args.aplicar, lambda: _tabla_real(args.tabla, args.region), verificar_esquema)
    except ValueError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    except Exception as exc:  # noqa: BLE001 - se informa el tipo, sin volcar credenciales
        print(f"ERROR al escribir en DynamoDB ({type(exc).__name__}). Revisa tu sesión de AWS y los permisos.", file=sys.stderr)
        return 3
    print(f"Hecho: {res['escritas']} escritas, {res['simuladas']} simuladas." + ("" if args.aplicar else " Usa --aplicar para escribir."))
    return 0


if __name__ == "__main__":
    sys.exit(main())
