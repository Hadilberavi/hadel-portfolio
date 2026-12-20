#!/usr/bin/env node
// Turns the clips in source/video/ into numbered WebP frames for the scroll film.
//
//   npm run frames                  extract every clip that exists
//   npm run frames -- 02-step-aside extract only the named scenes, keep the rest
//   npm run frames -- --manifest    extract nothing, only rebuild stills and manifest.json
//
// ffmpeg decodes the clips. sharp encodes the frames, because not every ffmpeg
// build includes a WebP encoder. Output goes to public/film/ together with
// manifest.json, which is the only thing the site reads to know what exists.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { scenes, desktop, mobile, budgets, SOURCE_DIR, OUT_DIR } from './film.config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = (...p) => path.join(ROOT, SOURCE_DIR, ...p);
const out = (...p) => path.join(ROOT, OUT_DIR, ...p);
const only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const manifestOnly = process.argv.includes('--manifest');

const W = desktop.width;
const H = desktop.height;
const FRAME_BYTES = W * H * 3;

// ---------------------------------------------------------------- helpers

function need(bin) {
  const r = spawnSync(bin, ['-version']);
  if (r.error) {
    console.error(`\n${bin} was not found. Install it first, for example: brew install ffmpeg\n`);
    process.exit(1);
  }
}

function probe(file) {
  const r = spawnSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-count_frames',
    '-show_entries', 'stream=width,height,nb_read_frames,r_frame_rate',
    '-of', 'json', file,
  ]);
  const s = JSON.parse(r.stdout.toString()).streams[0];
  const [a, b] = s.r_frame_rate.split('/').map(Number);
  return { width: s.width, height: s.height, frames: Number(s.nb_read_frames), fps: a / (b || 1) };
}

/** Evenly spaced source frame indices that always include the first and the last frame. */
function pickFrames(total, max) {
  let k = Math.min(total, max);
  if (k % 2 === 0) k -= 1;
  if (k < 2) return [0];
  return Array.from({ length: k }, (_, i) => Math.round((i * (total - 1)) / (k - 1)));
}

/** Streams raw RGB frames out of ffmpeg and calls `onFrame` for the wanted ones. */
async function readFrames(file, wanted, onFrame) {
  const want = new Map(wanted.map((n, i) => [n, i]));
  const ff = spawn('ffmpeg', [
    '-v', 'error', '-i', file, '-an',
    '-vf', `scale=${W}:${H}:flags=lanczos`,
    '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  let errors = '';
  ff.stderr.on('data', (d) => { errors += d; });

  let index = 0;
  let filled = 0;
  let buf = want.has(0) ? Buffer.allocUnsafe(FRAME_BYTES) : null;
  const last = Math.max(...wanted);

  for await (const chunk of ff.stdout) {
    let at = 0;
    while (at < chunk.length) {
      const take = Math.min(FRAME_BYTES - filled, chunk.length - at);
      if (buf) chunk.copy(buf, filled, at, at + take);
      filled += take;
      at += take;
      if (filled === FRAME_BYTES) {
        if (buf) await onFrame(buf, want.get(index), index);
        index += 1;
        filled = 0;
        buf = want.has(index) ? Buffer.allocUnsafe(FRAME_BYTES) : null;
      }
    }
    if (index > last) break;
  }
  ff.kill();
  // ffmpeg complains about the closed pipe when we stop early. Only a short read is a real error.
  if (index <= last) throw new Error(`ffmpeg stopped after ${index} frames of ${path.basename(file)}\n${errors}`);
}

/** Runs async jobs with a fixed number in flight. `add` waits when the pool is full. */
function pool(size) {
  const running = new Set();
  return {
    async add(job) {
      while (running.size >= size) await Promise.race(running);
      const p = job().finally(() => running.delete(p));
      running.add(p);
    },
    async drain() {
      await Promise.all(running);
    },
  };
}

const raw = (buf) => sharp(buf, { raw: { width: W, height: H, channels: 3 } });
const webp = (img, quality) => img.webp({ quality, effort: 4, smartSubsample: true }).toBuffer();
const pad = (n) => String(n + 1).padStart(4, '0');

// ---------------------------------------------------------------- mobile crop

const crop = JSON.parse(await fs.readFile(path.join(ROOT, 'scripts/mobile-crop.json'), 'utf8'));
const CROP_W = Math.round((H * crop.aspect[0]) / crop.aspect[1] / 2) * 2;
const [MW, MH] = crop.output;

function cxAt(id, t) {
  const keys = crop.scenes[id] ?? [{ t: 0, cx: 0.5 }, { t: 1, cx: 0.5 }];
  if (t <= keys[0].t) return keys[0].cx;
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i].t) {
      const a = keys[i - 1];
      const b = keys[i];
      return a.cx + ((b.cx - a.cx) * (t - a.t)) / (b.t - a.t || 1);
    }
  }
  return keys[keys.length - 1].cx;
}

