/**
 * Turns the content files into the HTML of each page at build time (see vite.config.ts).
 * All text is in the document itself, so it can be read without JavaScript.
 * The scripts in src/ only add motion on top of this markup.
 */
import type { Content, Project, TimelineItem } from './content.ts';
import { contents, LANGS, type Lang } from './languages.ts';
import crop from '../scripts/mobile-crop.json' with { type: 'json' };

/** Must match WIDE_QUERY in src/film/layout.ts and the media queries in main.css. */
const WIDE = '(min-width: 1000px) and (min-aspect-ratio: 5/4)';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The content of the page being rendered. */
let c: Content = contents.en;
const fullName = () => `${c.identity.firstName} ${c.identity.lastName}`;
/**
 * The film is laid out around Hadel in the picture, so it keeps its left and right on
 * a right-to-left page. Its texts still run right to left: they carry this attribute.
 */
const textDir = () => (c.dir === 'rtl' ? ' dir="rtl"' : '');

function still(name: string): string {
  const alt = c.film.stills[name] ?? '';
  return `<picture class="scene__still">
        <source media="${WIDE}" srcset="./film/stills/d/${name}.webp" width="1920" height="1080">
        <img src="./film/stills/m/${name}.webp" width="${crop.output[0]}" height="${crop.output[1]}" alt="${esc(alt)}" loading="lazy" decoding="async">
      </picture>`;
}

const chars = (word: string) =>
  [...word].map((ch) => `<span class="ch">${esc(ch)}</span>`).join('');

/**
 * Links to the other languages, each named in its own language. The current one is
 * marked, not linked. In the footer they are a navigation landmark; in the intro, where
 * the footer's landmark would be a second one with the same name, a plain line.
 */
function langs(where: 'intro' | 'footer'): string {
  const items = LANGS.map((l) =>
    l.lang === c.lang
      ? `<span class="langs__item" aria-current="page" lang="${l.lang}">${esc(l.name)}</span>`
      : `<a class="langs__item" href="${l.href}" hreflang="${l.lang}" lang="${l.lang}">${esc(l.name)}</a>`,
  ).join('');
  return where === 'footer'
    ? `<nav class="langs langs--footer" aria-label="${esc(c.ui.language)}">${items}</nav>`
    : `<p class="langs langs--intro">${items}</p>`;
}

function intro(): string {
  const code = c.intro.code
    .map((t) => `<span class="tok${t.kind ? ` tok--${t.kind}` : ''}">${esc(t.text)}</span>`)
    .join('');
  return `<div class="scene scene--intro" data-scene="intro">
      <a class="intro__skip" href="#learning" data-skip-film${textDir()}>${esc(c.ui.skipFilm)}</a>
      ${langs('intro')}
      <p class="intro__code" dir="ltr"><code data-typed>${code}</code><span class="intro__caret" aria-hidden="true"></span></p>
      <p class="intro__status" data-status>
        <span class="intro__loading" data-loading aria-hidden="true"${textDir()}>// ${esc(c.ui.loading)} <span data-percent>0%</span></span>
        <span class="intro__hint" data-hint aria-hidden="true">${esc(c.ui.scrollHint)}</span>
        <span class="sr-only" role="status" data-ready-text data-text="${esc(c.ui.filmReady)}"></span>
      </p>
    </div>`;
}

function nameScene(): string {
  const [roleA, roleB] = c.identity.roles;
  return `<div class="scene scene--name" data-scene="name">
      ${still('master-arms-crossed')}
      <div class="scene__text name">
        <h1 class="name__title" aria-label="${esc(fullName())}">
          <span class="name__word name__word--first" aria-hidden="true">${chars(c.identity.firstName)}</span>
          <span class="name__word name__word--last" aria-hidden="true">${chars(c.identity.lastName)}</span>
        </h1>
        <p class="name__roles">
          <span class="name__role name__role--first"${textDir()}>${esc(roleA)}</span>
          <span class="name__dot"> · </span>
          <span class="name__role name__role--last"${textDir()}>${esc(roleB)}</span>
        </p>
      </div>
    </div>`;
}

