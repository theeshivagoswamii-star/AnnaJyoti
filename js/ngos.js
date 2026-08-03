document.addEventListener('DOMContentLoaded', async () => {
  let allNGOs = [];
  try {
    allNGOs = await loadData('data/ngos.json');
  } catch(e) { console.warn('NGOs load error', e); return; }

  const grid = document.getElementById('ngos-grid');
  const countEl = document.getElementById('ngo-count');
  countEl.textContent = `${allNGOs.length} Verified NGOs`;

  const cities = [...new Set(allNGOs.map(n => n.city))].filter(Boolean);
  const categories = [...new Set(allNGOs.flatMap(n => n.categories))];
  document.getElementById('city-filter').innerHTML += cities.map(c => `<option value="${c}">${c}</option>`).join('');
  document.getElementById('category-filter').innerHTML += categories.map(c => `<option value="${c}">${c}</option>`).join('');

  function renderNGOs() {
    const search = document.getElementById('search-input').value.toLowerCase();
    const city = document.getElementById('city-filter').value;
    const category = document.getElementById('category-filter').value;
    const rating = parseFloat(document.getElementById('rating-filter').value) || 0;

    let filtered = allNGOs.filter(n => {
      const matchSearch = n.name.toLowerCase().includes(search) || n.city.toLowerCase().includes(search);
      const matchCity = !city || n.city === city;
      const matchCategory = !category || n.categories.includes(category);
      const matchRating = n.rating >= rating;
      return matchSearch && matchCity && matchCategory && matchRating;
    });

    grid.innerHTML = filtered.map(n => `
      <div class="ngo-card">
        <div style="display:flex;align-items:center;gap:12px;">
          <span style="font-size:2rem;">${n.logo || '🏢'}</span>
          <div><strong>${n.name}</strong> ${n.verified ? '<span class="verified-badge">✓ Verified</span>' : ''}</div>
        </div>
        <div>📍 ${n.city}, ${n.state}</div>
        <div class="rating">⭐ ${n.rating} · ${n.donationsReceived}+ donations</div>
        <div>${n.categories.map(c => `<span style="background:var(--color-bg-light);padding:2px 10px;border-radius:20px;font-size:0.8rem;">${c}</span>`).join(' ')}</div>
        <br><a href="ngo-detail.html?id=${n.id}" class="btn btn-orange-outline">View Profile</a>
      </div>
    `).join('');
  }

  document.getElementById('search-input').addEventListener('input', renderNGOs);
  document.getElementById('city-filter').addEventListener('change', renderNGOs);
  document.getElementById('category-filter').addEventListener('change', renderNGOs);
  document.getElementById('rating-filter').addEventListener('change', renderNGOs);
  renderNGOs();
});