/** Crop centres for a list of clip positions, smoothed so the window glides. */
function cropPath(id, ts) {
  const rawCx = ts.map((t) => cxAt(id, t));
  return rawCx.map((_, i) => {
    const r = Math.min(4, i, rawCx.length - 1 - i); // shrink at the ends so they stay exact
    let sum = 0;
    for (let j = i - r; j <= i + r; j++) sum += rawCx[j];
    return sum / (2 * r + 1);
  });
}

const cropLeft = (cx) => Math.max(0, Math.min(W - CROP_W, Math.round(cx * W - CROP_W / 2)));
const mobileOf = (buf, cx) => raw(buf).extract({ left: cropLeft(cx), top: 0, width: CROP_W, height: H }).resize(MW, MH);

// ---------------------------------------------------------------- colour

/**
 * The colour the page should have behind this frame: the backdrop at the edges.
 * Patches along the top and the upper sides are sorted by brightness and the
 * middle third is averaged, so a shoulder or a desk at the edge is ignored.
 */
async function edgeColour(img) {
  const w = 96;
  const h = 96;
  const px = await img.clone().resize(w, h, { fit: 'fill' }).raw().toBuffer();
  const patches = [];
  const patch = (x0, y0, x1, y1) => {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * 3;
        r += px[i]; g += px[i + 1]; b += px[i + 2]; n++;
      }
    }
    patches.push([r / n, g / n, b / n]);
  };
  for (let i = 0; i < 12; i++) patch(4 + i * 7, 0, 4 + (i + 1) * 7, 4);
  for (let i = 0; i < 6; i++) {
    patch(0, 4 + i * 9, 3, 4 + (i + 1) * 9);
    patch(w - 3, 4 + i * 9, w, 4 + (i + 1) * 9);
  }
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  patches.sort((a, b) => lum(a) - lum(b));
  const mid = patches.slice(8, 16);
  return [0, 1, 2].map((c) => mid.reduce((s, p) => s + p[c], 0) / mid.length);
}

function smoothColours(list) {
  return list.map((_, i) => {
    const r = Math.min(2, i, list.length - 1 - i);
    const acc = [0, 0, 0];
    for (let j = i - r; j <= i + r; j++) for (let c = 0; c < 3; c++) acc[c] += list[j][c];
    return acc.map((v) => v / (2 * r + 1));
  });
}

const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

/**
 * Finds the white laptop screen on a frame and returns the largest rectangle
 * that is inside it on every side, as fractions of the frame.
 */
function measureScreen(buf) {
  const luma = (x, y) => {
    const i = (y * W + x) * 3;
    return 0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2];
  };
  // Seed: centre of the bright, colourless pixels.
  let sx = 0, sy = 0, n = 0;
  for (let y = 0; y < H; y += 8) {
    for (let x = 0; x < W; x += 8) {
      const i = (y * W + x) * 3;
      const r = buf[i], g = buf[i + 1], b = buf[i + 2];
      if (r > 208 && g > 208 && b > 208 && Math.abs(r - b) < 16) { sx += x; sy += y; n++; }
    }
  }
  if (!n) return null;
  const cx = Math.round(sx / n);
  const cy = Math.round(sy / n);
  const edge = 150; // the bezel is black, so brightness falls well below this
  const walk = (x, y, dx, dy) => {
    while (x > 0 && y > 0 && x < W - 1 && y < H - 1 && luma(x, y) > edge) { x += dx; y += dy; }
    return dx ? x : y;
  };
  // First pass from the seed, then scan a grid inside that box and keep the tightest side.
  let x0 = walk(cx, cy, -1, 0), x1 = walk(cx, cy, 1, 0), y0 = walk(cx, cy, 0, -1), y1 = walk(cx, cy, 0, 1);
  const rows = [0.12, 0.3, 0.5, 0.7, 0.88].map((f) => Math.round(y0 + (y1 - y0) * f));
  const cols = [0.08, 0.25, 0.42, 0.5, 0.58, 0.75, 0.92].map((f) => Math.round(x0 + (x1 - x0) * f));
  const L = Math.max(...rows.map((y) => walk(cx, y, -1, 0)));
  const R = Math.min(...rows.map((y) => walk(cx, y, 1, 0)));
  const T = Math.max(...cols.map((x) => walk(x, cy, 0, -1)));
  const B = Math.min(...cols.map((x) => walk(x, cy, 0, 1)));
  const inset = 6;
  return { x0: (L + inset) / W, y0: (T + inset) / H, x1: (R - inset) / W, y1: (B - inset) / H };
}

