# Hadel Berawi: portfolio

A one-page static site, in English, Arabic and Turkish. A short film of Hadel plays forwards and backwards with the scroll and rests only where a scene is complete, then a normal portfolio page follows. The build output is plain files in `dist/`. There is no server, no database, no tracking and no request to another domain.

## Commands

| Command | What it does |
|---------|--------------|
| `npm install` | Installs the tools. Needs Node 22 or newer. |
| `npm run dev` | Local preview with live reload. |
| `npm run build` | Type check, then build into `dist/`. |
| `npm run preview` | Serves `dist/` locally. |
| `npm run frames` | Turns the clips in `source/video/` into film frames. Needs `ffmpeg`. |
| `npm run check` | Builds nothing. Tests the existing `dist/` in real browsers (see below). |
| `npm run deploy` | Builds, then publishes `dist/` to Cloudflare at hadelberawi.com (see "Deploy"). |
| `npm run check:live` | Compares the live site with `dist/` and looks for anything added on the way. Run it after a deploy. |

## Change the text

All text lives in three files, one per language. Layout code never has to be touched.

| File | Page | Address |
|------|------|---------|
| [`src/content.ts`](src/content.ts) | English, and the facts all three share: her name, links, email, the technologies, the project links | `/` |
| [`src/content.ar.ts`](src/content.ar.ts) | Arabic, right to left | `/ar` |
| [`src/content.tr.ts`](src/content.tr.ts) | Turkish | `/tr` |

The Arabic and Turkish texts are written for their readers, not translated word for word. A change in one language is not copied into the others by itself: change the same entry in all three files. TypeScript stops the build when a language misses an entry the English file has. Shared facts (`identity`, `stackItems`, `projectFacts`) are written once, in `content.ts`.

Three things are still open. Search `content.ts` for `TODO`:

1. `consoleMessage`: your personal message to Hadel. It is printed in the browser console when the page loads. Right now it holds the placeholder `[PERSONAL MESSAGE FROM ME TO HADEL]`.
2. `identity.linkedin`: her LinkedIn URL. The link stays hidden while this is empty.
3. `work`: her current role. The row is commented out and stays hidden until you fill it in.

`identity.showEmail` shows or hides the email address everywhere. It is `true` now.

### The three pages

- `index.html`, `ar.html` and `tr.html` at the project root are the same template, filled with their language at build time ([`src/render.ts`](src/render.ts), [`src/languages.ts`](src/languages.ts)). They must stay identical copies: the build stops with an error when they differ. A change to the template goes into all three.
- Each page links the other two: at the top of the film and in the footer. Each also tells search engines about the other two (`hreflang`).
- Cloudflare and GitHub Pages serve `ar.html` at `/ar`, so the links point there.
- Arabic runs right to left. The film keeps its layout (the scenes are placed around Hadel, not around the reading direction); its texts and the whole page after it read right to left. The Arabic fonts are Alexandria (headings) and IBM Plex Sans Arabic (text), self-hosted and loaded only for Arabic letters. Her name stays in Latin letters as a name mark; in running text she is هديل.

## Replace a clip

1. Put the new clip in `source/video/` under the same name as the old one:
   `01-walk.mp4`, `02-step-aside.mp4`, `03-to-desk.mp4`, `04-open-laptop.mp4`, `05-over-shoulder.mp4`, `06-push-in.mp4`.
2. Run `npm run frames`. To redo one scene only: `npm run frames -- 02-step-aside`.
3. Run `npm run build`, then `npm run check`.

Good to know:

- The script prints the size of both frame sets and warns when a budget is exceeded. Current sizes: desktop 27.2 MB (limit 35), mobile 6.8 MB (limit 12).
- Phones get their own square frames, so the film fills the width of the screen and the text sits below it. The crop window follows Hadel along a path per scene in [`scripts/mobile-crop.json`](scripts/mobile-crop.json). If she moves differently in a new clip, adjust the `cx` values there and run `npm run frames` again. The last `cx` of a scene should equal the first `cx` of the next one.
- Clips 03, 05 and 06 are optional. When one is missing, the site cross-dissolves between the stills in `source/stills/`. There is no `06-push-in.mp4` at the moment, so the zoom into the laptop screen is done in code. If you add that clip, the code zoom becomes shorter by itself. That path has not been tested with real footage.
- The laptop screen is traced on the last frame of the last clip: its four corners go into `public/film/manifest.json`, its exact shape into `public/film/screen-d.webp` and `screen-m.webp`. A new last clip is traced again automatically. `npm run frames` prints the corners it found.
- The stills in `source/stills/` are also what visitors see with reduced motion, without JavaScript, or when frames fail to load. If you change a still, run `npm run frames -- --manifest`.
- `source/video/` is in `.gitignore`. The extracted frames in `public/film/` are what the site uses, so **commit `public/film/`**. A build on Cloudflare or GitHub does not need the clips or ffmpeg.

## The stops in the film

