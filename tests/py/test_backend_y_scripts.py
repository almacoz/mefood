"""Pruebas de la Lambda y de los scripts. Sin red, sin AWS, sin boto3 (cliente simulado a mano).
Ejecutar: python3 -m pytest tests/py -q
"""
import json
import logging
import sys
from decimal import Decimal
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(RAIZ / "backend"))
sys.path.insert(0, str(RAIZ / "scripts"))

import lambda_function as lf  # noqa: E402
import validar_reglas as vr  # noqa: E402
import cargar_reglas as cr  # noqa: E402

# Regla de PRUEBA: vive solo aquí, jamás en data/reglas.json. Los valores no son datos alimentarios.
def regla(**cambios):
    base = {"producto": "Leche", "condicion": "refrigerado", "jurisdiccion": "US", "shelfLife": 4, "canOpen": True, "refrigerateOnOpen": True,
            "daysAfterOpen": 2, "fuente": "Fuente de prueba", "url": "https://ejemplo.test/ref", "nota": "Referencia de frescura y calidad de prueba",
            "consultado": "2026-12-14", "sourceRecordId": 1, "sourceRecordName": "Leche de prueba", "sourceField": "DOP_Refrigerate",
            "sourceRange": "4", "sourceMetric": "Días", "sourceVersion": 128, "sourceDataDate": "2018-09-06",
            "conversionMethod": "extremo inferior del rango: 4 Días × 1 = 4 días; tras abrir: 2 Días × 1 = 2 días", "sourceMatch": "exacta",
            "sourceFieldAfterOpen": "Refrigerate_After_Opening", "sourceRangeAfterOpen": "2", "sourceMetricAfterOpen": "Días"}
    base.update(cambios)
    return base


def evento(metodo="GET"):
    return {"requestContext": {"http": {"method": metodo, "sourceIp": "203.0.113.9"}}, "headers": {"x-secreto": "no-leer"}, "body": "no-leer"}


@pytest.fixture(autouse=True)
def limpiar(monkeypatch):
    lf._cache.update(hasta=0.0, reglas=None)
    monkeypatch.setenv("TABLE_NAME", "mefood-reglas")
    yield


def tabla_falsa(paginas):
    """Devuelve (objeto con scan, lista de llamadas). Cada página es la respuesta de un Scan."""
    llamadas, it = [], iter(paginas)

    class T:
        def scan(self, **kw):
            llamadas.append(kw)
            return next(it)
    return T(), llamadas


# ----------------------------------------------------------------------------- Lambda
def test_pagina_hasta_agotar_LastEvaluatedKey(monkeypatch):
    t, llamadas = tabla_falsa([
        {"Items": [regla(producto="Yogur")], "LastEvaluatedKey": {"producto": "Yogur"}},
        {"Items": [regla(producto="Leche")], "LastEvaluatedKey": {"producto": "Leche"}},
        {"Items": [regla(producto="Atún")]},
    ])
    monkeypatch.setattr(lf, "_tabla_dynamodb", lambda: t)
    r = lf.lambda_handler(evento(), None)
    assert r["statusCode"] == 200
    assert [x["producto"] for x in json.loads(r["body"])["reglas"]] == ["Atún", "Leche", "Yogur"]
    assert llamadas == [{}, {"ExclusiveStartKey": {"producto": "Yogur"}}, {"ExclusiveStartKey": {"producto": "Leche"}}]


def test_respuesta_json_con_estructura_y_sin_cors(monkeypatch):
    t, _ = tabla_falsa([{"Items": [regla()]}])
    monkeypatch.setattr(lf, "_tabla_dynamodb", lambda: t)
    r = lf.lambda_handler(evento(), None)
    assert r["headers"]["Content-Type"] == "application/json"
    assert not [h for h in r["headers"] if h.lower().startswith("access-control")], "el CORS lo gestiona la Function URL"
    assert list(json.loads(r["body"])) == ["reglas"]