/**
 * The outline of the laptop screen, for showing the page on it.
 * `quad` are its four corners (top left, top right, bottom right, bottom left) as
 * fractions of the frame: straight lines fitted to its edges, so the notch and the
 * rounded corners do not pull them. `matte` is the screen itself, pixel by pixel
 * (1 inside, 0 outside, soft at the edge): the film cuts this shape out of the picture.
 */
function traceScreen(buf) {
  const luma = (x, y) => {
    const i = (y * W + x) * 3;
    return 0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2];
  };
  const inner = measureScreen(buf);
  if (!inner) return null;
  const edge = 150;
  const cx = Math.round(((inner.x0 + inner.x1) / 2) * W);
  const cy = Math.round(((inner.y0 + inner.y1) / 2) * H);
  const walk = (x, y, dx, dy) => {
    while (x > 0 && y > 0 && x < W - 1 && y < H - 1 && luma(x, y) > edge) { x += dx; y += dy; }
    return dx ? x : y;
  };
  // Least squares through the edge points, then again without the points that are off (notch, corners).
  const fit = (pts) => {
    let use = pts;
    let a = 0, b = 0;
    for (let pass = 0; pass < 4; pass++) {
      const n = use.length;
      const mt = use.reduce((v, p) => v + p[0], 0) / n;
      const mv = use.reduce((v, p) => v + p[1], 0) / n;
      const den = use.reduce((v, p) => v + (p[0] - mt) ** 2, 0) || 1;
      b = use.reduce((v, p) => v + (p[0] - mt) * (p[1] - mv), 0) / den;
      a = mv - b * mt;
      const near = pts.filter((p) => Math.abs(a + b * p[0] - p[1]) <= 1.5);
      if (near.length < 8 || near.length === use.length) break;
      use = near;
    }
    return { a, b };
  };
  const span = (from, to, n) => Array.from({ length: n }, (_, i) => Math.round(from + ((to - from) * (i + 0.5)) / n));
  const xs = span(inner.x0 * W, inner.x1 * W, 60);
  const ys = span(inner.y0 * H, inner.y1 * H, 60);
  // Each line as value = a + b * (position along the edge). The edge lies between the last bright pixel and the first dark one.
  const top = fit(xs.map((x) => [x, walk(x, cy, 0, -1) + 1]));
  const bottom = fit(xs.map((x) => [x, walk(x, cy, 0, 1)]));
  const left = fit(ys.map((y) => [y, walk(cx, y, -1, 0) + 1]));
  const right = fit(ys.map((y) => [y, walk(cx, y, 1, 0)]));
  // Corner: y = h.a + h.b x and x = v.a + v.b y.
  const meet = (h, v) => {
    const y = (h.a + h.b * v.a) / (1 - h.b * v.b);
    return [v.a + v.b * y, y];
  };
  const quad = [meet(top, left), meet(top, right), meet(bottom, right), meet(bottom, left)];

  // Matte: the bright pixels connected to the middle of the screen, kept inside the outline.
  const inside = (x, y) => quad.every((p, i) => {
    const q = quad[(i + 1) % 4];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / len >= -2;
  });
  const mask = new Uint8Array(W * H);
  const stack = [cx, cy];
  mask[cy * W + cx] = 1;
  while (stack.length) {
    const y = stack.pop();
    const x = stack.pop();
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || mask[ny * W + nx]) continue;
      if (luma(nx, ny) <= edge || !inside(nx, ny)) continue;
      mask[ny * W + nx] = 1;
      stack.push(nx, ny);
    }
  }
  // Soft edge: each pixel becomes the share of its 3x3 neighbourhood that is screen.
  const matte = Buffer.alloc(W * H * 4, 255);
  let area = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < W && yy < H) sum += mask[yy * W + xx];
        }
      }
      matte[(y * W + x) * 4 + 3] = Math.round((sum / 9) * 255);
      area += mask[y * W + x];
    }
  }
  return { inner, quad: quad.map(([x, y]) => [x / W, y / H]), matte, area };
}

