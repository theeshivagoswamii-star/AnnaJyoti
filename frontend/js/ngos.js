document.addEventListener('DOMContentLoaded', async () => {
  const api = window.AnnaApi;
  const cfg = window.ANNAJYOTI_CONFIG || {};
  const PAGE_SIZE = 12;

  document.getElementById('year').textContent = new Date().getFullYear();
  const appLink = document.getElementById('app-link');
  if (appLink && cfg.PLAY_STORE_URL) appLink.href = cfg.PLAY_STORE_URL;

  const grid = document.getElementById('ngos-grid');
  const stateBox = document.getElementById('state');
  const countEl = document.getElementById('result-count');
  const moreBtn = document.getElementById('load-more');
  const searchInput = document.getElementById('search-input');
  const cityFilter = document.getElementById('city-filter');
  const categoryFilter = document.getElementById('category-filter');
  const toolbar = document.getElementById('toolbar');

  let page = 0;
  let loaded = 0;
  let requestId = 0; // ignore out-of-date responses when the user types fast

  function showState(title, text, withApply) {
    stateBox.replaceChildren();
    const box = api.el('div', { class: 'state' }, [api.el('h3', { text: title }), api.el('p', { text: text })]);
    if (withApply && cfg.CONTACT_EMAIL) {
      box.appendChild(api.el('a', {
        class: 'btn btn-orange',
        href: 'mailto:' + cfg.CONTACT_EMAIL + '?subject=' + encodeURIComponent('List our NGO on AnnaJyoti'),
        text: 'List your NGO'
      }));
    }
    stateBox.appendChild(box);
  }

  function clearState() { stateBox.replaceChildren(); }

  if (!api.isConfigured()) {
    toolbar.hidden = true;
    showState('NGO directory is coming soon', 'We are verifying NGOs right now. Check back shortly, or list your own NGO with us.', true);
    return;
  }

  async function load(reset) {
    const myRequest = ++requestId;
    if (reset) { page = 0; loaded = 0; grid.replaceChildren(); }
    clearState();
    moreBtn.hidden = true;
    countEl.textContent = 'Loading...';

    try {
      const { rows, total } = await api.listNgos({
        search: searchInput.value,
        city: cityFilter.value,
        category: categoryFilter.value,
        page: page,
        pageSize: PAGE_SIZE
      });
      if (myRequest !== requestId) return;

      rows.forEach((ngo) => grid.appendChild(api.ngoCard(ngo)));
      loaded += rows.length;

      if (total === 0) {
        countEl.textContent = '';
        const filtered = searchInput.value || cityFilter.value || categoryFilter.value;
        if (filtered) showState('No NGOs match your search', 'Try a different city or cause, or clear the filters.', false);
        else showState('No NGOs listed yet', 'We are verifying our first NGOs. Run an NGO? List it with us.', true);
        return;
      }
      countEl.textContent = total + (total === 1 ? ' NGO found' : ' NGOs found');
      moreBtn.hidden = loaded >= total;
    } catch (e) {
      if (myRequest !== requestId) return;
      console.warn('NGO load error', e);
      countEl.textContent = '';
      showState('Could not load NGOs', 'Please check your connection and try again.', false);
    }
  }

  try {
    const { cities, categories } = await api.getFilters();
    cities.forEach((c) => cityFilter.appendChild(api.el('option', { value: c, text: c })));
    categories.forEach((c) => categoryFilter.appendChild(api.el('option', { value: c, text: c })));
  } catch (e) {
    console.warn('Filter load error', e);
  }

  let timer;
  searchInput.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => load(true), 300);
  });
  cityFilter.addEventListener('change', () => load(true));
  categoryFilter.addEventListener('change', () => load(true));
  moreBtn.addEventListener('click', () => { page += 1; load(false); });

  load(true);
});
