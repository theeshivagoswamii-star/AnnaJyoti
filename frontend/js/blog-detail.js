document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  const slug = params.get('slug');
  if (!slug) { document.getElementById('blog-detail').innerHTML = '<h2>Post not found</h2><a href="blog.html">Back to blog</a>'; return; }

  try {
    const posts = await loadData('data/blog.json');
    const post = posts.find(p => p.slug === slug);
    if (!post) throw new Error('Not found');

    document.title = `${post.title} — AnnaJyoti Blog`;
    document.querySelector('meta[name="description"]')?.setAttribute('content', post.excerpt);

    const container = document.getElementById('blog-detail');
    container.innerHTML = `
      <article class="blog-detail-article">
        <img src="${post.thumbnail}" alt="${post.title}" style="width:100%;height:300px;object-fit:cover;border-radius:8px;">
        <h1>${post.title}</h1>
        <div class="meta">${post.author} · ${post.date} · ${post.readTime}</div>
        <div class="body">${post.body || 'Full article content here...'}</div>
        <div class="share-buttons">
          <button onclick="navigator.share?.({title:'${post.title}',text:'Check out this post on AnnaJyoti',url:window.location.href})">Share</button>
        </div>
        <div class="comment-section">
          <h3>Leave a comment</h3>
          <textarea placeholder="Your comment... (demo only, no backend)"></textarea>
          <button class="btn btn-orange" onclick="alert('Comment feature coming soon!')">Submit</button>
        </div>
      </article>
    `;
  } catch(e) {
    document.getElementById('blog-detail').innerHTML = '<h2>Post not found</h2><a href="blog.html">Back to blog</a>';
  }
});
