document.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(window.location.search);
  const subject = params.get('subject');
  if (subject) {
    const select = document.getElementById('contact-subject');
    for (let option of select.options) {
      if (option.value === subject) { option.selected = true; break; }
    }
  }

  document.getElementById('contact-form').addEventListener('submit', (e) => {
    e.preventDefault();
    console.log('Contact form:', Object.fromEntries(new FormData(e.target)));
    document.getElementById('contact-success').style.display = 'block';
    e.target.reset();
    setTimeout(() => document.getElementById('contact-success').style.display = 'none', 5000);
  });
});