Inside the film, one wheel turn, swipe or arrow key moves it to the next stop, and the opposite gesture moves it one stop back. A stop holds for a moment before the next gesture counts. The page never rests between two stops.

The stops, in order: the line of code, her name (end of clip 1), the About text (clip 2), the line at the desk (clip 3), "What I work with" (clip 4), the laptop screen (clip 5), then the top of the page. From there on, scrolling is free. Scrolling up in the page ends at its top, and one more gesture goes back into the film.

On a phone, a text that is longer than the space below the film gets a second stop, so it can be read to its end.

- Where a stop is: the `rest(...)` lines in [`src/film/film.ts`](src/film/film.ts).
- How fast the film plays between two stops and how long a stop holds: the constants at the top of [`src/film/stops.ts`](src/film/stops.ts). `FILM_SPEED` is the pace: `1` is the speed the clips were shot at, `2` is twice as fast. `HOLD_MS` is the hold.
- To scrub the film freely, without stops, open the page with `?scroll=free` at the end of the address. The checks use this to look at moments in between.

### The buttons in the film

Two buttons do the same as a gesture: one stop back, one stop on. Each shows the name of the part it leads to, for example "About" or "What I work with", so a visitor sees where it goes. The way on is the solid one with the pink arrow. There is no back button on the line of code ("Skip the film" sits in its place there), and both are gone once the film has become the page.

On a wide screen, back is in the top left corner and next in the top right one. On a phone they are stacked at the top left, beside her head: the only place where the picture is wall on every stop and the text never reaches. Each button keeps its place, so the pointer or the thumb stays on "next" from the first stop to the last.

- The names: parts with a heading use that heading (`about.heading`, `stack.heading`, `learning.heading`), her name comes from `identity`, and the other three are in `filmNav` in [`src/content.ts`](src/content.ts). On a phone, the second stop of a long text shows as "About, continued".
- Which stop gets which name, and what a click does: [`src/film/nav.ts`](src/film/nav.ts). A new stop in `film.ts` needs a name there.
- Look and place: `.film__nav` and `.film__go` in [`src/styles/main.css`](src/styles/main.css). The colours turn around when the lights go on: `data-tone` on the stage follows the picture.

The page shows no scrollbar while the film is on, because a bar that jumps from stop to stop distracts. Wheel, touch and keys scroll as before. With reduced motion or without JavaScript there is no film, there are no buttons, and the browser's own scrollbar is back. To bring the bar back in film mode, remove the `html.film-on` scrollbar rules in `main.css`.

## The page on the laptop screen

When the camera rests on the laptop, its screen shows the top of the page itself. The move into the screen then ends on the real page, so the film and the page are one picture at the hand-over.

- What the screen shows is a copy of the page made in the browser. It follows [`src/content.ts`](src/content.ts) by itself; there is nothing to keep in step.
- The screen is cut out of the film frame and the copy lies under it, so the bezel and the notch stay real. The code is in [`src/film/film.ts`](src/film/film.ts) (`placeScreen`).
- With reduced motion or without JavaScript there is no film, and the still of that scene keeps its plain white screen.

## Motion on the page

After the film, headings rise line by line, the pink line of each timeline draws as it is scrolled past, the statement under "Where I'm growing" lights up word by word, and the lists come in one after another. In the footer, the first picture of the film comes back: the lights come on as it scrolls into view, as they did in the studio, and her name rises beside her.

- All of it is in [`src/motion.ts`](src/motion.ts) (GSAP, ScrollTrigger and SplitText). It runs only with the film; with reduced motion or without JavaScript, every text stands still and the footer is lit.
- Nothing moves on the first screen of the page: that screen is also the picture on the laptop at the end of the film, so it must be the same when the page takes over.
- Every effect ends on the page as written. `npm run check -- --only page` confirms it, and that the name in the footer stays off her figure and readable on the wall.

## Not public yet

One flag in [`site.config.ts`](site.config.ts):

```ts
export const NOT_PUBLIC_YET = true;
```

While it is `true`, the page carries `<meta name="robots" content="noindex, nofollow">` and `robots.txt` disallows everything. Set it to `false` and build again to open the site to search engines. Note: a crawler only reads `robots.txt` at the root of a domain. Under a GitHub Pages sub-path (`name.github.io/repo/`) only the meta tag counts.

## Deploy

Asset paths are relative, so the same build works at a domain root and under a sub-path. A deploy publishes the site to anyone who has the address, also while the flag above is `true`: the flag only keeps search engines away.

### Cloudflare, at hadelberawi.com

```bash
npm run deploy
```

This builds the site and uploads `dist/` with the Cloudflare CLI (`cf deploy dist`). The CLI must be installed and signed in once: `npm install -g cf`, then `cf auth login`. To see what a deploy would do without uploading anything: `cf deploy dist --dry-run`.

The settings are in [`cloudflare.config.ts`](cloudflare.config.ts):

