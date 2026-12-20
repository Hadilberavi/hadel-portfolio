/**
 * Motion on the page after the film, and the footer's lights coming on.
 *
 * Runs only with the film, that is when motion is allowed. With reduced motion or without
 * JavaScript none of this exists: every text stands still and the footer is lit.
 *
 * Nothing here touches the first screen of the page. That screen is also the picture on
 * the laptop at the end of the film, so it must look the same when the page takes over.
 * Every effect ends on the page as it is written: nothing is left hidden or faded.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';

gsap.registerPlugin(ScrollTrigger, SplitText);

export function pageMotion(): void {
  const page = document.querySelector<HTMLElement>('main > .page');
  if (!page) return;

  /** The scroll position where the film hands over to the page. */
  const pageStart = () => page.getBoundingClientRect().top + window.scrollY;
  /** Below the first screen of the page, so not on the laptop at the end of the film. */
  const later = (el: Element) => el.getBoundingClientRect().top + window.scrollY - pageStart() > window.innerHeight;

  // Headings rise line by line out of their own line, once, as they come into view.
  // (The screen reader reads the heading as written: the lines are only boxes around its words.)
  for (const title of page.querySelectorAll<HTMLElement>('.section__title')) {
    if (!later(title)) continue;
    SplitText.create(title, {
      type: 'lines',
      mask: 'lines',
      linesClass: 'split-line',
      aria: 'none',
      autoSplit: true,
      onSplit: (self) =>
        gsap.from(self.lines, {
          yPercent: 110,
          duration: 1.1,
          ease: 'expo.out',
          stagger: 0.09,
          scrollTrigger: { trigger: title, start: 'top 88%', once: true },
        }),
    });
  }

  // The rails: the part already passed is drawn in pink, following the scroll both ways.
  // The first rail starts at the hand-over, so it is not drawn yet when the page takes over.
  for (const rail of page.querySelectorAll<HTMLElement>('[data-rail]')) {
    const first = !later(rail);
    gsap.fromTo(
      rail,
      { '--rail-fill': 0 },
      {
        '--rail-fill': 1,
        ease: 'none',
        scrollTrigger: { trigger: rail, start: first ? () => pageStart() : 'top 72%', end: 'bottom 62%', scrub: 0.4, invalidateOnRefresh: true },
      },
    );
  }

  // The statement on growing: its words light up one after another as it comes into view.
  // It plays once and in time, not tied to the scroll, so it can never be left half lit.
  const lead = page.querySelector<HTMLElement>('[data-words]');
  if (lead && later(lead)) {
    SplitText.create(lead, {
      type: 'words',
      wordsClass: 'split-word',
      aria: 'none',
      onSplit: (self) =>
        gsap.fromTo(
          self.words,
          { opacity: 0.12 },
          { opacity: 1, duration: 0.6, ease: 'power1.out', stagger: 0.07, scrollTrigger: { trigger: lead, start: 'top 78%', once: true } },
        ),
    });
  }

  // Lists of technologies and the contact lines come in one after another.
  for (const list of page.querySelectorAll<HTMLElement>('.project__tech, .skills__list, .contact__links')) {
    if (!later(list)) continue;
    const big = list.matches('.contact__links');
    gsap.from(list.children, {
      opacity: 0,
      y: big ? 22 : 8,
      duration: big ? 0.8 : 0.5,
      ease: 'power2.out',
      stagger: big ? 0.12 : 0.035,
      scrollTrigger: { trigger: list, start: 'top 92%', once: true },
    });
  }

  footerLights();

  // Web fonts change the height of the text, and so where each effect starts.
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
}

/**
 * The footer shows the first picture of the film again. As it scrolls into view the
 * lights come on, as they did in the studio, and her name rises beside her.
 */
function footerLights(): void {
  const scene = document.querySelector<HTMLElement>('[data-footer-scene]');
  const photo = scene?.querySelector<HTMLElement>('[data-footer-photo]');
  if (!scene || !photo) return;
  const lines = scene.querySelectorAll<HTMLElement>('.footer__line > span');
  const roles = scene.querySelector<HTMLElement>('.footer__roles');
  // The name rises only once the wall behind it is light enough to read it on, wherever
  // the visitor stops scrolling; at the end of the page everything is fully lit.
  gsap
    .timeline({ scrollTrigger: { trigger: scene, start: 'top bottom', end: 'clamp(center 60%)', scrub: 0.6 } })
    .fromTo(photo, { filter: 'brightness(0.28) saturate(0.6)', scale: 1.06 }, { filter: 'brightness(1) saturate(1)', scale: 1, ease: 'none', duration: 0.7 }, 0)
    .from(lines, { yPercent: 110, ease: 'power3.out', duration: 0.4, stagger: 0.08 }, 0.42)
    .from(roles, { opacity: 0, y: 10, ease: 'power2.out', duration: 0.28 }, 0.72);
}
