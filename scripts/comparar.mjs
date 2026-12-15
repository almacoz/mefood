// Compara, sobre los DATOS SINTÉTICOS de la demo, tres formas de usar el inventario.
// Ejecutar: node scripts/comparar.mjs
import fs from 'node:fs';
const cargar = async (f) => import('data:text/javascript;base64,' + fs.readFileSync(new URL(f, import.meta.url)).toString('base64'));
const { LOTES } = await cargar('../js/datos-negocio.js');

// Simula día a día: cada día se gasta el consumo declarado tomando los lotes en el orden dado.
// Devuelve el valor (COP) de lo que vence sin usarse, sin contar lo que ya estaba vencido.
function perdido(orden, factor = 1) {
  const lotes = LOTES.filter((l) => l.venceEnDias >= 0).map((l) => ({ ...l }));
  let total = 0;
  for (let dia = 0; dia <= Math.max(...lotes.map((l) => l.venceEnDias)); dia++) {
    for (const producto of new Set(lotes.map((l) => l.producto))) {
      const vivos = lotes.filter((l) => l.producto === producto && l.venceEnDias >= dia).sort(orden);
      let cupo = (vivos[0]?.consumoDiario ?? 0) * factor;
      for (const l of vivos) { const uso = Math.min(cupo, l.cantidad); l.cantidad -= uso; cupo -= uso; }
    }
    for (const l of lotes) if (l.venceEnDias === dia) total += l.cantidad * l.costoUnitario;
  }
  return Math.round(total);
}
const primeroVence = (a, b) => a.venceEnDias - b.venceEnDias;
const ultimoVence = (a, b) => b.venceEnDias - a.venceEnDias;
console.log('Primero lo que vence antes :', perdido(primeroVence));
console.log('Primero lo que vence último:', perdido(ultimoVence));
for (const f of [0.8, 1.2]) console.log(`Consumo real x${f}          :`, perdido(primeroVence, f));
