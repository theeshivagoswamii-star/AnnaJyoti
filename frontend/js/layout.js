// Shared footer behaviour.
document.addEventListener('DOMContentLoaded', () => {
  const cfg = window.ANNAJYOTI_CONFIG || {};
  const year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();
  const appLink = document.getElementById('app-link');
  if (appLink && cfg.PLAY_STORE_URL) appLink.href = cfg.PLAY_STORE_URL;
});
