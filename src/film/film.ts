/**
 * The scroll-driven film.
 *
 * One canvas shows the frame that belongs to the current scroll position.
 * A single GSAP timeline, scrubbed by ScrollTrigger, moves the playhead and
 * animates the HTML text of every scene, so picture and text can never drift
 * apart and both run backwards when the visitor scrolls up.
 *
 * The film ends on the laptop screen. The page itself is shown on it (a copy of
 * its top, fitted to the screen), the move into the screen brings that copy to
 * full size, and there the stage gives way to the real page underneath.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { FADE, maskFor, measure, type Layout } from './layout';
import { buildPlan, shotAt, VH_PER_SECOND, type Plan } from './plan';
import { FrameStore } from './store';
import { mix, parseHex, toCss, type Manifest, type RGB, type SetName } from './types';

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

export interface Film {
  /**
   * Starts loading. At the top of the page the promise resolves when the first
   * scene is decoded, which is when scrolling may unlock. Anywhere else (reload
   * in the middle of the page) it resolves at once and loads around the playhead.
   */
  begin(atTop: boolean): Promise<void>;
  /** Share of the first scene that has loaded, 0 to 1. */
  onProgress: ((share: number) => void) | null;
  /** The places where the film may come to rest, in page order. The last one is the top of the page after the film. */
  stops(): Stop[];
  /** Brings picture and text to the current scroll position at once, without the usual smoothing. */
  flush(): void;
  /** Seconds of footage between two scroll positions. */
  seconds(from: number, to: number): number;
}

/**
 * A place where the film may rest, as scroll positions in pixels.
 * The picture is the same anywhere between `from` and `to`.
 */
export interface Stop {
  name: string;
  from: number;
  to: number;
}

/** A rest in storyboard time. A text that travels through its space (tall screens) splits it into several stops. */
interface Rest {
  name: string;
  from: number;
  to: number;
  flow?: HTMLElement;
  travel?: [number, number];
}

