document.addEventListener('DOMContentLoaded', async () => {
  try {
    const team = await loadData('data/team.json');

    const founder = team.find(t => t.type === 'founder');
    const founderContainer = document.getElementById('founder-section');
    if (founder) {
      founderContainer.innerHTML = `
        <div class="founder-card">
          <div class="photo">👤</div>
          <h2>${founder.name}</h2>
          <p class="role" style="color:var(--color-secondary);font-weight:600;">${founder.role}</p>
          <p>${founder.bio}</p>
          ${founder.linkedin ? `<a href="${founder.linkedin}">LinkedIn</a>` : ''}
        </div>
      `;
    }

    const core = team.filter(t => t.type === 'core');
    document.getElementById('core-team').innerHTML = core.map(t => `
      <div class="team-member">
        <div class="photo">👤</div>
        <h3>${t.name}</h3>
        <p class="role">${t.role}</p>
        <p>${t.bio}</p>
        ${t.linkedin ? `<a href="${t.linkedin}">LinkedIn</a>` : ''}
      </div>
    `).join('');

    const advisors = team.filter(t => t.type === 'advisor');
    document.getElementById('advisors').innerHTML = advisors.map(t => `
      <div class="team-member">
        <div class="photo">👤</div>
        <h3>${t.name}</h3>
        <p class="role">${t.role}</p>
        <p>${t.bio}</p>
      </div>
    `).join('');
  } catch(e) { console.warn('Team load error', e); }
});
