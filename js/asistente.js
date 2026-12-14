/* MeFood · asistente. Envía SOLO producto y días restantes a la Lambda mefood-asistente,
   y únicamente cuando la persona pulsa el botón. Sin URL o si falla, devuelve null. */
window.MeFoodAsistente = {
  async pedirPlan(modo, items) {
    const url = (window.MEFOOD_CONFIG || {}).ASISTENTE_URL;
    if (!url || !items.length) return null;
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ modo, items: items.map((i) => ({ producto: i.producto, dias: i.dias })) }),
        signal: AbortSignal.timeout(12000),
      });
      if (!r.ok) return null;
      const d = await r.json();
      return typeof d.plan === 'string' && d.plan ? d.plan : null;
    } catch (_) {
      return null;
    }
  },
};
