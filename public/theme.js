// Loaded in <head> as a plain script so the saved theme applies before the page is drawn.
(() => {
  const STORAGE_KEY = 'app-ticker.theme';
  const root = document.documentElement;
  const systemDark = matchMedia('(prefers-color-scheme: dark)');

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') root.dataset.theme = saved;
  } catch { /* storage blocked: follow the computer's setting */ }

  // Until a theme is picked, the page follows the computer's setting.
  const current = () => root.dataset.theme ?? (systemDark.matches ? 'dark' : 'light');

  addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('theme');
    const label = () => {
      button.textContent = current() === 'dark' ? '☀ Light mode' : '☾ Dark mode';
    };
    button.addEventListener('click', () => {
      root.dataset.theme = current() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(STORAGE_KEY, root.dataset.theme); } catch { /* lasts until reload */ }
      label();
    });
    systemDark.addEventListener('change', label);
    label();
  });
})();