/** Share of the screen's own light that stays on the page shown on it, until the move into it is under way. */
const SCREEN_LIGHT = 0.1;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => v * v * (3 - 2 * v);
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function startFilm(): Promise<Film | null> {
  const filmEl = document.querySelector<HTMLElement>('#film');
  const stage = document.querySelector<HTMLElement>('[data-stage]');
  const frameEl = document.querySelector<HTMLElement>('[data-frame]');
  const canvas = document.querySelector<HTMLCanvasElement>('[data-canvas]');
  // The canvas keeps its alpha: the laptop screen is cut out of the picture, see render().
  const ctx = canvas?.getContext('2d');
  const pageEl = document.querySelector<HTMLElement>('main > .page');
  if (!filmEl || !stage || !frameEl || !canvas || !ctx) return null;
  const navEl = stage.querySelector<HTMLElement>('[data-film-nav]');

  let manifest: Manifest;
  try {
    const res = await fetch(new URL('./film/manifest.json', document.baseURI), { cache: 'no-cache' });
    if (!res.ok) return null;
    manifest = await res.json();
  } catch {
    return null;
  }
  if (!manifest.scenes?.length) return null;

  const base = new URL('./film/', document.baseURI).href;
  const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const paper = parseHex(getComputedStyle(document.documentElement).getPropertyValue('--color-paper').trim() || '#e7e8ec');

  // Measures the tallest possible viewport (browser bars hidden) for the final zoom.
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100lvh;visibility:hidden;pointer-events:none';
  document.body.append(probe);

  const scene = (name: string) => stage.querySelector<HTMLElement>(`[data-scene="${name}"]`)!;
  const all = (root: HTMLElement, selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));
  const setOf = (layout: Layout): SetName => (layout.mode === 'wide' ? 'desktop' : 'mobile');

  let layout = measure(stage, manifest.desktop, probe);
  layout = measure(stage, manifest[setOf(layout)], probe);
  let store = new FrameStore(manifest, setOf(layout), base);
  let plan: Plan = buildPlan(manifest, layout.mode);
  let timeline: gsap.core.Timeline | null = null;

  const head = { t: 0 };
  const zoom = { p: 0 };
  const glide = { p: 0 };
  let lastKey = '';
  let lastBg = '';
  let currentShot = '';
  let queued = false;
  let done = false;

  // ---------------------------------------------------------------- the page on the laptop screen

  /**
   * A copy of the top of the page, shown on the laptop screen. It lies under the film
   * frame: the screen is cut out of the picture, so bezel, notch and corners stay real.
   * The copy is for the eyes only. The page itself follows the film and is what is read.
   */
  const screenEl = document.createElement('div');
  let mirror: HTMLElement | null = null;
  const matte = new Image();
  let matteFor = '';
  let screenShown = false;

  function buildMirror() {
    if (!pageEl || !manifest.screen) return;
    screenEl.className = 'film__screen';
    screenEl.setAttribute('aria-hidden', 'true');
    screenEl.inert = true;
    mirror = pageEl.cloneNode(true) as HTMLElement;
    mirror.className = 'page film__mirror';
    mirror.removeAttribute('id');
    for (const el of all(mirror, '[id], [aria-labelledby], [data-reveal], a, img')) {
      el.removeAttribute('id');
      el.removeAttribute('aria-labelledby');
      el.removeAttribute('data-reveal');
      if (el.tagName === 'A') el.tabIndex = -1;
      // Pictures further down the page are never part of the copy.
      if (el.tagName === 'IMG') el.remove();
    }
    screenEl.append(mirror);
    stage!.insertBefore(screenEl, frameEl);
    matte.decoding = 'async';
    matte.addEventListener('load', requestRender);
  }

  /** Loads the outline of the screen for the frame set in use. */
  function loadMatte() {
    const file = manifest.screen?.[store.set].matte;
    const src = file ? `${base}${file}?v=${manifest.version}` : '';
    if (src === matteFor) return;
    matteFor = src;
    if (src) matte.src = src;
    else matte.removeAttribute('src');
  }
  const matteReady = () => matteFor !== '' && matte.complete && matte.naturalWidth > 0;

  /** How much of the page shows on the laptop screen at storyboard time t, 0 to 1. */
  function screenAt(t: number, pic: Picture, shot: { id: string; to: string | null }): number {
    const info = manifest.screen;
    if (!mirror || !info?.[store.set].quad || !matteReady() || t <= plan.screenOn[0]) return 0;
    // Only on the picture the screen was measured on: the last frames of the last clip, or the still in its place.
    const measured = pic.frame ? info.source === shot.id : info.source === shot.to && pic.blend >= 1;
    if (!measured) return 0;
    const on = smooth(clamp01((t - plan.screenOn[0]) / (plan.screenOn[1] - plan.screenOn[0])));
    const into = clamp01((t - plan.zoom[0]) / ((plan.zoom[1] - plan.zoom[0]) * 0.35));
    return on * (1 - SCREEN_LIGHT * (1 - into));
  }

  /** The corners of the laptop screen on the stage, for a frame moved by (tx, ty) and scaled. */
  function screenCorners(tx: number, ty: number, scale: number): [number, number][] | null {
    const q = manifest.screen?.[store.set].quad;
    if (!q || q.length !== 8) return null;
    const L = layout;
    return [0, 2, 4, 6].map((i) => [L.fx + tx + scale * q[i] * L.fw, L.fy + ty + scale * q[i + 1] * L.fh]);
  }

  /** The frame's own move for a zoom of p: where it is shifted to and how much it is scaled. */
  function frameMove(p: number, glideY: number): { tx: number; ty: number; scale: number } {
    const L = layout;
    const r = manifest.screen?.[store.set];
    if (!r || p <= 0) return { tx: 0, ty: glideY, scale: 1 };
    // Stay clear of the faded edges, they are not solid white.
    const x0 = Math.max(r.x0, L.fade.left ? FADE : 0);
    const x1 = Math.min(r.x1, 1 - (L.fade.right ? FADE : 0));
    const y0 = Math.max(r.y0, L.fade.top ? FADE : 0);
    const y1 = Math.min(r.y1, 1 - (L.fade.bottom ? FADE : 0));
    const u = ((x0 + x1) / 2) * L.fw;
    const v = ((y0 + y1) / 2) * L.fh;
    const full = Math.max(L.vw / ((x1 - x0) * L.fw), L.cover / ((y1 - y0) * L.fh)) * 1.04;
    const scale = Math.exp(Math.log(full) * p);
    // The centre of the screen travels to the centre of the viewport while it grows.
    const cx = L.fx + u + (L.vw / 2 - (L.fx + u)) * p;
    const cy = L.fy + glideY + v + (L.cover / 2 - (L.fy + glideY + v)) * p;
    return { tx: cx - L.fx - scale * u, ty: cy - L.fy - scale * v, scale };
  }

  /**
   * Fits the copy of the page to the laptop screen.
   * At rest it fills the screen exactly, in the screen's perspective. During the move into
   * the screen it grows to full size and straightens, and ends as the page itself: at the
   * top left of the viewport, unscaled. Its top follows the top of the screen as long as
   * that is in view, its width never exceeds the viewport.
   */
  function placeScreen(glideY: number) {
    if (!mirror) return;
    const L = layout;
    const p = clamp01(zoom.p);
    const now = frameMove(p, glideY);
    const Q = screenCorners(now.tx, now.ty, now.scale);
    const Q0 = screenCorners(0, glideY, 1);
    if (!Q || !Q0) return;

    // What is under the cut-out: the shape of the screen and a hair more, so that nothing
    // of the copy shows through the soft edges of the frame next to it.
    const cx = (Q[0][0] + Q[1][0] + Q[2][0] + Q[3][0]) / 4;
    const cy = (Q[0][1] + Q[1][1] + Q[2][1] + Q[3][1]) / 4;
    const shape = Q.map(([x, y]) => {
      const far = Math.hypot(x - cx, y - cy) || 1;
      return [x + ((x - cx) / far) * 1.2, y + ((y - cy) / far) * 1.2];
    });
    const covers = shape[0][0] <= 0 && shape[0][1] <= 0 && shape[1][0] >= L.vw && shape[1][1] <= 0 && shape[2][0] >= L.vw && shape[2][1] >= L.cover && shape[3][0] <= 0 && shape[3][1] >= L.cover;
    screenEl.style.clipPath = p >= 1 || covers ? 'none' : `polygon(${shape.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(', ')})`;

    if (p >= 1) {
      mirror.style.transform = pageShift ? `translate3d(0, ${pageShift}px, 0)` : 'none';
      return;
    }
    const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    // At rest: an upright box of the screen's size, hung from the middle of its top edge.
    const w0 = (dist(Q0[0], Q0[1]) + dist(Q0[3], Q0[2])) / 2;
    const h0 = (dist(Q0[0], Q0[3]) + dist(Q0[1], Q0[2])) / 2;
    const top0 = mid(Q0[0], Q0[1]);
    const m0 = w0 / L.vw;
    const box0: [number, number][] = [[top0[0] - w0 / 2, top0[1]], [top0[0] + w0 / 2, top0[1]], [top0[0] + w0 / 2, top0[1] + h0], [top0[0] - w0 / 2, top0[1] + h0]];
    // Now: scale m, hung from the top of the screen while that is in view, then from the top of the viewport.
    const m = Math.exp(Math.log(m0) * (1 - p));
    const top = mid(Q[0], Q[1]);
    const end = frameMove(1, glideY);
    const topEnd = mid(...(screenCorners(end.tx, end.ty, end.scale)!.slice(0, 2) as [[number, number], [number, number]]));
    const ax = top[0] + (L.vw / 2 - topEnd[0]) * p;
    const soft = 14;
    const ay = top[1] > soft * 20 ? top[1] : soft * Math.log1p(Math.exp(top[1] / soft));
    // The part of the page that fits the screen at rest: full width, the screen's proportions.
    const sw = L.vw;
    const sh = (L.vw * h0) / w0;
    const straight = 1 - smooth(p);
    const D = box0.map((c, i) => {
      const x = ax + (i === 0 || i === 3 ? -1 : 1) * ((m * sw) / 2);
      const y = ay + (i < 2 ? 0 : m * sh);
      // The screen's perspective: how far each corner is from the upright box. It fades as the page straightens.
      return [x + (Q0[i][0] - c[0]) * (m / m0) * straight, y + (Q0[i][1] - c[1]) * (m / m0) * straight + pageShift * p];
    });
    mirror.style.transform = matrixFor(sw, sh, D);
    mirror.style.height = `${Math.ceil(L.cover / m0) + 80}px`;
  }

  /** The CSS matrix that maps the box (0,0)-(w,h) onto four corners (top left, top right, bottom right, bottom left). */
  function matrixFor(w: number, h: number, c: number[][]): string {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = c;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1 || 1;
    const g = (sx * dy2 - dx2 * sy) / den;
    const k = (dx1 * sy - sx * dy1) / den;
    const a = (x1 - x0 + g * x1) / w, b = (x3 - x0 + k * x3) / h;
    const d = (y1 - y0 + g * y1) / w, e = (y3 - y0 + k * y3) / h;
    const n = (v: number) => Number(v.toFixed(9));
    return `matrix3d(${n(a)}, ${n(d)}, 0, ${n(g / w)}, ${n(b)}, ${n(e)}, 0, ${n(k / h)}, 0, 0, 1, 0, ${n(x0)}, ${n(y0)}, 0, 1)`;
  }

  /** The film has reached its end: the stage steps aside and the page underneath is what is seen. */
  function setDone(now: boolean) {
    if (now === done) return;
    done = now;
    document.documentElement.classList.toggle('film-done', now);
  }

  /** What is on the first screen of the page is on the laptop as well, so it must not fade in again afterwards. */
  function revealPageTop() {
    if (!pageEl) return;
    const top = pageEl.getBoundingClientRect().top;
    for (const el of all(pageEl, '[data-reveal]:not(.is-in)')) {
      if (el.getBoundingClientRect().top - top < layout.cover) el.classList.add('is-in');
    }
  }


  // ---------------------------------------------------------------- colours

  const bgTables = new Map<string, RGB[]>();
  const bgOf = (id: string, index: number): RGB => {
    const key = `${store.set}:${id}`;
    let table = bgTables.get(key);
    if (!table) {
      const info = manifest.scenes.find((s) => s.id === id)!;
      table = info[store.set].bg.map(parseHex);
      bgTables.set(key, table);
    }
    return table[Math.min(index, table.length - 1)];
  };
  const stillBg = (name: string | null): RGB | null => {
    const entry = name ? manifest.stills[name] : null;
    return entry ? parseHex(entry[store.set].bg) : null;
  };

  // ---------------------------------------------------------------- layout

  /** Sub-pixel rest between the real top of the page and the scroll position the film ends on. */
  let pageShift = 0;

  /** The length of the film in scroll, set so that it ends on a whole pixel: the page then starts exactly at the top of the viewport. */
  function setLength() {
    const unit = probe.getBoundingClientRect().height / 100 || 1;
    filmEl!.style.setProperty('--film-len', (Math.round(plan.end * unit) / unit).toFixed(6));
  }

  function applyLayout() {
    const first = measure(stage!, manifest.desktop, probe);
    layout = measure(stage!, manifest[setOf(first)], probe);
    setLength();
    const s = stage!.style;
    s.setProperty('--fx', `${layout.fx}px`);
    s.setProperty('--fy', `${layout.fy}px`);
    s.setProperty('--fw', `${layout.fw}px`);
    s.setProperty('--fh', `${layout.fh}px`);
    s.setProperty('--cut', `${layout.cut}px`);
    if (canvas!.width !== layout.pw || canvas!.height !== layout.ph) {
      canvas!.width = layout.pw;
      canvas!.height = layout.ph;
    }
    const mask = maskFor(layout);
    const f = frameEl!.style;
    f.setProperty('-webkit-mask-image', mask);
    f.setProperty('mask-image', mask);
    f.setProperty('-webkit-mask-composite', 'source-in');
    f.setProperty('mask-composite', 'intersect');
    lastKey = '';
  }

  /** Position and scale of the frame: the glide on tall screens and the final zoom. */
  function applyTransform() {
    const L = layout;
    // On tall screens the frame moves from the top to the middle when there is no text left.
    // Its top edge then leaves the top of the screen, so it gets a fade like the bottom edge.
    const glideY = L.mode === 'tall' ? glide.p * Math.max(0, (L.vh - L.fh) / 2) : 0;
    if (L.mode === 'tall') frameEl!.style.setProperty('--fade-top', `${(Math.min(1, glide.p * 3) * FADE * 100).toFixed(2)}%`);
    const move = frameMove(zoom.p, glideY);
    frameEl!.style.transform = move.scale === 1 && !move.tx && !move.ty ? 'none' : move.scale === 1 ? `translate3d(${move.tx}px, ${move.ty}px, 0)` : `translate3d(${move.tx}px, ${move.ty}px, 0) scale(${move.scale})`;
    placeScreen(glideY);
  }

  // ---------------------------------------------------------------- picture

  interface Picture {
    key: string;
    a: HTMLImageElement | null;
    b: HTMLImageElement | null;
    blend: number;
    bg: RGB;
    /** A frame of the clip itself, not the stills that stand in for it. */
    frame: boolean;
  }

  function pictureAt(t: number): Picture {
    const shot = shotAt(plan, t);
    const p = clamp01((t - shot.start) / (shot.end - shot.start));

    if (shot.scene && store.isUsable(shot.id)) {
      const count = shot.scene[store.set].frames;
      const index = Math.round(p * (count - 1));
      const img = store.frame(shot.id, index);
      if (img) return { key: `${shot.id}:${index}`, a: img, b: null, blend: 0, bg: bgOf(shot.id, index), frame: true };
    }

    // Clip missing, failed, or not loaded yet: dissolve between its two stills.
    const a = store.still(shot.from);
    const b = store.still(shot.to);
    // The dissolve happens in the middle of the stretch, so the double image is brief.
    const blend = shot.to ? smooth(clamp01((p - 0.3) / 0.4)) : 0;
    const bgA = stillBg(shot.from) ?? paper;
    const bgB = stillBg(shot.to) ?? bgA;
    return {
      key: `${shot.id}:still:${Math.round(blend * 240)}:${a ? 1 : 0}${b ? 1 : 0}`,
      a,
      b,
      blend,
      bg: mix(bgA, bgB, blend),
      frame: false,
    };
  }

  function render() {
    const t = head.t;
    const shot = shotAt(plan, t);
    if (shot.id !== currentShot) {
      currentShot = shot.id;
      manageMemory();
    }

    const pic = pictureAt(t);
    const fade = clamp01((t - plan.fade[0]) / (plan.fade[1] - plan.fade[0]));
    const css = toCss(fade > 0 ? mix(pic.bg, paper, fade) : pic.bg);
    if (css !== lastBg) {
      lastBg = css;
      // The stage is opaque: the page lies under it during the last stretch of the film.
      document.body.style.backgroundColor = css;
      stage!.style.backgroundColor = css;
      if (themeMeta) themeMeta.content = css;
      // Dark studio or lights on: the buttons in the film take their colours from this.
      const shade = fade > 0 ? mix(pic.bg, paper, fade) : pic.bg;
      stage!.dataset.tone = 0.2126 * shade[0] + 0.7152 * shade[1] + 0.0722 * shade[2] > 110 ? 'light' : 'dark';
    }

    // The page on the laptop screen. Without its outline, the copy only shows as the picture fades at the very end.
    const open = screenAt(t, pic, shot);
    const shown = open > 0 || (mirror !== null && t >= plan.fade[0]);
    if (shown !== screenShown) {
      screenShown = shown;
      // An attribute, not an inline style: the copy must go with the stage when that steps aside.
      screenEl.toggleAttribute('data-on', shown);
      if (shown) revealPageTop();
    }
    setDone(t >= plan.end - 0.001);

    const key = `${pic.key}:${Math.round(open * 200)}`;
    if (key === lastKey || (!pic.a && !pic.b)) return;
    const { pw, ph } = layout;
    ctx!.globalCompositeOperation = 'source-over';
    ctx!.globalAlpha = 1;
    if (pic.a) ctx!.drawImage(pic.a, 0, 0, pw, ph);
    if (pic.b && (pic.blend > 0 || !pic.a)) {
      ctx!.globalAlpha = pic.a ? pic.blend : 1;
      ctx!.drawImage(pic.b, 0, 0, pw, ph);
    }
    if (open > 0) {
      // Cut the screen out of the picture: what lies under the canvas shows there.
      ctx!.globalCompositeOperation = 'destination-out';
      ctx!.globalAlpha = open;
      ctx!.drawImage(matte, 0, 0, pw, ph);
      ctx!.globalCompositeOperation = 'source-over';
    }
    ctx!.globalAlpha = 1;
    lastKey = key;
  }

  /** Redraw on the next animation frame, at most once. Used when frames arrive. */
  function requestRender() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      lastKey = '';
      render();
    });
  }

  /** Loads what is near the playhead. Phones also drop the scenes that are far away. */
  function manageMemory() {
    const ids = manifest.scenes.map((s) => s.id);
    const at = ids.indexOf(currentShot);
    if (at < 0) return;
    store.focus(currentShot);
    if (layout.mode === 'tall') {
      ids.forEach((id, i) => {
        if (Math.abs(i - at) > 1) store.release(id);
      });
      store.want(ids.filter((_, i) => Math.abs(i - at) <= 1));
    }
  }

  // ---------------------------------------------------------------- timeline

  /** How far each flowing text has to travel: its height minus the room it has (tall screens only). */
  const flowRoom = new Map<HTMLElement, number>();
  /** In how many steps a travelling text is read: one step moves it by less than the space it has. */
  const flowSteps = new Map<HTMLElement, number>();
  let flowUpdates: (() => void)[] = [];
  let rests: Rest[] = [];
  function measureFlows() {
    for (const flow of all(stage!, '[data-flow]')) {
      const zone = flow.parentElement!;
      const cs = getComputedStyle(zone);
      const room = zone.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const over = layout.mode === 'tall' ? Math.max(0, flow.offsetHeight - room) : 0;
      // A few pixels too many disappear in the soft lower edge of the text space: no travel for that.
      const distance = over < 8 ? 0 : over;
      flowRoom.set(flow, distance);
      flowSteps.set(flow, distance ? Math.max(1, Math.ceil(distance / Math.max(40, room * 0.8))) : 0);
    }
    for (const update of flowUpdates) update();
  }

  function build() {
    const P = plan;
    const tall = layout.mode === 'tall';
    setLength();

    const intro = scene('intro');
    const name = scene('name');
    const about = scene('about');
    const desk = scene('desk');
    const stack = scene('stack');

    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: {
        trigger: filmEl,
        start: 'top top',
        // The film ends where the page begins. The page lies under the stage for the last screen of it.
        ...(pageEl ? { endTrigger: pageEl, end: 'top top' } : { end: 'bottom bottom' }),
        scrub: tall ? 0.35 : 0.5,
        // Past the end the page is being read: no smoothing there, the stage steps aside at once.
        onLeave: (self) => self.getTween()?.progress(1),
      },
    });
    timeline = tl;

    // One tween per element instead of GSAP's stagger: each one then holds its own
    // start state, also for elements whose turn has not come yet.
    // Returns the time at which the last of them has arrived.
    const each = (els: HTMLElement[], from: gsap.TweenVars, to: gsap.TweenVars, at: number, gap: number, order: 'start' | 'end' = 'start') => {
      els.forEach((el, i) => tl.fromTo(el, { ...from }, { ...to }, at + (order === 'end' ? els.length - 1 - i : i) * gap));
      return els.length ? at + (els.length - 1) * gap + Number(to.duration ?? 0) : at;
    };
    // The film may rest where a clip has ended and its text is complete, until that text starts to leave.
    rests = [{ name: 'intro', from: 0, to: 0 }];
    const rest = (name: string, ready: number, leaves: number, more: Partial<Rest> = {}) => {
      rests.push({ name, from: Math.min(ready, leaves), to: leaves, ...more });
    };
    // A text that is taller than its space travels through it. The distance is measured, see measureFlows().
    const travel = (flow: HTMLElement, at: number, duration: number) => {
      const state = { p: 0 };
      const apply = () => {
        const y = -(flowRoom.get(flow) ?? 0) * state.p;
        flow.style.transform = y ? `translate3d(0, ${y}px, 0)` : '';
      };
      flowUpdates.push(apply);
      tl.fromTo(state, { p: 0 }, { p: 1, duration: Math.max(1, duration), onUpdate: apply, immediateRender: false }, at);
    };

    const show = (el: HTMLElement, at: number) => tl.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01, immediateRender: true }, at);
    const hide = (el: HTMLElement, at: number) => tl.fromTo(el, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.01, immediateRender: false }, at);

    // Playhead. Everything the canvas shows follows from head.t.
    tl.fromTo(head, { t: 0 }, { t: P.end, duration: P.end, onUpdate: render }, 0);

    // Scene 0: the typed line leaves, the dark studio fades in.
    // One after the other, so the line of code is gone before she can be seen behind it.
    tl.fromTo(intro, { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -24, duration: 13, ease: 'power1.in', immediateRender: false }, 2);
    tl.fromTo(frameEl, { opacity: 0 }, { opacity: 1, duration: 18, ease: 'power1.inOut' }, 10);

    // Scene 1: the name arrives when she stops and crosses her arms.
    {
      const walkLen = P.walk.end - P.walk.start;
      const at = P.walk.start + walkLen * 0.73;
      const out = P.aside.start - 8;
      const first = all(name, '.name__word--first .ch');
      const last = all(name, '.name__word--last .ch');
      // The dot between the roles is only shown on tall screens, where they share a line.
      const roles = all(name, tall ? '.name__role, .name__dot' : '.name__role');
      show(name, at - 0.5);
      // Letters rise from behind a mask, starting next to her and moving outward.
      const ready = Math.max(
        each(first, { yPercent: 115 }, { yPercent: 0, duration: 20, ease: 'power3.out' }, at, 3.2, tall ? 'start' : 'end'),
        each(last, { yPercent: 115 }, { yPercent: 0, duration: 20, ease: 'power3.out' }, at + (tall ? 8 : 0), 3.2),
        each(roles, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 14, ease: 'power2.out' }, at + 24, 2),
      );
      rest('name', Math.max(P.walk.end, ready), out);
      each([...first, ...last], { yPercent: 0 }, { yPercent: -115, duration: 14, ease: 'power2.in', immediateRender: false }, out, 1);
      each(roles, { autoAlpha: 1 }, { autoAlpha: 0, duration: 9, immediateRender: false }, out, 0);
      hide(name, out + 14 + (first.length + last.length) + 0.5);
    }

    // Scene 2: the About text, in the space her open palm points to.
    {
      const len = P.aside.end - P.aside.start;
      const at = P.aside.start + len * 0.6;
      const out = P.desk.start - 20;
      const text = about.querySelector<HTMLElement>('.scene__text')!;
      const flow = about.querySelector<HTMLElement>('[data-flow]')!;
      const parts = all(about, '.about__lead, .about__body');
      show(about, at - 0.5);
      const ready = each(parts, { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: 22, ease: 'power2.out' }, at, 7);
      // On tall screens a long text travels through the space below the film.
      const moves: [number, number] = [P.holdAbout[0] + 6, Math.max(P.holdAbout[0] + 7, out - 8)];
      travel(flow, moves[0], moves[1] - moves[0]);
      rest('about', Math.max(P.aside.end, ready), out, { flow, travel: moves });
      tl.fromTo(text, { autoAlpha: 1 }, { autoAlpha: 0, duration: 16, ease: 'power1.in', immediateRender: false }, out);
      hide(about, out + 16.5);
    }

    // Scene 3: one line, once she is seated. Before that she crosses the whole frame.
    const deskLine = desk.querySelector<HTMLElement>('.desk__line');
    if (deskLine) {
      const len = P.desk.end - P.desk.start;
      const at = P.desk.start + len * 0.66;
      const out = P.laptop.start + (P.laptop.end - P.laptop.start) * 0.1;
      show(desk, at - 0.5);
      tl.fromTo(deskLine, { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 18, ease: 'power2.out' }, at);
      tl.fromTo(deskLine, { autoAlpha: 1 }, { autoAlpha: 0, duration: 14, ease: 'power1.in', immediateRender: false }, out);
      hide(desk, out + 14.5);
      const seated = Math.min(Math.max(P.desk.end, at + 18), out);
      rest('desk', seated, seated);
    } else {
      rest('desk', P.desk.end, P.desk.end);
    }

    // Scene 4: what she works with, left and right of her.
    {
      const len = P.laptop.end - P.laptop.start;
      const at = P.laptop.start + len * 0.6;
      const out = P.shoulder.start - 20;
      const text = stack.querySelector<HTMLElement>('.scene__text')!;
      const flow = stack.querySelector<HTMLElement>('[data-flow]')!;
      const parts = all(stack, '.stack__title, .stack__group');
      show(stack, at - 0.5);
      const ready = each(parts, { autoAlpha: 0, y: 22 }, { autoAlpha: 1, y: 0, duration: 20, ease: 'power2.out' }, at, 6);
      const moves: [number, number] = [P.holdStack[0] + 6, Math.max(P.holdStack[0] + 7, out - 8)];
      travel(flow, moves[0], moves[1] - moves[0]);
      rest('stack', Math.max(P.laptop.end, ready), out, { flow, travel: moves });
      tl.fromTo(text, { autoAlpha: 1 }, { autoAlpha: 0, duration: 16, ease: 'power1.in', immediateRender: false }, out);
      hide(stack, out + 16.5);
    }

    // Scene 5: the page appears on the laptop screen, and the move into the screen makes it the page.
    {
      const len = P.shoulder.end - P.shoulder.start;
      tl.fromTo(glide, { p: 0 }, { p: 1, duration: len * 0.3, ease: 'power2.inOut', onUpdate: applyTransform, immediateRender: false }, P.shoulder.start + len * 0.04);
      tl.fromTo(zoom, { p: 0 }, { p: 1, duration: P.zoom[1] - P.zoom[0], ease: 'power2.inOut', onUpdate: applyTransform, immediateRender: false }, P.zoom[0]);
      tl.fromTo(frameEl, { opacity: 1 }, { opacity: 0, duration: P.fade[1] - P.fade[0], immediateRender: false }, P.fade[0]);
      // The buttons belong to the film: they are gone before the screen has become the page.
      const zoomLen = P.zoom[1] - P.zoom[0];
      if (navEl) tl.fromTo(navEl, { autoAlpha: 1 }, { autoAlpha: 0, duration: zoomLen * 0.2, immediateRender: false }, P.zoom[0] + zoomLen * 0.1);
      // The laptop screen, just before the move into it. With push-in footage: where the clip before it ends.
      const screen = P.shots.length > 5 ? P.shoulder.end : P.zoom[0];
      rest('screen', screen, screen);
    }

    // Keep the timeline exactly as long as the plan, so scroll maps 1:1 onto it.
    tl.set({}, {}, P.end);
  }

  function teardown() {
    timeline?.scrollTrigger?.kill();
    timeline?.kill();
    timeline = null;
    flowUpdates = [];
    rests = [];
    gsap.set(all(stage!, '.scene, .scene__text, [data-flow], .ch, .name__role, .name__dot, .about__lead, .about__body, .desk__line, .stack__title, .stack__group'), { clearProps: 'all' });
    gsap.set(frameEl, { clearProps: 'opacity,transform' });
    if (navEl) gsap.set(navEl, { clearProps: 'opacity,visibility' });
    head.t = 0;
    zoom.p = 0;
    glide.p = 0;
  }

  /** The viewport changed between wide and tall: switch the frame set and rebuild. */
  function rebuild() {
    teardown();
    for (const id of store.scenes.keys()) store.release(id);
    store = new FrameStore(manifest, setOf(layout), base);
    store.onChange = onStoreChange;
    plan = buildPlan(manifest, layout.mode);
    currentShot = '';
    loadMatte();
    build();
    ScrollTrigger.refresh();
    loadFrom(shotAt(plan, head.t).id);
  }

  function loadFrom(id: string) {
    const ids = manifest.scenes.map((s) => s.id);
    const at = Math.max(0, ids.indexOf(id));
    store.focus(ids[at]);
    // Phones only hold the scenes around the playhead, see manageMemory().
    store.want(layout.mode === 'tall' ? ids.filter((_, i) => Math.abs(i - at) <= 1) : ids);
  }

  const firstId = plan.shots[0].id;
  let onProgress: ((share: number) => void) | null = null;
  function onStoreChange() {
    requestRender();
    onProgress?.(store.progress(firstId));
  }

  // ---------------------------------------------------------------- start

  buildMirror();
  loadMatte();
  applyLayout();
  store.onChange = onStoreChange;
  build();
  measureFlows();

  let mode = layout.mode;
  ScrollTrigger.addEventListener('refreshInit', () => {
    applyLayout();
    if (layout.mode !== mode) {
      mode = layout.mode;
      setTimeout(rebuild, 0);
    }
  });
  ScrollTrigger.addEventListener('refresh', () => {
    measureFlows();
    const end = timeline?.scrollTrigger?.end ?? 0;
    pageShift = pageEl ? pageEl.getBoundingClientRect().top + window.scrollY - Math.round(end) : 0;
    if (Math.abs(pageShift) > 1) pageShift = 0;
    applyTransform();
    requestRender();
  });

  const film: Film = {
    get onProgress() {
      return onProgress;
    },
    set onProgress(fn) {
      onProgress = fn;
    },
    stops() {
      const st = timeline?.scrollTrigger;
      if (!st) return [];
      const px = (t: number) => st.start + (Math.min(plan.end, Math.max(0, t)) / plan.end) * (st.end - st.start);
      const list: Stop[] = [];
      // Whole pixels, and both ends inside the rest: half a pixel outside it, a travelling text is not quite in place yet.
      const add = (name: string, a: number, b: number) => {
        const from = Math.ceil(px(Math.min(a, b)) - 0.001);
        list.push({ name, from, to: Math.max(from, Math.floor(px(b) + 0.001)) });
      };
      for (const r of rests) {
        const steps = r.flow ? (flowSteps.get(r.flow) ?? 0) : 0;
        if (!r.travel || !steps) {
          add(r.name, r.from, r.to);
          continue;
        }
        // The text is read in steps: its top, the parts in between, its end.
        const [t0, t1] = r.travel;
        add(r.name, r.from, t0);
        for (let k = 1; k < steps; k++) {
          const t = t0 + ((t1 - t0) * k) / steps;
          add(`${r.name}-${k + 1}`, t, t);
        }
        add(`${r.name}-${steps + 1}`, t1, r.to);
      }
      const page = Math.round(st.end);
      list.push({ name: 'page', from: page, to: page });
      return list;
    },
    flush() {
      const st = timeline?.scrollTrigger;
      if (!st) return;
      ScrollTrigger.update();
      st.getTween()?.progress(1);
    },
    seconds(from, to) {
      const st = timeline?.scrollTrigger;
      if (!st || st.end <= st.start) return 0;
      return ((Math.abs(to - from) / (st.end - st.start)) * plan.end) / VH_PER_SECOND;
    },
    async begin(atTop) {
      if (!atTop) {
        // Straight to where the page was left, without playing the film up to there.
        film.flush();
        const progress = timeline?.scrollTrigger?.progress ?? 0;
        loadFrom(shotAt(plan, progress * plan.end).id);
        return;
      }
      // The first scene decides when scrolling unlocks. If it cannot be loaded, its stills stand in.
      store.focus(firstId);
      await Promise.race([store.whenDone(firstId), wait(30000)]);
      if (!store.isUsable(firstId) || store.progress(firstId) < 1) {
        const [from, to] = [plan.shots[0].from, plan.shots[0].to];
        for (let i = 0; i < 50 && !(store.still(from) && store.still(to)); i++) await wait(100);
      }
      requestRender();
      loadFrom(firstId);
    },
  };

  render();
  return film;
}
