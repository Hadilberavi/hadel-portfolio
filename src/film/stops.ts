/**
 * Stops: inside the film the page only rests where a scene is complete.
 *
 * A wheel turn, a swipe or a key does not move the page by its own amount there.
 * It sends the scroll position to the next stop (or the one before) at a steady
 * pace, and the stop holds for a moment before the next gesture counts. The film
 * is still driven by the scroll position, so it plays forwards and backwards.
 * After the last stop, the top of the page, scrolling is free again.
 *
 * Where the stops are is decided in film.ts (see `rest(...)` there).
 */
import type Lenis from 'lenis';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { Film, Stop } from './film';

/** How fast the film plays between two stops. 1 is the speed the clips were shot at, 2 is twice that. */
const FILM_SPEED = 1.25;
/** Seconds a move takes to reach that speed, and to come to rest. */
const EASE_IN = 0.6;
const EASE_OUT = 1.1;
/** No move is shorter or longer than this, in seconds. */
const SHORTEST = 0.9;
const LONGEST = 9;
/** How long a stop holds before the next gesture counts. */
const HOLD_MS = 320;
/** Finger travel that counts as a swipe. */
const SWIPE_PX = 14;
/** Wheel events further apart than this belong to different gestures. */
const WHEEL_GAP_MS = 180;
/** Scroll positions this close to a stop count as being on it. */
const NEAR = 2;

export interface GuideState {
  /** The stops, in order. The last one is the top of the page. */
  stops: Stop[];
  /** The stop the film rests on, or is on its way to. -1 while it is between two stops. */
  at: number;
  /** 0 at rest, 1 or -1 while the film moves on or back. */
  moving: 0 | 1 | -1;
}

export interface Guide {
  /** Lenis asks this before it handles a wheel or touch event. False: the event is taken. */
  gesture(data: { deltaX: number; deltaY: number; event: Event }): boolean;
  /** The scroll position was set from outside (a link, a reload): drop any move and rest on a stop. */
  sync(): void;
  /** One stop on (1) or back (-1), as a gesture does. False when there is none in that direction. */
  step(dir: 1 | -1): boolean;
  /** Calls back now, and whenever the film rests on a stop or sets off for one. */
  watch(listener: (state: GuideState) => void): void;
}

/**
 * Speeds up briefly, runs evenly, slows down for longer: the film plays at one pace in between.
 * `seconds` is the length of the move, so speeding up and slowing down take the same time in every move.
 */
function cruise(seconds: number): (x: number) => number {
  const a = Math.min(0.3, EASE_IN / seconds);
  const b = Math.min(0.45, EASE_OUT / seconds);
  const top = 1 / (1 - (a + b) / 2);
  return (x) => {
    if (x < a) return (top * x * x) / (2 * a);
    if (x > 1 - b) return 1 - (top * (1 - x) ** 2) / (2 * b);
    return top * (x - a / 2);
  };
}

