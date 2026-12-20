import { defineConfig, type Plugin } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { NOT_PUBLIC_YET } from './site.config.ts';
import { lang, renderBody, renderHead } from './src/render.ts';

/**
 * Writes the content from src/content.ts into index.html at build time and
 * handles the "not public yet" flag from site.config.ts.
 */
function site(): Plugin {
  const robots = NOT_PUBLIC_YET ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nAllow: /\n';
  return {
    name: 'site',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html
          .replace('<html lang="en">', `<html lang="${lang}">`)
          .replace('<!--site:head-->', renderHead(NOT_PUBLIC_YET))
          .replace('<!--site:body-->', renderBody()),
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
  };
}

export default defineConfig({
  // Relative paths, so the site works at a domain root (Cloudflare Pages)
  // and under a sub-path such as /repo-name/ (GitHub Pages).
  base: './',
  plugins: [tailwindcss(), site()],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
  },
});
