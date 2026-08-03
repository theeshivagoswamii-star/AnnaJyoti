document.addEventListener('DOMContentLoaded', async () => {
  const counters = document.querySelectorAll('.counter-number');
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const el = entry.target;
        const target = parseInt(el.dataset.count);
        let current = 0;
        const step = Math.ceil(target / 60);
        const interval = setInterval(() => {
          current += step;
          if (current >= target) { current = target; clearInterval(interval); }
          el.textContent = current.toLocaleString();
        }, 20);
        observer.unobserve(el);
      }
    });
  }, { threshold: 0.3 });
  counters.forEach(c => observer.observe(c));

  try {
    const stories = await loadData('data/stories.json');
    const container = document.getElementById('stories-container');
    const featured = stories.find(s => s.featured) || stories[0];
    const three = stories.filter(s => s.id !== featured?.id).slice(0,2);
    const toShow = [featured, ...three].filter(Boolean);
    container.innerHTML = toShow.map(s => `
      <div class="story-card">
        <img src="${s.image}" alt="${s.title}" style="width:100%;height:160px;object-fit:cover;border-radius:8px;" loading="lazy">
        <h3>${s.title}</h3>
        <p>${s.excerpt}</p>
        <a href="story-detail.html?id=${s.id}">Read More →</a>
      </div>
    `).join('');
  } catch(e){ console.warn('Stories load error',e); }

  try {
    const ngos = await loadData('data/ngos.json');
    const container = document.getElementById('ngos-container');
    container.innerHTML = ngos.slice(0,3).map(n => `
      <div class="ngo-card">
        <div style="display:flex;align-items:center;gap:12px;">
          <span style="font-size:2rem;">${n.logo || '🏢'}</span>
          <div><strong>${n.name}</strong> ${n.verified ? '✓' : ''}</div>
        </div>
        <div>${n.city}, ${n.state}</div>
        <div>⭐ ${n.rating} · ${n.donationsReceived}+ donations</div>
        <a href="ngo-detail.html?id=${n.id}">View Profile →</a>
      </div>
    `).join('');
  } catch(e){ console.warn('NGOs load error',e); }

  try {
    const posts = await loadData('data/blog.json');
    const container = document.getElementById('blog-container');
    container.innerHTML = posts.slice(0,3).map(p => `
      <div class="blog-card">
        <img src="${p.thumbnail}" alt="${p.title}" style="width:100%;height:140px;object-fit:cover;border-radius:8px;" loading="lazy">
        <h4>${p.title}</h4>
        <p>${p.excerpt}</p>
        <a href="blog-detail.html?slug=${p.slug}">Read More →</a>
      </div>
    `).join('');
  } catch(e){ console.warn('Blog load error',e); }
});
