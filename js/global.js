document.addEventListener('DOMContentLoaded', () => {
  const loader = document.getElementById('loading-screen');
  if (loader) setTimeout(() => loader.classList.add('fade-out'), 500);

  if (window.AOS) AOS.init({ duration: 800, once: true });

  const annClose = document.getElementById('announcement-close');
  if (annClose) annClose.addEventListener('click', () => {
    document.getElementById('announcement-bar').style.display = 'none';
  });

  let lastScroll = 0;
  const navbar = document.getElementById('navbar');
  window.addEventListener('scroll', () => {
    const current = window.pageYOffset;
    if (navbar) {
      if (current > lastScroll && current > 80) navbar.classList.add('hidden');
      else navbar.classList.remove('hidden');
    }
    lastScroll = current;
  });

  const hamburger = document.getElementById('hamburger');
  const drawer = document.getElementById('mobile-drawer');
  const closeDrawer = document.getElementById('drawer-close');
  if (hamburger) hamburger.addEventListener('click', () => drawer.classList.add('open'));
  if (closeDrawer) closeDrawer.addEventListener('click', () => drawer.classList.remove('open'));

  const topBtn = document.getElementById('back-to-top');
  if (topBtn) {
    window.addEventListener('scroll', () => {
      if (window.pageYOffset > 400) topBtn.classList.add('visible');
      else topBtn.classList.remove('visible');
    });
    topBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  const cookieBanner = document.getElementById('cookie-banner');
  const accept = document.getElementById('cookie-accept');
  const reject = document.getElementById('cookie-reject');
  if (cookieBanner) {
    if (!localStorage.getItem('cookieConsent')) cookieBanner.style.display = 'flex';
    else cookieBanner.style.display = 'none';
    accept.addEventListener('click', () => { localStorage.setItem('cookieConsent','accepted'); cookieBanner.style.display='none'; });
    reject.addEventListener('click', () => { localStorage.setItem('cookieConsent','rejected'); cookieBanner.style.display='none'; });
  }
});
