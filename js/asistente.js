/* MeFood · asistente. Envía SOLO producto y días restantes a la Lambda mefood-asistente,
   y únicamente cuando la persona pulsa el botón. Sin URL o si falla, devuelve null. */
window.MeFoodAsistente = {
  LIMITE_DIARIO: 20,
  // Tope por navegador y día. Frena el abuso desde la app; no protege la URL.
  quedaCupo() {
    try {
      const hoy = new Date().toDateString();
      const uso = JSON.parse(localStorage.getItem('mefood-uso-v1') || '{}');
      const n = uso.dia === hoy ? uso.n : 0;
      if (n >= this.LIMITE_DIARIO) return false;
      localStorage.setItem('mefood-uso-v1', JSON.stringify({ dia: hoy, n: n + 1 }));
    } catch (_) { /* sin almacenamiento: no se limita */ }
    return true;
  },
  async pedirPlan(modo, items) {
    const url = (window.MEFOOD_CONFIG || {}).ASISTENTE_URL;
    if (!url || !items.length || !this.quedaCupo()) return null;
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