def test_decimal_de_dynamodb_se_serializa(monkeypatch):
    t, _ = tabla_falsa([{"Items": [regla(shelfLife=Decimal("4"), daysAfterOpen=Decimal("2"))]}])
    monkeypatch.setattr(lf, "_tabla_dynamodb", lambda: t)
    cuerpo = json.loads(lf.lambda_handler(evento(), None)["body"])
    assert cuerpo["reglas"][0]["shelfLife"] == 4 and isinstance(cuerpo["reglas"][0]["shelfLife"], int)


@pytest.mark.parametrize("metodo", ["POST", "PUT", "DELETE", "PATCH", "OPTIONS", "", "get"[:0]])
def test_solo_get_los_demas_devuelven_405_sin_tocar_dynamodb(monkeypatch, metodo):
    def no_debe_llamarse():
        raise AssertionError("no debe consultar DynamoDB")
    monkeypatch.setattr(lf, "_tabla_dynamodb", no_debe_llamarse)
    r = lf.lambda_handler(evento(metodo), None)
    assert r["statusCode"] == 405 and r["headers"]["Allow"] == "GET"


def test_eventos_malformados_no_rompen():
    for ev in (None, {}, {"requestContext": None}, {"requestContext": {"http": None}}):
        assert lf.lambda_handler(ev, None)["statusCode"] == 405


def test_error_interno_responde_generico_y_registra_sin_datos_del_cliente(monkeypatch, caplog):
    def falla():
        raise RuntimeError("detalle interno: arn:aws:dynamodb:...")
    monkeypatch.setattr(lf, "_tabla_dynamodb", falla)
    with caplog.at_level(logging.ERROR):
        r = lf.lambda_handler(evento(), None)
    assert r["statusCode"] == 500
    assert json.loads(r["body"]) == {"error": "servicio_no_disponible"}
    assert "arn:aws" not in r["body"] and "RuntimeError" not in r["body"]
    registro = caplog.text
    assert "203.0.113.9" not in registro and "no-leer" not in registro and "x-secreto" not in registro


def test_reglas_invalidas_se_descartan_y_solo_se_registra_el_nombre(monkeypatch, caplog):
    t, _ = tabla_falsa([{"Items": [regla(producto="Bueno"), regla(producto="Malo", url="http://no-https"), regla(producto="Malo2", shelfLife="x")]}])
    monkeypatch.setattr(lf, "_tabla_dynamodb", lambda: t)
    with caplog.at_level(logging.WARNING):
        r = lf.lambda_handler(evento(), None)
    assert [x["producto"] for x in json.loads(r["body"])["reglas"]] == ["Bueno"]
    assert "Malo" in caplog.text


def test_cache_evita_lecturas_repetidas(monkeypatch):
    t, llamadas = tabla_falsa([{"Items": [regla()]}, {"Items": [regla(producto="Otro")]}])
    monkeypatch.setattr(lf, "_tabla_dynamodb", lambda: t)
    lf.lambda_handler(evento(), None)
    lf.lambda_handler(evento(), None)
    assert len(llamadas) == 1


def test_el_codigo_no_lee_cuerpo_cabeceras_ni_parametros_ni_credenciales():
    codigo = (RAIZ / "backend" / "lambda_function.py").read_text(encoding="utf-8")
    codigo = "\n".join(l for l in codigo.splitlines() if not l.lstrip().startswith("#") and '"""' not in l)
    for prohibido in ('["body"]', '.get("body")', "queryStringParameters", '["headers"]', 'event.get("headers")', "AKIA", "aws_secret", "put_item", "delete_item", "update_item", "logger.info(event", "print(event"):
        assert prohibido not in codigo, prohibido


# ----------------------------------------------------------------------------- validador
CATALOGO = vr.nombres_catalogo()


def problemas(**cambios):
    return vr.validar_regla(regla(**cambios), CATALOGO)


def test_regla_de_prueba_valida():
    assert problemas() == []


