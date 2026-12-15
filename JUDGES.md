# Para el jurado · MeFood

**Reto 2: Inteligencia de Datos.** *¿Cuánta plata voy a botar y qué hago primero?*

## 1 minuto

1. Abre <https://mefood.amplify.app/negocio.html> (no pide cuenta).
2. Mira el dinero en riesgo y los lotes urgentes.
3. Pulsa **«¿Cómo evito botarlo?»**.

## 5 minutos

1. Pulsa **«Demo: pasa el tiempo»** y mira la pérdida acumulada.
2. En **Mis lotes** carga: Tomate, 10 kg, costo 4000, consumo 2, vence mañana. Deben aparecer $24.000 en riesgo.
3. Quita el lote. Los datos del **Ejemplo** (sintéticos) y los tuyos se guardan aparte.
4. Pasa a **Casa** para ver la misma idea en una cocina 3D.

## 15 minutos

1. Lee la [evidencia y sus límites](README.md#funciona-evidencia-con-sus-límites) y ejecuta `node scripts/comparar.mjs`.
2. Revisa el cálculo en `js/analisis-negocio.js` y la llamada a Bedrock en `backend/asistente_function.py`.
3. Ejecuta `node --test "tests/unit/**/*.test.js"`.

## AWS: qué resuelve cada pieza

| Capacidad | Qué resuelve | ¿Es indispensable? |
| --- | --- | --- |
| Amazon Bedrock (Nova Lite) | Convierte la lista priorizada en medidas concretas | Solo para el texto: el riesgo se calcula sin IA |
| Lambda + Function URL | Llama al modelo sin poner credenciales en el navegador | Sí |
| DynamoDB | Guarda las duraciones con su fuente | Para las reglas; si falla, usa el catálogo local |
| Amplify Hosting | Publica desde GitHub | Para la demo pública |
