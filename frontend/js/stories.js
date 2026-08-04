document.addEventListener('DOMContentLoaded', async () => {
  let allStories = [];
  try {
    allStories = await loadData('data/stories.json');
  } catch(e) { console.warn('Stories load error', e); return; }

  const grid = document.getElementById('stories-grid');
  const featuredContainer = document.getElementById('featured-story');

  function renderStories(filter = 'all') {
    let filtered = allStories;
    if (filter !== 'all') {
      filtered = allStories.filter(s =>
        s.category === filter || s.tags.includes(filter)
      );
    }

    const featured = filtered.find(s => s.featured) || filtered[0];
    if (featured) {
      featuredContainer.innerHTML = `
        <div class="featured-story-card">
          <img src="${featured.image}" alt="${featured.title}" style="width:100%;height:300px;object-fit:cover;border-radius:8px;">
          <h2>${featured.title}</h2>
          <p>${featured.excerpt}</p>
          <a href="story-detail.html?id=${featured.id}" class="btn btn-orange">Read Story →</a>
        </div>
      `;
    }

    const rest = filtered.filter(s => s.id !== featured?.id);
    grid.innerHTML = rest.map(s => `
      <div class="story-card">
        <img src="${s.image}" alt="${s.title}" loading="lazy">
        <div class="story-card-content">
          <span class="category-tag">${s.category}</span>
          <h3>${s.title}</h3>
          <p>${s.excerpt}</p>
          <small>${s.author} · ${s.date} · ${s.readTime}</small>
          <br><a href="story-detail.html?id=${s.id}">Read Story →</a>
        </div>
      </div>
    `).join('');
  }

  renderStories();

  document.querySelectorAll('.filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      renderStories(tab.dataset.filter);
    });
  });
});
