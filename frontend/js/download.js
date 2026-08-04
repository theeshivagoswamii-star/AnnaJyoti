document.addEventListener('DOMContentLoaded', () => {
  let currentSlide = 0;
  const track = document.getElementById('carousel-track');
  if (!track) return;
  const slides = track.querySelectorAll('.slide');
  const total = slides.length;

  document.getElementById('carousel-next').addEventListener('click', () => {
    currentSlide = (currentSlide + 1) % total;
    track.style.transform = `translateX(-${currentSlide * 100}%)`;
  });

  document.getElementById('carousel-prev').addEventListener('click', () => {
    currentSlide = (currentSlide - 1 + total) % total;
    track.style.transform = `translateX(-${currentSlide * 100}%)`;
  });

  setInterval(() => {
    currentSlide = (currentSlide + 1) % total;
    track.style.transform = `translateX(-${currentSlide * 100}%)`;
  }, 4000);
});