@pytest.mark.parametrize("cambios,fragmento", [
    ({"shelfLife": 0}, "fuera de rango"), ({"shelfLife": True}, "int"), ({"shelfLife": "4"}, "int"), ({"shelfLife": 4.5}, "int"),
    ({"producto": ""}, "sin completar"), ({"fuente": "TODO"}, "sin completar"), ({"nota": "N/A"}, "sin completar"),
    ({"url": "http://ejemplo.test"}, "https"), ({"url": "https://"}, "https"), ({"url": "javascript:alert(1)"}, "https"),
    ({"url": "https://example.com/x"}, "sin completar"), ({"condicion": "caliente"}, "condicion"),
    ({"canOpen": True, "daysAfterOpen": 0}, "mayor que 0"), ({"canOpen": False, "daysAfterOpen": 3}, "canOpen"),
    ({"consultado": "13/12/2026"}, "AAAA-MM-DD"), ({"consultado": "2999-01-01"}, "futura"),
    ({"producto": "Papaya"}, "no existe en el catálogo"),
])
def test_rechaza_valores_invalidos(cambios, fragmento):
    assert any(fragmento in e for e in problemas(**cambios)), problemas(**cambios)


def test_rechaza_campos_faltantes_y_no_previstos():
    r = regla(); del r["url"]
    assert any("falta el campo «url»" in e for e in vr.validar_regla(r, CATALOGO))
    assert any("no previsto" in e for e in vr.validar_regla(regla(extra="x"), CATALOGO))
    assert vr.validar_regla("no soy un objeto") == ["la regla no es un objeto"]


def test_documento_detecta_duplicados_y_version():
    doc = {"version": 1, "reglas": [regla(), regla(producto="LECHE")]}
    assert any("duplicado" in e for e in vr.validar_documento(doc, CATALOGO))
    assert vr.validar_documento({"version": 2, "reglas": []})
    assert vr.validar_documento({"version": 1, "reglas": {}})


def test_el_catalogo_leido_de_catalogo_js_tiene_23_productos():
    assert len(CATALOGO) == 23 and "papa" in CATALOGO and "papaya" not in CATALOGO


def test_data_reglas_json_publicado_es_valido_y_sin_datos_inventados():
    doc = json.loads((RAIZ / "data" / "reglas.json").read_text(encoding="utf-8"))
    assert vr.validar_documento(doc, CATALOGO) == []
    for r in doc["reglas"]:
        assert r.get("consultado"), f"{r['producto']}: toda regla publicada necesita «consultado» (alguien abrió la fuente)"


# ----------------------------------------------------------------------------- cargador
def test_simulacion_no_escribe_ni_crea_la_tabla():
    def no_debe_llamarse():
        raise AssertionError("no debe crear la tabla en simulación")
    assert cr.cargar([regla()], "mefood-reglas", aplicar=False, crear_tabla=no_debe_llamarse) == {"escritas": 0, "simuladas": 1}


def test_aplicar_escribe_cada_regla():
    escritas = []

    class T:
        def put_item(self, Item):
            escritas.append(Item)
    assert cr.cargar([regla(), regla(producto="Yogur")], "t", True, lambda: T())["escritas"] == 2
    assert [i["producto"] for i in escritas] == ["Leche", "Yogur"]


def test_no_escribe_lista_vacia():
    with pytest.raises(ValueError):
        cr.cargar([], "t", True, lambda: None)


def test_el_cargador_no_acepta_credenciales_por_argumento(capsys):
    with pytest.raises(SystemExit):
        cr.main(["--access-key", "AKIA...", "--secret-key", "x"])
    fuente = (RAIZ / "scripts" / "cargar_reglas.py").read_text(encoding="utf-8")
    assert "aws_access_key_id" not in fuente and "aws_secret_access_key" not in fuente


