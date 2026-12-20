/**
 * Turns src/content.ts into the page's HTML at build time (see vite.config.ts).
 * All text is in the document itself, so it can be read without JavaScript.
 * The scripts in src/ only add motion on top of this markup.
 */
import { content as c, type Project, type TimelineItem } from './content.ts';
import crop from '../scripts/mobile-crop.json';

/** Must match WIDE_QUERY in src/film/layout.ts and the media queries in main.css. */
const WIDE = '(min-width: 1000px) and (min-aspect-ratio: 5/4)';

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const fullName = `${c.identity.firstName} ${c.identity.lastName}`;

function still(name: string): string {
  const alt = c.film.stills[name] ?? '';
  return `<picture class="scene__still">
        <source media="${WIDE}" srcset="./film/stills/d/${name}.webp" width="1920" height="1080">
        <img src="./film/stills/m/${name}.webp" width="${crop.output[0]}" height="${crop.output[1]}" alt="${esc(alt)}" loading="lazy" decoding="async">
      </picture>`;
}

const chars = (word: string) =>
  [...word].map((ch) => `<span class="ch">${esc(ch)}</span>`).join('');

function intro(): string {
  const code = c.intro.code
    .map((t) => `<span class="tok${t.kind ? ` tok--${t.kind}` : ''}">${esc(t.text)}</span>`)
    .join('');
  return `<div class="scene scene--intro" data-scene="intro">
      <a class="intro__skip" href="#learning" data-skip-film>${esc(c.ui.skipFilm)}</a>
      <p class="intro__code"><code data-typed>${code}</code><span class="intro__caret" aria-hidden="true"></span></p>
      <p class="intro__status" data-status>
        <span class="intro__loading" data-loading aria-hidden="true">// ${esc(c.ui.loading)} <span data-percent>0%</span></span>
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
        <h1 class="name__title" aria-label="${esc(fullName)}">
          <span class="name__word name__word--first" aria-hidden="true">${chars(c.identity.firstName)}</span>
          <span class="name__word name__word--last" aria-hidden="true">${chars(c.identity.lastName)}</span>
        </h1>
        <p class="name__roles">
          <span class="name__role name__role--first">${esc(roleA)}</span>
          <span class="name__dot"> · </span>
          <span class="name__role name__role--last">${esc(roleB)}</span>
        </p>
      </div>
    </div>`;
}

function aboutScene(): string {
  return `<div class="scene scene--about" data-scene="about">
      ${still('k1-step-aside')}
      <div class="scene__text about">
        <div class="about__flow" data-flow>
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
      ${c.deskLine ? `<div class="scene__text desk"><p class="desk__line">${esc(c.deskLine)}</p></div>` : ''}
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
        <div class="stack__flow" data-flow>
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
 */
function filmNav(): string {
  const arrow = (d: string) => `<span class="film__go-icon"><svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
  const button = (dir: -1 | 1, kind: string, says: string, d: string) =>
    `<button class="film__go film__go--${kind}" type="button" data-go="${dir}" data-off>${arrow(d)}<span class="film__go-text"><span class="sr-only">${esc(says)}: </span><span data-go-label></span></span></button>`;
  return `<nav class="film__nav" data-film-nav aria-label="${esc(c.filmNav.label)}" hidden>
      ${button(-1, 'back', c.filmNav.back, 'M7 11.5v-9M3 6l4-4 4 4')}
      ${button(1, 'next', c.filmNav.next, 'M7 2.5v9M3 8l4 4 4-4')}
    </nav>`;
}

function film(): string {
  return `<section class="film" id="film" aria-label="${esc(fullName)}">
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
  return `<ol class="rail${large ? ' rail--large' : ''}">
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
          <ul class="project__tech" aria-label="Technologies">${p.tech.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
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
  const group = (title: string, items: string) => `<div class="skills__group" data-reveal>
          <h3 class="skills__label">${esc(title)}</h3>
          <ul class="skills__list">${items}</ul>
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
    links.push(`<li><span class="contact__label">${esc(c.contact.labels.email)}</span><a href="mailto:${esc(id.email)}">${esc(id.email)}</a></li>`);
  }
  if (id.github) {
    links.push(`<li><span class="contact__label">${esc(c.contact.labels.github)}</span><a href="${esc(id.github)}" rel="noopener me">${esc(short(id.github))}</a></li>`);
  }
  if (id.linkedin) {
    links.push(`<li><span class="contact__label">${esc(c.contact.labels.linkedin)}</span><a href="${esc(id.linkedin)}" rel="noopener me">${esc(short(id.linkedin))}</a></li>`);
  }
  return `<section class="section contact" id="contact" aria-labelledby="contact-title">
    <div class="wrap contact__grid">
      <div class="contact__main">
        <h2 class="section__title" id="contact-title" data-reveal>${esc(c.contact.heading)}</h2>
        <ul class="contact__links" data-reveal>
          ${links.join('\n          ')}
        </ul>
      </div>
      <img class="contact__portrait" data-reveal src="./img/portrait-360.webp" srcset="./img/portrait-360.webp 360w, ./img/portrait-720.webp 720w" sizes="(min-width: 800px) 15rem, 9rem" width="360" height="480" alt="${esc(c.contact.portraitAlt)}" loading="lazy" decoding="async">
    </div>
  </section>`;
}

function footer(): string {
  return `<footer class="footer">
  <div class="wrap footer__row">
    <p class="footer__name">${esc(fullName)} · ${new Date().getFullYear()}</p>
    <p class="footer__note">${esc(c.footer.note)}</p>
    <a class="footer__top" href="#film">${esc(c.ui.backToTop)}</a>
  </div>
</footer>`;
}

export function renderBody(): string {
  return `<a class="skip-link" href="#learning" data-skip-film>${esc(c.ui.skipToContent)}</a>
<main>
${film()}
<div class="page" id="content">
  ${journey('learning', c.learning.heading, c.learning.items)}
  ${journey('work', c.work.heading, c.work.items, true)}
  ${projects()}
  ${skills()}
  ${contact()}
</div>
</main>
${footer()}`;
}

export function renderHead(notPublicYet: boolean): string {
  return [
    `<title>${esc(c.meta.title)}</title>`,
    `<meta name="description" content="${esc(c.meta.description)}">`,
    notPublicYet ? '<meta name="robots" content="noindex, nofollow">' : '',
  ]
    .filter(Boolean)
    .join('\n    ');
}

export const lang = c.lang;
