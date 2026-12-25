(() => {
  'use strict';

  const year = document.getElementById('copyright-year');
  if (year) year.textContent = String(new Date().getFullYear());

  // Staggered reveal on scroll, with a graceful fallback for older browsers.
  const revealItems = document.querySelectorAll('.reveal');

  if ('IntersectionObserver' in window) {
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;

        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, {
      threshold: 0.12,
      rootMargin: '0px 0px -25px 0px'
    });

    revealItems.forEach((item) => {
      const bounds = item.getBoundingClientRect();
      // Never hide content that is already in the first viewport. Only stage
      // below-the-fold reveals after the observer is ready.
      if (bounds.top < window.innerHeight && bounds.bottom > 0) {
        item.classList.add('is-visible');
      } else {
        item.classList.add('reveal-pending');
        revealObserver.observe(item);
      }
    });
  } else {
    revealItems.forEach((item) => item.classList.add('is-visible'));
  }

  // Deep links (#omni etc.): the browser scrolls before fonts/images settle, so
  // re-align to the target once layout is final. Instant on load, smooth after.
  const scrollToHash = (smooth) => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    const target = document.getElementById(id);
    if (!target) return;
    const top = id === 'top'
      ? 0
      : target.getBoundingClientRect().top + window.scrollY;

    window.scrollTo({ top, behavior: smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  };

  if (window.location.hash) {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    document.documentElement.style.scrollBehavior = 'auto';
    const settle = () => scrollToHash(false);
    settle();
    requestAnimationFrame(settle);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(settle);
    window.addEventListener('load', () => {
      settle();
      setTimeout(() => { settle(); document.documentElement.style.scrollBehavior = ''; }, 150);
    }, { once: true });
  }

  window.addEventListener('hashchange', () => scrollToHash(true));

  // Manual rotation keeps the panel, caption and instrument destination in sync.
  const instruments = [
    ['Roland Juno-106', '/html/roland-juno-106'],
    ['Sequential Prophet-10', '/html/prophet10'],
    ['Moog Little Phatty', '/html/little-phatty'],
  ];
  const photos = document.querySelectorAll('.hero-art img');
  const current = document.querySelector('.instrument-switcher a');
  let slide = 0;
  function rotate(direction) {
    photos[slide].classList.remove('is-current');
    slide = (slide + direction + instruments.length) % instruments.length;
    photos[slide].classList.add('is-current');
    const [name, href] = instruments[slide];
    current.href = art.href = href;
    illuminatePanel();
    art.setAttribute('aria-label', 'Open ' + name);
    current.querySelector('span').textContent = name;
  }
  document.querySelectorAll('.instrument-switcher button').forEach((button, i) => {
    button.addEventListener('click', () => rotate(i ? 1 : -1));
  });
  const hero = document.querySelector('.hero');
  const art = hero.querySelector('.hero-art');
  const product = hero.querySelector('.hero-product');
  const svgNS = 'http://www.w3.org/2000/svg';
  const waves = document.createElementNS(svgNS, 'svg');
  waves.classList.add('hero-waves');
  waves.setAttribute('aria-hidden', 'true');
  waves.setAttribute('viewBox', '0 0 1440 300');
  waves.setAttribute('preserveAspectRatio', 'none');
  for (let i = 0; i < 14; i++) {
    const line = document.createElementNS(svgNS, 'path');
    line.setAttribute('d', [
      'M -20', 95 + i * 10, 'C 120', 295 - i * 13, '164', -22 + i * 12, '370 151',
      'S 630 196 740 136 S 958 24 1090 152',
      'S 1330', 5 + i * 12, '1460', 172 + i * 6
    ].join(' '));
    line.style.setProperty('--delay', (-i * .16) + 's');
    waves.append(line);
  }
  product.prepend(waves);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      product.classList.toggle('is-away', !entry.isIntersecting);
    }).observe(product);
  }

  // The key beds have different margins and octave ranges in each emulator.
  const keyBeds = [
    { left:1.66, right:1.66, top:67.8, bottom:5.6, count:36 },
    { left:19.98, right:14.13, top:61.2, bottom:5.8, count:36 },
    { left:24.76, right:19.2, top:76.5, bottom:5.7, count:22 },
  ];
  const lights = document.createElement('span');
  lights.className = 'key-lights';
  lights.setAttribute('aria-hidden', 'true');
  art.append(lights);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function glow(key, delay = 0) {
    if (!key?.animate || reduceMotion.matches) return;
    key.getAnimations().forEach(effect => effect.cancel());
    key.animate([{opacity:0}, {opacity:.95, offset:.15}, {opacity:0}], {duration:630, delay});
  }
  function illuminatePanel() {
    const {left, right, top, bottom, count} = keyBeds[slide];
    lights.style.inset = [top, right, bottom, left].map(n => n + '%').join(' ');
    lights.replaceChildren(...Array.from({length:count}, () => document.createElement('i')));
    for (let i = 0; i < count; i++) glow(lights.children[i], 380 + i * 25);
  }
  let lastKey;
  art.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse') return;
    const rect = lights.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const key = event.clientY >= rect.top && event.clientY <= rect.bottom
      ? lights.children[Math.floor(x * lights.childElementCount)] : null;
    if (key !== lastKey) glow(key);
    lastKey = key;
  });
  illuminatePanel();
  let touch;
  hero.addEventListener('touchstart', event => { touch = event.touches[0]; }, { passive: true });
  hero.addEventListener('touchend', event => {
    if (!touch) return;
    const dx = event.changedTouches[0].clientX - touch.clientX;
    const dy = event.changedTouches[0].clientY - touch.clientY;
    if (Math.abs(dx) > Math.max(55, 2 * Math.abs(dy))) rotate(dx < 0 ? 1 : -1);
    touch = null;
  });

  // A visual preview only. Actual audio stays in the full labs.
  const waveform = document.querySelector('#waveform');
  const frequency = document.querySelector('#frequency');
  const amplitude = document.querySelector('#amplitude');
  const scope = document.querySelector('.scope-line');
  function plot() {
    const wave = waveform.value;
    const cycles = frequency.valueAsNumber;
    const gain = amplitude.valueAsNumber * 100;
    let d = '';
    for (let x = 0; x <= 600; x++) {
      const t = (x * cycles / 600) % 1;
      let value = Math.sin(t * Math.PI * 2);
      if (wave === 'Triangle') value = 1 - 4 * Math.abs(t - .5);
      if (wave === 'Square') value = t < .5 ? 1 : -1;
      if (wave === 'Sawtooth') value = 2 * t - 1;
      d += (x ? 'L' : 'M') + x + ' ' + (105 - value * gain).toFixed(1);
    }
    scope.setAttribute('d', d);
  }
  document.querySelector('.scope-options').addEventListener('input', plot);
  plot();

  // Mobile navigation toggle.
  const nav = document.getElementById('main-nav');
  const menuToggle = document.querySelector('.menu-toggle');

  const closeMenu = () => {
    if (!nav || !menuToggle) return;

    nav.classList.remove('is-open');
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', 'Open navigation');
  };

  if (nav && menuToggle) {
    menuToggle.addEventListener('click', () => {
      const opening = menuToggle.getAttribute('aria-expanded') !== 'true';

      menuToggle.setAttribute('aria-expanded', String(opening));
      menuToggle.setAttribute(
        'aria-label',
        opening ? 'Close navigation' : 'Open navigation'
      );

      nav.classList.toggle('is-open', opening);
    });

    nav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', closeMenu);
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeMenu();
    });

    document.addEventListener('click', (event) => {
      if (!nav.classList.contains('is-open')) return;

      if (nav.contains(event.target) || menuToggle.contains(event.target)) {
        return;
      }

      closeMenu();
    });
  }

  // Smoothly update the small progress line at the very top of the page.
  const progressBar = document.getElementById('scroll-progress-bar');
  let progressScheduled = false;

  const updateProgress = () => {
    if (!progressBar) return;

    const scrollable =
      document.documentElement.scrollHeight - window.innerHeight;

    const progress = scrollable > 0
      ? (window.scrollY / scrollable) * 100
      : 0;

    progressBar.style.width =
      `${Math.min(100, Math.max(0, progress))}%`;

    progressScheduled = false;
  };

  window.addEventListener('scroll', () => {
    if (progressScheduled) return;

    progressScheduled = true;
    window.requestAnimationFrame(updateProgress);
  }, { passive: true });

  window.addEventListener('resize', updateProgress, { passive: true });

  updateProgress();

})();