def test_cargador_valida_primero_y_no_escribe_si_hay_errores(tmp_path, capsys):
    malo = tmp_path / "r.json"
    malo.write_text(json.dumps({"version": 1, "reglas": [regla(shelfLife=0)]}), encoding="utf-8")
    assert cr.main(["--archivo", str(malo), "--aplicar"]) == 1
    assert "No se escribe nada" in capsys.readouterr().err


# ============================================================================= contexto regional y procedencia (2026-12-14)
HUEVOS_CO = dict(jurisdiccion="CO", variante="huevo fresco con cáscara")


def regla_huevos(**cambios):
    base = regla(producto="Huevos", condicion="refrigerado", canOpen=False, refrigerateOnOpen=False, daysAfterOpen=0, shelfLife=21,
                 sourceRange="3", sourceMetric="Semanas",
                 conversionMethod="extremo inferior del rango: 3 Semanas × 7 = 21 días")
    for k in ("sourceFieldAfterOpen", "sourceRangeAfterOpen", "sourceMetricAfterOpen"):
        base.pop(k, None)
    base.update(cambios)
    return base


def test_una_regla_de_usda_para_huevos_se_rechaza_por_contexto_regional():
    errores = vr.validar_regla(regla_huevos(), CATALOGO)          # jurisdiccion US, sin variante
    assert any("contexto regional CO" in e for e in errores), errores


@pytest.mark.parametrize("cambios", [
    {"jurisdiccion": "US", "variante": "huevo fresco con cáscara"},
    {"jurisdiccion": "CO"},
    {"jurisdiccion": "CO", "variante": "ovoproducto"},
    {"jurisdiccion": "ES", "variante": "huevo fresco con cáscara"},
])
def test_huevos_solo_acepta_la_jurisdiccion_y_variante_exactas(cambios):
    errores = vr.validar_regla(regla_huevos(**cambios), CATALOGO)
    assert any("contexto regional" in e for e in errores), (cambios, errores)


def test_una_regla_local_colombiana_con_la_variante_exacta_pasa_el_filtro_regional():
    errores = vr.validar_regla(regla_huevos(**HUEVOS_CO), CATALOGO)
    assert not [e for e in errores if "contexto regional" in e], errores


def test_el_contexto_regional_se_lee_de_catalogo_js_y_solo_afecta_a_huevos():
    assert vr.contexto_regional() == {"huevos": ("CO", "huevo fresco con cáscara")}


def test_productos_sin_contexto_regional_aceptan_reglas_de_usda():
    assert vr.validar_regla(regla(), CATALOGO) == []


def test_el_cargador_se_niega_a_escribir_una_regla_de_usda_para_huevos(tmp_path, capsys):
    doc = {"version": 1, "dataset": dataset_prueba(), "reglas": [regla_huevos()]}
    ruta = tmp_path / "r.json"
    ruta.write_text(json.dumps(doc), encoding="utf-8")
    assert cr.main(["--archivo", str(ruta), "--aplicar"]) == 1
    assert "contexto regional" in capsys.readouterr().err


def dataset_prueba():
    return {"nombre": "Fuente de prueba", "version": 128, "fechaInterna": "2018-09-06", "fechaRevision": "2026-12-14",
            "url": "https://ejemplo.test/ref", "observaciones": ["prueba"]}


# ----- conversión y valores cualitativos -----
@pytest.mark.parametrize("cambios,fragmento", [
    ({"sourceRange": "4-6", "sourceMetric": "Semanas", "shelfLife": 42,
      "conversionMethod": "extremo inferior del rango: 6 Semanas × 7 = 42 días; tras abrir: 2 Días × 1 = 2 días"}, "extremo inferior"),
    ({"sourceMetric": "Cuando Madure"}, "unidad numérica"),
    ({"sourceMetric": "Fecha de uso"}, "unidad numérica"),
    ({"sourceRange": "madura"}, "sourceRange"),
    ({"sourceRange": "6-4"}, "sourceRange"),
    ({"conversionMethod": "estimado"}, "conversionMethod"),
    ({"sourceMatch": "aproximada"}, "sourceMatch"),
    ({"jurisdiccion": "usa"}, "jurisdiccion"),
    ({"nota": "Duración recomendada"}, "frescura"),
    ({"sourceMatch": "agrupada"}, "agrupada"),
])
def test_validador_rechaza_conversiones_y_procedencia_incorrectas(cambios, fragmento):
    assert any(fragmento in e for e in problemas(**cambios)), problemas(**cambios)