function aboutScene(): string {
  return `<div class="scene scene--about" data-scene="about">
      ${still('k1-step-aside')}
      <div class="scene__text about">
        <div class="about__flow" data-flow${textDir()}>
          <h2 class="sr-only">${esc(c.about.heading)}</h2>
          <p class="about__lead">${esc(c.about.lead)}</p>
          ${c.about.body.map((p) => `<p class="about__body">${esc(p)}</p>`).join('\n          ')}
        </div>
      </div>
    </div>`;
}

function deskScene(): string {
  return `<div class="scene scene--desk" data-scene="desk">
      ${still('k2-desk-closed')}
      ${c.deskLine ? `<div class="scene__text desk"><p class="desk__line"${textDir()}>${esc(c.deskLine)}</p></div>` : ''}
    </div>`;
}

function stackScene(): string {
  const group = (g: { title: string; items: string[] }) => `<div class="stack__group">
            <h3 class="stack__label">${esc(g.title)}</h3>
            <ul class="stack__list">${g.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
          </div>`;
  const [first, ...rest] = c.stack.groups;
  return `<div class="scene scene--stack" data-scene="stack">
      ${still('k3-desk-open')}
      <div class="scene__text stack">
        <div class="stack__flow" data-flow${textDir()}>
          <div class="stack__col stack__col--a">
            <h2 class="stack__title">${esc(c.stack.heading)}</h2>
            ${group(first)}
          </div>
          <div class="stack__col stack__col--b">
            ${rest.map(group).join('\n            ')}
          </div>
        </div>
      </div>
    </div>`;
}

function screenScene(): string {
  return `<div class="scene scene--screen" data-scene="screen">
      ${still('k4-over-shoulder')}
    </div>`;
}

/**
 * Two buttons that move the film one stop back or on. Script fills in the name of the
 * part each one leads to and shows them once the film runs, see src/film/nav.ts.
 * The names of the parts are written here, in the page's language.
 */
