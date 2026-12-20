/**
 * The three pages of the site, one per language. Each is the same template (index.html,
 * ar.html, tr.html at the project root) filled with its own content at build time.
 * Paths are relative, so the links work at a domain root and under a sub-path:
 * Cloudflare and GitHub Pages both serve ar.html at "./ar".
 */
import { content as en, type Content } from './content.ts';
import { ar } from './content.ar.ts';
import { tr } from './content.tr.ts';

export type Lang = 'en' | 'ar' | 'tr';

export const LANGS: { lang: Lang; file: string; href: string; name: string }[] = [
  { lang: 'en', file: 'index.html', href: './', name: 'English' },
  { lang: 'ar', file: 'ar.html', href: './ar', name: 'العربية' },
  { lang: 'tr', file: 'tr.html', href: './tr', name: 'Türkçe' },
];

export const contents: Record<Lang, Content> = { en, ar, tr };

/** The language of a page, from the name of its template file. */
export function langOfFile(file: string): Lang {
  const name = file.split(/[\\/]/).pop() ?? '';
  return LANGS.find((l) => l.file === name)?.lang ?? 'en';
}
