document.addEventListener('DOMContentLoaded', () => {
  const pressReleases = [
    { date: '2026-01-15', title: 'AnnaJyoti Launches in 10 New Cities', link: '/assets/press/release-jan2026.pdf' },
    { date: '2025-12-01', title: 'AnnaJyoti Crosses 10,000 Meals Saved', link: '/assets/press/release-dec2025.pdf' },
    { date: '2025-10-20', title: 'AnnaJyoti Partners with National Food Bank', link: '/assets/press/release-oct2025.pdf' }
  ];

  const releasesContainer = document.getElementById('press-releases-list');
  releasesContainer.innerHTML = pressReleases.map(r => `
    <div class="press-release-item">
      <span><strong>${r.date}</strong> — ${r.title}</span>
      <a href="${r.link}" class="btn btn-orange-outline" style="padding:6px 16px;">Download PDF</a>
    </div>
  `).join('');

  const mediaCoverage = [
    { publication: 'The Hindu', headline: 'Tech startup fights food waste', link: '#' },
    { publication: 'Times of India', headline: 'Gorakhpur initiative goes national', link: '#' },
    { publication: 'Economic Times', headline: 'CSR leaders partner with AnnaJyoti', link: '#' }
  ];

  const coverageContainer = document.getElementById('media-coverage-list');
  coverageContainer.innerHTML = mediaCoverage.map(m => `
    <div class="coverage-item">
      <span><strong>${m.publication}</strong> — ${m.headline}</span>
      <a href="${m.link}" target="_blank">Read →</a>
    </div>
  `).join('');
});