// ---------------------------------------------------------------- quality

/** Picks the WebP quality whose average size over the samples is closest to the target. */
async function tune(samples, target, [lo, hi]) {
  let best = { q: lo, size: Infinity };
  for (let i = 0; i < 6 && lo <= hi; i++) {
    const q = Math.round((lo + hi) / 2);
    const sizes = await Promise.all(samples.map((s) => webp(s(), q).then((b) => b.length)));
    const size = sizes.reduce((a, b) => a + b, 0) / sizes.length;
    if (Math.abs(size - target) < Math.abs(best.size - target)) best = { q, size };
    if (size > target) hi = q - 1;
    else lo = q + 1;
  }
  return best.q;
}

// ---------------------------------------------------------------- one scene

async function extractScene(scene) {
  const file = src('video', `${scene.id}.mp4`);
  const info = probe(file);
  if (Math.abs(info.width / info.height - W / H) > 0.01) {
    throw new Error(`${scene.id}: expected a 16:9 clip, got ${info.width}x${info.height}`);
  }
  const picked = pickFrames(info.frames, desktop.maxFrames);
  const ts = picked.map((n) => n / Math.max(1, info.frames - 1));
  const mobilePicked = picked.filter((_, i) => i % 2 === 0);
  const cxs = cropPath(scene.id, ts.filter((_, i) => i % 2 === 0));

  // Quality: tune on six frames spread over the clip.
  const sampleIdx = [0.04, 0.22, 0.4, 0.58, 0.76, 0.96].map((f) => Math.round(f * (mobilePicked.length - 1)));
  const samples = [];
  await readFrames(file, sampleIdx.map((i) => mobilePicked[i]), async (buf, k) => samples.push({ buf, cx: cxs[sampleIdx[k]] }));
  const qd = await tune(samples.map((s) => () => raw(s.buf)), desktop.targetBytes, desktop.quality);
  const qm = await tune(samples.map((s) => () => mobileOf(s.buf, s.cx)), mobile.targetBytes, mobile.quality);

  const dirD = out(desktop.dir, scene.id);
  const dirM = out(mobile.dir, scene.id);
  await fs.rm(dirD, { recursive: true, force: true });
  await fs.rm(dirM, { recursive: true, force: true });
  await fs.mkdir(dirD, { recursive: true });
  await fs.mkdir(dirM, { recursive: true });

  const d = { frames: picked.length, bytes: 0, quality: qd, bg: [] };
  const m = { frames: mobilePicked.length, bytes: 0, quality: qm, bg: [] };
  let lastFrame = null;
  const jobs = pool(Math.max(2, Math.min(8, os.availableParallelism() - 1)));

  await readFrames(file, picked, async (buf, k) => {
    if (k === picked.length - 1) lastFrame = buf;
    await jobs.add(async () => {
      const data = await webp(raw(buf), qd);
      await fs.writeFile(path.join(dirD, `${pad(k)}.webp`), data);
      d.bytes += data.length;
      d.bg[k] = await edgeColour(raw(buf));
      if (k % 2 === 0) {
        const j = k / 2;
        const img = mobileOf(buf, cxs[j]);
        const dataM = await webp(img.clone(), qm);
        await fs.writeFile(path.join(dirM, `${pad(j)}.webp`), dataM);
        m.bytes += dataM.length;
        m.bg[j] = await edgeColour(sharp(await img.clone().raw().toBuffer(), { raw: { width: MW, height: MH, channels: 3 } }));
      }
    });
    process.stdout.write(`\r  ${scene.id}  ${k + 1}/${picked.length}`);
  });
  await jobs.drain();
  process.stdout.write('\n');

  d.bg = smoothColours(d.bg).map(hex);
  m.bg = smoothColours(m.bg).map(hex);
  return {
    entry: {
      id: scene.id,
      sourceFrames: info.frames,
      fps: Number(((picked.length / info.frames) * info.fps).toFixed(3)),
      stills: scene.stills,
      desktop: d,
      mobile: m,
    },
    lastFrame,
    lastCx: cxs[cxs.length - 1],
  };
}

// ---------------------------------------------------------------- stills

async function findStill(name) {
  for (const ext of ['jpg', 'jpeg', 'png', 'webp']) {
    const p = src('stills', `${name}.${ext}`);
    if (existsSync(p)) return p;
  }
  return null;
}

