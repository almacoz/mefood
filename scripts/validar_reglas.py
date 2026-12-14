#!/usr/bin/env python3
"""Valida data/reglas.json contra el contrato de datos de MeFood.

Solo biblioteca estándar. Sin red. Salida distinta de cero si algo falla.
Uso: python3 scripts/validar_reglas.py [ruta/a/reglas.json]

Contrato (una regla = un producto en una condición de almacenamiento):
  clave de DynamoDB propuesta: producto (partición) + condicion (orden).
  Aplicación:  producto, condicion, jurisdiccion, shelfLife, canOpen, refrigerateOnOpen, daysAfterOpen
  Referencia:  fuente, url, nota, consultado
  Procedencia: sourceRecordId, sourceRecordName, sourceField, sourceRange, sourceMetric,
               sourceVersion, sourceDataDate, conversionMethod, sourceMatch
               (+ sourceFieldAfterOpen/sourceRangeAfterOpen/sourceMetricAfterOpen si canOpen)
  Opcionales:  variante, condicionDetalle
"""
import json
import re
import sys
from datetime import date
from pathlib import Path
from urllib.parse import urlparse

RAIZ = Path(__file__).resolve().parent.parent
RUTA_REGLAS = RAIZ / "data" / "reglas.json"
RUTA_CATALOGO = RAIZ / "js" / "catalogo.js"

CAMPOS = {
    "producto": str, "condicion": str, "jurisdiccion": str,
    "shelfLife": int, "canOpen": bool, "refrigerateOnOpen": bool, "daysAfterOpen": int,
    "fuente": str, "url": str, "nota": str, "consultado": str,
    "sourceRecordId": int, "sourceRecordName": str, "sourceField": str, "sourceRange": str, "sourceMetric": str,
    "sourceVersion": int, "sourceDataDate": str, "conversionMethod": str, "sourceMatch": str,
}
OPCIONALES = {
    "variante": str, "condicionDetalle": str,
    "sourceFieldAfterOpen": str, "sourceRangeAfterOpen": str, "sourceMetricAfterOpen": str,
}
CONDICIONES = {"ambiente", "refrigerado", "congelado"}
ASOCIACIONES = {"exacta", "agrupada"}
# Solo unidades NUMÉRICAS. Valores cualitativos («Cuando Madure», «Fecha de uso») nunca se convierten en números.
FACTOR_DIAS = {"Días": 1, "Semanas": 7, "Meses": 30, "Años": 365}
SIN_COMPLETAR = {"", "todo", "tbd", "n/a", "na", "...", "…", "xxx", "pendiente", "null", "none"}
MAX_DIAS = 3650


def norm(texto):
    import unicodedata
    base = unicodedata.normalize("NFD", str(texto))
    return "".join(c for c in base if unicodedata.category(c) != "Mn").lower().strip()


def nombres_catalogo(ruta=RUTA_CATALOGO):
    """Nombres de producto del catálogo local (se leen de js/catalogo.js para no duplicarlos)."""
    return {norm(n) for n in re.findall(r"\bP\('([^']+)'", ruta.read_text(encoding="utf-8"))}


def contexto_regional(ruta=RUTA_CATALOGO):
    """Productos con contexto regional: {nombre normalizado: (jurisdiccion, variante)}. Se lee de js/catalogo.js."""
    texto = ruta.read_text(encoding="utf-8")
    m = re.search(r"const CONTEXTO_REGIONAL = \{(.*?)\};", texto, re.S)
    if not m:
        return {}
    return {norm(n): (j, v) for n, j, v in
            re.findall(r"'([^']+)':\s*\{\s*jurisdiccion:\s*'([A-Z]{2})',\s*variante:\s*'([^']+)'\s*\}", m.group(1))}


def _vacio(valor):
    return isinstance(valor, str) and (valor.strip().lower() in SIN_COMPLETAR or "example" in valor.lower())


def _rango(texto):
    """'4-6' -> (4, 6); '2' -> (2, 2); otro -> None."""
    m = re.fullmatch(r"(\d+)(?:-(\d+))?", texto or "")
    if not m:
        return None
    a = int(m.group(1))
    b = int(m.group(2)) if m.group(2) else a
    return (a, b) if a <= b else None


def _fecha(texto):
    try:
        return date.fromisoformat(texto) if re.fullmatch(r"\d{4}-\d{2}-\d{2}", texto) else None
    except ValueError:
        return None


