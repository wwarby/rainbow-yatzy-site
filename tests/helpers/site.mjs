// Loads the built site (_site/) and the source data for the static tests.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseHtml } from 'node-html-parser';
import YAML from 'yaml';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SITE = path.join(ROOT, '_site');
export const ORIGIN = 'https://rainbow-yatzy.wwarby.com';
export const SUFFIXES = ['', 'privacy/', 'support/'];

if (!fs.existsSync(path.join(SITE, 'index.html'))) {
  throw new Error('No built site. Run `npm run build` first (needs Ruby and `bundle install`).');
}

export const languages = YAML.parse(fs.readFileSync(path.join(ROOT, '_data/languages.yml'), 'utf8'));
export const enabled = languages.filter((l) => l.enabled);
export const config = YAML.parse(fs.readFileSync(path.join(ROOT, '_config.yml'), 'utf8'));
export const read = (rel) => fs.readFileSync(path.join(SITE, rel), 'utf8');
export const exists = (rel) => fs.existsSync(path.join(SITE, rel));
export const i18n = (code) => YAML.parse(fs.readFileSync(path.join(ROOT, '_data/i18n', `${code}.yml`), 'utf8'));

/** URL path of a page in a language: '' + 'privacy/' -> '/de/privacy/' */
export function pagePath(lang, suffix) {
  return `${lang.slug ? '/' + lang.slug : ''}/${suffix}`;
}

/** Every page the site should have: one per language x (home, privacy, support). */
export function expectedPages() {
  return enabled.flatMap((lang) => SUFFIXES.map((suffix) => ({ lang, suffix, path: pagePath(lang, suffix) })));
}

const cache = new Map();
export function page(urlPath) {
  if (!cache.has(urlPath)) {
    const file = urlPath.endsWith('/') ? urlPath + 'index.html' : urlPath;
    const html = read(file.slice(1));
    cache.set(urlPath, { path: urlPath, html, root: parseHtml(html, { comment: false }) });
  }
  return cache.get(urlPath);
}

/** The visible text of a page: body without scripts and styles. */
export function bodyText(p) {
  const body = parseHtml(p.html).querySelector('body');
  body.querySelectorAll('script, style').forEach((n) => n.remove());
  return body.textContent.replace(/\s+/g, ' ').trim();
}

export function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
