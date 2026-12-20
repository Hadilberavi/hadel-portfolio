#!/usr/bin/env node
/**
 * Checks the built site in real browsers.
 *
 *   npm run build && npm run check
 *
 * Serves dist/ from a sub-path, drives it with Playwright at 1440 x 900 and
 * 390 x 844 (plus 393 x 659, the area Safari on an iPhone shows with its bars
 * visible), scrolls the film down and back up, and writes screenshots plus a
 * report to checks/. Exits with code 1 when a check fails.
 *
 * The film is looked at in two ways. As visitors get it: wheel, touch and keys
 * move it from stop to stop (checkStops). And with "?scroll=free", which turns
 * the stops off, so that the moments in between can be held still and compared
 * with the frame files (checkFilm). The two buttons in the film are clicked
 * through in both directions (checkButtons).
 *
 *   npm run check -- --only desktop     run one part: desktop, mobile, cross, buttons, fallbacks, a11y, page, i18n
 *
 * The page exists in English (index.html), Arabic (ar.html, right to left) and Turkish
 * (tr.html). "i18n" runs the film, the buttons and the accessibility checks on the other two.
 */
import { createServer } from 'node:http';
import { mkdir, readFile, rm, writeFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';
import sharp from 'sharp';
import { buildPlan, shotAt } from '../src/film/plan.ts';
import { content } from '../src/content.ts';
import { LANGS, contents } from '../src/languages.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'checks');
/** dist/ is served from here, never from the root, to prove that every path is relative. */
const SUB = '/some/sub-path/hadel/';

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const wants = (part) => !only || only === part;

/**
 * Where Hadel's head is in the pose each text scene holds on, as a share of the
 * 16:9 frame: [x0, y0, x1, y1]. Measured on the stills in source/stills with a
 * 5% grid, with a margin around the hijab. `props` are her open hand and the laptop.
 */
const POSES = {
  name: { still: 'master-arms-crossed', head: [0.455, 0.08, 0.56, 0.34], props: [] },
  about: { still: 'k1-step-aside', head: [0.69, 0.08, 0.8, 0.34], props: [[0.515, 0.33, 0.61, 0.47]] },
  desk: { still: 'k2-desk-closed', head: [0.45, 0.08, 0.59, 0.41], props: [[0.22, 0.8, 0.55, 0.93]] },
  stack: { still: 'k3-desk-open', head: [0.44, 0.08, 0.59, 0.42], props: [[0.19, 0.57, 0.55, 0.93]] },
};

// ------------------------------------------------------------------ report

const results = [];
function record(group, name, ok, detail = '') {
  results.push({ group, name, ok, detail });
  console.log(`${ok ? '  ok ' : ' FAIL'}  ${group} · ${name}${detail ? `  (${detail})` : ''}`);
}
const info = (text) => console.log(`       ${text}`);

// ------------------------------------------------------------------ server

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain', '.jpg': 'image/jpeg',
};

async function startServer() {
  const served = [];
  const missing = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    let rel = null;
    if (url.pathname.startsWith(SUB)) rel = decodeURIComponent(url.pathname.slice(SUB.length)) || 'index.html';
    // "./ar" is ar.html, as Cloudflare and GitHub Pages serve it.
    if (rel && !path.extname(rel)) rel += '.html';
    const file = rel === null ? null : path.join(DIST, rel);
    try {
      if (!file || !file.startsWith(DIST)) throw new Error('outside');
      const body = await readFile(file);
      served.push({ path: rel, bytes: body.length, at: Date.now() });
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      missing.push(url.pathname);
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  // `free`: the same page without stops, for looking at any moment of the film.
  return { server, origin, url: origin + SUB, free: `${origin}${SUB}?scroll=free`, served, missing };
}

/** The same site, opened at the page in another language. */
function forLang(site, lang) {
  if (lang === 'en') return site;
  return { ...site, url: `${site.url}${lang}`, free: `${site.url}${lang}?scroll=free` };
}

// ------------------------------------------------------------------ helpers

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Opens a page and records everything that could be a problem. */
async function openPage(browser, site, options, { expectFailures = false } = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const log = { errors: [], foreign: [], failed: [], inflight: 0 };
  page.on('console', (m) => {
    if (m.type() === 'error' && !(expectFailures && /Failed to load resource/i.test(m.text()))) log.errors.push(m.text());
  });
  page.on('pageerror', (e) => log.errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    log.inflight++;
    const u = r.url();
    if (!u.startsWith(site.origin) && !u.startsWith('data:') && !u.startsWith('blob:') && !u.startsWith('about:')) log.foreign.push(u);
  });
  const done = (r, failed) => {
    log.inflight = Math.max(0, log.inflight - 1);
    if (failed && !expectFailures) log.failed.push(`${r.url()} ${r.failure()?.errorText ?? ''}`);
  };
  page.on('requestfinished', (r) => done(r, false));
  page.on('requestfailed', (r) => done(r, true));
  return { context, page, log };
}

/** Waits until no request has been in flight for a moment, then for the scroll smoothing. */
async function settle(page, log, extra = 750) {
  let quiet = 0;
  for (let i = 0; i < 400 && quiet < 4; i++) {
    quiet = log.inflight === 0 ? quiet + 1 : 0;
    await sleep(50);
  }
  await sleep(extra);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function waitReady(page) {
  await page.waitForSelector('html.film-on [data-status].is-ready', { timeout: 60000 });
  await page.waitForFunction(() => !document.documentElement.classList.contains('is-locked'));
}

/**
 * Runs in the page: how far the page can be moved sideways. The picture of the film is
 * wider than a narrow window, and far wider while it zooms into the laptop: none of
 * that may be reachable, by a script or by focus either.
 */
function sidewaysRoom() {
  const root = document.documentElement;
  const y = scrollY;
  window.scrollTo(400, y);
  const moved = scrollX;
  window.scrollTo(0, y);
  return Math.max(moved, root.scrollWidth - root.clientWidth);
}

/** Scrolls so that the film's playhead is at plan time `t`. */
async function gotoTime(page, plan, t) {
  await page.evaluate(
    ([t, end]) => {
      // The film runs from its own top to the top of the page, which lies under its last screen.
      const top = document.querySelector('#film').getBoundingClientRect().top + window.scrollY;
      const range = document.querySelector('main > .page').getBoundingClientRect().top + window.scrollY - top;
      window.scrollTo(0, top + (t / end) * range);
    },
    [t, plan.end],
  );
}

function filmMarks(P) {
  const at = (shot, p) => shot.start + (shot.end - shot.start) * p;
  return [
    { name: 'intro', t: 0, noFrame: true },
    { name: 'intro-leaves', t: 9 },
    { name: 'studio-fades-in', t: 20 },
    { name: 'walk', t: at(P.walk, 0.45) },
    { name: 'name', t: P.walk.end + 20, hold: 'name' },
    { name: 'step-aside', t: at(P.aside, 0.4) },
    { name: 'about', t: P.holdAbout[0] + 4, hold: 'about' },
    { name: 'about-later', t: P.holdAbout[1] - 32, hold: 'about' },
    { name: 'to-desk', t: at(P.desk, 0.42) },
    { name: 'desk-line', t: at(P.desk, 0.97), hold: 'desk' },
    { name: 'open-laptop', t: at(P.laptop, 0.5) },
    { name: 'stack', t: P.holdStack[0] + 4, hold: 'stack' },
    { name: 'stack-later', t: P.holdStack[1] - 32, hold: 'stack' },
    { name: 'over-shoulder', t: at(P.shoulder, 0.5) },
    { name: 'screen-still-blank', t: P.screenOn[0] - 2, screen: 'blank' },
    { name: 'screen', t: P.zoom[0], screen: 'page' },
    { name: 'zoom', t: (P.zoom[0] + P.zoom[1]) / 2, zoom: true },
    { name: 'zoom-end', t: P.fade[0], zoom: true },
    { name: 'screen-becomes-page', t: (P.fade[0] + P.fade[1]) / 2, zoom: true },
    { name: 'page-begins', t: P.end, zoom: true, noFrame: true },
  ];
}

/** Runs in the page: where the frame is and which film text is visible, with its line boxes. */
function readState() {
  const stage = document.querySelector('[data-stage]');
  const frame = document.querySelector('[data-frame]');
  const fr = frame.getBoundingClientRect();
  const cut = (r, c) => {
    const left = Math.max(r.left, c.left), top = Math.max(r.top, c.top);
    const right = Math.min(r.right, c.right), bottom = Math.min(r.bottom, c.bottom);
    return right - left > 1 && bottom - top > 1 ? { left, top, right, bottom } : null;
  };
  const opacityOf = (el) => {
    let o = 1;
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity);
    return o;
  };
  const texts = [];
  const selector = '.intro__code, .name__word, .name__role, .about__lead, .about__body, .desk__line, .stack__title, .stack__label, .stack__list li';
  for (const el of stage.querySelectorAll(selector)) {
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const opacity = opacityOf(el);
    if (opacity < 0.03) continue;
    let clip = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    for (let n = el; n && n !== stage && clip; n = n.parentElement) {
      if (getComputedStyle(n).overflowY !== 'visible') clip = cut(n.getBoundingClientRect(), clip);
    }
    if (!clip) continue;
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()].map((r) => cut(r, clip)).filter(Boolean);
    if (!rects.length) continue;
    texts.push({
      scene: el.closest('[data-scene]').dataset.scene,
      what: el.className.split(' ')[0],
      opacity,
      color: cs.color,
      size: parseFloat(cs.fontSize),
      weight: parseFloat(cs.fontWeight),
      rects,
    });
  }
  return {
    vw: innerWidth,
    vh: innerHeight,
    scrollY,
    wide: matchMedia('(min-width: 1000px) and (min-aspect-ratio: 5/4)').matches,
    frame: { left: fr.left, top: fr.top, right: fr.right, bottom: fr.bottom, opacity: parseFloat(getComputedStyle(frame).opacity) },
    scaled: Math.abs((new DOMMatrixReadOnly(getComputedStyle(frame).transform).a || 1) - 1) > 0.001,
    texts,
  };
}

/** Runs in the page: compares what the canvas shows with the frame file it should show. */
async function compareFrame([url, near]) {
  const canvas = document.querySelector('[data-canvas]');
  const w = 96, h = Math.round((96 * canvas.height) / canvas.width);
  const pixels = (source) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(source, 0, 0, w, h);
    return x.getImageData(0, 0, w, h).data;
  };
  // The file takes the same route as the film: first to the canvas size, then down.
  const load = async (u) => {
    const img = new Image();
    img.src = u;
    await img.decode();
    const full = document.createElement('canvas');
    full.width = canvas.width; full.height = canvas.height;
    full.getContext('2d').drawImage(img, 0, 0, full.width, full.height);
    return pixels(full);
  };
  const shown = pixels(canvas);
  // The laptop screen is cut out of the picture once the page shows on it: only the rest is compared.
  let solid = 0;
  for (let i = 3; i < shown.length; i += 4) if (shown[i] > 250) solid++;
  const diff = (other) => {
    let sum = 0;
    for (let i = 0; i < shown.length; i += 4) {
      if (shown[i + 3] > 250) sum += Math.abs(shown[i] - other[i]) + Math.abs(shown[i + 1] - other[i + 1]) + Math.abs(shown[i + 2] - other[i + 2]);
    }
    return sum / (Math.max(1, solid) * 3);
  };
  const out = { expected: diff(await load(url)), near: [], solid: solid / (shown.length / 4) };
  for (const u of near) out.near.push(diff(await load(u)));
  return out;
}

