import './styles/main.css';
import { consoleMessage } from './content';
import { introStatus, typeIntro } from './intro';
import { revealOnEnter } from './reveal';
import type { Guide } from './film/stops';

const root = document.documentElement;

/** The hidden detail: a message in the browser console. The text is in src/content.ts. */
function greet() {
  const code = 'font: 12px/1.7 "JetBrains Mono", ui-monospace, Menlo, monospace; color: #8a8a86;';
  const message = 'font: 600 18px/1.5 "Bricolage Grotesque", system-ui, sans-serif; color: #dd4c7b; padding: 4px 0 10px;';
  console.log(`%cconst developer = "Hadel Berawi";\n%c${consoleMessage}`, code, message);
}

/** Scroll position to return to after a reload. Browsers restore it too early for a page whose height is set by script. */
function savedScroll(): number {
  try {
    history.scrollRestoration = 'manual';
    window.addEventListener('pagehide', () => sessionStorage.setItem('scroll-y', String(Math.round(window.scrollY))));
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (nav && (nav.type === 'reload' || nav.type === 'back_forward')) return Number(sessionStorage.getItem('scroll-y')) || 0;
  } catch {
    /* storage can be blocked; then every load starts at the top */
  }
  return 0;
}

/** No film: stills and text in normal page flow. Used for reduced motion and when the film cannot start. */
function staticMode() {
  root.classList.remove('film-on');
  root.classList.add('film-off');
  document.body.style.backgroundColor = '';
  revealOnEnter('.film .scene:not(.scene--intro)', '0px 0px -12% 0px');
}

async function filmMode() {
  const restoreY = savedScroll();
  const [{ default: Lenis }, { default: gsap }, { ScrollTrigger }, { startFilm }, { guideScroll }, { filmNav }, { pageMotion }] = await Promise.all([
    import('lenis'),
    import('gsap'),
    import('gsap/ScrollTrigger'),
    import('./film/film'),
    import('./film/stops'),
    import('./film/nav'),
    import('./motion'),
  ]);

  const film = await startFilm();
  if (!film) {
    staticMode();
    return;
  }
  // After the film has made its copy of the page for the laptop screen.
  pageMotion();

  // Smooth wheel scrolling on the page. Touch scrolling stays native there, so phones keep their own momentum.
  // Inside the film the guide takes the gestures and moves from stop to stop, see src/film/stops.ts.
  let guide: Guide | null = null;
  const lenis = new Lenis({
    lerp: 0.12,
    smoothWheel: true,
    syncTouch: false,
    anchors: false,
    virtualScroll: (data) => (guide ? guide.gesture(data) : true),
  });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
  // "?scroll=free" scrubs the film freely, without stops. The checks use it to look at moments in between.
  const free = new URLSearchParams(location.search).get('scroll') === 'free';

  const status = introStatus();
  let locked = false;
  const lock = () => {
    locked = true;
    lenis.stop();
    root.classList.add('is-locked');
  };
  const unlock = () => {
    if (!locked) return;
    locked = false;
    root.classList.remove('is-locked');
    lenis.start();
    ScrollTrigger.refresh();
  };

  // Links that leave or re-enter the film jump straight there instead of scrolling through it.
  const jump = (target: string) => (event: Event) => {
    const el = document.querySelector<HTMLElement>(target);
    if (!el) return;
    event.preventDefault();
    unlock();
    lenis.scrollTo(target === '#film' ? 0 : el, { immediate: true, force: true });
    guide?.sync();
    if (target !== '#film') {
      const heading = el.querySelector<HTMLElement>('h2') ?? el;
      heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
    }
  };
  document.querySelectorAll<HTMLAnchorElement>('a[data-skip-film]').forEach((a) => a.addEventListener('click', jump('#learning')));
  // The top of the page lies under the film's last screen. Focus that lands there (Tab) brings the page up.
  const page = document.querySelector<HTMLElement>('main > .page');
  page?.addEventListener('focusin', (event) => {
    const top = page.getBoundingClientRect().top;
    if (top <= 1 || !(event.target instanceof HTMLElement)) return;
    lenis.scrollTo(window.scrollY + top, { immediate: true, force: true });
    guide?.sync();
    event.target.scrollIntoView({ block: 'nearest' });
  });
  document.querySelectorAll<HTMLAnchorElement>('a[href="#film"]').forEach((a) => a.addEventListener('click', jump('#film')));

  const hashTarget = location.hash ? document.querySelector<HTMLElement>(CSS.escape(location.hash.slice(1)) && location.hash) : null;
  const atTop = !restoreY && !hashTarget;

  if (atTop) {
    lock();
    typeIntro();
    film.onProgress = status.progress;
    await film.begin(true);
    status.progress(1);
    status.ready();
    unlock();
    if (!free) guide = guideScroll(lenis, film);
  } else {
    ScrollTrigger.refresh();
    if (hashTarget) lenis.scrollTo(hashTarget, { immediate: true, force: true });
    else lenis.scrollTo(restoreY, { immediate: true, force: true });
    // A reload in the middle of the film comes back on the nearest stop.
    if (!free) guide = guideScroll(lenis, film);
    status.ready();
    await film.begin(false);
  }
  if (guide) filmNav(guide);
}

greet();
root.classList.add('reveal-on');
revealOnEnter('[data-reveal]');

if (root.classList.contains('film-on')) {
  filmMode().catch((error) => {
    console.warn('The film could not start, showing the stills instead.', error);
    root.classList.remove('is-locked');
    staticMode();
  });
} else {
  staticMode();
}
