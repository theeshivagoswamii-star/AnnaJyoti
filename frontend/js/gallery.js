document.addEventListener('DOMContentLoaded', () => {
  const galleryData = [
    { src: 'https://images.unsplash.com/photo-1593113598332-cd288d649433?w=400', category: 'Food Drives', caption: 'Food drive in Mumbai' },
    { src: 'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?w=400', category: 'Volunteers', caption: 'Volunteers in Delhi' },
    { src: 'https://images.unsplash.com/photo-1590779033100-9f60a05a013d?w=400', category: 'NGO Events', caption: 'NGO partner event' },
    { src: 'https://images.unsplash.com/photo-1593113598332-cd288d649433?w=400', category: 'Community', caption: 'Community gathering' },
    { src: 'https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?w=400', category: 'Food Drives', caption: 'Food distribution' },
    { src: 'https://images.unsplash.com/photo-1590779033100-9f60a05a013d?w=400', category: 'Volunteers', caption: 'Volunteer recognition' }
  ];

  const grid = document.getElementById('gallery-grid');
  const lightbox = document.getElementById('lightbox');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCaption = document.getElementById('lightbox-caption');
  let currentIndex = 0;

  function renderGallery(filter = 'all') {
    const filtered = filter === 'all' ? galleryData : galleryData.filter(g => g.category === filter);
    grid.innerHTML = filtered.map((item, index) => `
      <img src="${item.src}" alt="${item.caption}" loading="lazy" data-index="${index}" data-filter="${filter}">
    `).join('');

    grid.querySelectorAll('img').forEach(img => {
      img.addEventListener('click', () => {
        const idx = parseInt(img.dataset.index);
        const filteredItems = filter === 'all' ? galleryData : galleryData.filter(g => g.category === filter);
        currentIndex = galleryData.indexOf(filteredItems[idx]);
        openLightbox(currentIndex);
      });
    });
  }

  function openLightbox(index) {
    lightbox.classList.add('active');
    const item = galleryData[index];
    lightboxImg.src = item.src;
    lightboxCaption.textContent = item.caption;
    currentIndex = index;
  }

  document.getElementById('lightbox-close').addEventListener('click', () => lightbox.classList.remove('active'));
  lightbox.addEventListener('click', (e) => { if (e.target === lightbox) lightbox.classList.remove('active'); });

  document.getElementById('lightbox-prev').addEventListener('click', () => {
    currentIndex = (currentIndex - 1 + galleryData.length) % galleryData.length;
    openLightbox(currentIndex);
  });
  document.getElementById('lightbox-next').addEventListener('click', () => {
    currentIndex = (currentIndex + 1) % galleryData.length;
    openLightbox(currentIndex);
  });

  document.addEventListener('keydown', (e) => {
    if (!lightbox.classList.contains('active')) return;
    if (e.key === 'Escape') lightbox.classList.remove('active');
    if (e.key === 'ArrowLeft') document.getElementById('lightbox-prev').click();
    if (e.key === 'ArrowRight') document.getElementById('lightbox-next').click();
  });

  renderGallery('all');

  document.querySelectorAll('#gallery-filter-tabs .filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#gallery-filter-tabs .filter-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      renderGallery(tab.dataset.filter);
    });
  });
});
