// modo dia/noite nas telas de entrada (mesma escolha das outras telas; sem escolha, segue o aparelho)
(function () { var t = null; try { t = localStorage.getItem('cp_tema'); } catch (e) {}
  if (!t) t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'noite' : 'dia';
  document.documentElement.dataset.tema = t === 'noite' ? 'noite' : 'dia'; })();