export function guideScroll(lenis: Lenis, film: Film): Guide {
  const root = document.documentElement;
  let stops: Stop[] = film.stops();
  /** The move under way. */
  let move: { dir: 1 | -1; index: number; edge: 'from' | 'to' } | null = null;
  let ticket = 0;
  /** The stop the page rests on, and at which end of it. */
  let resting: { name: string; edge: 'from' | 'to' } | null = null;
  let heldUntil = 0;

  const y = () => window.scrollY;
  const last = () => stops.length - 1;
  const pageTop = () => (stops.length ? stops[last()].from : 0);
  const zoneAt = (pos: number) => stops.findIndex((s) => pos >= s.from - NEAR && pos <= s.to + NEAR);
  const zoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;

  let listener: ((state: GuideState) => void) | null = null;
  const tell = () => {
    const name = resting?.name;
    listener?.({ stops, at: move ? move.index : stops.findIndex((s) => s.name === name), moving: move ? move.dir : 0 });
  };

  function rest(index: number, edge: 'from' | 'to') {
    move = null;
    resting = stops[index] ? { name: stops[index].name, edge } : null;
    if (resting) root.dataset.stop = resting.name;
    else delete root.dataset.stop;
    tell();
  }

  function leave() {
    resting = null;
    delete root.dataset.stop;
  }

  /** Scrolls to a stop at film pace. */
  function run(index: number, dir: 1 | -1, shortest = SHORTEST) {
    const edge = dir > 0 ? 'from' : 'to';
    const target = stops[index][edge];
    // The footage in between at film speed, plus the time lost while speeding up and slowing down.
    const seconds = Math.min(LONGEST, Math.max(shortest, film.seconds(y(), target) / FILM_SPEED + (EASE_IN + EASE_OUT) / 2));
    const mine = ++ticket;
    move = { dir, index, edge };
    leave();
    tell();
    const arrive = () => {
      if (mine !== ticket || !move) return;
      rest(index, edge);
      heldUntil = performance.now() + HOLD_MS;
      // On the page: the film is over, nothing of it may trail behind.
      if (index === last()) film.flush();
    };
    lenis.scrollTo(target, { duration: seconds, easing: cruise(seconds), lock: true, force: true, onComplete: arrive });
    // If the move is cut short by something else, the page must not be left in between.
    window.setTimeout(() => {
      if (mine !== ticket || !move) return;
      lenis.scrollTo(target, { immediate: true, force: true });
      arrive();
    }, seconds * 1000 + 700);
  }

  /** One stop on, or one stop back. False when there is none in that direction. */
  function go(dir: 1 | -1): boolean {
    if (lenis.isStopped) return false;
    if (move) {
      if (move.dir === dir) return true;
    } else {
      stops = film.stops();
    }
    if (!stops.length) return false;
    const pos = y();
    const inside = move ? -1 : zoneAt(pos);
    let next: number;
    if (inside >= 0) next = inside + dir;
    else if (dir > 0) next = stops.findIndex((s) => s.from > pos);
    else next = stops.findIndex((s) => s.from > pos) - 1;
    if (next < 0 || next > last()) return false;
    if (inside >= 0) {
      // Nothing changes between the two ends of a stop, so the move starts at the end it leaves from.
      const start = dir > 0 ? stops[inside].to : stops[inside].from;
      if (Math.abs(start - pos) > 1) {
        lenis.scrollTo(start, { immediate: true, force: true });
        film.flush();
      }
    }
    run(next, dir);
    return true;
  }

  /** Between two stops without a move under way: go to the nearer one. */
  function settle() {
    if (move || touch || lenis.isStopped || zoomed() || !stops.length) return;
    const pos = y();
    if (pos >= pageTop() - NEAR) return rest(last(), 'from');
    const inside = zoneAt(pos);
    if (inside >= 0) return rest(inside, pos - stops[inside].from <= stops[inside].to - pos ? 'from' : 'to');
    const next = stops.findIndex((s) => s.from > pos);
    const forward = stops[next].from - pos <= pos - stops[next - 1].to;
    run(forward ? next : next - 1, forward ? 1 : -1, 0.45);
  }

  // ---------------------------------------------------------------- wheel

  const wheel = { at: 0, dir: 0, sizes: [] as number[], sum: 0, counted: false, waiting: false };
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

  /**
   * True when a wheel event is the visitor pushing, false when it is the tail of a
   * push that is fading out (a trackpad keeps sending events after the fingers lift).
   */
  function pushed(delta: number, now: number): boolean {
    const size = Math.abs(delta);
    const dir = Math.sign(delta);
    if (now - wheel.at > WHEEL_GAP_MS || dir !== wheel.dir) {
      wheel.sizes = [];
      wheel.sum = 0;
      wheel.counted = false;
      wheel.waiting = false;
    }
    wheel.at = now;
    wheel.dir = dir;
    wheel.sizes.push(size);
    if (wheel.sizes.length > 14) wheel.sizes.shift();
    wheel.sum += size;
    // A new push counts once, after a few pixels: a finger that only rests on the trackpad starts nothing.
    if (!wheel.counted && wheel.sum >= 4) {
      wheel.counted = true;
      return true;
    }
    // A push that goes on without fading (a wheel that keeps turning) counts again.
    if (wheel.sizes.length < 14) return false;
    const lately = mean(wheel.sizes.slice(-4));
    return lately >= 12 && lately >= mean(wheel.sizes.slice(0, 4)) * 0.9;
  }

  function onWheel(dx: number, dy: number, event: WheelEvent): boolean {
    if (event.ctrlKey) return true;
    const now = performance.now();
    const pos = y();
    const top = pageTop();
    const live = pushed(dy, now);

    if (!move && pos > top + NEAR) {
      // Reading the page. Scrolling up ends at its top: the film is one more push away.
      if (dy < 0 && lenis.targetScroll + dy < top) {
        if (event.cancelable) event.preventDefault();
        lenis.scrollTo(top, { programmatic: false, lerp: lenis.options.lerp });
        heldUntil = now + HOLD_MS;
        return false;
      }
      return true;
    }
    // At the top of the page, going down: the page scrolls.
    if (!move && dy > 0 && pos >= top - NEAR) return true;

    if (event.cancelable) event.preventDefault();
    if (dy === 0 || Math.abs(dx) > Math.abs(dy)) return false;
    const dir = dy > 0 ? 1 : -1;
    if (move) {
      if (live && dir !== move.dir) go(dir);
    } else if (now < heldUntil) {
      if (live) wheel.waiting = true;
    } else if (live || wheel.waiting) {
      wheel.waiting = false;
      go(dir);
    }
    return false;
  }

  // ---------------------------------------------------------------- touch

  /**
   * One finger on the screen. `film`: the swipe moves the film. `page`: the browser scrolls.
   * `open`: at the first or the last stop, where one direction belongs to the browser.
   */
  let touch: { x: number; y: number; mode: 'film' | 'page' | 'open'; native: 1 | -1; used: boolean; inPage: boolean } | null = null;
  let idle = 0;
  /** When the last swipe that began in the page ended. Its momentum may still be scrolling the page. */
  let swipedAt = -Infinity;

  function onTouch(event: TouchEvent): boolean {
    if (event.type === 'touchstart') {
      if (event.touches.length !== 1 || zoomed()) {
        touch = null;
        return true;
      }
      const pos = y();
      const top = pageTop();
      const finger = event.touches[0];
      let mode: 'film' | 'page' | 'open' = 'film';
      let native: 1 | -1 = 1;
      if (!move) {
        if (pos > top + NEAR) mode = 'page';
        else if (pos >= top - NEAR) mode = 'open';
        else if (pos <= NEAR) [mode, native] = ['open', -1];
      }
      touch = { x: finger.clientX, y: finger.clientY, mode, native, used: false, inPage: !move && pos >= top - NEAR };
      return true;
    }

    if (event.type === 'touchmove') {
      if (!touch || event.touches.length !== 1) {
        // A second finger: this is a pinch, the browser's business.
        touch = null;
        return true;
      }
      const finger = event.touches[0];
      const dx = touch.x - finger.clientX;
      const dy = touch.y - finger.clientY;
      if (touch.mode === 'open') {
        if (Math.hypot(dx, dy) < 3) return true;
        const dir = dy > 0 ? 1 : -1;
        touch.mode = dir === touch.native || Math.abs(dx) > Math.abs(dy) ? 'page' : 'film';
      }
      if (touch.mode === 'page') return true;
      if (event.cancelable) event.preventDefault();
      if (!touch.used && Math.abs(dy) >= SWIPE_PX && Math.abs(dy) > Math.abs(dx)) {
        const dir = dy > 0 ? 1 : -1;
        if (move ? dir !== move.dir : performance.now() >= heldUntil) touch.used = go(dir);
      }
      return false;
    }

    // touchend
    const was = touch;
    touch = null;
    if (was?.inPage && was.mode === 'page') swipedAt = performance.now();
    window.clearTimeout(idle);
    idle = window.setTimeout(settle, 140);
    return !was || was.mode === 'page';
  }

  // ---------------------------------------------------------------- keys

  function onKey(event: KeyboardEvent) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || lenis.isStopped || !stops.length) return;
    const el = event.target instanceof Element ? event.target : null;
    if (el?.closest('input, textarea, select, [contenteditable]')) return;
    const space = event.key === ' ';
    if (space && el?.closest('a, button, summary, [role="button"]')) return;
    const pos = y();
    const top = pageTop();
    const inFilm = move !== null || pos < top - NEAR;

    if (event.key === 'Home' || (event.key === 'End' && inFilm)) {
      event.preventDefault();
      lenis.scrollTo(event.key === 'Home' ? 0 : lenis.limit, { immediate: true, force: true });
      sync();
      return;
    }
    let dir: 1 | -1 | 0 = 0;
    if (event.key === 'ArrowDown' || event.key === 'PageDown' || (space && !event.shiftKey)) dir = 1;
    if (event.key === 'ArrowUp' || event.key === 'PageUp' || (space && event.shiftKey)) dir = -1;
    if (!dir) return;
    if (inFilm || (dir < 0 && pos <= top + NEAR)) {
      event.preventDefault();
      if (move ? dir !== move.dir : performance.now() >= heldUntil) go(dir);
      return;
    }
    // Reading the page. A key that would scroll past its top ends there: the film is one more press away.
    if (dir < 0 && pos - (event.key === 'ArrowUp' ? 60 : window.innerHeight) < top) {
      event.preventDefault();
      lenis.scrollTo(top, { programmatic: false, lerp: lenis.options.lerp });
      heldUntil = performance.now() + HOLD_MS;
    }
  }

  // ---------------------------------------------------------------- the rest

  function sync() {
    ticket++;
    move = null;
    stops = film.stops();
    if (!stops.length) return;
    const pos = y();
    if (pos >= pageTop() - NEAR) return rest(last(), 'from');
    let inside = zoneAt(pos);
    let edge: 'from' | 'to' = 'from';
    if (inside < 0) {
      const next = stops.findIndex((s) => s.from > pos);
      const forward = stops[next].from - pos <= pos - stops[next - 1].to;
      inside = forward ? next : next - 1;
      edge = forward ? 'from' : 'to';
      lenis.scrollTo(stops[inside][edge], { immediate: true, force: true });
      film.flush();
    }
    rest(inside, edge);
  }

  // The stops move when the window changes: stay on the stop the page was on, or was going to.
  ScrollTrigger.addEventListener('refresh', () => {
    const target = move ? { name: stops[move.index]?.name ?? '', edge: move.edge } : resting;
    stops = film.stops();
    if (!stops.length || lenis.isStopped) return;
    if (!target || target.name === 'page') {
      if (!move) sync();
      return;
    }
    const index = Math.max(
      stops.findIndex((s) => s.name === target.name),
      stops.findIndex((s) => s.name === target.name.replace(/-\d+$/, '')),
    );
    if (index < 0) return sync();
    ticket++;
    lenis.scrollTo(stops[index][target.edge], { immediate: true, force: true });
    film.flush();
    rest(index, target.edge);
  });

  window.addEventListener('keydown', onKey);
  window.addEventListener('touchcancel', () => {
    touch = null;
  });
  window.addEventListener(
    'scroll',
    () => {
      window.clearTimeout(idle);
      if (move) return;
      // The momentum of a swipe in the page has carried it past the top of the page: it ends there,
      // the film is one more swipe away. (Setting the scroll position is what stops the momentum.)
      if (!touch && performance.now() - swipedAt < 4000 && stops.length && y() < pageTop() - NEAR) return settle();
      idle = window.setTimeout(settle, 140);
    },
    { passive: true },
  );

  sync();

  return {
    gesture({ deltaX, deltaY, event }) {
      if (lenis.isStopped || !stops.length) return true;
      if (event.type === 'wheel') return onWheel(deltaX, deltaY, event as WheelEvent);
      if (event.type.startsWith('touch')) return onTouch(event as TouchEvent);
      return true;
    },
    sync,
    step: go,
    watch(fn) {
      listener = fn;
      tell();
    },
  };
}