| Setting | Value |
|---------|-------|
| `name` | `hadel-portfolio`, the name of the project in the Cloudflare dashboard (Workers & Pages) |
| `domains` | `hadelberawi.com` and `www.hadelberawi.com`. The domain is a zone in the same Cloudflare account; a deploy creates the DNS record and certificate of each name. Both serve the same site; `www` does not redirect. |
| `workersDev`, `previewUrls` | `false`: the site has this one address only |

The site is uploaded as plain files (static assets). There is no server code.

- Plain `http://` redirects to `https://`. That is the zone setting "Always Use HTTPS" (Cloudflare dashboard > hadelberawi.com > SSL/TLS > Edge Certificates), switched on for this domain; it is not part of this repository. `npm run check:live` tests it.
- To take the site offline: Cloudflare dashboard > Workers & Pages > `hadel-portfolio` > Settings > Domains & Routes, remove the domain; or delete the project there.
- [`public/_headers`](public/_headers) tells Cloudflare which files a browser may keep (the hashed files under `assets/` and the frames of the film). GitHub Pages ignores that file.
- The same file sends each page (`/`, `/ar`, `/tr`) with `Cache-Control: no-transform`. Without it Cloudflare may add its Web Analytics script to the page and rewrite the email address, which would break the "no tracking, no third-party requests" rule. Keep those lines, and add one for a new language. (The switch for it is in the Cloudflare dashboard under Web Analytics, Manage site.)
- After a deploy, `npm run check:live` fetches every file from the live site and compares it with `dist/` (the three pages at `/`, `/ar` and `/tr`, and `www`), confirms that nothing else is served and nothing was added (scripts, cookies), and opens the page in Chromium and WebKit to see that only hadelberawi.com is asked. It reads the address from `cloudflare.config.ts`.
- A push to GitHub does not deploy.

### GitHub Pages

1. In the repository: Settings > Pages > Source: **GitHub Actions**.
2. Actions tab > "Deploy to GitHub Pages" > "Run workflow".

The workflow is [`.github/workflows/pages.yml`](.github/workflows/pages.yml). It only runs when you start it by hand, so a push never publishes the site by accident. The file explains how to switch to "publish on every push". A GitHub Pages site is public to anyone who has the address, also while the flag above is `true`.

`public/.nojekyll` is copied into `dist/`, so GitHub serves every file as it is.

## Checks

`npm run check` serves `dist/` from a sub-path and drives it with Playwright in Chromium and WebKit at 1440 x 900 and 390 x 844, plus 393 x 659, which is what Safari on an iPhone shows while its bars are visible. It moves through the film stop by stop with wheel, touch and keys, down and back, and confirms that the page rests on stops only and can never be moved sideways. It clicks and taps through the film with the two buttons, checks that each shows the name of the part it leads to, and that they stay off Hadel's head and off the text. It also compares the canvas with the expected frame at every scene, checks that no text touches Hadel's face, tests the fallbacks (missing clips, failed frames, reduced motion, no JavaScript), accessibility (axe, keyboard, headings, alt text), and confirms that nothing is requested from another domain and no cookie is set. The buttons have no background, so the contrast of each label is measured against the picture behind it at every stop. The motion on the page and the footer are checked in all three languages, and the Arabic and Turkish pages go through the film, the buttons, the fallbacks and accessibility as well. Screenshots and a report land in `checks/`.

First run on a new machine: `npx playwright install chromium webkit`. To run one part: `npm run check -- --only desktop` (or `mobile`, `cross`, `buttons`, `fallbacks`, `a11y`, `page`, `i18n`).

## Where things are

| Path | Content |
|------|---------|
| `src/content.ts`, `content.ar.ts`, `content.tr.ts` | All text and links, one file per language. |
| `src/languages.ts` | The three pages: language, file and address. |
| `src/render.ts` | Writes the HTML at build time, so every word is in the page without JavaScript. |
| `src/motion.ts` | The motion on the page after the film, and the footer. |
| `src/film/` | Frame loading, the scroll timeline, the stops, the buttons, canvas drawing. |
| `src/styles/main.css` | All styles and the palette sampled from the footage. |
| `scripts/` | Frame extraction, film settings, mobile crop path, browser checks. |
| `cloudflare.config.ts`, `public/_headers` | Cloudflare: where the site is deployed, and what browsers may cache. |
| `source/` | Input only: clips and stills. Never deployed. |
| `public/film/` | Extracted frames, stills and the manifest that drives the film. |
| `skills-lock.json`, `.claude/` | The design and writing skills used while building, by source and version. The skills themselves are not in the repository. Not part of the site. |

## Credits

- The intro film was created with AI from photos of Hadel. The footer says so.
- Fonts, self-hosted: Bricolage Grotesque, Public Sans and JetBrains Mono; for Arabic, Alexandria and IBM Plex Sans Arabic. All under the SIL Open Font License.
- GSAP with ScrollTrigger and SplitText (GSAP standard licence, free of charge) and Lenis (MIT).