def validar_regla(regla, catalogo=None, contexto=None):
    """Devuelve la lista de problemas de una regla (vacía si es válida)."""
    if not isinstance(regla, dict):
        return ["la regla no es un objeto"]
    errores = []
    for campo, tipo in CAMPOS.items():
        if campo not in regla:
            errores.append(f"falta el campo «{campo}»")
            continue
        valor = regla[campo]
        # bool es subclase de int: un booleano no es un entero válido
        if not isinstance(valor, tipo) or (tipo is int and isinstance(valor, bool)):
            errores.append(f"«{campo}» debe ser {tipo.__name__}")
        elif tipo is str and _vacio(valor):
            errores.append(f"«{campo}» está sin completar")
    for campo, tipo in OPCIONALES.items():
        if campo in regla and (not isinstance(regla[campo], tipo) or _vacio(regla[campo])):
            errores.append(f"«{campo}» debe ser {tipo.__name__} y no estar vacío")
    for campo in regla:
        if campo not in CAMPOS and campo not in OPCIONALES:
            errores.append(f"campo no previsto «{campo}»")
    if errores:
        return errores

    # --- aplicación ---
    if not 1 <= regla["shelfLife"] <= MAX_DIAS:
        errores.append(f"«shelfLife» fuera de rango (1 a {MAX_DIAS})")
    if not 0 <= regla["daysAfterOpen"] <= MAX_DIAS:
        errores.append(f"«daysAfterOpen» fuera de rango (0 a {MAX_DIAS})")
    if regla["canOpen"] and regla["daysAfterOpen"] == 0:
        errores.append("«daysAfterOpen» debe ser mayor que 0 si «canOpen» es verdadero")
    if not regla["canOpen"] and (regla["daysAfterOpen"] != 0 or regla["refrigerateOnOpen"]):
        errores.append("si «canOpen» es falso, «daysAfterOpen» debe ser 0 y «refrigerateOnOpen» falso")
    if regla["condicion"] not in CONDICIONES:
        errores.append(f"«condicion» debe ser una de {sorted(CONDICIONES)}")
    if not re.fullmatch(r"[A-Z]{2}", regla["jurisdiccion"]):
        errores.append("«jurisdiccion» debe ser un código de país de 2 letras mayúsculas (p. ej. US, CO)")

    # --- referencia ---
    url = urlparse(regla["url"])
    if url.scheme != "https" or not url.netloc or " " in regla["url"]:
        errores.append("«url» debe ser una URL https válida")
    consultado = _fecha(regla["consultado"])
    if consultado is None:
        errores.append("«consultado» debe ser una fecha AAAA-MM-DD")
    elif consultado > date.today():
        errores.append("«consultado» no puede ser una fecha futura")
    if "frescura" not in regla["nota"].lower():
        errores.append("«nota» debe aclarar que es una referencia de frescura y calidad, no de seguridad alimentaria")

    # --- procedencia y conversión ---
    if regla["sourceMatch"] not in ASOCIACIONES:
        errores.append(f"«sourceMatch» debe ser uno de {sorted(ASOCIACIONES)}")
    if regla["sourceMatch"] == "agrupada" and "agrupada" not in regla["nota"].lower():
        errores.append("una asociación agrupada debe conservar su observación de procedencia en «nota»")
    if regla["sourceVersion"] < 1:
        errores.append("«sourceVersion» debe ser positivo")
    if _fecha(regla["sourceDataDate"]) is None:
        errores.append("«sourceDataDate» debe ser una fecha AAAA-MM-DD")
    if regla["sourceMetric"] not in FACTOR_DIAS:
        errores.append(f"«sourceMetric» debe ser una unidad numérica de {sorted(FACTOR_DIAS)} (los valores cualitativos no se convierten)")
    rango = _rango(regla["sourceRange"])
    if rango is None:
        errores.append("«sourceRange» debe tener la forma «4» o «4-6»")
    elif regla["sourceMetric"] in FACTOR_DIAS:
        esperado = rango[0] * FACTOR_DIAS[regla["sourceMetric"]]
        if regla["shelfLife"] != esperado:
            errores.append(f"«shelfLife» ({regla['shelfLife']}) no es el extremo inferior de sourceRange × factor ({esperado})")
    metodo = regla["conversionMethod"].lower()
    if "extremo inferior" not in metodo or f"= {regla['shelfLife']} días" not in metodo:
        errores.append("«conversionMethod» debe indicar «extremo inferior» y el resultado «= N días»")

    abre = [c for c in ("sourceFieldAfterOpen", "sourceRangeAfterOpen", "sourceMetricAfterOpen") if c in regla]
    if regla["canOpen"]:
        if len(abre) != 3:
            errores.append("si «canOpen» es verdadero se necesitan sourceFieldAfterOpen, sourceRangeAfterOpen y sourceMetricAfterOpen")
        else:
            r2 = _rango(regla["sourceRangeAfterOpen"])
            if regla["sourceMetricAfterOpen"] not in FACTOR_DIAS or r2 is None:
                errores.append("el valor tras abrir debe tener unidad numérica y rango válido")
            elif regla["daysAfterOpen"] != r2[0] * FACTOR_DIAS[regla["sourceMetricAfterOpen"]]:
                errores.append(f"«daysAfterOpen» ({regla['daysAfterOpen']}) no es el extremo inferior de sourceRangeAfterOpen × factor")
            if f"= {regla['daysAfterOpen']} días" not in metodo:
                errores.append("«conversionMethod» debe incluir también la conversión tras abrir")
    elif abre:
        errores.append("sin «canOpen» no debe haber campos de procedencia tras abrir")

    # --- catálogo y contexto regional ---
    if catalogo is not None:
        clave = norm(regla["producto"])
        if clave not in catalogo:
            errores.append(f"«{regla['producto']}» no existe en el catálogo local")
        ctx = (contexto_regional() if contexto is None else contexto).get(clave)
        if ctx:
            jurisdiccion, variante = ctx
            if regla["jurisdiccion"] != jurisdiccion or regla.get("variante") != variante:
                errores.append(
                    f"«{regla['producto']}» tiene contexto regional {jurisdiccion} ({variante}): no se puede publicar una regla "
                    f"de jurisdicción {regla['jurisdiccion']}"
                    + (f" y variante «{regla.get('variante')}»" if regla.get("variante") else "")
                    + ". Primero hace falta una regla local específica")
    return errores