async function buildStills() {
  const result = {};
  await fs.mkdir(out('stills', desktop.dir), { recursive: true });
  await fs.mkdir(out('stills', mobile.dir), { recursive: true });
  for (const scene of scenes) {
    for (const [slot, name] of scene.stills.entries()) {
      if (!name || result[name]) continue;
      const file = await findStill(name);
      if (!file) continue;
      const buf = await sharp(file).resize(W, H, { fit: 'cover' }).removeAlpha().raw().toBuffer();
      const cx = cxAt(scene.id, slot);
      const dData = await webp(raw(buf), 82);
      const mData = await webp(mobileOf(buf, cx), 80);
      await fs.writeFile(out('stills', desktop.dir, `${name}.webp`), dData);
      await fs.writeFile(out('stills', mobile.dir, `${name}.webp`), mData);
      const mRaw = await mobileOf(buf, cx).raw().toBuffer();
      result[name] = {
        desktop: { bytes: dData.length, bg: hex(await edgeColour(raw(buf))) },
        mobile: { bytes: mData.length, bg: hex(await edgeColour(sharp(mRaw, { raw: { width: MW, height: MH, channels: 3 } }))) },
        cx,
        raw: buf,
      };
    }
  }
  return result;
}

async function buildPortrait() {
  const file = await findStill('master-close');
  if (!file) return;
  const dir = path.join(ROOT, 'public/img');
  await fs.mkdir(dir, { recursive: true });
  for (const w of [360, 720]) {
    await sharp(file).resize(w, Math.round((w * 4) / 3), { fit: 'cover', position: 'top' }).webp({ quality: 80, effort: 5 }).toFile(path.join(dir, `portrait-${w}.webp`));
  }
}

// ---------------------------------------------------------------- run

need('ffmpeg');
need('ffprobe');

let previous = null;
try {
  previous = JSON.parse(await fs.readFile(out('manifest.json'), 'utf8'));
} catch { /* first run */ }

const unknown = only.filter((id) => !scenes.some((s) => s.id === id));
if (unknown.length) {
  console.error(`Unknown scene: ${unknown.join(', ')}. Scenes are: ${scenes.map((s) => s.id).join(', ')}`);
  process.exit(1);
}

console.log('Extracting frames');
const entries = [];
const missing = [];
let screenFrame = null;

for (const scene of scenes) {
  const file = src('video', `${scene.id}.mp4`);
  if (!existsSync(file)) {
    if (scene.required) {
      console.error(`\nMissing required clip: ${path.relative(ROOT, file)}\n`);
      process.exit(1);
    }
    missing.push(scene.id);
    await fs.rm(out(desktop.dir, scene.id), { recursive: true, force: true });
    await fs.rm(out(mobile.dir, scene.id), { recursive: true, force: true });
    console.log(`  ${scene.id}  not in source/video/, the site will use its fallback`);
    continue;
  }
  const kept = previous?.scenes?.find((s) => s.id === scene.id);
  if ((manifestOnly || (only.length && !only.includes(scene.id))) && kept && existsSync(out(desktop.dir, scene.id))) {
    entries.push(kept);
    console.log(`  ${scene.id}  kept`);
    continue;
  }
  const { entry, lastFrame, lastCx } = await extractScene(scene);
  entries.push(entry);
  screenFrame = { buf: lastFrame, cx: lastCx, id: scene.id };
}

console.log('Stills and portrait');
const stills = await buildStills();
await buildPortrait();