function filmNav(): string {
  const parts = {
    intro: c.filmNav.intro,
    name: fullName(),
    about: c.about.heading,
    desk: c.filmNav.desk,
    stack: c.stack.heading,
    screen: c.filmNav.screen,
    page: c.learning.heading,
  };
  const arrow = (d: string) => `<span class="film__go-icon"><svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
  const button = (dir: -1 | 1, kind: string, says: string, d: string) =>
    `<button class="film__go film__go--${kind}" type="button" data-go="${dir}" data-off>${arrow(d)}<span class="film__go-text"${textDir()}><span class="sr-only">${esc(says)}: </span><span data-go-label></span></span></button>`;
  return `<nav class="film__nav" data-film-nav aria-label="${esc(c.filmNav.label)}" data-parts="${esc(JSON.stringify(parts))}" data-continued="${esc(c.filmNav.continued)}" hidden>
      ${button(-1, 'back', c.filmNav.back, 'M7 11.5v-9M3 6l4-4 4 4')}
      ${button(1, 'next', c.filmNav.next, 'M7 2.5v9M3 8l4 4 4-4')}
    </nav>`;
}

function film(): string {
  return `<section class="film" id="film" aria-label="${esc(fullName())}"${c.dir === 'rtl' ? ' dir="ltr"' : ''}>
  <div class="film__stage" data-stage>
    <div class="film__frame" data-frame>
      <canvas class="film__canvas" data-canvas role="img" aria-label="${esc(c.film.label)}"></canvas>
    </div>
    ${intro()}
    ${nameScene()}
    ${aboutScene()}
    ${deskScene()}
    ${stackScene()}
    ${screenScene()}
    ${filmNav()}
  </div>
</section>`;
}

function rail(items: TimelineItem[], large = false): string {
  return `<ol class="rail${large ? ' rail--large' : ''}" data-rail>
        ${items
          .map(
            (it) => `<li class="rail__item" data-reveal>
          <p class="rail__when">${esc(it.when)}</p>
          <div class="rail__body">
            <h3 class="rail__what">${esc(it.what)}</h3>
            <p class="rail__where">${esc(it.where)}</p>
            ${
              it.details
                ? `<dl class="rail__details">${it.details
                    .map(
                      (d) =>
                        `<div><dt>${esc(d.label)}</dt><dd>${d.href ? `<a href="${esc(d.href)}">${esc(d.text)}</a>` : esc(d.text)}</dd></div>`,
                    )
                    .join('')}</dl>`
                : ''
            }
          </div>
        </li>`,
          )
          .join('\n        ')}
      </ol>`;
}

function journey(id: string, heading: string, items: TimelineItem[], large = false): string {
  return `<section class="section journey" id="${id}" aria-labelledby="${id}-title">
    <div class="wrap journey__grid">
      <h2 class="section__title journey__title" id="${id}-title" data-reveal>${esc(heading)}</h2>
      ${rail(items, large)}
    </div>
  </section>`;
}

/** Where she is growing: a statement, then what she is learning and what she puts into practice. */
function growing(): string {
  let n = 0;
  const g = c.growing;
  return `<section class="section growing" id="growing" aria-labelledby="growing-title">
    <div class="wrap">
      <h2 class="section__title" id="growing-title" data-reveal>${esc(g.heading)}</h2>
      <div class="growing__intro">
        <p class="growing__lead" data-reveal data-words>${esc(g.lead)}</p>
        <p class="growing__stack" data-reveal>${esc(g.stack)}</p>
      </div>
      ${g.groups
        .map(
          (group) => `<div class="growing__group">
        <h3 class="growing__label" data-reveal>${esc(group.title)}</h3>
        <ol class="growing__list">
          ${group.items
            .map(
              (item) => `<li class="growing__item" data-reveal>
            <span class="growing__num" aria-hidden="true">${String(++n).padStart(2, '0')}</span>
            <p class="growing__title">${esc(item.title)}</p>
            <p class="growing__text">${esc(item.text)}</p>
          </li>`,
            )
            .join('\n          ')}
        </ol>
      </div>`,
        )
        .join('\n      ')}
    </div>
  </section>`;
}

function project(p: Project, lead: boolean): string {
  const labels = c.ui as Record<string, string>;
  return `<article class="project${lead ? ' project--lead' : ''}" id="project-${p.id}" data-reveal>
        <header class="project__head">
          <h3 class="project__title">${esc(p.title)}</h3>
          ${p.subtitle ? `<p class="project__sub">${esc(p.subtitle)}</p>` : ''}
          <p class="project__when">${esc(p.when)}</p>
        </header>
        <div class="project__main">
          <p class="project__summary">${esc(p.summary)}</p>
          <ul class="project__tech" aria-label="${esc(c.ui.technologies)}">${p.tech.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
          ${
            p.links.length
              ? `<p class="project__links">${p.links
                  .map((l) => `<a href="${esc(l.href)}" rel="noopener">${esc(labels[l.label] ?? l.label)}<span class="sr-only">: ${esc(p.title)}</span></a>`)
                  .join('')}</p>`
              : ''
          }
        </div>
      </article>`;
}

function projects(): string {
  return `<section class="section" id="projects" aria-labelledby="projects-title">
    <div class="wrap">
      <h2 class="section__title" id="projects-title" data-reveal>${esc(c.projects.heading)}</h2>
      <div class="projects">
        ${c.projects.items.map((p, i) => project(p, i === 0)).join('\n        ')}
      </div>
    </div>
  </section>`;
}

function skills(): string {
  const group = (title: string, items: string, dir = '') => `<div class="skills__group" data-reveal>
          <h3 class="skills__label">${esc(title)}</h3>
          <ul class="skills__list"${dir}>${items}</ul>
        </div>`;
  return `<section class="section" id="skills" aria-labelledby="skills-title">
    <div class="wrap">
      <h2 class="section__title" id="skills-title" data-reveal>${esc(c.skills.heading)}</h2>
      <div class="skills">
        ${c.stack.groups.map((g) => group(g.title, g.items.map((i) => `<li>${esc(i)}</li>`).join(''))).join('\n        ')}
        ${group(
          c.skills.languagesTitle,
          c.skills.languages.map((l) => `<li>${esc(l.name)} <span class="skills__level">${esc(l.level)}</span></li>`).join(''),
        )}
      </div>
      <dl class="notes">
        ${c.skills.notes.map((n) => `<div class="notes__item" data-reveal><dt>${esc(n.title)}</dt><dd>${esc(n.text)}</dd></div>`).join('\n        ')}
      </dl>
    </div>
  </section>`;
}

function contact(): string {
  const id = c.identity;
  const short = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  const links: string[] = [];
  if (id.showEmail && id.email) {
    links.push(`<li><span class="contact__label">${esc(c.contact.labels.email)}</span><a href="mailto:${esc(id.email)}" dir="ltr">${esc(id.email)}</a></li>`);
  }
  if (id.github) {
    links.push(`<li><span class="contact__label">${esc(c.contact.labels.github)}</span><a href="${esc(id.github)}" rel="noopener me" dir="ltr">${esc(short(id.github))}</a></li>`);
  }
  if (id.linkedin) {
    links.push(`<li><span class="contact__label">${esc(c.contact.labels.linkedin)}</span><a href="${esc(id.linkedin)}" rel="noopener me" dir="ltr">${esc(short(id.linkedin))}</a></li>`);
  }
  return `<section class="section contact" id="contact" aria-labelledby="contact-title">
    <div class="wrap">
      <h2 class="section__title" id="contact-title" data-reveal>${esc(c.contact.heading)}</h2>
      <ul class="contact__links" data-reveal>
        ${links.join('\n        ')}
      </ul>
    </div>
  </section>`;
}

/**
 * The end of the page: the first picture of the film again, with the lights coming on
 * as it scrolls into view (src/motion.ts). On wide screens her name stands on the wall
 * beside her, never over her; on narrow ones it stands above the picture.
 */
function footer(): string {
  const [roleA, roleB] = c.identity.roles;
  const name = 'master-arms-crossed';
  return `<footer class="footer" data-footer>
  <div class="footer__scene" data-footer-scene>
    <div class="footer__sign" data-footer-sign>
      <p class="footer__name"><span class="footer__line"><span>${esc(c.identity.firstName)}</span></span> <span class="footer__line"><span>${esc(c.identity.lastName)}</span></span></p>
      <p class="footer__roles">${esc(roleA)} · ${esc(roleB)}</p>
    </div>
    <picture class="footer__photo">
      <source media="(min-width: 900px)" srcset="./film/stills/d/${name}.webp" width="1920" height="1080">
      <img src="./film/stills/m/${name}.webp" width="${crop.output[0]}" height="${crop.output[1]}" alt="${esc(c.film.stills[name] ?? '')}" loading="lazy" decoding="async" data-footer-photo>
    </picture>
  </div>
  <div class="wrap footer__row">
    <p class="footer__note">${esc(c.footer.note)}</p>
    ${langs('footer')}
    <a class="footer__top" href="#film">${esc(c.ui.backToTop)}</a>
  </div>
</footer>`;
}

export function renderBody(lang: Lang = 'en'): string {
  c = contents[lang];
  return `<a class="skip-link" href="#learning" data-skip-film>${esc(c.ui.skipToContent)}</a>
<main>
${film()}
<div class="page" id="content" dir="${c.dir}">
  ${journey('learning', c.learning.heading, c.learning.items)}
  ${journey('work', c.work.heading, c.work.items, true)}
  ${growing()}
  ${projects()}
  ${skills()}
  ${contact()}
</div>
</main>
${footer()}`;
}

export function renderHead(lang: Lang, notPublicYet: boolean): string {
  c = contents[lang];
  return [
    `<title>${esc(c.meta.title)}</title>`,
    `<meta name="description" content="${esc(c.meta.description)}">`,
    notPublicYet ? '<meta name="robots" content="noindex, nofollow">' : '',
  ]
    .filter(Boolean)
    .join('\n    ');
}

/**
 * The same page in the other languages, for browsers and search engines. Added after
 * Vite has handled the page's own files: Vite would take these hrefs for files to bundle.
 */
export function renderAlternates(): string {
  return [...LANGS.map((l) => `<link rel="alternate" hreflang="${l.lang}" href="${l.href}">`), `<link rel="alternate" hreflang="x-default" href="./">`].join('\n    ');
}

/** The opening tag of the page: its language and direction. */
export function htmlTag(lang: Lang): string {
  const { dir } = contents[lang];
  return `<html lang="${lang}"${dir === 'rtl' ? ' dir="rtl"' : ''}>`;
}
