// Volunteer interest form. Saves to Supabase (insert only). If Supabase is not
// configured yet, it opens a pre-filled email instead, so nothing is lost silently.
document.addEventListener('DOMContentLoaded', () => {
  const cfg = window.ANNAJYOTI_CONFIG || {};
  const base = (cfg.SUPABASE_URL || '').replace(/\/+$/, '');
  const form = document.getElementById('join-form');
  const status = document.getElementById('join-status');
  const button = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    if (data.get('website')) return; // honeypot: only bots fill this

    const row = {
      full_name: String(data.get('full_name')).trim(),
      phone: String(data.get('phone')).trim(),
      city: String(data.get('city')).trim(),
      interest: String(data.get('interest')),
      is_adult: data.get('is_adult') === 'on',
      consent: data.get('consent') === 'on'
    };

    if (!base || !cfg.SUPABASE_ANON_KEY) {
      const body = 'Name: ' + row.full_name + '\nMobile: ' + row.phone + '\nCity: ' + row.city +
        '\nInterest: ' + row.interest + '\nI am 18 or older and agree to be contacted.';
      window.location.href = 'mailto:' + cfg.CONTACT_EMAIL + '?subject=' +
        encodeURIComponent('Sevak bano') + '&body=' + encodeURIComponent(body);
      status.textContent = 'Your email app should open. Press send there to finish.';
      return;
    }

    button.disabled = true;
    status.textContent = 'Sending...';
    try {
      const res = await fetch(base + '/rest/v1/volunteer_applications', {
        method: 'POST',
        headers: {
          apikey: cfg.SUPABASE_ANON_KEY,
          Authorization: 'Bearer ' + cfg.SUPABASE_ANON_KEY,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        body: JSON.stringify(row)
      });
      if (!res.ok) throw new Error('Request failed: ' + res.status);
      form.reset();
      status.textContent = 'Thank you. We will contact you about orientation.';
    } catch (e) {
      console.warn('Join form error', e);
      status.textContent = 'Could not send. Please try again, or email ' + cfg.CONTACT_EMAIL + '.';
    } finally {
      button.disabled = false;
    }
  });
});
