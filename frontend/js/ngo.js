document.addEventListener('DOMContentLoaded', async () => {
  const api = window.AnnaApi;
  const cfg = window.ANNAJYOTI_CONFIG || {};
  const root = document.getElementById('profile');
  const el = api.el;

  document.getElementById('year').textContent = new Date().getFullYear();
  const appLink = document.getElementById('app-link');
  if (appLink && cfg.PLAY_STORE_URL) appLink.href = cfg.PLAY_STORE_URL;

  function notFound(title, text) {
    root.replaceChildren(el('div', { class: 'state' }, [
      el('h3', { text: title }),
      el('p', { text: text }),
      el('a', { class: 'btn btn-orange', href: 'ngos.html', text: 'Browse all NGOs' })
    ]));
  }

  const slug = new URLSearchParams(location.search).get('slug');
  if (!slug || !api.isConfigured()) {
    notFound('NGO not found', 'This NGO page is not available.');
    return;
  }

  let ngo;
  try {
    ngo = await api.getNgo(slug);
  } catch (e) {
    console.warn('NGO load error', e);
    notFound('Could not load this NGO', 'Please check your connection and try again.');
    return;
  }
  if (!ngo) {
    notFound('NGO not found', 'It may have been removed or is not verified yet.');
    return;
  }

  document.title = ngo.name + ' | AnnaJyoti';
  const place = [ngo.city, ngo.state].filter(Boolean).join(', ');

  function chips(list) {
    return el('div', { class: 'chips' }, (list || []).map((t) => el('span', { class: 'chip', text: t })));
  }

  function linkItem(label, url, text) {
    const safe = api.safeUrl(url);
    if (!safe) return null;
    return el('li', {}, [el('strong', { text: label }), el('a', { href: safe, rel: 'noopener noreferrer nofollow', target: '_blank', text: text })]);
  }

  const main = el('div', {});
  if (ngo.about) main.appendChild(el('div', { class: 'panel' }, [el('h2', { text: 'About' }), el('p', { text: ngo.about })]));
  if ((ngo.accepts || []).length) main.appendChild(el('div', { class: 'panel' }, [el('h2', { text: 'What they accept' }), chips(ngo.accepts)]));
  if ((ngo.categories || []).length) main.appendChild(el('div', { class: 'panel' }, [el('h2', { text: 'Causes' }), chips(ngo.categories)]));

  const facts = el('ul', { class: 'facts' });
  if (place) facts.appendChild(el('li', {}, [el('strong', { text: 'Location' }), place]));
  if (ngo.operating_hours) facts.appendChild(el('li', {}, [el('strong', { text: 'Hours' }), ngo.operating_hours]));
  [linkItem('Website', ngo.website, 'Visit website'),
   linkItem('Instagram', ngo.instagram, 'Instagram'),
   linkItem('Facebook', ngo.facebook, 'Facebook')].forEach((li) => li && facts.appendChild(li));

  const side = el('div', {}, [
    el('div', { class: 'panel' }, [
      el('h2', { text: 'Details' }),
      facts
    ]),
    el('div', { class: 'panel' }, [
      el('h2', { text: 'Want to help?' }),
      el('p', { text: 'Use the AnnaJyoti app to coordinate your donation with this NGO.', style: 'margin-bottom:14px;color:var(--color-muted);' }),
      el('a', { class: 'btn btn-orange', href: cfg.PLAY_STORE_URL || '#', text: 'Get the app' })
    ])
  ]);

  root.replaceChildren(
    el('div', { class: 'breadcrumb' }, [el('a', { href: 'ngos.html', text: 'NGOs' }), ' / ' + ngo.name]),
    el('div', { class: 'profile-head' }, [
      api.logoNode(ngo),
      el('div', {}, [el('h1', { text: ngo.name }, [el('span', { class: 'badge', text: 'Verified' })]), el('div', { class: 'meta', style: 'color:var(--color-muted);', text: place })])
    ]),
    el('div', { class: 'detail-grid' }, [main, side])
  );
});
