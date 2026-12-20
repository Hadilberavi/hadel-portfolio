import { readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { NOT_PUBLIC_YET } from './site.config.ts';
import { htmlTag, renderAlternates, renderBody, renderHead } from './src/render.ts';
import { LANGS, langOfFile } from './src/languages.ts';

/**
 * The pages of the site: index.html (English), ar.html and tr.html. The three files are
 * the same template; the content of each language is written into it at build time.
 */
const pages = Object.fromEntries(LANGS.map((l) => [l.lang, fileURLToPath(new URL(l.file, import.meta.url))]));

/** The copies of the template must not drift apart: one change, made in index.html, is copied to the others. */
function sameTemplates() {
  const template = readFileSync(pages.en, 'utf8');
  const drifted = LANGS.filter((l) => readFileSync(pages[l.lang], 'utf8') !== template).map((l) => l.file);
  if (drifted.length) throw new Error(`${drifted.join(' and ')} must be a copy of index.html. Copy index.html over ${drifted.join(' and ')}.`);
}

/**
 * Writes the content from src/content*.ts into each page at build time,
 * handles the "not public yet" flag from site.config.ts, and keeps files
 * that are no part of the site out of the build.
 */
function site(): Plugin {
  const robots = NOT_PUBLIC_YET ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nAllow: /\n';
  let built = '';
  return {
    name: 'site',
    configResolved(config) {
      if (config.command === 'build') built = path.resolve(config.root, config.build.outDir);
    },
    buildStart() {
      sameTemplates();
    },
    transformIndexHtml: {
      order: 'pre',
      handler: (html, ctx) => {
        const lang = langOfFile(ctx.filename);
        return html
          .replace('<html lang="en">', htmlTag(lang))
          .replace('<!--site:head-->', renderHead(lang, NOT_PUBLIC_YET))
          .replace('<!--site:body-->', renderBody(lang));
      },
    },
    configureServer(server) {
      server.middlewares.use('/robots.txt', (_req, res) => {
        res.setHeader('Content-Type', 'text/plain');
        res.end(robots);
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robots });
    },
    // Finder leaves .DS_Store files in public/, and Vite copies that folder as it is.
    // They list the names of the files beside them and must not be deployed.
    closeBundle() {
      if (!built) return;
      for (const file of readdirSync(built, { recursive: true, encoding: 'utf8' })) {
        if (path.basename(file) === '.DS_Store') rmSync(path.join(built, file));
      }
    },
  };
}

/** Runs after Vite has handled the page's own files, see renderAlternates(). */
function alternates(): Plugin {
  return {
    name: 'site-alternates',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => html.replace('</head>', `  ${renderAlternates()}\n  </head>`),
    },
  };
}

export default defineConfig({
  // Relative paths, so the site works at a domain root (Cloudflare Pages)
  // and under a sub-path such as /repo-name/ (GitHub Pages).
  base: './',
  plugins: [tailwindcss(), site(), alternates()],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    rollupOptions: { input: pages },
  },
});
