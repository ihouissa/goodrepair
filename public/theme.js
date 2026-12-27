// Before the first paint, so that the page does not flash
try { const t = localStorage.getItem('theme'); if (t) document.documentElement.dataset.theme = t } catch { /* private window */ }
