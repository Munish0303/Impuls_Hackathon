// Hero map toggle, shared by the home page and the innovation page.
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
if (reduceMotion) document.querySelector('[data-loop]')?.pauseAnimations();

// Hero map: the same 48 addresses with today's separate vans and with Hamm
// Loop. Starts on today's vans, then alternates until a view is chosen.
const heroMap = document.querySelector('[data-hero-map]');
if (heroMap) {
  const buttons = [...heroMap.querySelectorAll('[data-hero-view]')];
  const layers = {today: heroMap.querySelector('.layer-today'), loop: heroMap.querySelector('.layer-loop')};
  let timer;
  const show = view => {
    heroMap.dataset.view = view;
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.heroView === view)));
    for (const [name, layer] of Object.entries(layers)) {
      layer.classList.remove('is-drawn');
      if (name === view) {
        layer.getBoundingClientRect();   // restart the draw animation
        layer.classList.add('is-drawn');
      }
    }
  };
  buttons.forEach(button => button.addEventListener('click', () => {
    clearInterval(timer);
    show(button.dataset.heroView);
  }));
  show(reduceMotion ? 'loop' : 'today');
  if (!reduceMotion) timer = setInterval(() => show(heroMap.dataset.view === 'today' ? 'loop' : 'today'), 7000);
}
