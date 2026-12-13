document.addEventListener('DOMContentLoaded', async () => {
  const cfg = window.ANNAJYOTI_CONFIG || {};
  const api = window.AnnaApi;

  document.getElementById('year').textContent = new Date().getFullYear();

  const appLink = document.getElementById('app-link');
  if (appLink && cfg.PLAY_STORE_URL) appLink.href = cfg.PLAY_STORE_URL;

  const apply = document.getElementById('ngo-apply');
  if (apply && cfg.CONTACT_EMAIL) {
    apply.href = 'mailto:' + cfg.CONTACT_EMAIL + '?subject=' + encodeURIComponent('List our NGO on AnnaJyoti');
  }

  // Featured NGOs: shown only when real verified NGOs exist. Never fake data.
  if (!api.isConfigured()) return;
  try {
    const { rows } = await api.listNgos({ pageSize: 3 });
    if (!rows.length) return;
    const grid = document.getElementById('featured-grid');
    rows.forEach((ngo) => grid.appendChild(api.ngoCard(ngo)));
    document.getElementById('featured').hidden = false;
  } catch (e) {
    console.warn('Could not load featured NGOs', e);
  }
});
