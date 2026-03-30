/**
 * main.js – Landing page logic.
 * Handles name entry and navigates to /game.html.
 */
(async () => {
  'use strict';

  const nameInput  = document.getElementById('playerName');
  const playBtn    = document.getElementById('playBtn');
  const liveCount  = document.getElementById('liveCount');

  // Load saved name
  const saved = localStorage.getItem('fl_playerName');
  if (saved) nameInput.value = saved;

  // Poll live player count
  async function fetchCount() {
    try {
      const res = await fetch('/health');
      if (res.ok) {
        const data = await res.json();
        liveCount.textContent = `${data.players} player${data.players !== 1 ? 's' : ''} online`;
      }
    } catch (_) {
      liveCount.textContent = 'Server online';
    }
  }
  fetchCount();
  setInterval(fetchCount, 15000);

  // Play button
  function startGame() {
    let name = nameInput.value.trim();
    if (!name) name = 'Player' + Math.floor(Math.random() * 9999);
    name = name.slice(0, 20);
    localStorage.setItem('fl_playerName', name);
    sessionStorage.setItem('fl_playerName', name);
    window.location.href = '/game.html';
  }

  playBtn.addEventListener('click', startGame);
  nameInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') startGame();
  });

  // Smooth scroll "How to Play" link
  document.querySelectorAll('a[href="#howToPlay"]').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      document.getElementById('howToPlay').scrollIntoView({ behavior: 'smooth' });
    });
  });

})();