def validar_documento(doc, catalogo=None):
    """Devuelve la lista de problemas del documento completo."""
    if not isinstance(doc, dict):
        return ["el documento debe ser un objeto"]
    errores = []
    if doc.get("version") != 1:
        errores.append("«version» debe ser 1")
    reglas = doc.get("reglas")
    if not isinstance(reglas, list):
        return errores + ["«reglas» debe ser una lista"]

    dataset = doc.get("dataset")
    if reglas and not isinstance(dataset, dict):
        errores.append("«dataset» es obligatorio si hay reglas (nombre, version, fechaInterna, fechaRevision, url, observaciones)")
        dataset = None
    elif dataset is not None:
        if not isinstance(dataset, dict):
            errores.append("«dataset» debe ser un objeto")
            dataset = None
        else:
            for c, t in {"nombre": str, "version": int, "fechaInterna": str, "fechaRevision": str, "url": str, "observaciones": list}.items():
                if not isinstance(dataset.get(c), t) or (t is str and not dataset[c].strip()) or (t is list and not dataset[c]):
                    errores.append(f"dataset.{c} falta o es inválido")
            if all(isinstance(dataset.get(c), str) for c in ("fechaInterna", "fechaRevision")):
                if _fecha(dataset["fechaInterna"]) is None or _fecha(dataset["fechaRevision"]) is None:
                    errores.append("dataset.fechaInterna y dataset.fechaRevision deben ser AAAA-MM-DD")

    contexto = contexto_regional() if catalogo is not None else {}
    vistos = {}
    for i, regla in enumerate(reglas):
        nombre = regla.get("producto", f"#{i}") if isinstance(regla, dict) else f"#{i}"
        etiqueta = f"{nombre} ({regla.get('condicion')})" if isinstance(regla, dict) and regla.get("condicion") else nombre
        for e in validar_regla(regla, catalogo, contexto):
            errores.append(f"{etiqueta}: {e}")
        if isinstance(regla, dict) and isinstance(regla.get("producto"), str) and isinstance(regla.get("condicion"), str):
            clave = (norm(regla["producto"]), regla["condicion"])
            if clave in vistos:
                errores.append(f"{etiqueta}: producto duplicado para esa condición (clave producto + condicion)")
            vistos[clave] = True
        if isinstance(dataset, dict) and isinstance(regla, dict):
            if regla.get("sourceVersion") != dataset.get("version") or regla.get("sourceDataDate") != dataset.get("fechaInterna"):
                errores.append(f"{etiqueta}: la versión o fecha del dato no coincide con «dataset»")
            if regla.get("url") != dataset.get("url") or regla.get("fuente") != dataset.get("nombre"):
                errores.append(f"{etiqueta}: la fuente o la URL no coincide con «dataset»")
    return errores


def main(argv):
    ruta = Path(argv[1]) if len(argv) > 1 else RUTA_REGLAS
    try:
        doc = json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"ERROR: no se pudo leer {ruta}: {exc}", file=sys.stderr)
        return 2
    errores = validar_documento(doc, nombres_catalogo())
    if errores:
        print(f"{len(errores)} problema(s) en {ruta}:", file=sys.stderr)
        for e in errores:
            print(f"  - {e}", file=sys.stderr)
        return 1
    n = len(doc["reglas"])
    productos = len({norm(r["producto"]) for r in doc["reglas"]})
    print(f"OK: {n} regla(s) válida(s) para {productos} producto(s) en {ruta}.")
    if n == 0:
        print("Aviso: no hay reglas publicadas. La app usa solo el catálogo local (sin fuente verificada).")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
