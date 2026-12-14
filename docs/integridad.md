# Registro de integridad de `index.html`

Se anota el hash antes y después de cada cambio relevante (restricción C-06).

## Cómo recuperar el original

El original es recuperable de dos formas independientes:

1. **Copia en el proyecto** (de solo lectura): `tests/fixtures/index.original.html`. Es la más segura, porque no depende del estado de git.
   ```bash
   shasum -a 256 tests/fixtures/index.original.html
   # esperado: 0c4140b0789af819739098a919d573ea353507b4aa9bf99e5b62f7aaaef93b39
   ```
2. **Objeto de git** en el área de preparación, solo lectura:
   ```bash
   git --no-optional-locks cat-file -p 014a4603594a894def0d71772a10035a188da066 > /tmp/index.recuperado.html
   shasum -a 256 /tmp/index.recuperado.html
   ```
   Este objeto existe mientras git no lo elimine. Si alguien ejecuta `git add index.html` después de modificarlo, el objeto antiguo queda sin referencia y git lo puede borrar con `git gc`. Por eso existe la copia 1.

No se ha ejecutado ninguna operación de git que modifique el repositorio (`init`, `add`, `commit`, `reset`, `clean`).

## Línea base (2026-12-13, antes de cualquier cambio)

| Dato | Valor |
| --- | --- |
| SHA-256 de `index.html` | `0c4140b0789af819739098a919d573ea353507b4aa9bf99e5b62f7aaaef93b39` |
| Objeto git indexado | `014a4603594a894def0d71772a10035a188da066` |
| SHA-256 del contenido de ese objeto | `0c4140b0789af819739098a919d573ea353507b4aa9bf99e5b62f7aaaef93b39` |
| Tamaño | 72 803 bytes, 1514 líneas |

## Historial de cambios

| Paso | Tarea | Hash antes | Hash después |
| --- | --- | --- | --- |
| 0 | T-22 · línea base | — | `0c4140b0…aef93b39` |
| 1 | T-24 · catálogo y `findProduct` movidos a `js/catalogo.js` (−32 líneas) | `0c4140b0…aef93b39` | `a4a625ec…f9eefbe6` |

| 2 | T-25 · identidad MeFood (SVG de un personaje, título, `updateHud`) | `a4a625ec…f9eefbe6` | `07c2c28a…5532e57b` |

| 3 | T-26 · búsqueda y arrastre de alimentos (fichas, `#drag-ghost`, destino por raycast, `addPurchasedFood(raw, destino)`) | `07c2c28a…32e57b` | `6f1d99c9…79cec191` |

| 4 | T-30 y T-31 · indicador de reglas, fuente en el inspector, carga de reglas al arrancar, `js/inventario.js`, compactación del HUD | `6f1d99c9…79cec191` | `09ada73e…bccd027b` |

| 5 | T-35 a T-37 · reglas por condición, contexto regional (Huevos), Cebolla/Papa a despensa, procedencia | `09ada73e…bccd027b` | `57d3fc8a…7201e908` |

Hash completo tras T-24: `a4a625ec829230e1a8c5de4b65368e89741850b1541034508e9b2387f9eefbe6`
Hash completo tras T-25: `07c2c28a94b5844ecdb587542e72963f297f5ef0d92e23c41ddba2895532e57b`
Hash completo tras T-26: `6f1d99c90610047da9216a2f087029fdbdba8cb5a0e666b8cd3a765879cec191`
Hash completo tras T-30/T-31: `09ada73e95a00cf002499d67276b57bab22b68cfedf5e774910bbd70bccd027b`

Comprobado también: `tests/fixtures/index.original.html` conserva `0c4140b0…aef93b39` (no se ha tocado).
Hash completo tras T-35/T-37: `57d3fc8a798ec964b0422e788c1f34248633e5629cb81c70a4888bc07201e908`
