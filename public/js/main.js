// Footer year
document.getElementById('year').textContent = new Date().getFullYear();

// Highlight the current page in the nav
for (const link of document.querySelectorAll('.site-header nav a')) {
  if (link.getAttribute('href') === location.pathname) {
    link.classList.add('active');
  }
}
