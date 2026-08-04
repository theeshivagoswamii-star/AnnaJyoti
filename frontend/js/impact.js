document.addEventListener('DOMContentLoaded', async () => {
  const counters = document.querySelectorAll('.impact-number, .hero-counter .counter-number');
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
  }, { threshold: 0.2 });
  counters.forEach(c => observer.observe(c));

  try {
    const testimonials = await loadData('data/testimonials.json');
    const container = document.getElementById('testimonials-container');
    container.innerHTML = testimonials.slice(0,3).map(t => `
      <div class="testimonial-card">
        <p>"${t.quote}"</p>
        <strong>${t.name}</strong> · ${t.role}<br>
        <small>${t.city} · ${t.deliveries} deliveries</small>
      </div>
    `).join('');
  } catch(e) { console.warn('Testimonials load error', e); }
});