/** Runs in the page: which canvas pixels are her pink shirt, as rows of 0 and 1. */
function pinkMask() {
  const canvas = document.querySelector('[data-canvas]');
  const w = 160, h = Math.round((160 * canvas.height) / canvas.width);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(canvas, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  let mask = '';
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    mask += r > 140 && r - g > 75 && b > 50 && b > g * 0.9 ? '1' : '0';
  }
  return { w, h, mask };
}

const srgb = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = (r, g, b) => 0.2126 * srgb(r / 255) + 0.7152 * srgb(g / 255) + 0.0722 * srgb(b / 255);
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const parseRgb = (css) => css.match(/[\d.]+/g).slice(0, 3).map(Number);
const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;

/** A box given as shares of the 16:9 frame, in viewport pixels. */
function boxOnScreen(box, state, cx) {
  const { frame } = state;
  const fw = frame.right - frame.left;
  const fh = frame.bottom - frame.top;
  // Tall screens show a 4:5 window of the frame: 45% of its width, centred on cx.
  const x = (v) => (state.wide ? v : (v - (cx - 0.225)) / 0.45);
  return { left: frame.left + x(box[0]) * fw, top: frame.top + box[1] * fh, right: frame.left + x(box[2]) * fw, bottom: frame.top + box[3] * fh };
}

async function rawOf(png) {
  const { data, info: meta } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: meta.width, h: meta.height };
}

async function imageDiff(a, b) {
  const [x, y] = await Promise.all([rawOf(a), rawOf(b)]);
  if (x.w !== y.w || x.h !== y.h) return { mean: 255, share: 1 };
  let sum = 0, changed = 0;
  for (let i = 0; i < x.data.length; i += 3) {
    const d = Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]);
    sum += d;
    if (d > 36) changed++;
  }
  return { mean: sum / x.data.length, share: changed / (x.data.length / 3) };
}

/** The frame must fade into the page: no step in colour where its box ends. */
function edgeSteps(raw, state, dpr) {
  const { frame, vw, vh } = state;
  const px = (x, y) => {
    const i = (Math.min(raw.h - 1, Math.max(0, Math.round(y * dpr))) * raw.w + Math.min(raw.w - 1, Math.max(0, Math.round(x * dpr)))) * 3;
    return [raw.data[i], raw.data[i + 1], raw.data[i + 2]];
  };
  const step = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
  const out = {};
  const along = (from, to) => Array.from({ length: 13 }, (_, i) => from + ((to - from) * (i + 1)) / 14);
  const xs = along(Math.max(0, frame.left), Math.min(vw, frame.right));
  const ys = along(Math.max(0, frame.top), Math.min(vh, frame.bottom));
  if (frame.left > 4) out.left = Math.max(...ys.map((y) => step(px(frame.left - 2, y), px(frame.left + 2, y))));
  if (frame.right < vw - 4) out.right = Math.max(...ys.map((y) => step(px(frame.right - 2, y), px(frame.right + 2, y))));
  if (frame.top > 4) out.top = Math.max(...xs.map((x) => step(px(x, frame.top - 2), px(x, frame.top + 2))));
  if (frame.bottom < vh - 4) out.bottom = Math.max(...xs.map((x) => step(px(x, frame.bottom - 2), px(x, frame.bottom + 2))));
  return out;
}

const HIDE_TEXT = '.film .scene, .film .scene * { color: transparent !important; text-shadow: none !important; } .film .scene *::after, .film .scene *::before, .intro__caret { visibility: hidden !important; }';

// ------------------------------------------------------------------ the film, one viewport

