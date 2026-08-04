document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');
  if (!id) { document.getElementById('ngo-detail').innerHTML = '<h2>NGO not found</h2><a href="ngos.html">Back to NGOs</a>'; return; }

  try {
    const ngos = await loadData('data/ngos.json');
    const ngo = ngos.find(n => n.id === id);
    if (!ngo) throw new Error('Not found');

    document.title = `${ngo.name} — AnnaJyoti NGO Profile`;

    const container = document.getElementById('ngo-detail');
    container.innerHTML = `
      <div class="ngo-detail-card">
        <div class="cover" style="background:url(${ngo.coverImage || 'https://images.unsplash.com/photo-1593113598332-cd288d649433?w=800'}) center/cover;"></div>
        <div class="header">
          <div class="logo">${ngo.logo || '🏢'}</div>
          <div><h1>${ngo.name}</h1> ${ngo.verified ? '✓ Verified' : ''}</div>
        </div>
        <div class="details">
          <p><strong>📍 ${ngo.city}, ${ngo.state}</strong></p>
          <p>⭐ ${ngo.rating} · ${ngo.donationsReceived}+ donations</p>
          <p>${ngo.about}</p>
          <p><strong>Accepts:</strong> ${ngo.accepts.join(', ')}</p>
          <p><strong>Hours:</strong> ${ngo.operatingHours}</p>
          <p><strong>Categories:</strong> ${ngo.categories.join(', ')}</p>
          <div class="gallery">
            ${(ngo.gallery || []).map(img => `<img src="${img}" alt="${ngo.name}" loading="lazy">`).join('')}
          </div>
          <div style="margin:20px 0;">
            ${ngo.socials?.instagram ? `<a href="${ngo.socials.instagram}">Instagram</a>` : ''}
            ${ngo.socials?.facebook ? `<a href="${ngo.socials.facebook}">Facebook</a>` : ''}
          </div>
          <a href="download.html" class="btn btn-orange">Donate via App →</a>
        </div>
      </div>
    `;
  } catch(e) {
    document.getElementById('ngo-detail').innerHTML = '<h2>NGO not found</h2><a href="ngos.html">Back to NGOs</a>';
  }
});