def test_shelflife_debe_ser_el_extremo_inferior_del_rango_original():
    ok = problemas(sourceRange="4-6", sourceMetric="Semanas", shelfLife=28,
                   conversionMethod="extremo inferior del rango: 4 Semanas × 7 = 28 días; tras abrir: 2 Días × 1 = 2 días")
    assert ok == []
    mal = problemas(sourceRange="4-6", sourceMetric="Semanas", shelfLife=42,
                    conversionMethod="extremo inferior del rango: 4 Semanas × 7 = 42 días; tras abrir: 2 Días × 1 = 2 días")
    assert any("extremo inferior de sourceRange" in e for e in mal)


def test_una_asociacion_agrupada_exige_conservar_su_observacion():
    nota = "Referencia de frescura y calidad. Asociación agrupada: la fila agrupa varios productos."
    assert problemas(sourceMatch="agrupada", nota=nota) == []


def test_la_apertura_exige_procedencia_y_sin_apertura_no_debe_haberla():
    sin = regla(); del sin["sourceFieldAfterOpen"]
    assert any("canOpen" in e and "sourceFieldAfterOpen" in e for e in vr.validar_regla(sin, CATALOGO))
    cierre = regla(canOpen=False, refrigerateOnOpen=False, daysAfterOpen=0)
    assert any("tras abrir" in e for e in vr.validar_regla(cierre, CATALOGO))


def test_clave_producto_mas_condicion_permite_dos_condiciones_y_rechaza_repetir_una():
    dos = {"version": 1, "dataset": dataset_prueba(), "reglas": [regla(condicion="ambiente"), regla(condicion="refrigerado")]}
    assert not [e for e in vr.validar_documento(dos, CATALOGO) if "duplicado" in e]
    repetida = {"version": 1, "dataset": dataset_prueba(), "reglas": [regla(), regla(producto="LECHE")]}
    assert any("duplicado" in e for e in vr.validar_documento(repetida, CATALOGO))


def test_el_documento_exige_la_procedencia_del_conjunto_de_datos():
    sin = {"version": 1, "reglas": [regla()]}
    assert any("dataset" in e for e in vr.validar_documento(sin, CATALOGO))
    otra_version = {"version": 1, "dataset": dict(dataset_prueba(), version=129), "reglas": [regla()]}
    assert any("no coincide" in e for e in vr.validar_documento(otra_version, CATALOGO))


# ----- los datos publicados -----
DATOS = json.loads((RAIZ / "data" / "reglas.json").read_text(encoding="utf-8"))
APROBADO = {   # (producto, condicion): (días cerrado, días tras abrir). Transcrito del mensaje del propietario, 2026-12-14.
    ("Manzana", "refrigerado"): (28, 0), ("Pepino", "refrigerado"): (4, 0), ("Fresa", "refrigerado"): (2, 0),
    ("Mermelada", "ambiente"): (180, 180), ("Cebolla", "ambiente"): (30, 0), ("Cebolla", "refrigerado"): (60, 0),
    ("Papa", "ambiente"): (30, 0), ("Papa", "refrigerado"): (7, 0), ("Zanahoria", "refrigerado"): (14, 0),
    ("Brócoli", "refrigerado"): (3, 0), ("Limón", "refrigerado"): (10, 0), ("Naranja", "refrigerado"): (10, 0),
    ("Espinaca", "refrigerado"): (3, 0), ("Pan tajado", "ambiente"): (14, 14),
}
PENDIENTES = {"Aguacate", "Cilantro", "Pera", "Banano", "Lechuga", "Tomate", "Leche", "Yogur", "Queso", "Atún"}


