#!/usr/bin/env node
/**
 * Checks the deployed site against the local build.
 *
 *   npm run deploy && npm run check:live
 *   npm run check:live -- https://some.other.host
 *
 * The site must reach a visitor exactly as it was built: every file of dist/ is
 * fetched and compared, nothing else may be served, and nothing may be added on
 * the way. A host can add things by itself (Cloudflare: its Web Analytics script,
 * rewritten email addresses, cookies), which would break the "no tracking, no
 * third-party requests" rule without any change in this repository. The page is
 * then opened in Chromium and WebKit to see which hosts a browser really asks.
 * Screenshots go to checks/live/. Exits with code 1 when a check fails.
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';
import cloudflare from '../cloudflare.config.ts';
import { LANGS } from '../src/languages.ts';
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = (process.argv[2] ?? `https://${cloudflare.worker.domains[0]}`).replace(/\/$/, '');
const host = new URL(site).host;
const dist = path.join(root, 'dist');
const out = path.join(root, 'checks', 'live');
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
let failed = 0;
const record = (name, ok, detail = '') => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`); };

// A computer that asked for the name before the first deploy remembers "no such host" for a
// while (macOS: up to 30 minutes). So names are looked up at the DNS servers directly, here
// and, through a small local proxy, for the browsers below.
const ips = new Map();
async function ip(hostname) {
  if (!ips.has(hostname)) ips.set(hostname, (await dns.resolve4(hostname))[0]);
  return ips.get(hostname);
}
const agents = { 'https:': new https.Agent({ keepAlive: true, maxSockets: 12 }), 'http:': new http.Agent({ keepAlive: true }) };
async function get(url, { headers = {} } = {}) {
  const u = new URL(url);
  const address = await ip(u.hostname);
  const secure = u.protocol === 'https:';
  return new Promise((resolve, reject) => {
    const req = (secure ? https : http).request({
      host: address, servername: u.hostname, port: u.port || (secure ? 443 : 80), path: u.pathname + u.search,
      method: 'GET', headers: { host: u.host, ...headers }, agent: agents[u.protocol],
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const body = Buffer.concat(chunks);
        const one = (n) => { const v = res.headers[n.toLowerCase()]; return v == null ? null : Array.isArray(v) ? v.join(', ') : v; };
        resolve({ status: res.statusCode, headers: { get: one, has: (n) => one(n) != null }, arrayBuffer: async () => body, text: async () => body.toString('utf8') });
      });
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('timeout')));
    req.end();
  });
}
const tunnelled = new Set();
const proxy = http.createServer((_req, res) => { res.writeHead(502); res.end(); });
proxy.on('connect', async (req, client, head) => {
  const [h, p] = req.url.split(':');
  tunnelled.add(h);
  try {
    const upstream = net.connect(Number(p), await ip(h), () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });
    upstream.on('error', () => client.destroy());
    client.on('error', () => upstream.destroy());
  } catch { client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); }
});
await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
const proxyServer = `http://127.0.0.1:${proxy.address().port}`;
console.log(`\nLive check of ${site} against dist/\n`);
console.log(`  note ${host} is at ${await ip(host).catch((e) => e.code)} (asked at the DNS servers directly)`);

// ---- wait until the domain answers (a first deploy needs a moment for DNS and the certificate)
let first;
for (let i = 0; i < 60; i++) {
  try { first = await get(`${site}/`, { redirect: 'manual' }); if (first.status === 200) break; } catch (e) { first = { status: e.code ?? e.message }; }
  await sleep(5000);
}
record('the domain answers over https', first?.status === 200, `status ${first?.status}`);
if (first?.status !== 200) process.exit(1);

// ---- the page is the built page, byte for byte
const page0 = Buffer.from(await first.arrayBuffer());
const built = readFileSync(path.join(dist, 'index.html'));
record('the page is served exactly as built', sha(page0) === sha(built), `${page0.length} bytes live, ${built.length} built`);
const html = page0.toString('utf8');
record('nothing was added to the page on the way', !/cloudflareinsights|cdn-cgi|email-protection|__cf_email__/i.test(html));
record('the page asks search engines to stay away', /<meta name="robots" content="noindex, nofollow">/.test(html));
const h = (r, n) => r.headers.get(n) ?? '';
record('the page says it is HTML in UTF-8', /^text\/html/.test(h(first, 'content-type')) && /<meta charset="utf-8"/i.test(html.slice(0, 1024)), `${h(first, 'content-type')}; charset in the page: ${/<meta charset="utf-8"/i.test(html.slice(0, 1024))}`);
record('the page is sent with no-transform, and never kept stale', /no-transform/.test(h(first, 'cache-control')) && /max-age=0/.test(h(first, 'cache-control')) && !/immutable/.test(h(first, 'cache-control')), h(first, 'cache-control'));
record('no cookie is set', !first.headers.has('set-cookie'), h(first, 'set-cookie').slice(0, 60));
const enc = await get(`${site}/`, { headers: { 'accept-encoding': 'br, gzip' } });
console.log(`  note the page is sent ${h(enc, 'content-encoding') || 'uncompressed'}`);

const robots = await (await get(`${site}/robots.txt`)).text();
record('robots.txt disallows everything', /User-agent: \*\s+Disallow: \/\s*$/.test(robots), JSON.stringify(robots));

// ---- the pages in the other languages, at the addresses the language links use (./ar, ./tr)
for (const { lang, file, href } of LANGS.filter((l) => l.file !== 'index.html')) {
  const p = href.replace(/^\./, '');
  const r = await get(`${site}${p}`);
  const body = Buffer.from(await r.arrayBuffer());
  const same = r.status === 200 && sha(body) === sha(readFileSync(path.join(dist, file)));
  const clean = !/cloudflareinsights|cdn-cgi|email-protection|__cf_email__/i.test(body.toString('utf8'));
  record(`${p}: the ${lang} page is served exactly as built, with no-transform and no cookie`, same && clean && /no-transform/.test(h(r, 'cache-control')) && !r.headers.has('set-cookie'),
    `status ${r.status}, ${body.length} bytes, ${h(r, 'cache-control')}`);
}

// ---- every file of the build is there, unchanged
const files = readdirSync(dist, { recursive: true, encoding: 'utf8' })
  .filter((f) => statSync(path.join(dist, f)).isFile())
  .map((f) => f.split(path.sep).join('/'))
  .filter((f) => !['_headers', '.nojekyll', ...LANGS.map((l) => l.file)].includes(f));
const wrong = [];
let bytes = built.length, next = 0;
const cacheSeen = new Map();
async function worker() {
  while (next < files.length) {
    const f = files[next++];
    try {
      const r = await get(`${site}/${f}`);
      const body = Buffer.from(await r.arrayBuffer());
      bytes += body.length;
      if (r.status !== 200 || sha(body) !== sha(readFileSync(path.join(dist, f)))) wrong.push(`${f}: ${r.status}`);
      if (r.headers.has('set-cookie')) wrong.push(`${f}: sets a cookie`);
      const kind = f.startsWith('assets/') ? 'assets' : f.startsWith('film/d/') ? 'film/d' : f.startsWith('film/m/') ? 'film/m' : 'other';
      const cc = h(r, 'cache-control');
      cacheSeen.set(kind, (cacheSeen.get(kind) ?? new Set()).add(cc));
    } catch (e) { wrong.push(`${f}: ${e.message}`); }
  }
}
await Promise.all(Array.from({ length: 12 }, worker));
record(`all ${files.length + 1} files of the build are live and unchanged`, wrong.length === 0, wrong.slice(0, 6).join('; ') || `${(bytes / 1e6).toFixed(1)} MB compared`);
for (const kind of ['assets', 'film/d', 'film/m']) {
  const seen = [...(cacheSeen.get(kind) ?? [])];
  record(`${kind}: browsers may keep these files`, seen.length === 1 && /max-age=31556952/.test(seen[0]) && /immutable/.test(seen[0]), seen.join(' | '));
}
console.log(`  note other files are sent with: ${[...(cacheSeen.get('other') ?? [])].join(' | ')}`);

// ---- what must not be there
const absent = [];
for (const f of ['.DS_Store', 'film/.DS_Store', '_headers', 'source/video/01-walk.mp4', 'cloudflare.config.ts', 'package.json', '.git/config', '.env', 'README.md', 'src/content.ts', 'img/portrait-720.webp']) {
  const r = await get(`${site}/${f}`, { redirect: 'manual' });
  const body = await r.text();
  // (A host could answer every unknown address with the page; that would be a 200 with the page in it.)
  if (r.status === 200 && sha(Buffer.from(body)) !== sha(built)) absent.push(`${f}: ${r.status}`);
  else if (r.status === 200) absent.push(`${f}: answers with the page`);
}
record('nothing but the build is served', absent.length === 0, absent.join('; '));

// ---- plain http must lead to https, with the path and the query kept
{
  const paths = ['/', '/robots.txt', '/?scroll=free'];
  const wrongWay = [];
  for (const p of paths) {
    try {
      const r = await get(site.replace('https:', 'http:') + p);
      if (![301, 308].includes(r.status) || h(r, 'location') !== site + p) wrongWay.push(`${p}: ${r.status} ${h(r, 'location')}`);
    } catch (e) { wrongWay.push(`${p}: ${e.code ?? e.message}`); }
  }
  record('plain http redirects to https', wrongWay.length === 0, wrongWay.join('; ') || `${paths.length} addresses, path and query kept`);
}

// ---- other names for the site: www serves the same page (cloudflare.config.ts lists both)
if (cloudflare.worker.domains.includes(`www.${host}`)) {
  try {
    const r = await get(`https://www.${host}/`);
    const body = Buffer.from(await r.arrayBuffer());
    record(`www.${host} serves the same page over https`, r.status === 200 && sha(body) === sha(built) && /no-transform/.test(h(r, 'cache-control')), `status ${r.status}${h(r, 'location') ? ` -> ${h(r, 'location')}` : ''}`);
  } catch (e) { record(`www.${host} serves the same page over https`, false, e.code ?? e.message); }
} else {
  try { const r = await get(`https://www.${host}/`); console.log(`  note www: https://www.${host}/ answers ${r.status}${h(r, 'location') ? ` -> ${h(r, 'location')}` : ''}`); }
  catch (e) { console.log(`  note www: https://www.${host}/ does not answer (${e.code ?? e.message})`); }
}

// ---- in real browsers: only this host is asked, no cookies, no errors, the film runs
for (const [name, type, viewport] of [['Chromium 1440x900', chromium, { width: 1440, height: 900 }], ['WebKit 390x844', webkit, { width: 390, height: 844 }]]) {
  tunnelled.clear();
  const browser = await type.launch({ proxy: { server: proxyServer } });
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const hosts = new Map(); const errors = []; const bad = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.protocol.startsWith('http')) hosts.set(u.host, (hosts.get(u.host) ?? 0) + 1); });
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 120)); });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 120)));
  await page.goto(`${site}/`);
  let ready = true;
  await page.waitForSelector('html.film-on [data-status].is-ready', { timeout: 90000 }).catch(() => { ready = false; });
  await sleep(1500);
  await page.screenshot({ path: path.join(out, `${name.split(' ')[0].toLowerCase()}-1-intro.png`) });
  await page.click('[data-go="1"]');
  await page.waitForFunction(() => document.documentElement.dataset.stop === 'name', null, { timeout: 20000 }).catch(() => {});
  await sleep(1200);
  const stop = await page.evaluate(() => document.documentElement.dataset.stop);
  await page.screenshot({ path: path.join(out, `${name.split(' ')[0].toLowerCase()}-2-name.png`) });
  const scripts = await page.evaluate(() => [...document.scripts].map((s) => s.src || '(inline)'));
  const cookies = await context.cookies();
  const foreign = [...hosts.keys()].filter((x) => x !== host);
  record(`${name}: the film loads and its button works`, ready && stop === 'name', `ready ${ready}, stop ${stop}`);
  record(`${name}: only ${host} is asked`, foreign.length === 0, foreign.join(', ') || `${[...hosts.values()].reduce((a, b) => a + b, 0)} requests`);
  const builtScripts = (html.match(/<script\b/g) ?? []).length;
  const own = scripts.every((x) => x === '(inline)' || (new URL(x).host === host && /\/assets\//.test(x)));
  record(`${name}: only the site's own scripts run`, own && scripts.length === builtScripts, `${scripts.length} in the browser, ${builtScripts} in the build: ${scripts.join(', ')}`);
  record(`${name}: no cookies, no errors, no failed requests`, cookies.length === 0 && errors.length === 0 && bad.length === 0, [...cookies.map((c) => `cookie ${c.name}`), ...errors, ...bad].slice(0, 5).join('; '));
  await browser.close();
  console.log(`  note ${name}: hosts the browser connected to: ${[...tunnelled].join(', ')}`);
}
console.log(failed ? `\n${failed} live checks FAILED for ${site}\n` : `\nAll live checks passed for ${site}. Screenshots: checks/live/\n`);
process.exit(failed ? 1 : 0);
