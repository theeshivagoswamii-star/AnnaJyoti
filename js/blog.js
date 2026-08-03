document.addEventListener('DOMContentLoaded', async () => {
  let allPosts = [];
  try {
    allPosts = await loadData('data/blog.json');
  } catch(e) { console.warn('Blog load error', e); return; }

  const grid = document.getElementById('blog-grid');
  const featuredContainer = document.getElementById('featured-post');

  function renderPosts(filter = 'all') {
    let filtered = allPosts;
    if (filter !== 'all') filtered = allPosts.filter(p => p.category === filter);

    const featured = filtered[0];
    if (featured) {
      featuredContainer.innerHTML = `
        <div>
          <img src="${featured.thumbnail}" alt="${featured.title}" style="width:100%;height:250px;object-fit:cover;border-radius:8px;">
          <h2>${featured.title}</h2>
          <p>${featured.excerpt}</p>
          <a href="blog-detail.html?slug=${featured.slug}" class="btn btn-orange">Read More →</a>
        </div>
      `;
    }

    const rest = filtered.slice(1);
    grid.innerHTML = rest.map(p => `
      <div class="blog-card">
        <img src="${p.thumbnail}" alt="${p.title}" loading="lazy">
        <div class="blog-card-content">
          <span class="category-tag">${p.category}</span>
          <h3>${p.title}</h3>
          <p>${p.excerpt}</p>
          <small>${p.author} · ${p.date} · ${p.readTime}</small>
          <br><a href="blog-detail.html?slug=${p.slug}">Read More →</a>
        </div>
      </div>
    `).join('');
  }

  renderPosts();

  document.querySelectorAll('#blog-filter-tabs .filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#blog-filter-tabs .filter-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      renderPosts(tab.dataset.filter);
    });
  });
});