def test_las_reglas_publicadas_son_exactamente_las_aprobadas():
    publicadas = {(r["producto"], r["condicion"]): (r["shelfLife"], r["daysAfterOpen"]) for r in DATOS["reglas"]}
    assert publicadas == APROBADO
    assert len({r["producto"] for r in DATOS["reglas"]}) == 12


def test_huevos_y_los_pendientes_no_tienen_ninguna_regla_numerica():
    productos = {r["producto"] for r in DATOS["reglas"]}
    assert "Huevos" not in productos
    assert not (productos & PENDIENTES), productos & PENDIENTES
    # Publicadas + pendientes + Huevos cubren exactamente el catálogo de 23 productos, sin repetir ni olvidar ninguno.
    todos = {vr.norm(x) for x in productos | PENDIENTES | {"Huevos"}}
    assert todos == vr.nombres_catalogo()
    assert len(productos) + len(PENDIENTES) + 1 == 23


def test_ninguna_regla_publicada_es_de_otra_jurisdiccion_para_un_producto_regional():
    regionales = vr.contexto_regional()
    for r in DATOS["reglas"]:
        assert vr.norm(r["producto"]) not in regionales, r["producto"]
        assert r["jurisdiccion"] == "US"


def test_procedencia_completa_y_sin_urls_inventadas_por_producto():
    d = DATOS["dataset"]
    assert (d["nombre"], d["version"], d["fechaInterna"], d["fechaRevision"]) == ("USDA FSIS FoodKeeper", 128, "2018-09-06", "2026-12-14")
    assert d["url"] == "https://catalog.data.gov/dataset/fsis-foodkeeper-data"
    textos = " ".join(d["observaciones"])
    assert "2025" in textos and "versión 128 de 2018-09-06" in textos and "No es una edición de 2025" in textos
    assert "Date of Purchase" in textos and "pendiente de confirmación" in textos
    for r in DATOS["reglas"]:
        assert r["url"] == d["url"], "cada regla cita la página del conjunto, no una URL inventada por producto"
        assert r["consultado"] == "2026-12-14"
        assert (r["sourceVersion"], r["sourceDataDate"]) == (128, "2018-09-06")
        assert r["sourceRecordId"] > 0 and r["sourceField"] and r["sourceRange"] and r["sourceMetric"] in vr.FACTOR_DIAS


def test_las_asociaciones_agrupadas_conservan_su_observacion_y_la_procedencia():
    agrupadas = {r["producto"] for r in DATOS["reglas"] if r["sourceMatch"] == "agrupada"}
    assert agrupadas == {"Mermelada", "Zanahoria", "Brócoli", "Limón", "Naranja", "Espinaca", "Pan tajado"}
    for r in DATOS["reglas"]:
        if r["sourceMatch"] == "agrupada":
            assert "Asociación agrupada" in r["nota"]


def test_las_duraciones_se_recalculan_desde_el_rango_original():
    for r in DATOS["reglas"]:
        a, _, b = r["sourceRange"].partition("-")
        assert r["shelfLife"] == int(a) * vr.FACTOR_DIAS[r["sourceMetric"]], r["producto"]
        if r["canOpen"]:
            a2, _, _ = r["sourceRangeAfterOpen"].partition("-")
            assert r["daysAfterOpen"] == int(a2) * vr.FACTOR_DIAS[r["sourceMetricAfterOpen"]], r["producto"]


