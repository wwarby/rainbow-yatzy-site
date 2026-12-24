// Translations: every language file has exactly the keys of English, keeps the {placeholders} and the HTML
// structure of each string, and has no empty or untranslated-looking gaps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enabled, i18n } from '../helpers/site.mjs';

const en = i18n('en');

function leaves(node, prefix = '', out = new Map()) {
  if (Array.isArray(node)) node.forEach((v, i) => leaves(v, `${prefix}[${i}]`, out));
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) leaves(v, prefix ? `${prefix}.${k}` : k, out);
  else out.set(prefix, node);
  return out;
}
const enLeaves = leaves(en);
const placeholders = (s) => [...new Set(String(s).match(/\{[a-z_]+\}/g) || [])].sort().join(',');
const tags = (s) => (String(s).match(/<\/?[a-z0-9]+(?=[\s>/])/gi) || []).map((t) => t.toLowerCase()).sort().join(',');
const hrefs = (s) => (String(s).match(/href="[^"]*"/g) || []).sort().join(',');
const others = enabled.filter((l) => l.code !== 'en');

test('English has the sections the layouts read', () => {
  for (const k of ['meta', 'nav', 'hero', 'demo', 'modes', 'rainbow', 'features', 'pricing', 'faq', 'cta', 'footer', 'privacy', 'support', 'notfound', 'store']) assert.ok(en[k], k);
  assert.ok(enLeaves.size > 200);
});

for (const l of others) {
  test(`${l.code}: same keys, same list lengths, no blanks`, () => {
    const t = leaves(i18n(l.code));
    const missing = [...enLeaves.keys()].filter((k) => !t.has(k));
    const extra = [...t.keys()].filter((k) => !enLeaves.has(k));
    assert.deepEqual(missing, [], 'missing keys');
    assert.deepEqual(extra, [], 'keys English does not have');
    for (const [k, v] of t) {
      if (typeof enLeaves.get(k) === 'string') assert.ok(typeof v === 'string' && v.trim().length > 0, `${k} is blank`);
    }
  });

  test(`${l.code}: placeholders, markup and links match English in every string`, () => {
    const t = leaves(i18n(l.code));
    const bad = [];
    for (const [k, v] of enLeaves) {
      if (typeof v !== 'string') continue;
      const tv = t.get(k);
      if (placeholders(v) !== placeholders(tv)) bad.push(`${k}: placeholders ${placeholders(v)} vs ${placeholders(tv)}`);
      if (tags(v) !== tags(tv)) bad.push(`${k}: markup ${tags(v)} vs ${tags(tv)}`);
      if (hrefs(v) !== hrefs(tv)) bad.push(`${k}: links differ`);
    }
    assert.deepEqual(bad, []);
  });

  test(`${l.code}: does not simply repeat the English text`, () => {
    const t = leaves(i18n(l.code));
    const same = [...enLeaves].filter(([k, v]) => typeof v === 'string' && v.length > 40 && t.get(k) === v).map(([k]) => k);
    assert.deepEqual(same, [], 'long strings identical to English look untranslated');
  });
}

test('no two languages share a long privacy-policy paragraph by accident, except regional variants', () => {
  const variants = [['es', 'es-419'], ['pt-BR', 'pt-PT'], ['fr', 'fr-CA'], ['zh-Hans', 'zh-Hant', 'zh-HK']].flat();
  for (const l of others.filter((x) => !variants.includes(x.code))) assert.notEqual(i18n(l.code).privacy.body, en.privacy.body, l.code);
});

test('English strings use the {app} placeholder instead of the name, except for the brand wordmark', () => {
  const offenders = [...enLeaves].filter(([k, v]) => typeof v === 'string' && /Rainbow Yatzy/.test(v) && !k.startsWith('meta.') && !/alt$/.test(k) && k !== 'demo.intro' /* names the mode, not the product */).map(([k]) => k);
  assert.deepEqual(offenders, []);
});
