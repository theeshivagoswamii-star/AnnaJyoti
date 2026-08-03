document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');
  if (!id) { document.getElementById('story-detail').innerHTML = '<h2>Story not found</h2><a href="stories.html">Back to stories</a>'; return; }

  try {
    const stories = await loadData('data/stories.json');
    const story = stories.find(s => s.id === id);
    if (!story) throw new Error('Not found');

    document.title = `${story.title} — AnnaJyoti Stories`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', story.excerpt);

    const container = document.getElementById('story-detail');
    container.innerHTML = `
      <article class="story-detail-article">
        <img src="${story.image}" alt="${story.title}" style="width:100%;height:300px;object-fit:cover;border-radius:8px;">
        <h1>${story.title}</h1>
        <div class="meta">${story.author} · ${story.date} · ${story.readTime}</div>
        <div class="body">${story.body || 'Full story content here...'}</div>
        <div class="share-buttons">
          <button onclick="navigator.share?.({title:'${story.title}',text:'Check out this story on AnnaJyoti',url:window.location.href})">Share</button>
        </div>
        <h3>Related Stories</h3>
        <div class="related-stories">
          ${stories.filter(s => s.id !== id && (s.category === story.category || s.tags.some(t => story.tags.includes(t)))).slice(0,3).map(s => `
            <div><a href="story-detail.html?id=${s.id}">${s.title}</a></div>
          `).join('')}
        </div>
        <div style="text-align:center;margin-top:40px;">
          <a href="download.html" class="btn btn-orange">Be part of the next story →</a>
        </div>
      </article>
    `;
  } catch(e) {
    document.getElementById('story-detail').innerHTML = '<h2>Story not found</h2><a href="stories.html">Back to stories</a>';
  }
});