async function checkFilm(browser, site, manifest, crop, { label, dir, options, dpr }) {
  const out = path.join(OUT, dir);
  await mkdir(out, { recursive: true });
  const servedFrom = site.served.length;
  const { context, page, log } = await openPage(browser, site, options);
  const t0 = Date.now();
  await page.goto(site.free);
  await waitReady(page);
  const unlockMs = Date.now() - t0;
  const atUnlock = site.served.slice(servedFrom);

  // The intro line types itself; wait until it is complete so both passes see the same picture.
  await page.waitForFunction(() => {
    const code = document.querySelector('[data-typed]');
    return code && code.textContent.trim().endsWith(';');
  }, null, { timeout: 15000 });
  await sleep(300);
  const first = await page.evaluate(readState);
  const tall = !first.wide;
  const set = tall ? 'mobile' : 'desktop';
  const plan = buildPlan(manifest, tall ? 'tall' : 'wide');
  const marks = filmMarks(plan);

  // Bytes before scrolling unlocks: everything fetched so far that is not a frame of a later scene.
  const firstScene = manifest.scenes[0].id;
  const before = atUnlock.filter((f) => !/^film\/[dm]\/\d\d-/.test(f.path) || f.path.includes(`/${firstScene}/`));
  const beforeBytes = before.reduce((n, f) => n + f.bytes, 0);
  const limit = tall ? 2.5e6 : 6e6;
  record(label, 'size before scroll unlocks', beforeBytes <= limit, `${(beforeBytes / 1e6).toFixed(2)} MB of ${limit / 1e6} MB, unlocked after ${unlockMs} ms on localhost`);

  record(label, 'film length', true, `${Math.round(plan.end)} vh of scroll for ${marks.length} checkpoints, ${tall ? 'tall' : 'wide'} layout`);

  const shots = new Map();
  const movable = [];
  const frameIssues = [], faceIssues = [], edgeIssues = [], contrastIssues = [];
  const screenLooks = {};
  let handOver = null;
  let worstContrast = Infinity, worstEdge = 0, worstFrame = 0;

  // ---- down
  for (const [i, mark] of marks.entries()) {
    await gotoTime(page, plan, mark.t);
    await settle(page, log);
    const file = path.join(out, `${String(i + 1).padStart(2, '0')}-${mark.name}.png`);
    const png = await page.screenshot({ path: file, animations: 'disabled' });
    shots.set(mark.name, png);
    const state = await page.evaluate(readState);
    const aside = await page.evaluate(sidewaysRoom);
    if (aside > 0) movable.push(`${mark.name}: ${aside}px`);

    // The end of the film: the copy of the page on the stage must be the same picture as the page that takes over.
    if (mark.name === 'page-begins') {
      const done = await page.evaluate(() => document.documentElement.classList.contains('film-done'));
      // Nothing of the stage may stay in front of the page, or it would lie over the page as that scrolls on.
      const left = await page.evaluate(() => {
        const stage = document.querySelector('[data-stage]');
        return [stage, ...stage.querySelectorAll('*')].filter((el) => getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none' && el.getClientRects().length).map((el) => el.className || el.tagName).slice(0, 4);
      });
      await page.evaluate(() => document.documentElement.classList.remove('film-done'));
      await sleep(150);
      const copy = await page.screenshot({ animations: 'disabled' });
      await page.evaluate((on) => document.documentElement.classList.toggle('film-done', on), done);
      handOver = { done, left, diff: await imageDiff(png, copy) };
      if (handOver.diff.share > 0.001) await writeFile(path.join(out, 'hand-over-copy-differs.png'), copy);
    }

    // Right frame?
    if (!mark.noFrame) {
      const shot = shotAt(plan, mark.t);
      const count = shot.scene[set].frames;
      const p = Math.min(1, Math.max(0, (mark.t - shot.start) / (shot.end - shot.start)));
      const index = Math.round(p * (count - 1));
      const url = (n) => `./film/${manifest[set].dir}/${shot.id}/${String(n + 1).padStart(4, '0')}.webp`;
      const near = [index - 10, index + 10].filter((n) => n >= 0 && n < count && p > 0 && p < 1).map(url);
      const d = await page.evaluate(compareFrame, [url(index), near]);
      worstFrame = Math.max(worstFrame, d.expected);
      if (d.expected > 2.5 || d.near.some((n) => n < d.expected)) {
        frameIssues.push(`${mark.name}: differs from ${shot.id} frame ${index + 1} by ${d.expected.toFixed(2)} (neighbours ${d.near.map((n) => n.toFixed(2)).join(', ')})`);
      }
    }

    // The laptop screen: blank until the camera has settled on it, then it shows the page.
    if (mark.screen) {
      const r = manifest.screen[set];
      const fw = state.frame.right - state.frame.left, fh = state.frame.bottom - state.frame.top;
      const box = { left: state.frame.left + r.x0 * fw, top: state.frame.top + r.y0 * fh, right: state.frame.left + r.x1 * fw, bottom: state.frame.top + r.y1 * fh };
      const raw = await rawOf(png);
      let dark = 0, n = 0;
      for (let y = Math.ceil(Math.max(0, box.top) * dpr); y < Math.min(raw.h, box.bottom * dpr); y++) {
        for (let x = Math.ceil(Math.max(0, box.left) * dpr); x < Math.min(raw.w, box.right * dpr); x++) {
          const k = (y * raw.w + x) * 3;
          if (0.299 * raw.data[k] + 0.587 * raw.data[k + 1] + 0.114 * raw.data[k + 2] < 110) dark++;
          n++;
        }
      }
      screenLooks[mark.screen] = dark / Math.max(1, n);
    }

    // Text against her head, her hand and the laptop.
    const visible = state.texts.filter((t) => t.scene !== 'intro');
    for (const text of visible) {
      const pose = POSES[text.scene];
      if (!pose || mark.hold !== text.scene) continue;
      const cx = crop.scenes[{ name: '01-walk', about: '02-step-aside', desk: '03-to-desk', stack: '04-open-laptop' }[text.scene]].at(-1).cx;
      const head = boxOnScreen(pose.head, state, cx);
      if (text.rects.some((r) => overlap(r, head))) faceIssues.push(`${mark.name}: ${text.what} is on her head`);
      for (const prop of pose.props) {
        if (text.rects.some((r) => overlap(r, boxOnScreen(prop, state, cx)))) faceIssues.push(`${mark.name}: ${text.what} is on her hand or the laptop`);
      }
      if (tall && text.rects.some((r) => r.top < state.frame.bottom - 30)) faceIssues.push(`${mark.name}: ${text.what} reaches into the film on a tall screen`);
    }

    // Edges and contrast are measured on a screenshot without the text.
    if (!mark.zoom) {
      const style = await page.addStyleTag({ content: HIDE_TEXT });
      const bare = await rawOf(await page.screenshot({ animations: 'disabled' }));
      await style.evaluate((el) => el.remove());

      if (state.frame.opacity > 0.99 && !state.scaled) {
        const steps = edgeSteps(bare, state, dpr);
        for (const [side, value] of Object.entries(steps)) {
          worstEdge = Math.max(worstEdge, value);
          if (value > 10) edgeIssues.push(`${mark.name}: ${side} edge of the frame shows a step of ${value}/255`);
        }
      }

      for (const text of state.texts.filter((t) => t.opacity > 0.98)) {
        const fg = luminance(...parseRgb(text.color));
        const ratios = [];
        for (const r of text.rects) {
          for (let y = r.top + 1; y < r.bottom; y += 2) {
            for (let x = r.left + 1; x < r.right; x += 2) {
              const k = (Math.min(bare.h - 1, Math.round(y * dpr)) * bare.w + Math.min(bare.w - 1, Math.round(x * dpr))) * 3;
              ratios.push(contrast(fg, luminance(bare.data[k], bare.data[k + 1], bare.data[k + 2])));
            }
          }
        }
        ratios.sort((a, b) => a - b);
        const low = ratios[Math.floor(ratios.length * 0.01)] ?? Infinity;
        const large = text.size >= 24 || (text.size >= 18.66 && text.weight >= 700);
        worstContrast = Math.min(worstContrast, large ? low * 1.5 : low);
        if (low < (large ? 3 : 4.5)) contrastIssues.push(`${mark.name}: ${text.what} ${low.toFixed(2)}:1 at ${text.size.toFixed(1)}px`);
      }
    }
  }

  // ---- the page after the film, one viewport at a time
  const pageShots = await page.evaluate(() => {
    const top = document.querySelector('#content').getBoundingClientRect().top + scrollY;
    const end = document.documentElement.scrollHeight - innerHeight;
    const list = [];
    for (let y = top; y < end; y += innerHeight * 0.85) list.push(Math.round(y));
    list.push(end);
    return list;
  });
  for (const [i, y] of pageShots.entries()) {
    await page.evaluate((y) => window.scrollTo(0, y), y);
    await settle(page, log, 950);
    await page.screenshot({ path: path.join(out, `page-${String(i + 1).padStart(2, '0')}.png`), animations: 'disabled' });
  }
  const hidden = await page.evaluate(() => [...document.querySelectorAll('[data-reveal]')].filter((el) => getComputedStyle(el).opacity !== '1').length);
  record(label, 'page sections are revealed after scrolling through', hidden === 0, hidden ? `${hidden} blocks still hidden` : `${pageShots.length} screenshots`);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  record(label, 'no horizontal overflow', sideways <= 0, `${sideways}px`);

  // ---- back up: every checkpoint must look exactly as it did on the way down
  const reverseIssues = [];
  let worstReverse = 0;
  for (const mark of [...marks].reverse()) {
    await gotoTime(page, plan, mark.t);
    await settle(page, log);
    const png = await page.screenshot({ animations: 'disabled' });
    const d = await imageDiff(shots.get(mark.name), png);
    worstReverse = Math.max(worstReverse, d.share);
    if (d.share > 0.004) {
      await writeFile(path.join(out, `reverse-differs-${mark.name}.png`), png);
      reverseIssues.push(`${mark.name}: ${(d.share * 100).toFixed(2)}% of pixels differ`);
    }
  }

  record(label, 'the laptop screen shows the page once the camera rests on it', screenLooks.blank < 0.002 && screenLooks.page > 0.004,
    `dark (text) pixels on the screen: ${(screenLooks.blank * 100).toFixed(2)}% before, ${(screenLooks.page * 100).toFixed(2)}% at the stop`);
  record(label, 'the film ends on the page itself, with no jump', Boolean(handOver?.done) && handOver.left.length === 0 && handOver.diff.share <= 0.001,
    handOver ? `${handOver.done && !handOver.left.length ? 'the stage has stepped aside' : `still in front of the page: ${handOver.left.join(', ') || 'the stage'}`}; its copy of the page differs from the page in ${(handOver.diff.share * 100).toFixed(3)}% of pixels` : 'never reached');
  record(label, 'the page cannot be moved sideways, in the film or after it', movable.length === 0, movable.join('; '));
  record(label, 'each checkpoint shows the right frame', frameIssues.length === 0, frameIssues.join('; ') || `largest difference ${worstFrame.toFixed(2)}/255`);
  record(label, 'scrolling back up reproduces every checkpoint', reverseIssues.length === 0, reverseIssues.join('; ') || `largest difference ${(worstReverse * 100).toFixed(3)}% of pixels`);
  record(label, 'text stays off her head, hand and laptop', faceIssues.length === 0, [...new Set(faceIssues)].join('; '));
  record(label, 'no visible edge of the canvas', edgeIssues.length === 0, edgeIssues.join('; ') || `largest step ${worstEdge}/255`);
  record(label, 'film text contrast is AA', contrastIssues.length === 0, [...new Set(contrastIssues)].join('; ') || `lowest ${worstContrast.toFixed(2)}:1 (large text scaled to the 4.5 rule)`);

  // ---- wide screens: sweep the moving parts, text must never touch her
  if (!tall) {
    const at = (shot, p) => shot.start + (shot.end - shot.start) * p;
    const windows = [
      [at(plan.walk, 0.7), plan.aside.start + 12],
      [at(plan.aside, 0.55), plan.desk.start + 4],
      [at(plan.desk, 0.6), at(plan.laptop, 0.25)],
      [at(plan.laptop, 0.55), plan.shoulder.start + 4],
    ];
    const touching = [];
    let looked = 0;
    for (const [from, to] of windows) {
      for (let t = from; t <= to; t += 6) {
        await gotoTime(page, plan, t);
        await settle(page, log, 620);
        const state = await page.evaluate(readState);
        const texts = state.texts.filter((x) => x.scene !== 'intro' && x.opacity > 0.08);
        if (!texts.length) continue;
        looked++;
        const { w, h, mask } = await page.evaluate(pinkMask);
        const fw = state.frame.right - state.frame.left, fh = state.frame.bottom - state.frame.top;
        // Her head is above the top of the shirt.
        let topRow = -1;
        for (let y = 0; y < h && topRow < 0; y++) if ((mask.slice(y * w, y * w + w).match(/1/g) ?? []).length >= 3) topRow = y;
        let head = null;
        if (topRow >= 0) {
          let sum = 0, n = 0;
          for (let y = topRow; y < Math.min(h, topRow + h * 0.1); y++) for (let x = 0; x < w; x++) if (mask[y * w + x] === '1') { sum += x; n++; }
          const xc = sum / n / w, yt = topRow / h;
          head = { left: state.frame.left + (xc - 0.085) * fw, right: state.frame.left + (xc + 0.085) * fw, top: state.frame.top + (yt - 0.36) * fh, bottom: state.frame.top + (yt + 0.02) * fh };
        }
        for (const text of texts) {
          let onShirt = 0;
          for (const r of text.rects) {
            const x0 = Math.floor(((r.left - state.frame.left) / fw) * w), x1 = Math.ceil(((r.right - state.frame.left) / fw) * w);
            const y0 = Math.floor(((r.top - state.frame.top) / fh) * h), y1 = Math.ceil(((r.bottom - state.frame.top) / fh) * h);
            for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) if (mask[y * w + x] === '1') onShirt++;
          }
          const onHead = head && text.rects.some((r) => overlap(r, head));
          if (onShirt > 2 || onHead) touching.push(`t=${Math.round(t)} ${text.what} (${onHead ? 'head' : 'body'}, opacity ${text.opacity.toFixed(2)})`);
        }
      }
    }
    if (touching.length) {
      await page.screenshot({ path: path.join(out, 'sweep-text-touches-her.png') });
    }
    record(label, 'text never touches her while she moves', touching.length === 0, touching.slice(0, 6).join('; ') || `${looked} positions with text on screen`);
  }

  // ---- a real wheel scroll down and back (desktop only, touch has no wheel)
  if (!options.hasTouch) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page, log, 900);
    await page.mouse.move(400, 400);
    for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 240); await sleep(60); }
    await sleep(1600);
    const down = await page.evaluate(() => scrollY);
    for (let i = 0; i < 16; i++) { await page.mouse.wheel(0, -240); await sleep(60); }
    await sleep(2200);
    const back = await page.evaluate(() => ({ y: scrollY, intro: getComputedStyle(document.querySelector('[data-scene="intro"]')).opacity }));
    record(label, 'wheel scroll goes down and comes back', down > 1500 && back.y === 0 && back.intro === '1', `down to ${Math.round(down)}px, back at ${back.y}px, intro opacity ${back.intro}`);
  }

  // ---- phones: the address bar changes the height while scrolling
  if (tall) {
    await gotoTime(page, plan, plan.holdAbout[0] + 4);
    await settle(page, log);
    const size = page.viewportSize();
    await page.setViewportSize({ width: size.width, height: size.height - 90 });
    await settle(page, log, 900);
    await page.screenshot({ path: path.join(out, 'resize-shorter.png'), animations: 'disabled' });
    const small = await page.evaluate(readState);
    await page.setViewportSize(size);
    await settle(page, log, 900);
    const again = await page.evaluate(readState);
    const ok = small.texts.some((t) => t.scene === 'about') && again.texts.some((t) => t.scene === 'about') && small.frame.top === 0 && again.frame.bottom === first.frame.bottom;
    record(label, 'height change in mid-film keeps the scene', ok, `frame ${Math.round(small.frame.bottom)}px tall at -90px, ${Math.round(again.frame.bottom)}px after`);
  }

  record(label, 'no console errors', log.errors.length === 0, log.errors.slice(0, 4).join(' | '));
  record(label, 'no failed requests', log.failed.length === 0, log.failed.slice(0, 4).join(' | '));
  record(label, 'no requests to other domains', log.foreign.length === 0, log.foreign.slice(0, 4).join(' | '));
  const cookies = await context.cookies();
  const stored = await page.evaluate(() => ({ local: localStorage.length, cookie: document.cookie }));
  record(label, 'no cookies, nothing in localStorage', cookies.length === 0 && stored.local === 0 && stored.cookie === '', `${cookies.length} cookies, ${stored.local} localStorage keys`);

  await context.close();
  return { plan, tall, beforeBytes };
}

// ------------------------------------------------------------------ stops, as visitors get them

/** One gesture of the visitor: a wheel turn, a swipe or a key. `dir` 1 moves on, -1 back. */
async function push(page, input, dir, cdp) {
  const { width, height } = page.viewportSize();
  if (input === 'wheel') {
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.wheel(0, dir * 100);
  } else if (input === 'keys') {
    await page.keyboard.press(dir > 0 ? 'ArrowDown' : 'ArrowUp');
  } else {
    // A real touch swipe (Chromium only): the finger moves against the scroll direction.
    const x = width / 2;
    const from = height * (dir > 0 ? 0.65 : 0.35);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: from }] });
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: from - (dir * 200 * i) / 8 }] });
      await sleep(15);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
}

/** Waits until the page rests on a stop, then for the picture to catch up. */
async function arrive(page, log, extra = 800) {
  await sleep(220);
  await page.waitForFunction(() => document.documentElement.dataset.stop, null, { timeout: 16000 }).catch(() => {});
  await settle(page, log, extra);
  return page.evaluate(() => ({ stop: document.documentElement.dataset.stop ?? '', y: Math.round(scrollY) }));
}

