// Aplica el tema antes del primer pintado para evitar destellos (FOUC).
// Archivo estático externo compatible con CSP script-src 'self'.
(function () {
  try {
    var raw = localStorage.getItem('hotel-theme');
    var tema = 'system';
    if (raw) {
      if (raw === 'dark' || raw === 'light' || raw === 'system') {
        tema = raw;
      } else {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.state && typeof parsed.state.tema === 'string') {
          tema = parsed.state.tema;
        }
      }
    }
    var dark =
      tema === 'dark' ||
      (tema === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var root = document.documentElement;
    root.classList.toggle('dark', dark);
    root.style.colorScheme = dark ? 'dark' : 'light';
  } catch (e) {
    // Ignora errores de almacenamiento restringido.
  }
})();