def test_el_script_reproducible_regenera_exactamente_data_reglas_json():
    """Solo si el archivo (que NO se publica) está en la carpeta. Comprueba que el script y los datos publicados coinciden."""
    origen = RAIZ / "foodkeeper.json"
    if not origen.exists():
        pytest.skip("foodkeeper.json no está en la carpeta (es local y no se publica)")
    import revisar_foodkeeper as rf
    libro = json.loads(origen.read_text(encoding="utf-8"))
    productos = {int(p["ID"]): p for p in rf.filas(libro, "Product")}
    errores, informe = rf.verificar(libro, productos)
    reglas, e2 = rf.construir(productos)
    assert errores == [] and e2 == []
    assert reglas == DATOS["reglas"]
    assert {i["producto"] for i in informe if i["depende"]} == {"Cebolla", "Zanahoria", "Pan tajado"}


# ----- Lambda: conserva procedencia y contexto -----
def test_la_lambda_conserva_procedencia_y_jurisdiccion_y_descarta_extras_mal_tipados(monkeypatch):
    t, _ = tabla_falsa([{"Items": [regla(sourceRecordId=Decimal("248"), sourceVersion=Decimal("128"), jurisdiccion="US", sourceRecordName=7, secreto="x")]}])
    monkeypatch.setattr(lf, "_tabla_dynamodb", lambda: t)
    r = json.loads(lf.lambda_handler(evento(), None)["body"])["reglas"][0]
    assert r["sourceRecordId"] == 248 and isinstance(r["sourceRecordId"], int)
    assert r["jurisdiccion"] == "US" and r["condicion"] == "refrigerado"
    assert "sourceRecordName" not in r, "un extra mal tipado se omite sin invalidar la regla"
    assert "secreto" not in r, "los campos no previstos no salen"


def test_la_lambda_ordena_por_producto_y_condicion(monkeypatch):
    t, _ = tabla_falsa([{"Items": [regla(producto="Cebolla", condicion="refrigerado"), regla(producto="Cebolla", condicion="ambiente"), regla(producto="Atún")]}])
    monkeypatch.setattr(lf, "_tabla_dynamodb", lambda: t)
    r = json.loads(lf.lambda_handler(evento(), None)["body"])["reglas"]
    assert [(x["producto"], x["condicion"]) for x in r] == [("Atún", "refrigerado"), ("Cebolla", "ambiente"), ("Cebolla", "refrigerado")]


# ----- cargador: clave de la tabla y región -----
class TablaConClave:
    def __init__(self, clave):
        self.key_schema = [{"AttributeName": n, "KeyType": t} for n, t in clave.items()]
        self.escritas = []

    def put_item(self, Item):
        self.escritas.append(Item)


def test_el_cargador_solo_escribe_si_la_clave_es_producto_mas_condicion():
    buena = TablaConClave({"producto": "HASH", "condicion": "RANGE"})
    assert cr.cargar([regla(), regla(condicion="ambiente")], "t", True, lambda: buena, cr.verificar_esquema)["escritas"] == 2
    assert len(buena.escritas) == 2


@pytest.mark.parametrize("clave", [
    {"producto": "HASH"},                                        # tabla con solo partición: cebolla y papa se pisarían
    {"producto": "HASH", "otra": "RANGE"},
    {"condicion": "HASH", "producto": "RANGE"},                  # claves invertidas
])
def test_el_cargador_se_niega_con_otra_clave_y_no_escribe_nada(clave):
    mala = TablaConClave(clave)
    with pytest.raises(ValueError, match="sobrescribirían"):
        cr.cargar([regla(), regla(condicion="ambiente")], "t", True, lambda: mala, cr.verificar_esquema)
    assert mala.escritas == []


def test_la_simulacion_no_comprueba_ni_toca_la_tabla():
    def no_debe_llamarse():
        raise AssertionError("la simulación no debe tocar AWS")
    assert cr.cargar([regla()], "t", False, no_debe_llamarse, no_debe_llamarse)["escritas"] == 0


def test_la_region_por_defecto_es_us_east_2():
    fuente = (RAIZ / "scripts" / "cargar_reglas.py").read_text(encoding="utf-8")
    assert 'default="us-east-2"' in fuente and "us-east-1" not in fuente

