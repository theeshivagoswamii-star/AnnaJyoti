document.addEventListener('DOMContentLoaded', async () => {
  let allFaqs = [];
  try {
    allFaqs = await loadData('data/faq.json');
  } catch(e) { console.warn('FAQ load error', e); return; }

  const container = document.getElementById('faq-container');

  function renderFaqs(category = 'all') {
    const filtered = category === 'all' ? allFaqs : allFaqs.filter(f => f.category === category);
    container.innerHTML = filtered.map((item, index) => `
      <div class="faq-item" data-index="${index}">
        <div class="faq-question">${item.question}</div>
        <div class="faq-answer">${item.answer}</div>
      </div>
    `).join('');

    container.querySelectorAll('.faq-item').forEach(item => {
      const question = item.querySelector('.faq-question');
      question.addEventListener('click', () => {
        const isOpen = item.classList.contains('open');
        container.querySelectorAll('.faq-item').forEach(el => el.classList.remove('open'));
        if (!isOpen) item.classList.add('open');
      });
    });
  }

  renderFaqs('all');

  document.querySelectorAll('#faq-filter-tabs .filter-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#faq-filter-tabs .filter-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      renderFaqs(tab.dataset.filter);
    });
  });

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": allFaqs.map(f => ({
      "@type": "Question",
      "name": f.question,
      "acceptedAnswer": {
        "@type": "Answer",
        "text": f.answer
      }
    }))
  };
  const script = document.createElement('script');
  script.type = 'application/ld+json';
  script.textContent = JSON.stringify(faqSchema);
  document.head.appendChild(script);
});
