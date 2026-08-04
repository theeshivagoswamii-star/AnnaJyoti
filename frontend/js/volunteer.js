document.addEventListener('DOMContentLoaded', async () => {
  try {
    const testimonials = await loadData('data/testimonials.json');
    const volunteers = testimonials.filter(t => t.role === 'Volunteer');
    const container = document.getElementById('volunteer-testimonials');
    container.innerHTML = volunteers.slice(0,3).map(t => `
      <div class="testimonial-card" style="background:var(--color-bg-light);padding:20px;border-radius:12px;text-align:left;">
        <p>"${t.quote}"</p>
        <strong>${t.name}</strong> · ${t.city}<br>
        <small>${t.deliveries} deliveries</small>
      </div>
    `).join('');
  } catch(e) { console.warn('Testimonials load error', e); }

  const leaderboardData = [
    { name: 'Amit Singh', city: 'Delhi', deliveries: 142, points: 710 },
    { name: 'Priya Sharma', city: 'Mumbai', deliveries: 98, points: 490 },
    { name: 'Rahul Verma', city: 'Gorakhpur', deliveries: 76, points: 380 },
    { name: 'Sneha Patel', city: 'Bangalore', deliveries: 65, points: 325 },
    { name: 'Vikram Reddy', city: 'Hyderabad', deliveries: 54, points: 270 }
  ];
  const leaderboardEl = document.getElementById('leaderboard');
  leaderboardEl.innerHTML = leaderboardData.map((item, index) => `
    <div class="leaderboard-item">
      <span>#${index + 1} ${item.name}</span>
      <span>${item.city} · ${item.deliveries} deliveries · ${item.points} pts</span>
    </div>
  `).join('');
});
