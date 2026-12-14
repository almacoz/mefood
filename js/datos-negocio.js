// DATOS SINTÉTICOS. Restaurante ficticio para la demo; no vienen de ningún negocio real.
// Cantidades en la unidad indicada, costos en COP por unidad. Fechas relativas a "hoy".
export const NEGOCIO = { nombre: 'Restaurante Demo (datos sintéticos)', moneda: 'COP', sintetico: true };

const L = (lote, producto, cantidad, unidad, costoUnitario, venceEnDias, consumoDiario) =>
  ({ lote, producto, cantidad, unidad, costoUnitario, venceEnDias, consumoDiario });

export const LOTES = [
  L('ESP-01', 'Espinaca',  6,  'kg', 9000,  1, 2),
  L('ESP-02', 'Espinaca',  8,  'kg', 9000,  3, 2),
  L('FRE-01', 'Fresa',     7,  'kg', 12000, 1, 2),
  L('BRO-01', 'Brócoli',   9,  'kg', 7000,  2, 2),
  L('ZAN-01', 'Zanahoria', 20, 'kg', 2800,  9, 3),
  L('PAP-01', 'Papa',      60, 'kg', 2500,  12, 9),
  L('CEB-01', 'Cebolla',   25, 'kg', 3200,  15, 4),
  L('LIM-01', 'Limón',     10, 'kg', 4000,  5, 1.5),
  L('MAN-01', 'Manzana',   12, 'kg', 8000,  14, 1),
  L('PEP-01', 'Pepino',    8,  'kg', 3000,  -1, 1),
  L('PAN-01', 'Pan tajado',10, 'paquete', 6500, 2, 2),
  L('PAN-02', 'Pan tajado',12, 'paquete', 6500, 8, 2),
];
