#!/usr/bin/env python3
"""Construye y verifica las reglas de MeFood a partir de FoodKeeper (USDA/FSIS).

Entrada: un foodkeeper.json que TÚ descargaste con el navegador y que NO se publica (está en .gitignore).
Sin red. No se automatiza ninguna descarga.

Qué hace:
  1. Lee las filas aprobadas del archivo y calcula cada duración (extremo inferior del rango).
  2. Verifica las asociaciones producto-fila: la fila debe nombrar al producto y, si hay otras filas
     candidatas, debe existir una decisión registrada. Si algo falla, no escribe nada.
  3. Escribe docs/revision-foodkeeper.md y, con --escribir-reglas, data/reglas.json.

Uso:
  python3 scripts/revisar_foodkeeper.py foodkeeper.json                      # solo verifica y escribe el documento
  python3 scripts/revisar_foodkeeper.py foodkeeper.json --escribir-reglas    # además escribe data/reglas.json
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from validar_reglas import FACTOR_DIAS, nombres_catalogo, norm, validar_documento  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
SALIDA_DOC = RAIZ / "docs" / "revision-foodkeeper.md"
SALIDA_REGLAS = RAIZ / "data" / "reglas.json"

DATASET = {
    "nombre": "USDA FSIS FoodKeeper",
    "version": 128,
    "fechaInterna": "2018-09-06",
    "fechaRevision": "2026-12-14",
    "url": "https://catalog.data.gov/dataset/fsis-foodkeeper-data",
    "observaciones": [
        "Data.gov muestra una actualización del catálogo en 2025, pero el archivo descargado contiene internamente la versión 128 de 2018-09-06. No es una edición de 2025.",
        "El prefijo DOP de las columnas se interpreta como Date of Purchase (desde la fecha de compra). Es una interpretación corroborada externamente, pendiente de confirmación en la documentación oficial de FSIS.",
        "Son recomendaciones de EE. UU. (jurisdiccion US). No se aplican automáticamente a productos con contexto regional (p. ej. Huevos, Colombia).",
        "Política de conversión (D-04, aprobada): extremo inferior del rango; 1 semana = 7 días, 1 mes = 30 días, 1 año = 365 días. Valores cualitativos no se convierten.",
    ],
}
JURISDICCION = "US"

DEC_DERIVADOS = "Se descartan las filas de derivados y otras presentaciones (jugos, salsas, extractos, enlatados, mezclas)."

# producto: id de FoodKeeper, nombre y subtítulo esperados (guarda contra un archivo distinto), término que debe nombrarlo,
# condiciones aprobadas [(condicion, columna de cierre, columna tras abrir | None, canOpen, refrigerateOnOpen)],
# tipo de asociación y observación/decisión que se conservan como procedencia.
APROBADAS = [
    dict(producto="Manzana", id=248, nombre="manzanas", sub="", termino=r"\bmanzanas?\b", match="exacta",
         conds=[("refrigerado", "DOP_Refrigerate", None, False, False)], obs="",
         decision="Fila «Manzanas» (fruta fresca). " + DEC_DERIVADOS),
    dict(producto="Pepino", id=283, nombre="pepinos", sub="", termino=r"\bpepinos?\b", match="exacta",
         conds=[("refrigerado", "DOP_Refrigerate", None, False, False)], obs="",
         decision="Fila «Pepinos» (fresco). " + DEC_DERIVADOS),
    dict(producto="Fresa", id=481, nombre="fresas, freson, frutilla", sub="", termino=r"\bfresas?\b", match="exacta",
         conds=[("refrigerado", "DOP_Refrigerate", None, False, False)], obs="",
         decision="La fila nombra sinónimos de la misma fruta («fresas, fresón, frutilla»). " + DEC_DERIVADOS),
    dict(producto="Mermelada", id=347, nombre="mermeladas, jaleas, preservas de fruta", sub="", termino=r"\bmermeladas?\b", match="agrupada",
         conds=[("ambiente", "DOP_Pantry", "Refrigerate_After_Opening", True, True)],
         obs="la fila agrupa «Mermeladas, jaleas, preservas de fruta»; se aplica a Mermelada.",
         decision="Fila única que incluye mermelada. Cerrado en despensa; tras abrir, refrigerar."),
    dict(producto="Cebolla", id=294, nombre="cebolla", sub="seca", termino=r"\bcebollas?\b", match="exacta",
         conds=[("ambiente", "DOP_Pantry", None, False, False), ("refrigerado", "DOP_Refrigerate", None, False, False)],
         obs="variante cebolla seca.",
         decision="Aprobada «Cebolla seca» (id 294). La fila 295 es cebolla verde/cebollín y la 475 es cebolla en polvo: otros productos."),
    dict(producto="Papa", id=297, nombre="papas", sub="", termino=r"\bpapas?\b", match="exacta",
         conds=[("ambiente", "DOP_Pantry", None, False, False), ("refrigerado", "DOP_Refrigerate", None, False, False)],
         obs="papa fresca.",
         decision="Papa fresca (id 297, «Productos Frescos»). Se descartan congeladas, fritas, instantáneas y ensalada de papas."),
    dict(producto="Zanahoria", id=279, nombre="zanahorias, chirivia", sub="", termino=r"\bzanahorias?\b", match="agrupada",
         conds=[("refrigerado", "DOP_Refrigerate", None, False, False)],
         obs="la fila agrupa «Zanahorias, chirivía»; se aplica a Zanahoria.",
         decision="Se descartan «Mini zanahorias» (id 491) y el jugo de zanahoria (id 538): otras presentaciones."),
    dict(producto="Brócoli", id=276, nombre="brocoli y grelo (brocoli raab o rapini)", sub="", termino=r"\bbrocolis?\b", match="agrupada",
         conds=[("refrigerado", "DOP_Refrigerate", None, False, False)],
         obs="la fila agrupa «Brócoli y Grelo (Brócoli Raab o rapini)»; se aplica a Brócoli.",
         decision="Única fila de brócoli fresco."),
    dict(producto="Limón", id=256, nombre="frutas citricas", sub="limon, lima, naranja, toronja, mandarin , clementinas",
         termino=r"\blimon(es)?\b", match="agrupada",
         conds=[("refrigerado", "DOP_Refrigerate", None, False, False)],
         obs="la fila agrupa «Frutas cítricas» (limón, lima, naranja, toronja, mandarina, clementinas); se aplica a Limón.",
         decision="La fila «Frutas cítricas» nombra expresamente el limón. Se descartan jugos y extractos."),
    dict(producto="Naranja", id=256, nombre="frutas citricas", sub="limon, lima, naranja, toronja, mandarin , clementinas",
         termino=r"\bnaranjas?\b", match="agrupada",
         conds=[("refrigerado", "DOP_Refrigerate", None, False, False)],
         obs="la fila agrupa «Frutas cítricas» (limón, lima, naranja, toronja, mandarina, clementinas); se aplica a Naranja.",
         decision="La fila «Frutas cítricas» nombra expresamente la naranja. Se descartan los jugos (ids 455–457)."),
    dict(producto="Espinaca", id=291, nombre="lechuga", sub="hojas, espinacas", termino=r"\bespinacas?\b", match="agrupada",
         conds=[("refrigerado", "DOP_Refrigerate", None, False, False)],
         obs="no existe una fila «Espinaca»; se usa «Lechuga · Hojas, espinacas», que nombra la espinaca en el subtítulo.",
         decision="La fila 291 nombra espinacas (subtítulo y palabra clave «spinach»). Se descarta la 415 «Bolsa de Vegetales» (verdura embolsada, otro producto).",
         confirmar="Dos filas nombran la espinaca (291 y 415). Ambas dan el mismo extremo inferior, así que el valor no cambia con la elección; aun así la asociación se apoya en un subtítulo.",
         confirmada="Confirmado por el propietario (2026-12-14): se mantiene en 3 días con la fila 291. La fila 415 (verdura embolsada) también da 3 días como extremo inferior, pero sus 3–5 días cuentan desde la fecha impresa en la bolsa, no desde la compra: coincide el número, no la base, así que no es una segunda fuente del mismo dato."),
    dict(producto="Pan tajado", id=195, nombre="productos de pan, comerciales", sub="incluyendo pan de molde, pan sin levadura, rollos y panecilloss",
         termino=r"\bpan\b", match="agrupada",
         conds=[("ambiente", "DOP_Pantry", "Refrigerate_After_Opening", True, True)],
         obs="la fila agrupa «Productos de pan, comerciales» (pan de molde, pan sin levadura, rollos y panecillos); se aplica a Pan tajado.",
         decision="Pan comercial de molde (id 195). Se descartan pan integral (460, 461), pan casero (574), pan rallado (643) y mezclas.",
         confirmar="La fila 461 «Pan integral · Horneado comercialmente, rebanado» también describe pan rebanado comercial y da un valor distinto (ver alternativas). El catálogo no distingue pan integral de pan de molde.",
         confirmada="Confirmado por el propietario (2026-12-14): se mantiene Pan tajado en 14 días. Criterio del propietario: la fila 195 es pan de molde comercial y la 461 es pan integral. El archivo no atribuye la diferencia a ese motivo (solo dice que el pan casero dura menos por la falta de conservantes): es un juicio del propietario, no un dato de FoodKeeper.",
         advertencia="Abierta: las filas 461 y 460 aconsejan NO refrigerar el pan (se seca y se pone rancio). La 195, la que usa la regla, da 2–3 semanas refrigerado tras abrir, y por eso la regla tiene `refrigerateOnOpen` verdadero: MeFood mueve el pan abierto a la nevera. Es un asunto de calidad, no de seguridad. Pendiente de decisión del propietario."),
]

RETIRADA = dict(producto="Huevos", id=21, campo="DOP_Refrigerate")
PENDIENTES = {
    "Aguacate": "Pendiente por decisión del propietario. FoodKeeper (id 250) indica madurar fuera de la nevera y refrigerar ya maduro.",
    "Cilantro": "Pendiente por decisión del propietario.",
    "Pera": "Pendiente. La fila (id 266) agrupa melocotones, nectarinas, ciruelas, peras y zapote.",
    "Banano": "Pendiente. La fila «Guineos» (id 251, palabra clave Bananas) no es «Plátano» (id 268, Plantains).",
    "Lechuga": "Pendiente. Hay dos filas: iceberg y romana (id 290) y hojas (id 291), y el catálogo no distingue variedad.",
    "Tomate": "Sin número publicable: la fila (id 306) solo dice «Cuando madure», un valor cualitativo que no se convierte en días.",
    "Leche": "Sin número publicable: la fila (id 27) solo dice «Fecha de uso» (use by date).",
    "Yogur": "Pendiente: la fila (id 33) no trae días tras abrir, y una regla con la apertura vacía sería incompleta.",
    "Queso": "Pendiente: hay 13 filas por tipo de queso y ninguna representa un «Queso» genérico.",
    "Atún": "Pendiente: la fila enlatada (id 618) no trae días tras abrir; la de «Paquete» (id 617) es otro envase.",
}


def filas(libro, hoja):
    datos = next(h for h in libro["sheets"] if h["name"] == hoja)["data"]
    return [{k: v for celda in fila for k, v in celda.items()} for fila in datos]


def rango(p, col):
    mn, mx, me = p.get(col + "_Min"), p.get(col + "_Max"), p.get(col + "_Metric")
    if mn is None or mx is None or me is None:
        return None
    return int(mn), int(mx), me


def txt_rango(mn, mx):
    return str(mn) if mn == mx else f"{mn}-{mx}"


def conversion(r):
    """(extremo inferior, unidad, factor, días) o None si la unidad no es numérica."""
    mn, _, me = r
    if me not in FACTOR_DIAS:
        return None
    return mn, me, FACTOR_DIAS[me], mn * FACTOR_DIAS[me]


def fecha_iso(mdy):
    m, d, a = mdy.split("-")
    return f"{a}-{m}-{d}"


def nombre_fila(p):
    return str(p["Name"]).strip() + (f" · {str(p['Name_subtitle']).strip()}" if p.get("Name_subtitle") else "")


# Derivados y presentaciones procesadas: no son «el mismo alimento fresco» (se comparan solo filas de otro tipo).
DERIVADOS = re.compile(r"jugo|salsa|extracto|compota|sidra|polvo|mezcla|enlatad|frit|ensalada|congelad|tarta|rallad|pastel|aceite|secos|pasta|instant|pure|sopa|cereal|bebida|comidas|llevar")
FAMILIA = {"ambiente": ("Pantry", "DOP_Pantry"), "refrigerado": ("Refrigerate", "DOP_Refrigerate")}


def alternativas(productos, ap, cond, dias):
    """Otras filas que nombran al producto (en el nombre O en el subtítulo), no son derivados y traen días para esa condición."""
    rx = re.compile(ap["termino"])
    salida = []
    for pid, p in productos.items():
        if pid == ap["id"]:
            continue
        n, sub = norm(p["Name"]), norm(p.get("Name_subtitle") or "")
        if not (rx.search(n) or rx.search(sub)) or DERIVADOS.search(n + " " + sub):
            continue
        for col in FAMILIA[cond]:
            r = rango(p, col)
            c = conversion(r) if r else None
            if c:
                salida.append(dict(id=pid, nombre=nombre_fila(p), col=col, dias=c[3], difiere=c[3] != dias))
    return salida


def verificar(libro, productos):
    """Devuelve (errores, informe). No escribe nada."""
    errores, informe = [], []
    vigente = [v for v in filas(libro, "Version") if v.get("Current_Version") == "Yes"]
    if not vigente or int(vigente[-1]["Data_Version_Number"]) != DATASET["version"] or fecha_iso(vigente[-1]["Modified_Date"]) != DATASET["fechaInterna"]:
        errores.append("el archivo no es la versión 128 de 2018-09-06 que se revisó: hay que repetir la revisión")
    for ap in APROBADAS:
        fila = productos.get(ap["id"])
        if fila is None:
            errores.append(f"{ap['producto']}: no existe la fila {ap['id']}")
            continue
        n_fila, s_fila = norm(fila["Name"]), norm(fila.get("Name_subtitle") or "")
        if n_fila != ap["nombre"] or s_fila != ap["sub"]:
            errores.append(f"{ap['producto']}: la fila {ap['id']} es «{nombre_fila(fila)}», no la aprobada")
        rx = re.compile(ap["termino"])
        en_nombre, en_sub = bool(rx.search(n_fila)), bool(rx.search(s_fila))
        if not (en_nombre or en_sub):
            errores.append(f"{ap['producto']}: la fila {ap['id']} no nombra al producto")
        otras = [pid for pid, p in productos.items() if pid != ap["id"] and rx.search(norm(p["Name"]))]
        if otras and not ap["decision"].strip():
            errores.append(f"{ap['producto']}: hay otras filas candidatas ({otras[:6]}) y no hay una decisión registrada")
        alts = []
        for cond, col, *_ in ap["conds"]:
            r = rango(fila, col)
            c = conversion(r) if r else None
            if c:
                alts += [dict(a, cond=cond) for a in alternativas(productos, ap, cond, c[3])]
        informe.append(dict(producto=ap["producto"], id=ap["id"], fila=nombre_fila(fila), via="nombre" if en_nombre else "subtítulo",
                            otras=[f"{pid} {str(productos[pid]['Name']).strip()}" for pid in otras[:8]], n_otras=len(otras), decision=ap["decision"],
                            alternativas=alts, depende=any(a["difiere"] for a in alts), confirmar=ap.get("confirmar", ""),
                            confirmada=ap.get("confirmada", ""), advertencia=ap.get("advertencia", "")))
    return errores, informe


def construir(productos):
    reglas, errores = [], []
    for ap in APROBADAS:
        fila = productos[ap["id"]]
        for cond, col, col_ap, can_open, refr_abrir in ap["conds"]:
            r = rango(fila, col)
            c = conversion(r) if r else None
            if not c:
                errores.append(f"{ap['producto']} ({cond}): «{col}» no es un valor numérico utilizable")
                continue
            mn, me, factor, dias = c
            metodo = f"extremo inferior del rango: {mn} {me} × {factor} = {dias} días"
            nota = (f"Referencia de frescura y calidad, no garantía de seguridad alimentaria. Recomendación de EE. UU. (USDA), no validada para Colombia. "
                    f"FoodKeeper registro {ap['id']} «{nombre_fila(fila)}», columna {col}: {txt_rango(r[0], r[1])} {me}; extremo inferior ({mn} × {factor} = {dias} días).")
            regla = {
                "producto": ap["producto"], "condicion": cond, "jurisdiccion": JURISDICCION,
                "shelfLife": dias, "canOpen": can_open, "refrigerateOnOpen": refr_abrir, "daysAfterOpen": 0,
                "fuente": DATASET["nombre"], "url": DATASET["url"], "nota": "", "consultado": DATASET["fechaRevision"],
                "sourceRecordId": ap["id"], "sourceRecordName": nombre_fila(fila), "sourceField": col,
                "sourceRange": txt_rango(r[0], r[1]), "sourceMetric": me, "sourceVersion": DATASET["version"],
                "sourceDataDate": DATASET["fechaInterna"], "conversionMethod": "", "sourceMatch": ap["match"],
            }
            if col_ap:
                r2 = rango(fila, col_ap)
                c2 = conversion(r2) if r2 else None
                if not c2:
                    errores.append(f"{ap['producto']} ({cond}): «{col_ap}» no es un valor numérico utilizable")
                    continue
                mn2, me2, f2, d2 = c2
                regla.update(daysAfterOpen=d2, sourceFieldAfterOpen=col_ap, sourceRangeAfterOpen=txt_rango(r2[0], r2[1]), sourceMetricAfterOpen=me2)
                metodo += f"; tras abrir: {mn2} {me2} × {f2} = {d2} días"
                nota += f" Tras abrir, refrigerar (columna {col_ap}): {txt_rango(r2[0], r2[1])} {me2}; extremo inferior ({mn2} × {f2} = {d2} días)."
            if ap["match"] == "agrupada":
                nota += f" Asociación agrupada: {ap['obs']}"
            elif ap["obs"]:
                nota += f" Observación: {ap['obs']}"
            regla["conversionMethod"], regla["nota"] = metodo, nota
            reglas.append(regla)
    return reglas, errores


def documento(libro, productos, reglas, informe):
    w = []
    a = w.append
    v = DATASET
    a("# Revisión de reglas de FoodKeeper (USDA/FSIS)\n")
    a("> Generado por `scripts/revisar_foodkeeper.py` a partir de un `foodkeeper.json` descargado con el navegador. **El archivo original no se publica** (`.gitignore`). Aprobado por el propietario el 2026-12-14. No hay recursos AWS creados.\n")
    a("## Procedencia\n")
    a(f"- Dataset: **{v['nombre']}**")
    a(f"- Versión interna del archivo: **{v['version']}** · fecha interna: **{v['fechaInterna']}** (`{libro['fileName']}`)")
    a(f"- Fecha de revisión del conjunto: **{v['fechaRevision']}**")
    a(f"- Referencia (página del conjunto de datos): <{v['url']}>")
    a("- No se inventan URLs por producto. La página del conjunto es la referencia; el **ID de registro más el nombre de la columna** identifican el dato concreto dentro del archivo.")
    for o in v["observaciones"]:
        a(f"- {o}")
    a("")
    a("## Reglas aprobadas\n")
    productos_n = len({r["producto"] for r in reglas})
    a(f"**{len(reglas)} reglas para {productos_n} productos**, con la clave propuesta (producto, condición). Un producto puede tener varias condiciones (cebolla y papa: despensa y refrigerado).\n")
    a("| Producto | Condición | Días | Registro y columna | Rango original | Conversión | Tras abrir | Asociación |")
    a("| --- | --- | --- | --- | --- | --- | --- | --- |")
    for r in reglas:
        ap_ = f"{r['sourceRangeAfterOpen']} {r['sourceMetricAfterOpen']} → {r['daysAfterOpen']} d (`{r['sourceFieldAfterOpen']}`)" if r["canOpen"] else "—"
        a(f"| {r['producto']} | {r['condicion']} | **{r['shelfLife']}** | {r['sourceRecordId']} · {r['sourceRecordName']} · `{r['sourceField']}` | {r['sourceRange']} {r['sourceMetric']} | {r['conversionMethod'].split(';')[0].replace('extremo inferior del rango: ', '')} | {ap_} | {r['sourceMatch']} |")
    a("\nLas duraciones se aplican **únicamente** cuando la condición de la regla coincide con la condición de almacenamiento del alimento (despensa = ambiente; nevera y cajón de verduras = refrigerado). Si no coincide, se conserva el valor local. Las asociaciones agrupadas conservan su observación de procedencia en `nota`.\n")
    a("## Verificación de asociaciones (ambigüedad)\n")
    a("Una asociación se acepta solo si **la fila nombra al producto** (en el nombre o en el subtítulo) y, cuando hay otras filas candidatas, **existe una decisión registrada** que explica la elección. El script aborta sin escribir nada si algo de esto falla.\n")
    a("| Producto | Fila elegida | Nombra al producto en | Otras filas candidatas con días (misma condición) | ¿El valor depende de la elección? | Resolución |")
    a("| --- | --- | --- | --- | --- | --- |")
    for i in informe:
        if i["alternativas"]:
            alts = "; ".join(f"{a_['id']} {a_['nombre']} ({a_['cond']}, `{a_['col']}`): **{a_['dias']} d**" + ("" if a_["difiere"] else " (igual)") for a_ in i["alternativas"][:6])
        else:
            alts = "ninguna"
        dep = "**sí**" if i["depende"] else "no"
        a(f"| {i['producto']} | {i['id']} · {i['fila']} | {i['via']} | {alts} | {dep} | {i['decision']} |")
    dependen = [i["producto"] for i in informe if i["depende"]]
    por_confirmar = [i for i in informe if i["confirmar"] and not i["confirmada"]]
    confirmadas = [i for i in informe if i["confirmada"]]
    abiertas = [i for i in informe if i["advertencia"]]
    a("")
    a(f"**Resultado.** El valor depende de la fila elegida en: {', '.join(dependen) if dependen else 'ninguno'}. En cada caso la elección está registrada como decisión del propietario (arriba).")
    if confirmadas:
        a("\n**Asociaciones confirmadas por el propietario (2026-12-14):**\n")
        for i in confirmadas:
            a(f"- **{i['producto']}**: {i['confirmada']}")
    if abiertas:
        a("\n**Advertencias abiertas (no cambian ningún número):**\n")
        for i in abiertas:
            a(f"- **{i['producto']}**: {i['advertencia']}")
    if por_confirmar:
        a("\n**Asociaciones que aún requieren confirmación explícita:**\n")
        for i in por_confirmar:
            a(f"- **{i['producto']}**: {i['confirmar']}")
    a("")
    h = productos[RETIRADA["id"]]
    rh = rango(h, RETIRADA["campo"])
    a("## Retirada: Huevos (contexto regional)\n")
    a("**La aprobación anterior de Huevos = 21 días refrigerados queda retirada** (2026-12-14). No se publica ninguna regla numérica de FoodKeeper para Huevos.\n")
    a(f"- Dato de FoodKeeper que NO se publica: registro {h['ID']:.0f} «{nombre_fila(h)}», columna `{RETIRADA['campo']}`: {txt_rango(rh[0], rh[1])} {rh[2]} (jurisdicción US).")
    a("- Motivo: son prácticas de EE. UU. (huevo comercial lavado y sanitizado, refrigerado en la distribución), distintas de otras regiones. En Colombia hay recomendaciones locales con matices y la vida útil la define el productor o proveedor. Detalle en `docs/huevos-contexto-regional.md`.")
    a("- Modelo: Huevos es un producto con `contextoRegional` (`CO`, «huevo fresco con cáscara»). Una regla solo se aplica a él si declara esa misma jurisdicción y variante. Una regla `US` se ignora y el validador la rechaza.")
    a("- Interfaz: Huevos muestra «Sin fuente verificada · guíate por el empaque o el productor».\n")
    a("## Pendientes (sin regla numérica)\n")
    a("Se mantiene el catálogo local y el indicador «Sin fuente verificada».\n")
    a("| Producto | Motivo |\n| --- | --- |")
    for k, m in PENDIENTES.items():
        a(f"| {k} | {m} |")
    a("| Huevos | Retirada por contexto regional (ver arriba). Espera una regla local específica. |")
    a("\n## Reproducir\n")
    a("```bash\npython3 scripts/revisar_foodkeeper.py foodkeeper.json --escribir-reglas\npython3 scripts/validar_reglas.py\n```")
    return "\n".join(w) + "\n"


def main(argv):
    args = [a for a in argv[1:] if not a.startswith("--")]
    if len(args) != 1:
        print(__doc__)
        return 2
    libro = json.loads(Path(args[0]).read_text(encoding="utf-8"))
    productos = {int(p["ID"]): p for p in filas(libro, "Product")}
    errores, informe = verificar(libro, productos)
    reglas, e2 = construir(productos)
    errores += e2
    doc = {"version": 1, "dataset": DATASET, "reglas": reglas}
    errores += validar_documento(doc, nombres_catalogo())
    if errores:
        print(f"{len(errores)} problema(s). No se escribió nada:", file=sys.stderr)
        for e in errores:
            print("  -", e, file=sys.stderr)
        return 1
    SALIDA_DOC.write_text(documento(libro, productos, reglas, informe), encoding="utf-8")
    print(f"Escrito {SALIDA_DOC.relative_to(RAIZ)}")
    if "--escribir-reglas" in argv:
        SALIDA_REGLAS.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Escrito {SALIDA_REGLAS.relative_to(RAIZ)}: {len(reglas)} reglas, {len({r['producto'] for r in reglas})} productos")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
