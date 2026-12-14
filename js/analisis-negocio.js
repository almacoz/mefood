// Proyección simple (no es un modelo de ML): cuánto de cada lote alcanza a usarse antes de vencer,
// si el consumo diario se mantiene y se usa primero lo que vence primero.
// venceEnDias = 0 significa que vence hoy y todavía se puede usar hoy.
export function analizar(lotes) {
  const usado = {};
  const filas = [...lotes]
    .sort((a, b) => a.venceEnDias - b.venceEnDias)
    .map((l) => {
      const vencido = l.venceEnDias < 0;
      let enRiesgo = l.cantidad;
      if (!vencido) {
        const previo = usado[l.producto] || 0;
        const alcanza = Math.max(0, l.consumoDiario * (l.venceEnDias + 1) - previo);
        const uso = Math.min(l.cantidad, alcanza);
        usado[l.producto] = previo + uso;
        enRiesgo = l.cantidad - uso;
      }
      return { ...l, vencido, enRiesgo: +enRiesgo.toFixed(2), valorEnRiesgo: Math.round(enRiesgo * l.costoUnitario) };
    });
  const suma = (xs) => xs.reduce((t, f) => t + f.valorEnRiesgo, 0);
  const prioridad = filas.filter((f) => !f.vencido && f.enRiesgo > 0)
    .sort((a, b) => a.venceEnDias - b.venceEnDias || b.valorEnRiesgo - a.valorEnRiesgo);
  return {
    filas,
    prioridad,
    vencidos: filas.filter((f) => f.vencido),
    valorEnRiesgo: suma(prioridad),
    valorVencido: suma(filas.filter((f) => f.vencido)),
  };
}
