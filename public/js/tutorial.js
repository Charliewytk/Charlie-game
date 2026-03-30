/**
 * tutorial.js – First-time player tutorial overlay.
 * Shown only if localStorage flag is unset.
 */
const Tutorial = (() => {
  const STEPS = [
    {
      title: 'Welcome to FrontLine!',
      text:  'You control a coloured territory on a 128×128 map. Your goal: capture the most land and eliminate your enemies!'
    },
    {
      title: 'Your Territory',
      text:  'Your cells are highlighted in your colour. Troops accumulate over time – the more territory you hold, the faster they grow.'
    },
    {
      title: 'Aim Your Attack',
      text:  '👆 Tap or click anywhere on the map to point your troops in that direction. Your border cells will surge toward your target automatically.'
    },
    {
      title: 'Capturing Cells',
      text:  'Grey cells are neutral – they cost just 1 troop to capture. Enemy cells require more troops than the defender has. Build up before attacking!'
    },
    {
      title: 'Winning',
      text:  'Eliminate all opponents by taking their last cell, OR have the most territory when the 5-minute timer runs out. Good luck!'
    }
  ];

  let step  = 0;
  let shown = false;

  const $ = id => document.getElementById(id);

  function init() {
    if (localStorage.getItem('fl_tutorial_done') === '1') return;
    _render();
    $('tutorialOverlay').classList.remove('hidden');
    shown = true;

    $('tutNext').addEventListener('click', _next);
    $('tutPrev').addEventListener('click', _prev);
  }

  function _render() {
    $('tutTitle').textContent = STEPS[step].title;
    $('tutText').textContent  = STEPS[step].text;
    $('tutPrev').disabled     = step === 0;
    $('tutNext').textContent  = step === STEPS.length - 1 ? 'Play! →' : 'Next →';

    // Dots
    $('tutDots').innerHTML = STEPS.map((_, i) =>
      `<div class="tut-dot ${i === step ? 'active' : ''}"></div>`
    ).join('');
  }

  function _next() {
    if (step < STEPS.length - 1) {
      step++;
      _render();
    } else {
      _close();
    }
  }

  function _prev() {
    if (step > 0) { step--; _render(); }
  }

  function _close() {
    $('tutorialOverlay').classList.add('hidden');
    localStorage.setItem('fl_tutorial_done', '1');
  }

  return { init };
})();