async function checkStops(browser, site, { label, dir, options, input }) {
  const out = path.join(OUT, dir, `stops-${input}`);
  await mkdir(out, { recursive: true });
  const { context, page, log } = await openPage(browser, site, options);
  const cdp = input === 'touch' ? await context.newCDPSession(page) : null;
  await page.goto(site.url);
  await waitReady(page);
  await page.waitForFunction(() => document.querySelector('[data-typed]')?.textContent.trim().endsWith(';'), null, { timeout: 15000 });
  await sleep(400);
  const wide = await page.evaluate(() => matchMedia('(min-width: 1000px) and (min-aspect-ratio: 5/4)').matches);
  const where = () => page.evaluate(() => ({ stop: document.documentElement.dataset.stop ?? '', y: Math.round(scrollY) }));

  // ---- down, one gesture for each stop
  const down = [await where()];
  const shots = new Map([['intro', await page.screenshot({ path: path.join(out, '01-intro.png'), animations: 'disabled' })]]);
  const times = [];
  const aside = [];
  for (let i = 0; i < 14 && down.at(-1).stop !== 'page'; i++) {
    const t0 = Date.now();
    await push(page, input, 1, cdp);
    await sleep(220);
    await page.waitForFunction(() => document.documentElement.dataset.stop, null, { timeout: 16000 }).catch(() => {});
    times.push(Date.now() - t0);
    await settle(page, log, 800);
    const now = await where();
    down.push(now);
    shots.set(now.stop, await page.screenshot({ path: path.join(out, `${String(i + 2).padStart(2, '0')}-${now.stop || 'between'}.png`), animations: 'disabled' }));
    const room = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (room > 0) aside.push(`${now.stop}: ${room}px`);
  }
  const order = down.map((s) => s.stop || '(between)').join(' ');
  const pattern = wide ? /^intro name about desk stack screen page$/ : /^intro name about( about-\d+)* desk stack( stack-\d+)* screen page$/;
  record(label, 'one gesture moves the film one stop on', pattern.test(order), `${order}; a move takes ${Math.min(...times)} to ${Math.max(...times)} ms`);
  record(label, 'no stop leaves room to move the page sideways', aside.length === 0, aside.join('; '));

  // ---- the page after the film scrolls freely, and scrolling up in it ends at its top
  const top = down.at(-1).y;
  // (Keys: Page Down. A tapped arrow key is left to the browser as well, but headless WebKit scrolls on a tap only now and then, on any page.)
  const further = () => (input === 'keys' ? page.keyboard.press('PageDown') : push(page, input, 1, cdp));
  await further();
  await sleep(300);
  await further();
  await sleep(1500);
  const below = await where();
  record(label, 'after the last stop the page scrolls freely', below.stop === 'page' && below.y > top + 20, `${below.y - top}px below the top of the page`);
  if (input === 'wheel') {
    // One long push that fades out, as a trackpad sends it.
    for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, -260 * 0.93 ** i); await sleep(16); }
    await sleep(1600);
    const wall = await where();
    record(label, 'scrolling up in the page ends at its top, not in the film', wall.stop === 'page' && wall.y === top, `${wall.y - top}px from the top of the page`);
  }
  if (input === 'keys') {
    await page.evaluate((y) => window.scrollTo(0, y), top + 300);
    await sleep(500);
    await page.keyboard.press('PageUp');
    await sleep(1600);
    const wall = await where();
    record(label, 'a key that would scroll up past the top of the page ends at its top', wall.stop === 'page' && wall.y === top, `${wall.y - top}px from the top of the page`);
  }
  await page.evaluate((y) => window.scrollTo(0, y), top);
  await sleep(700);

  // ---- back up: the same stops, and each must look as it did on the way down
  const up = [];
  const differs = [];
  let worst = 0;
  for (let i = 0; i < 14 && (up.at(-1)?.stop ?? '') !== 'intro'; i++) {
    await push(page, input, -1, cdp);
    const now = await arrive(page, log);
    up.push(now);
    const png = await page.screenshot({ animations: 'disabled' });
    if (!shots.has(now.stop)) continue;
    const d = await imageDiff(shots.get(now.stop), png);
    worst = Math.max(worst, d.share);
    if (d.share > 0.004) {
      await writeFile(path.join(out, `on-the-way-up-differs-${now.stop}.png`), png);
      differs.push(`${now.stop}: ${(d.share * 100).toFixed(2)}% of pixels differ`);
    }
  }
  const back = up.map((s) => s.stop || '(between)').join(' ');
  const expected = down.map((s) => s.stop).reverse().slice(1).join(' ');
  record(label, 'and one stop back on the way up', back === expected && up.at(-1)?.y === 0, back);
  record(label, 'every stop looks the same from both directions', differs.length === 0, differs.join('; ') || `largest difference ${(worst * 100).toFixed(3)}% of pixels`);

  if (input === 'wheel') {
    // A trackpad keeps sending events after the fingers lift: that tail must not start a second move.
    for (let i = 0; i < 70; i++) { await page.mouse.wheel(0, 90 * 0.94 ** i); await sleep(16); }
    await arrive(page, log, 1800);
    const flick = await where();
    record(label, 'one long push with a fading tail moves one stop only', flick.stop === 'name', `rests on ${flick.stop || 'nothing'}`);
    // A push the other way in the middle of a move turns it around.
    await push(page, input, 1, cdp);
    await sleep(700);
    const moving = await where();
    await push(page, input, -1, cdp);
    const turned = await arrive(page, log);
    record(label, 'a push the other way turns a move around', moving.stop === '' && turned.stop === 'name', `was at ${moving.y}px, back on ${turned.stop || 'nothing'}`);
    await push(page, input, -1, cdp);
    await arrive(page, log);
  }

  // ---- left between two stops (a scrollbar can do that): the film must not stay there
  const between = Math.round((down[1].y + down[2].y) / 2) + 150;
  await page.evaluate((y) => window.scrollTo(0, y), between);
  const moved = await arrive(page, log);
  record(label, 'left between two stops, the film goes to the nearer one', ['name', 'about'].includes(moved.stop) && Math.abs(moved.y - between) > 50, `${between}px became "${moved.stop}" at ${moved.y}px`);

  record(label, 'no console errors', log.errors.length === 0, log.errors.slice(0, 4).join(' | '));
  await context.close();
}

// ------------------------------------------------------------------ the buttons in the film

/** The name each button must show for the stop it leads to. Extra stops ("about-2") belong to their part. */
const partNames = (c) => ({
  intro: c.filmNav.intro,
  name: `${c.identity.firstName} ${c.identity.lastName}`,
  about: c.about.heading,
  desk: c.filmNav.desk,
  stack: c.stack.heading,
  screen: c.filmNav.screen,
  page: c.learning.heading,
});

/**
 * The buttons have no background: their labels sit on the picture. This measures each
 * label against what is right behind its letters (a screenshot with only the letters
 * hidden: the picture, the hairline and the halo stay), pixel by pixel, and gives the
 * contrast that 98% of those pixels reach or beat.
 */
async function labelContrast(page) {
  const labels = await page.evaluate(() => [...document.querySelectorAll('[data-film-nav] [data-go]')].flatMap((b) => {
    const label = b.querySelector('[data-go-label]');
    const r = label.getBoundingClientRect();
    let opacity = 1;
    for (let n = b; n && n !== document.documentElement; n = n.parentElement) opacity *= parseFloat(getComputedStyle(n).opacity);
    if (b.closest('[hidden]') || getComputedStyle(b).visibility === 'hidden' || opacity < 0.05 || r.width < 2) return [];
    return [{ text: label.textContent, color: getComputedStyle(label).color, box: [r.left, r.top, r.right, r.bottom] }];
  }));
  if (!labels.length) return [];
  const hide = await page.addStyleTag({ content: '[data-go-label] { color: transparent !important; }' });
  const png = await page.screenshot({ animations: 'disabled' });
  await hide.evaluate((el) => el.remove());
  const dpr = await page.evaluate(() => devicePixelRatio);
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return labels.map((l) => {
    const ink = luminance(...parseRgb(l.color));
    const [x0, y0, x1, y1] = l.box.map((v) => Math.round(v * dpr));
    const ratios = [];
    for (let y = Math.max(0, y0); y < Math.min(info.height, y1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(info.width, x1); x++) {
        const i = (y * info.width + x) * 3;
        ratios.push(contrast(ink, luminance(data[i], data[i + 1], data[i + 2])));
      }
    }
    ratios.sort((a, b) => a - b);
    return { text: l.text, ratio: ratios[Math.floor(ratios.length * 0.02)] ?? 0 };
  });
}
const partOf = (stop) => stop.replace(/-\d+$/, '');

/** Runs in the page: the two buttons as a visitor gets them. */
function readButtons() {
  const nav = document.querySelector('[data-film-nav]');
  const buttons = {};
  for (const b of nav.querySelectorAll('[data-go]')) {
    const cs = getComputedStyle(b);
    let opacity = 1;
    for (let n = b; n && n !== document.documentElement; n = n.parentElement) opacity *= parseFloat(getComputedStyle(n).opacity);
    const r = b.getBoundingClientRect();
    if (nav.hidden || cs.visibility === 'hidden' || cs.display === 'none' || opacity < 0.05 || r.width < 2) continue;
    buttons[b.dataset.go === '1' ? 'next' : 'back'] = {
      label: b.querySelector('[data-go-label]').textContent,
      name: b.textContent.replace(/\s+/g, ' ').trim(),
      waiting: b.getAttribute('aria-disabled') === 'true',
      left: r.left, top: r.top, right: r.right, bottom: r.bottom,
    };
  }
  const active = document.activeElement;
  return {
    stop: document.documentElement.dataset.stop ?? '',
    y: Math.round(scrollY),
    buttons,
    focus: active?.id || active?.dataset?.go || active?.tagName || '',
    ring: !!active && getComputedStyle(active).outlineStyle !== 'none' && parseFloat(getComputedStyle(active).outlineWidth) >= 2,
    bar: { css: getComputedStyle(document.documentElement).scrollbarWidth ?? '', px: innerWidth - document.documentElement.clientWidth },
  };
}

