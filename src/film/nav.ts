/**
 * The two buttons in the film: one stop back, one stop on.
 *
 * Each button shows the name of the part it leads to ("About", "What I work with"),
 * so it says where it goes. The names come from src/content.ts. The buttons do what
 * a wheel turn or a swipe does: they ask the guide in stops.ts for the next stop.
 */
import { content } from '../content';
import type { Guide, GuideState } from './stops';

export function filmNav(guide: Guide): void {
  const nav = document.querySelector<HTMLElement>('[data-film-nav]');
  const back = nav?.querySelector<HTMLButtonElement>('[data-go="-1"]');
  const next = nav?.querySelector<HTMLButtonElement>('[data-go="1"]');
  if (!nav || !back || !next) return;

  const ui = content.filmNav;
  /** The name of each part, by the name of its stop in film.ts. */
  const names: Record<string, string> = {
    intro: ui.intro,
    name: `${content.identity.firstName} ${content.identity.lastName}`,
    about: content.about.heading,
    desk: ui.desk,
    stack: content.stack.heading,
    screen: ui.screen,
    page: content.learning.heading,
  };
  /** "about-2" is the second stop of the About text on a phone: the same part. */
  const part = (stop: string) => stop.replace(/-\d+$/, '');

  let state: GuideState | null = null;
  /** A button has sent the film to the page: the page's first heading takes the focus when it gets there. */
  let toPage = false;

  function show(button: HTMLButtonElement, dir: 1 | -1, now: GuideState) {
    const target = now.stops[now.at + dir];
    const label = target ? (names[part(target.name)] ?? '') : '';
    if (!label) {
      // Nothing in that direction. If the button had the focus, the other one takes it.
      if (button === document.activeElement) (button === back ? next! : back!).focus({ preventScroll: true });
      // It keeps its place, so the other button never moves under the pointer.
      button.toggleAttribute('data-off', true);
      return;
    }
    // Going on within one part (a long text on a phone): say that it continues.
    const same = dir > 0 && part(now.stops[now.at].name) === part(target.name);
    const text = same ? `${label}, ${ui.continued}` : label;
    const slot = button.querySelector<HTMLElement>('[data-go-label]')!;
    if (slot.textContent !== text) {
      const first = !slot.textContent;
      slot.textContent = text;
      // A new name comes in with a short fade, so the change reads as one step on.
      if (!first) slot.animate([{ opacity: 0, transform: `translateY(${dir * 4}px)` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
    }
    button.toggleAttribute('data-off', false);
    // While the film is on its way, the button for the same direction has nothing to do yet.
    if (now.moving === dir) button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
  }

  guide.watch((now) => {
    if (now.at < 0 || !now.stops[now.at]) return;
    state = now;
    show(next, 1, now);
    show(back, -1, now);
    nav.hidden = false;
    if (now.stops[now.at].name !== 'page') toPage = toPage && now.moving === 1;
    else if (!now.moving && toPage) {
      toPage = false;
      const heading = document.querySelector<HTMLElement>('main > .page h2');
      heading?.setAttribute('tabindex', '-1');
      heading?.focus({ preventScroll: true });
    }
  });

  for (const [button, dir] of [[back, -1], [next, 1]] as const) {
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-disabled') === 'true' || !state) return;
      const target = state.stops[state.at + dir];
      if (guide.step(dir)) toPage = target?.name === 'page';
    });
  }
}
