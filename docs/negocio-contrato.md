# Modo negocio: contrato

Pregunta única: **¿Qué debo usar hoy para botar menos?** (Reto 2, datos 100 % sintéticos.)

## Quién toca qué
| Archivo | Dueño |
|---|---|
| `negocio.html` (nuevo) | Codex |
| `js/datos-negocio.js`, `js/analisis-negocio.js`, `config.js`, `package.json`, `backend/` | Claude |
| `index.html` y los demás `js/` | nadie |

## Datos
`import { NEGOCIO, LOTES } from './js/datos-negocio.js'` y `import { analizar } from './js/analisis-negocio.js'`.
`analizar(LOTES)` devuelve `{ filas, prioridad, vencidos, valorEnRiesgo, valorVencido }`.

## Pantalla (una sola, sin build, sin frameworks, en español)
1. Aviso visible: "Datos sintéticos".
2. Dos cifras: valor en riesgo y valor ya vencido (COP).
3. Tabla "Usar primero" con `prioridad`: producto, lote, días, cantidad en riesgo, valor.
4. Vencidos aparte, como "Retirar". Nunca se recomiendan para cocinar.
5. Botón "Plan de hoy" y un bloque `#plan`. Lo conecta Claude.
6. No afirmar ahorro logrado ni seguridad sanitaria. Decir "proyección", no "predicción con IA".