async function checkButtons(browser, site, crop, { label, dir, options, tap = false, keyboard = false, lang = 'en' }) {
  const out = path.join(OUT, dir, 'buttons');
  await mkdir(out, { recursive: true });
  const c = contents[lang];
  const PART_NAMES = partNames(c);
  const comma = lang === 'ar' ? '، ' : ', ';
  const faint = [];
  const contrasts = [];
  const { context, page, log } = await openPage(browser, site, options);
  await page.goto(site.url);
  await waitReady(page);
  await page.waitForFunction(() => document.querySelector('[data-typed]')?.textContent.trim().endsWith(';'), null, { timeout: 15000 });
  await page.waitForSelector('[data-film-nav]:not([hidden])', { timeout: 20000 }).catch(() => {});
  await sleep(400);
  const press = (dir) => (tap ? page.tap(`[data-go="${dir}"]`) : page.click(`[data-go="${dir}"]`));
  const read = () => page.evaluate(readButtons);
  const overlap = (a, b, pad = 0) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > -pad && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > -pad;
  const clips = { name: '01-walk', about: '02-step-aside', desk: '03-to-desk', stack: '04-open-laptop' };
  const inTheWay = [];

  /** At a stop: the buttons must be on the screen, and off her head, her hand, the laptop and the text. */
  async function look(now) {
    const state = await page.evaluate(readState);
    const pose = POSES[partOf(now.stop)];
    for (const b of Object.values(now.buttons)) {
      if (b.left < 0 || b.top < 0 || b.right > state.vw || b.bottom > state.vh) inTheWay.push(`${now.stop}: "${b.label}" leaves the screen`);
      if (pose) {
        const cx = crop.scenes[clips[partOf(now.stop)]].at(-1).cx;
        if (overlap(b, boxOnScreen(pose.head, state, cx))) inTheWay.push(`${now.stop}: "${b.label}" is on her head`);
        if (pose.props.some((prop) => overlap(b, boxOnScreen(prop, state, cx)))) inTheWay.push(`${now.stop}: "${b.label}" is on her hand or the laptop`);
      }
      for (const text of state.texts) {
        if (text.opacity > 0.3 && text.rects.some((r) => overlap(b, r, 4))) inTheWay.push(`${now.stop}: "${b.label}" touches the text (${text.what})`);
      }
    }
    // Small text: 4.5:1 against what is behind it.
    for (const l of await labelContrast(page)) {
      contrasts.push(l.ratio);
      if (l.ratio < 4.5) faint.push(`${now.stop}: "${l.text}" ${l.ratio.toFixed(2)}:1`);
    }
  }

  // ---- the start: one button, named after the first part; and no scrollbar
  const start = await read();
  record(label, 'no scrollbar while the film is on', start.bar.px === 0 && (start.bar.css === 'none' || start.bar.css === ''), `scrollbar-width: ${start.bar.css || 'not supported, hidden with ::-webkit-scrollbar'}, ${start.bar.px}px wide`);

  // ---- with the keyboard: Tab reaches the button, Enter moves the film
  if (keyboard) {
    // From a fresh page: the skip link, "Skip the film", then the button.
    let focused = await read();
    // (The language links in the intro come before it.)
    for (let i = 0; i < 8 && focused.focus !== '1'; i++) {
      await page.keyboard.press('Tab');
      focused = await read();
    }
    await page.screenshot({ path: path.join(out, '00-focus.png') });
    await page.keyboard.press('Enter');
    const moved = await arrive(page, log);
    record(label, 'keyboard: Tab reaches the button with a focus ring, Enter moves one stop', focused.focus === '1' && focused.ring && moved.stop === 'name', `focus on ${focused.focus === '1' ? `"${focused.buttons.next?.name}"` : focused.focus}, then ${moved.stop || 'nothing'}`);
    await press(-1);
    await arrive(page, log);
  }

  // ---- a move can be turned around with the other button; the button for the same way waits
  await press(1);
  await sleep(700);
  const under = await read();
  await press(-1);
  const turned = await arrive(page, log);
  record(label, 'during a move the button for the same way waits, the other one turns it around',
    under.stop === '' && under.buttons.next?.waiting === true && under.buttons.back?.label === PART_NAMES.intro && under.buttons.back.waiting === false && turned.stop === 'intro' && turned.y === 0,
    `on the way: back "${under.buttons.back?.label}", next "${under.buttons.next?.label}"${under.buttons.next?.waiting ? ' (waiting)' : ''}; then back on ${turned.stop || 'nothing'}`);

  // ---- on, one press for each stop
  const down = [await read()];
  await look(down[0]);
  await page.screenshot({ path: path.join(out, '01-intro.png'), animations: 'disabled' });
  for (let i = 0; i < 14 && down.at(-1).stop !== 'page' && down.at(-1).buttons.next; i++) {
    await press(1);
    await arrive(page, log);
    const now = await read();
    down.push(now);
    await look(now);
    await page.screenshot({ path: path.join(out, `${String(i + 2).padStart(2, '0')}-${now.stop || 'between'}.png`), animations: 'disabled' });
  }
  const order = down.map((s) => s.stop || '(between)');
  const wide = await page.evaluate(() => matchMedia('(min-width: 1000px) and (min-aspect-ratio: 5/4)').matches);
  const pattern = wide ? /^intro name about desk stack screen page$/ : /^intro name about( about-\d+)* desk stack( stack-\d+)* screen page$/;
  record(label, 'the next button moves the film one stop on', pattern.test(order.join(' ')), order.join(' '));

  // ---- each button shows the name of the part it leads to
  const wrong = [];
  down.forEach((now, i) => {
    if (now.stop === 'page') {
      if (now.buttons.next || now.buttons.back) wrong.push('the buttons are still there on the page');
      return;
    }
    const to = order[i + 1];
    const from = order[i - 1];
    const next = to ? PART_NAMES[partOf(to)] + (partOf(to) === partOf(now.stop) ? `${comma}${c.filmNav.continued}` : '') : undefined;
    const back = from ? PART_NAMES[partOf(from)] : undefined;
    if (now.buttons.next?.label !== next) wrong.push(`${now.stop}: next shows "${now.buttons.next?.label}", not "${next}"`);
    if (now.buttons.back?.label !== back) wrong.push(`${now.stop}: back shows "${now.buttons.back?.label}", not "${back}"`);
    if (now.buttons.next && now.buttons.next.name !== `${c.filmNav.next}: ${next}`) wrong.push(`${now.stop}: next reads "${now.buttons.next.name}"`);
    if (now.buttons.back && now.buttons.back.name !== `${c.filmNav.back}: ${back}`) wrong.push(`${now.stop}: back reads "${now.buttons.back.name}"`);
  });
  record(label, 'each button shows the name of the part it leads to', wrong.length === 0 && down.length > 2,
    wrong.join('; ') || down.filter((s) => s.buttons.next).map((s) => s.buttons.next.label).join(' / '));
  record(label, 'the buttons are on the screen, off her head, her hands and the text', inTheWay.length === 0, [...new Set(inTheWay)].join('; '));
  record(label, 'the labels on the see-through buttons reach 4.5:1 against the picture behind them', faint.length === 0 && contrasts.length > 4,
    faint.join('; ') || `lowest ${Math.min(...contrasts).toFixed(2)}:1 over ${contrasts.length} labels`);
  const end = down.at(-1);
  record(label, 'the last press ends on the page, with the focus on its first heading', end.stop === 'page' && end.focus === 'learning-title', `focus on ${end.focus}`);

  // ---- colours: axe looks at the buttons on a light scene and on the dark intro
  if (!tap) {
    await page.keyboard.press('ArrowUp');
    await arrive(page, log);
    const light = await new AxeBuilder({ page }).include('[data-film-nav]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    record(label, 'axe WCAG A/AA on the buttons, light scene', light.violations.length === 0, light.violations.map((v) => `${v.id}: ${v.nodes[0]?.any[0]?.message ?? ''}`).join('; '));
  } else {
    // Back into the film from the top of the page.
    await page.keyboard.press('ArrowUp');
    await arrive(page, log);
  }

  // ---- back, one press for each stop
  const up = [await read()];
  for (let i = 0; i < 14 && up.at(-1).stop !== 'intro' && up.at(-1).buttons.back; i++) {
    await press(-1);
    await arrive(page, log);
    up.push(await read());
  }
  const back = up.map((s) => s.stop || '(between)').join(' ');
  record(label, 'the back button moves the film one stop back', back === order.slice(0, -1).reverse().join(' ') && up.at(-1).y === 0, back);
  if (!tap) {
    const dark = await new AxeBuilder({ page }).include('[data-film-nav]').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    record(label, 'axe WCAG A/AA on the button, dark intro', dark.violations.length === 0, dark.violations.map((v) => `${v.id}: ${v.nodes[0]?.any[0]?.message ?? ''}`).join('; '));
  }

  record(label, 'no console errors', log.errors.length === 0, log.errors.slice(0, 4).join(' | '));
  await context.close();
}

// ------------------------------------------------------------------ fallbacks

async function checkFallbacks(browser, site, manifest) {
  const out = path.join(OUT, 'fallbacks');
  await mkdir(out, { recursive: true });
  const desktop = { viewport: { width: 1440, height: 900 } };
  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

  // 1. The optional clips do not exist: their scenes become cross-dissolves between stills.
  {
    const { context, page, log } = await openPage(browser, site, desktop);
    const optional = manifest.story.filter((s) => !s.required).map((s) => s.id);
    const without = { ...manifest, scenes: manifest.scenes.filter((s) => !optional.includes(s.id)), missing: optional };
    await page.route('**/film/manifest.json*', (route) => route.fulfill({ json: without }));
    const asked = [];
    page.on('request', (r) => { if (optional.some((id) => r.url().includes(`/${id}/`))) asked.push(r.url()); });
    await page.goto(site.free);
    await waitReady(page);
    const plan = buildPlan(without, 'wide');
    const mid = (shot) => (shot.start + shot.end) / 2;
    const looks = [];
    for (const [name, t] of [['to-desk-dissolve', mid(plan.desk)], ['desk-end', plan.desk.end - 1], ['over-shoulder-dissolve', mid(plan.shoulder)], ['zoom', (plan.zoom[0] + plan.zoom[1]) / 2], ['page-begins', plan.end]]) {
      await gotoTime(page, plan, t);
      await settle(page, log);
      await page.screenshot({ path: path.join(out, `optional-clips-missing-${name}.png`), animations: 'disabled' });
      looks.push(await page.evaluate(pinkMask));
    }
    const pink = looks.slice(0, 3).map((m) => (m.mask.match(/1/g) ?? []).length);
    record('fallbacks', 'optional clips missing: stills dissolve instead', pink.every((n) => n > 150) && asked.length === 0 && log.errors.length === 0,
      `she is on screen in the dissolves (${pink.join(', ')} shirt pixels), ${asked.length} requests for the missing clips, ${log.errors.length} errors`);

    // The stops must work with dissolves in place of clips as well.
    await page.goto(site.url);
    await waitReady(page);
    await sleep(500);
    const order = [await page.evaluate(() => document.documentElement.dataset.stop ?? '')];
    for (let i = 0; i < 10 && order.at(-1) !== 'page'; i++) {
      await push(page, 'keys', 1);
      order.push((await arrive(page, log, 300)).stop);
    }
    record('fallbacks', 'optional clips missing: the film still moves from stop to stop', order.join(' ') === 'intro name about desk stack screen page' && log.errors.length === 0, order.join(' '));
    await context.close();
  }

  // 2. A scene's frames fail to load: that scene shows its stills.
  {
    const { context, page, log } = await openPage(browser, site, desktop, { expectFailures: true });
    await page.route('**/film/d/02-step-aside/**', (route) => route.abort());
    await page.goto(site.free);
    await waitReady(page);
    const plan = buildPlan(manifest, 'wide');
    await gotoTime(page, plan, (plan.aside.start + plan.aside.end) / 2);
    await settle(page, log, 1500);
    await page.screenshot({ path: path.join(out, 'scene-2-frames-fail-middle.png'), animations: 'disabled' });
    await gotoTime(page, plan, plan.holdAbout[0] + 10);
    await settle(page, log, 1200);
    await page.screenshot({ path: path.join(out, 'scene-2-frames-fail-about.png'), animations: 'disabled' });
    const still = await page.evaluate(compareFrame, ['./film/stills/d/k1-step-aside.webp', []]);
    const state = await page.evaluate(readState);
    record('fallbacks', 'a scene whose frames fail shows its still', still.expected < 2.5 && state.texts.some((t) => t.scene === 'about') && log.errors.length === 0,
      `canvas differs from the still by ${still.expected.toFixed(2)}/255, ${log.errors.length} script errors`);
    await context.close();
  }

  // 3. The first scene fails: the page must still unlock.
  {
    const { context, page, log } = await openPage(browser, site, phone, { expectFailures: true });
    await page.route('**/film/m/01-walk/**', (route) => route.abort());
    await page.goto(site.free);
    let unlocked = true;
    try { await waitReady(page); } catch { unlocked = false; }
    const plan = buildPlan(manifest, 'tall');
    await gotoTime(page, plan, plan.walk.end + 20);
    await settle(page, log, 1200);
    await page.screenshot({ path: path.join(out, 'first-scene-fails-name-mobile.png'), animations: 'disabled' });
    const still = await page.evaluate(compareFrame, ['./film/stills/m/master-arms-crossed.webp', []]);
    record('fallbacks', 'first scene fails: scrolling still unlocks, stills are shown', unlocked && still.expected < 2.5 && log.errors.length === 0, `differs from the still by ${still.expected.toFixed(2)}/255`);
    await context.close();
  }

  // 4. No manifest at all: the page falls back to stills and text in normal flow.
  {
    const { context, page, log } = await openPage(browser, site, desktop, { expectFailures: true });
    await page.route('**/film/manifest.json*', (route) => route.abort());
    await page.goto(site.url);
    await page.waitForSelector('html.film-off');
    const filmHeight = await page.evaluate(() => document.querySelector('#film').offsetHeight / innerHeight);
    await page.screenshot({ path: path.join(out, 'no-manifest.png'), animations: 'disabled' });
    record('fallbacks', 'film cannot start: static page instead', filmHeight < 9 && log.errors.length === 0, `film section is ${filmHeight.toFixed(1)} screens of normal flow`);
    await context.close();
  }

  // 5. Reduced motion and 6. no JavaScript, on both sizes.
  for (const [sizeName, base] of [['desktop', desktop], ['mobile', phone]]) {
    for (const mode of ['reduced-motion', 'no-javascript']) await checkReadable(browser, site, { lang: 'en', sizeName, base, mode });
  }
}

const READ_MODES = { 'reduced-motion': { reducedMotion: 'reduce' }, 'no-javascript': { javaScriptEnabled: false } };

/** Without the film (reduced motion, or no JavaScript): every text is there and readable, nothing scrubs. */
async function checkReadable(browser, site, { lang, sizeName, base, mode }) {
  const out = path.join(OUT, 'fallbacks');
  await mkdir(out, { recursive: true });
  const L = lang === 'en' ? '' : `${lang} `;
  const mustRead = await page0Texts(LANGS.find((l) => l.lang === lang).file);
  const { context, page, log } = await openPage(browser, site, { ...base, ...READ_MODES[mode] });
  await page.goto(site.url);
  const cls = await page.locator('html').getAttribute('class');
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const step = base.viewport.height * 0.8;
  for (let y = 0; y < height; y += step) {
    await page.evaluate((y) => window.scrollTo(0, y), y);
    await sleep(mode === 'reduced-motion' ? 260 : 60);
  }
  await sleep(1100);
  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(300);
  await stitched(page, path.join(out, `${lang === 'en' ? '' : `${lang}-`}${mode}-${sizeName}.jpg`), base.viewport, mode === 'reduced-motion' ? 1100 : 250);

  // Every text must be there and visible.
  const problems = await page.evaluate((texts) => {
    const body = document.body.innerText.replace(/\s+/g, ' ');
    const missing = texts.filter((t) => !body.includes(t.replace(/\s+/g, ' ')));
    const faded = [...document.querySelectorAll('main p, main li, main h1, main h2, main h3, main dd, main dt, footer p')].filter((el) => {
      if (el.closest('.sr-only') || el.classList.contains('sr-only')) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none') return !el.closest('.intro__status');
      let o = 1;
      for (let n = el; n && n !== document.documentElement; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity);
      return cs.visibility === 'hidden' || o < 0.99 || el.getBoundingClientRect().height < 4;
    });
    const images = [...document.querySelectorAll('main img, footer img')].filter((img) => !(img.complete && img.naturalWidth > 0)).length;
    return { missing, faded: faded.map((el) => `${el.tagName}.${el.className}`.slice(0, 40)), images };
  }, mustRead);
  const film = await page.evaluate(() => document.querySelector('#film').offsetHeight / innerHeight);
  const expected = mode === 'no-javascript' ? !cls : /film-off/.test(cls ?? '');
  const plain = await page.evaluate(() => {
    const nav = document.querySelector('[data-film-nav]');
    return { nav: !!nav && getComputedStyle(nav).display !== 'none', bar: getComputedStyle(document.documentElement).scrollbarWidth };
  });
  record('fallbacks', `${L}${mode} ${sizeName}: no film buttons, and the scrollbar is the browser's own`, !plain.nav && plain.bar !== 'none', `scrollbar-width: ${plain.bar}`);
  record('fallbacks', `${L}${mode} ${sizeName}: all text readable, stills shown, no scrubbing`,
    expected && !problems.missing.length && !problems.faded.length && problems.images === 0 && film < 12 && log.errors.length === 0,
    [`${mustRead.length} texts, film is ${film.toFixed(1)} screens of normal flow`, problems.missing.length ? `missing: ${problems.missing.slice(0, 3).join(' / ')}` : '', problems.faded.length ? `not visible: ${problems.faded.slice(0, 4).join(', ')}` : '', problems.images ? `${problems.images} images not loaded` : '', log.errors.join(' | ')].filter(Boolean).join('; '));
  await context.close();
}

/** One tall picture of the whole page, made of viewport screenshots (a full-page capture resizes the window, which changes the layout). */
async function stitched(page, file, viewport, pause) {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const dpr = await page.evaluate(() => devicePixelRatio);
  const parts = [];
  for (let y = 0; y < height; y += viewport.height) {
    const top = Math.min(y, Math.max(0, height - viewport.height));
    await page.evaluate((y) => window.scrollTo(0, y), top);
    await sleep(pause);
    const png = await page.screenshot({ animations: 'disabled' });
    const skip = Math.round((y - top) * dpr);
    parts.push({ input: skip ? await sharp(png).extract({ left: 0, top: skip, width: Math.round(viewport.width * dpr), height: Math.round(viewport.height * dpr) - skip }).toBuffer() : png, left: 0, top: Math.round(y * dpr) });
  }
  await sharp({ create: { width: Math.round(viewport.width * dpr), height: Math.round(height * dpr), channels: 3, background: '#ff00ff' } }).composite(parts).jpeg({ quality: 82 }).toFile(file);
  await page.evaluate(() => window.scrollTo(0, 0));
}

/** Text the page must contain, taken from the built HTML itself (every paragraph, heading and list item). */
async function page0Texts(file = 'index.html') {
  const html = await readFile(path.join(DIST, file), 'utf8');
  const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  const texts = [];
  for (const m of html.matchAll(/<(h2|h3|dd|p class="(?:about__lead|about__body|desk__line|project__summary|rail__where|growing__lead|growing__stack|growing__title|growing__text|footer__roles|footer__note)")[^>]*>([\s\S]*?)<\/(?:h2|h3|dd|p)>/g)) {
    const text = strip(m[2]);
    if (text && !texts.includes(text)) texts.push(text);
  }
  return texts;
}

// ------------------------------------------------------------------ accessibility

async function checkA11y(browser, site, lang = 'en') {
  const out = path.join(OUT, lang === 'en' ? 'a11y' : `${lang}-a11y`);
  await mkdir(out, { recursive: true });
  const L = lang === 'en' ? '' : `${lang}: `;
  const dir = contents[lang].dir;
  const AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
  const summary = (violations) => violations.map((v) => `${v.id} x${v.nodes.length}: ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} [${(n.any[0]?.message ?? n.failureSummary ?? '').slice(0, 150)}]`).join(' / ')}`).join('; ');

  for (const [name, options] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['mobile', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
    // Everything visible at once: the reduced-motion page, scrolled through so that all blocks are revealed.
    {
      const { context, page } = await openPage(browser, site, { ...options, reducedMotion: 'reduce' });
      await page.goto(site.url);
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < height; y += options.viewport.height * 0.8) { await page.evaluate((y) => window.scrollTo(0, y), y); await sleep(200); }
      await sleep(1200);
      const res = await new AxeBuilder({ page }).withTags(AA).analyze();
      record('accessibility', `${L}axe WCAG A/AA, whole page as stills and text, ${name}`, res.violations.length === 0, summary(res.violations) || `${res.passes.length} rules passed`);
      const best = await new AxeBuilder({ page }).withTags(['best-practice']).analyze();
      record('accessibility', `${L}axe best practices, ${name}`, best.violations.length === 0, summary(best.violations));
      await context.close();
    }
    // The film itself: intro, and the page once the film is behind.
    {
      const { context, page, log } = await openPage(browser, site, options);
      await page.goto(site.url);
      await waitReady(page);
      await sleep(900); // the scroll hint fades in
      const top = await new AxeBuilder({ page }).withTags(AA).analyze();
      // axe scrolls elements into view while it works, which would start their reveal
      // and be measured half faded. So everything is revealed first.
      const from = await page.evaluate(() => document.querySelector('#content').getBoundingClientRect().top + scrollY);
      const to = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = from; y < to; y += options.viewport.height * 0.8) { await page.evaluate((y) => window.scrollTo(0, y), y); await sleep(220); }
      await settle(page, log, 1300);
      const end = await new AxeBuilder({ page }).withTags(AA).analyze();
      record('accessibility', `${L}axe WCAG A/AA, film mode at the intro and at the page, ${name}`, top.violations.length + end.violations.length === 0, summary([...top.violations, ...end.violations]));
      await context.close();
    }
  }

  // Structure: one h1, no skipped heading level, alt text everywhere.
  {
    const { context, page } = await openPage(browser, site, { viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
    await page.goto(site.url);
    const s = await page.evaluate(() => ({
      headings: [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h) => [Number(h.tagName[1]), (h.getAttribute('aria-label') ?? h.textContent).trim().slice(0, 40)]),
      noAlt: [...document.querySelectorAll('img')].filter((i) => !(i.getAttribute('alt') ?? '').trim()).map((i) => i.currentSrc || i.src),
      images: document.querySelectorAll('img').length,
      canvas: document.querySelector('canvas')?.getAttribute('aria-label') ?? '',
      canvasRole: document.querySelector('canvas')?.getAttribute('role') ?? '',
      lang: document.documentElement.lang,
      dir: document.documentElement.dir || 'ltr',
      filmDir: document.querySelector('#film')?.getAttribute('dir') ?? '',
      pageDir: document.querySelector('main > .page')?.getAttribute('dir') ?? '',
      alternates: [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => l.hreflang).sort().join(' '),
      switcher: [...document.querySelectorAll('.langs--footer a[hreflang]')].map((a) => `${a.hreflang}:${a.getAttribute('href')}`).join(' '),
      current: document.querySelector('.langs--footer [aria-current="page"]')?.getAttribute('lang') ?? '',
      landmarks: { main: document.querySelectorAll('main').length, footer: document.querySelectorAll('footer').length },
    }));
    const jumps = s.headings.filter(([level], i) => i > 0 && level > s.headings[i - 1][0] + 1).map(([level, text]) => `h${level} "${text}"`);
    const h1 = s.headings.filter(([level]) => level === 1);
    record('accessibility', `${L}one h1, heading levels in order`, h1.length === 1 && s.headings[0][0] === 1 && jumps.length === 0, `${s.headings.length} headings, h1 "${h1[0]?.[1]}"${jumps.length ? `, jumps at ${jumps.join(', ')}` : ''}`);
    record('accessibility', `${L}every image has alt text, the canvas has a label`, s.noAlt.length === 0 && s.canvasRole === 'img' && s.canvas.length > 20, `${s.images} images; canvas: "${s.canvas.slice(0, 70)}"`);
    record('accessibility', `${L}language, direction and landmarks`, s.lang === lang && s.dir === dir && s.pageDir === dir && s.landmarks.main === 1 && s.landmarks.footer === 1,
      `lang=${s.lang} dir=${s.dir}, page dir=${s.pageDir}, film dir=${s.filmDir || 'inherited'}`);
    const others = LANGS.filter((l) => l.lang !== lang).map((l) => `${l.lang}:${l.href}`).join(' ');
    record('accessibility', `${L}the other languages are linked, this one is marked as current`, s.alternates === 'ar en tr x-default' && s.switcher === others && s.current === lang,
      `alternates ${s.alternates}; links ${s.switcher}; current ${s.current}`);
    await writeFile(path.join(out, 'headings.txt'), s.headings.map(([level, text]) => `${'  '.repeat(level - 1)}h${level} ${text}`).join('\n'));
    await context.close();
  }

  // Keyboard: skip link first, it leaves the film, every link shows a focus ring.
  {
    const { context, page, log } = await openPage(browser, site, { viewport: { width: 1440, height: 900 } });
    await page.goto(site.url);
    await waitReady(page);
    await page.keyboard.press('Tab');
    const firstStop = await page.evaluate(() => {
      const el = document.activeElement;
      const r = el.getBoundingClientRect();
      return { text: el.textContent.trim(), skip: el.matches('[data-skip-film]'), onScreen: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.width > 20 };
    });
    await page.screenshot({ path: path.join(out, 'keyboard-1-skip-link.png') });
    await page.keyboard.press('Enter');
    await settle(page, log, 900);
    const after = await page.evaluate(() => {
      const target = document.querySelector('#learning');
      return { top: Math.round(target.getBoundingClientRect().top), focus: document.activeElement?.id || document.activeElement?.tagName };
    });
    await page.screenshot({ path: path.join(out, 'keyboard-2-after-skip.png') });
    record('accessibility', `${L}keyboard: first Tab is a visible skip link that leaves the film`, firstStop.skip && firstStop.onScreen && Math.abs(after.top) < 4 && after.focus === 'learning-title',
      `"${firstStop.text}", lands ${after.top}px from the top of Learning, focus on ${after.focus}`);

    // (The copy of the page on the laptop screen in the film is not counted: it is inert, a picture of the page.)
    const expected = await page.evaluate(() => [...document.querySelectorAll('main > .page a[href], .footer a[href]')].length);
    const stops = [];
    for (let i = 0; i < expected + 6; i++) {
      await page.keyboard.press('Tab');
      await sleep(140);
      const stop = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return {
          text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50),
          ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2,
          onScreen: r.bottom > 0 && r.top < innerHeight && r.width > 0,
          inPage: !!el.closest('.page, .footer'),
        };
      });
      if (!stop) break;
      if (stops.length && stop.text === stops[0].text && stops.length >= expected) break;
      stops.push(stop);
      if (stops.length === 3) await page.screenshot({ path: path.join(out, 'keyboard-3-focus-ring.png') });
    }
    const inPage = stops.filter((s) => s.inPage);
    const bad = inPage.filter((s) => !s.ring || !s.onScreen);
    record('accessibility', `${L}keyboard: every link is reachable, on screen and has a focus ring`, inPage.length === expected && bad.length === 0,
      `${inPage.length} of ${expected} links reached${bad.length ? `, problems: ${bad.map((b) => b.text).join(', ')}` : ''}`);
    await writeFile(path.join(out, 'tab-order.txt'), stops.map((s, i) => `${i + 1}. ${s.text}`).join('\n'));

    // Back to top from the footer.
    await page.locator('.footer__top').focus();
    await page.keyboard.press('Enter');
    await settle(page, log, 900);
    const y = await page.evaluate(() => scrollY);
    record('accessibility', `${L}keyboard: "back to top" returns to the start of the film`, y === 0, `scrollY ${y}`);
    await context.close();
  }
}

// ------------------------------------------------------------------ the page after the film, and the footer

/** Her figure in the footer picture (master-arms-crossed), as a share of the image: [x0, y0, x1, y1]. */
const FOOTER_FIGURE = [0.375, 0.06, 0.625, 1];

/**
 * The motion on the page (src/motion.ts) must end on the page as written, and the footer
 * must end lit, with her name beside her: off her figure and readable on the wall.
 */
async function checkPage(browser, site, { lang = 'en', label, dir, options }) {
  const out = path.join(OUT, dir);
  await mkdir(out, { recursive: true });
  const { context, page, log } = await openPage(browser, site, options);
  await page.goto(site.free);
  await waitReady(page);
  // Down through the page at reading pace, so that every effect starts where it should.
  const from = await page.evaluate(() => document.querySelector('main > .page').getBoundingClientRect().top + scrollY);
  const to = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const vh = options.viewport.height;
  for (let y = from; y < to; y += vh * 0.45) { await page.evaluate((y) => window.scrollTo(0, y), y); await sleep(160); }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await settle(page, log, 2200);
  await page.screenshot({ path: path.join(out, `${lang}-footer.png`) });

  const end = await page.evaluate(() => {
    const moved = (el) => { const t = getComputedStyle(el).transform; return t !== 'none' && t !== 'matrix(1, 0, 0, 1, 0, 0)'; };
    const opacity = (el) => { let o = 1; for (let n = el; n && n !== document.documentElement; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity); return o; };
    const photo = document.querySelector('[data-footer-photo]');
    const filter = getComputedStyle(photo).filter;
    return {
      lines: document.querySelectorAll('main > .page .split-line').length,
      words: document.querySelectorAll('main > .page .split-word').length,
      left: [
        ...[...document.querySelectorAll('main > .page .split-line, .footer__line > span')].filter(moved).map((el) => `moved: ${el.textContent.slice(0, 24)}`),
        ...[...document.querySelectorAll('main > .page .split-word, .project__tech > *, .skills__list > *, .contact__links > *, .footer__roles')].filter((el) => opacity(el) < 0.99).map((el) => `faded: ${el.textContent.trim().slice(0, 24)}`),
        ...[...document.querySelectorAll('main > .page [data-rail]')].filter((r) => parseFloat(getComputedStyle(r).getPropertyValue('--rail-fill') || '0') < 0.999).map(() => 'a rail is not drawn to its end'),
      ],
      lit: filter === 'none' || /^brightness\(1\) saturate\(1\)$/.test(filter),
      filter,
    };
  });
  record(label, 'the page motion ends on the page as written, the footer ends lit', end.left.length === 0 && end.lit && end.lines > 3 && end.words > 5,
    end.left.slice(0, 5).join('; ') || `${end.lines} heading lines, ${end.words} words, picture ${end.filter}`);

  // Her name and roles: off her figure, and readable on the picture behind them.
  const geo = await page.evaluate(() => {
    const img = document.querySelector('[data-footer-photo]');
    const r = img.getBoundingClientRect();
    const texts = [...document.querySelectorAll('.footer__line > span, .footer__roles')].map((el) => {
      const b = el.getBoundingClientRect();
      return { text: el.textContent.trim(), big: !el.matches('.footer__roles'), color: getComputedStyle(el).color, box: { left: b.left, top: b.top, right: b.right, bottom: b.bottom } };
    });
    return { img: { left: r.left, top: r.top, width: r.width, height: r.height, nw: img.naturalWidth, nh: img.naturalHeight, pos: getComputedStyle(img).objectPosition }, texts, vw: innerWidth, vh: innerHeight };
  });
  const { img } = geo;
  // object-fit: cover, placed at its object-position.
  const scale = Math.max(img.width / img.nw, img.height / img.nh);
  const [px, py] = img.pos.split(' ').map((v) => parseFloat(v) / 100);
  const ox = img.left + (img.width - img.nw * scale) * px;
  const oy = img.top + (img.height - img.nh * scale) * py;
  const figure = {
    left: ox + FOOTER_FIGURE[0] * img.nw * scale, top: oy + FOOTER_FIGURE[1] * img.nh * scale,
    right: ox + FOOTER_FIGURE[2] * img.nw * scale, bottom: oy + FOOTER_FIGURE[3] * img.nh * scale,
  };
  const on = geo.texts.filter((t) => overlap(t.box, figure)).map((t) => t.text);
  record(label, 'footer: her name and roles stay off her figure', on.length === 0 && geo.texts.length === 3, on.join(', ') || `${geo.texts.length} texts clear of her`);

  const hide = await page.addStyleTag({ content: '.footer__sign { visibility: hidden !important; }' });
  const png = await page.screenshot({ animations: 'disabled' });
  await hide.evaluate((el) => el.remove());
  const dpr = await page.evaluate(() => devicePixelRatio);
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const weak = [];
  const seen = [];
  for (const t of geo.texts) {
    const ink = luminance(...parseRgb(t.color));
    const ratios = [];
    const b = t.box;
    for (let y = Math.max(0, Math.round(b.top * dpr)); y < Math.min(info.height, Math.round(b.bottom * dpr)); y += 2) {
      for (let x = Math.max(0, Math.round(b.left * dpr)); x < Math.min(info.width, Math.round(b.right * dpr)); x += 2) {
        const i = (y * info.width + x) * 3;
        ratios.push(contrast(ink, luminance(data[i], data[i + 1], data[i + 2])));
      }
    }
    ratios.sort((a, b) => a - b);
    const ratio = ratios[Math.floor(ratios.length * 0.02)] ?? 0;
    seen.push(`${t.text.slice(0, 18)} ${ratio.toFixed(1)}`);
    // Her name is large text (3:1); the roles are small (4.5:1).
    if (ratio < (t.big ? 3 : 4.5)) weak.push(`${t.text} ${ratio.toFixed(2)}:1`);
  }
  record(label, 'footer: her name and roles reach AA contrast on the picture behind them', weak.length === 0 && seen.length === 3, weak.join('; ') || seen.join(', '));
  record(label, 'no console errors', log.errors.length === 0, log.errors.slice(0, 4).join(' | '));
  await context.close();
}

// ------------------------------------------------------------------ static facts

async function dirSize(dir) {
  let total = 0, files = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) { const sub = await dirSize(p); total += sub.total; files += sub.files; }
    else { total += (await stat(p)).size; files++; }
  }
  return { total, files };
}

async function checkStatic(site, manifest) {
  const robots = await readFile(path.join(DIST, 'robots.txt'), 'utf8').catch(() => '');
  const { NOT_PUBLIC_YET } = await import('../site.config.ts');
  const blocksAll = /User-agent: \*\s+Disallow: \/\s*$/m.test(robots);
  const forbidden = [/\+?\d[\d ()-]{8,}\d/, /date of birth|born on|marital|nationality|\bGPA\b|grade point|referee|signature/i];
  for (const { lang, file } of LANGS) {
    const html = await readFile(path.join(DIST, file), 'utf8');
    const hasMeta = /<meta name="robots" content="noindex, nofollow">/.test(html);
    record('build', `${file}: NOT_PUBLIC_YET=${NOT_PUBLIC_YET}, robots meta and robots.txt agree`, NOT_PUBLIC_YET ? hasMeta && blocksAll : !hasMeta && !blocksAll, robots.trim().replace(/\n/g, ' / '));

    const absolute = [...html.matchAll(/(?:src|href|srcset)="([^"]+)"/g)].map((m) => m[1]).filter((u) => u.startsWith('/') && !u.startsWith('//'));
    record('build', `${file} uses relative paths only`, absolute.length === 0, absolute.join(', '));

    const remote = [...html.matchAll(/<(?:script|link|img|source|iframe)[^>]+(?:src|href|srcset)="(https?:)?\/\/[^"]+"/g)].map((m) => m[0].slice(0, 80));
    record('build', `${file}: no script, style, font or image from another host`, remote.length === 0, remote.join(', '));

    const text = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ');
    const hits = forbidden.flatMap((re) => text.match(re) ?? []);
    record('build', `${file}: no phone number or other private data in the page text`, hits.length === 0, hits.join(', '));

    const head = html.match(/<html[^>]*>/)?.[0] ?? '';
    const c = contents[lang];
    record('build', `${file}: <html lang="${lang}"${c.dir === 'rtl' ? ' dir="rtl"' : ''}>`, head.includes(`lang="${lang}"`) && (c.dir === 'rtl') === head.includes('dir="rtl"'), head);
  }

  const has = async (rel) => stat(path.join(DIST, rel)).then(() => true, () => false);
  record('build', 'dist has .nojekyll and no source footage', (await has('.nojekyll')) && !(await has('source')) && !(await has('video')), '');

  const d = await dirSize(path.join(DIST, 'film', manifest.desktop.dir));
  const m = await dirSize(path.join(DIST, 'film', manifest.mobile.dir));
  const stills = await dirSize(path.join(DIST, 'film', 'stills'));
  const all = await dirSize(DIST);
  record('build', 'desktop frame set within budget', d.total <= 35e6, `${(d.total / 1e6).toFixed(2)} MB in ${d.files} frames (limit 35 MB)`);
  record('build', 'mobile frame set within budget', m.total <= 12e6, `${(m.total / 1e6).toFixed(2)} MB in ${m.files} frames (limit 12 MB)`);
  info(`stills ${(stills.total / 1e6).toFixed(2)} MB, whole dist/ ${(all.total / 1e6).toFixed(2)} MB in ${all.files} files`);
  return { desktop: d, mobile: m, stills, all };
}

// ------------------------------------------------------------------ run

async function main() {
  try { await stat(path.join(DIST, 'index.html')); } catch { console.error('dist/ is missing. Run "npm run build" first.'); process.exit(2); }
  if (!only) await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });

  const manifest = JSON.parse(await readFile(path.join(DIST, 'film', 'manifest.json'), 'utf8'));
  const crop = JSON.parse(await readFile(path.join(ROOT, 'scripts', 'mobile-crop.json'), 'utf8'));
  const site = await startServer();
  console.log(`\nServing dist/ at ${site.url}\n`);

  const sizes = await checkStatic(site, manifest);
  const chrome = await chromium.launch();
  const safari = await webkit.launch();
  const film = {};
  try {
    const desktop = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
    const phone = {
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    };
    // Touch swipes need Chromium's DevTools protocol, so the touch runs use Chromium's phone mode.
    const chromePhone = { ...phone, deviceScaleFactor: 2, userAgent: undefined };
    if (wants('desktop')) {
      film.desktop = await checkFilm(chrome, site, manifest, crop, { label: 'desktop 1440x900 (Chromium)', dir: 'desktop-1440x900', options: desktop, dpr: 1 });
      await checkStops(chrome, site, { label: 'stops, desktop 1440x900, wheel (Chromium)', dir: 'desktop-1440x900', options: desktop, input: 'wheel' });
    }
    if (wants('mobile')) {
      film.mobile = await checkFilm(safari, site, manifest, crop, { label: 'mobile 390x844 (WebKit)', dir: 'mobile-390x844', options: phone, dpr: 3 });
      await checkStops(chrome, site, { label: 'stops, mobile 390x844, touch (Chromium)', dir: 'mobile-390x844', options: chromePhone, input: 'touch' });
    }
    if (wants('cross')) {
      film.desktopWebkit = await checkFilm(safari, site, manifest, crop, { label: 'desktop 1440x900 (WebKit)', dir: 'desktop-1440x900-webkit', options: desktop, dpr: 1 });
      film.mobileChromium = await checkFilm(chrome, site, manifest, crop, { label: 'mobile 390x844 (Chromium)', dir: 'mobile-390x844-chromium', options: { ...phone, deviceScaleFactor: 2, userAgent: undefined }, dpr: 2 });
      // What Safari on an iPhone 15 really shows while its address bar and toolbar are visible.
      film.mobileBars = await checkFilm(safari, site, manifest, crop, { label: 'mobile 393x659, Safari bars visible (WebKit)', dir: 'mobile-393x659', options: { ...phone, viewport: { width: 393, height: 659 } }, dpr: 3 });
      await checkStops(safari, site, { label: 'stops, desktop 1440x900, keys (WebKit)', dir: 'desktop-1440x900-webkit', options: desktop, input: 'keys' });
      await checkStops(chrome, site, { label: 'stops, mobile 393x659, touch (Chromium)', dir: 'mobile-393x659', options: { ...chromePhone, viewport: { width: 393, height: 659 } }, input: 'touch' });
      await checkStops(safari, site, { label: 'stops, mobile 393x659, keys (WebKit)', dir: 'mobile-393x659', options: { ...phone, viewport: { width: 393, height: 659 } }, input: 'keys' });
    }
    if (wants('buttons')) {
      await checkButtons(chrome, site, crop, { label: 'buttons, desktop 1440x900, mouse and keyboard (Chromium)', dir: 'desktop-1440x900', options: desktop, keyboard: true });
      await checkButtons(chrome, site, crop, { label: 'buttons, mobile 390x844, taps (Chromium)', dir: 'mobile-390x844', options: chromePhone, tap: true });
      await checkButtons(safari, site, crop, { label: 'buttons, desktop 1440x900, mouse (WebKit)', dir: 'desktop-1440x900-webkit', options: desktop });
      await checkButtons(safari, site, crop, { label: 'buttons, mobile 393x659, taps (WebKit)', dir: 'mobile-393x659', options: { ...phone, viewport: { width: 393, height: 659 } }, tap: true });
      await checkButtons(chrome, site, crop, { label: 'buttons, small phone 320x568, taps (Chromium)', dir: 'mobile-320x568', options: { ...chromePhone, viewport: { width: 320, height: 568 } }, tap: true });
    }
    if (wants('fallbacks')) await checkFallbacks(chrome, site, manifest);
    if (wants('a11y')) await checkA11y(chrome, site);
    if (wants('page')) {
      for (const { lang } of LANGS) {
        await checkPage(chrome, forLang(site, lang), { lang, label: `page and footer, ${lang}, desktop 1440x900 (Chromium)`, dir: 'desktop-1440x900', options: desktop });
        await checkPage(safari, forLang(site, lang), { lang, label: `page and footer, ${lang}, mobile 390x844 (WebKit)`, dir: 'mobile-390x844', options: phone });
      }
    }
    if (wants('i18n')) {
      for (const lang of ['ar', 'tr']) {
        const s = forLang(site, lang);
        film[`desktop-${lang}`] = await checkFilm(chrome, s, manifest, crop, { label: `${lang}, desktop 1440x900 (Chromium)`, dir: `${lang}-desktop-1440x900`, options: desktop, dpr: 1 });
        film[`mobile-${lang}`] = await checkFilm(safari, s, manifest, crop, { label: `${lang}, mobile 390x844 (WebKit)`, dir: `${lang}-mobile-390x844`, options: phone, dpr: 3 });
        await checkButtons(chrome, s, crop, { lang, label: `${lang}, buttons, desktop 1440x900, mouse and keyboard (Chromium)`, dir: `${lang}-desktop-1440x900`, options: desktop, keyboard: true });
        await checkButtons(safari, s, crop, { lang, label: `${lang}, buttons, mobile 393x659, taps (WebKit)`, dir: `${lang}-mobile-393x659`, options: { ...phone, viewport: { width: 393, height: 659 } }, tap: true });
        await checkReadable(chrome, s, { lang, sizeName: 'desktop', base: desktop, mode: 'reduced-motion' });
        await checkReadable(chrome, s, { lang, sizeName: 'mobile', base: chromePhone, mode: 'no-javascript' });
        await checkA11y(chrome, s, lang);
      }
    }
  } finally {
    await chrome.close();
    await safari.close();
    site.server.close();
  }

  const notFound = [...new Set(site.missing)];
  record('build', `served from ${SUB}: nothing was requested outside the sub-path`, notFound.length === 0, notFound.slice(0, 5).join(', '));

  const failed = results.filter((r) => !r.ok);
  await writeFile(path.join(OUT, `report${only ? `-${only}` : ''}.json`), JSON.stringify({ when: new Date().toISOString(), sizes, film: Object.fromEntries(Object.entries(film).map(([k, v]) => [k, { scrollLengthVh: Math.round(v.plan.end), bytesBeforeUnlock: v.beforeBytes }])), results }, null, 2));
  console.log(`\n${results.length - failed.length} of ${results.length} checks passed. Screenshots and report: checks/\n`);
  if (failed.length) {
    for (const f of failed) console.log(` FAIL  ${f.group} · ${f.name}  (${f.detail})`);
    process.exit(1);
  }
}

await main();