// The laptop screen is measured on the last picture of the film: the last frame of the
// last clip there is, or the still that stands in when that clip is missing.
let screen = null;
{
  let measureOn = null;
  for (const story of [...scenes].reverse()) {
    const entry = entries.find((e) => e.id === story.id);
    if (entry && screenFrame?.id === entry.id) {
      measureOn = { buf: screenFrame.buf, cx: screenFrame.cx, source: entry.id };
    } else if (entry) {
      // Not extracted in this run: read the frame as it was written before.
      const file = out(desktop.dir, entry.id, `${pad(entry.desktop.frames - 1)}.webp`);
      const buf = await sharp(file).resize(W, H, { fit: 'fill' }).removeAlpha().raw().toBuffer();
      measureOn = { buf, cx: cxAt(entry.id, 1), source: entry.id };
    } else if (story.stills[1] && stills[story.stills[1]]) {
      const still = stills[story.stills[1]];
      measureOn = { buf: still.raw, cx: still.cx, source: story.stills[1] };
    }
    if (measureOn) break;
  }
  const traced = measureOn ? traceScreen(measureOn.buf) : null;
  if (traced) {
    const left = cropLeft(measureOn.cx);
    const mx = (x) => (x * W - left) / CROP_W;
    const r = traced.inner;
    const round = (v) => Number(v.toFixed(4));
    const fits = traced.quad.every(([x]) => mx(x) > 0 && mx(x) < 1);
    const files = { desktop: `screen-${desktop.dir}.webp`, mobile: `screen-${mobile.dir}.webp` };
    const rgba = sharp(traced.matte, { raw: { width: W, height: H, channels: 4 } });
    await rgba.clone().webp({ lossless: true, effort: 6 }).toFile(out(files.desktop));
    await rgba.clone().extract({ left, top: 0, width: CROP_W, height: H }).resize(MW, MH).webp({ lossless: true, effort: 6 }).toFile(out(files.mobile));
    const clamp = (v) => Math.max(0, Math.min(1, v));
    screen = {
      // The picture the outline was measured on: a scene id or a still name.
      source: measureOn.source,
      desktop: { x0: round(r.x0), y0: round(r.y0), x1: round(r.x1), y1: round(r.y1), quad: traced.quad.flat().map(round), matte: files.desktop },
      mobile: {
        x0: round(clamp(mx(r.x0))), y0: round(r.y0), x1: round(clamp(mx(r.x1))), y1: round(r.y1),
        // Without all four corners inside the crop there is no outline to fit the page to.
        ...(fits ? { quad: traced.quad.map(([x, y]) => [round(mx(x)), round(y)]).flat(), matte: files.mobile } : {}),
      },
    };
  }
}

const manifest = {
  version: '',
  desktop: { dir: desktop.dir, width: W, height: H },
  mobile: { dir: mobile.dir, width: MW, height: MH },
  // The whole storyboard, including clips that were not found, so the site knows
  // which stills to dissolve between when a clip is missing.
  story: scenes.map((s) => ({ id: s.id, required: s.required, stills: s.stills })),
  scenes: entries,
  missing,
  stills: Object.fromEntries(Object.entries(stills).map(([k, v]) => [k, { desktop: v.desktop, mobile: v.mobile }])),
  screen,
};
manifest.version = crypto.createHash('sha1').update(JSON.stringify(manifest)).digest('hex').slice(0, 8);
await fs.writeFile(out('manifest.json'), JSON.stringify(manifest));

// ---------------------------------------------------------------- report

const mb = (n) => (n / 1e6).toFixed(2).padStart(6) + ' MB';
console.log('\nScene               desktop                         mobile');
for (const s of entries) {
  const row = (x) => `${String(x.frames).padStart(3)} frames ${mb(x.bytes)} (${Math.round(x.bytes / x.frames / 1000)} KB avg, q${x.quality})`;
  console.log(`${s.id.padEnd(18)}  ${row(s.desktop)}   ${row(s.mobile)}`);
}
let ok = true;
for (const set of ['desktop', 'mobile']) {
  const total = entries.reduce((a, s) => a + s[set].bytes, 0);
  const first = entries[0][set].bytes;
  const b = budgets[set];
  const mark = (v, limit) => (v <= limit ? 'ok' : 'OVER BUDGET');
  if (total > b.total || first > b.beforeScroll) ok = false;
  console.log(`\n${set}: all frames ${mb(total)} (limit ${mb(b.total)}, ${mark(total, b.total)}); before scrolling unlocks ${mb(first)} (limit ${mb(b.beforeScroll)}, ${mark(first, b.beforeScroll)})`);
}
if (missing.length) console.log(`\nNot extracted (fallback in use): ${missing.join(', ')}`);
if (screen) {
  console.log(`Laptop screen on the last picture (${screen.source}): x ${(screen.desktop.x0 * 100).toFixed(1)}% to ${(screen.desktop.x1 * 100).toFixed(1)}%, y ${(screen.desktop.y0 * 100).toFixed(1)}% to ${(screen.desktop.y1 * 100).toFixed(1)}%`);
  const q = screen.desktop.quad;
  console.log(`  corners: ${[0, 2, 4, 6].map((i) => `${Math.round(q[i] * W)},${Math.round(q[i + 1] * H)}`).join('  ')}`);
}
console.log(`\nManifest: ${path.relative(ROOT, out('manifest.json'))} (version ${manifest.version})`);
if (!ok) console.log('A size budget is exceeded. Lower targetBytes in scripts/film.config.mjs and run again.');
