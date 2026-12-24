// Lighthouse on the built site, mobile and desktop, with budgets. Run: npm run build && npm run perf
// Needs Chrome: CHROME_PATH, or Playwright's Chromium.
import { launch } from 'chrome-launcher';
import lighthouse from 'lighthouse';
import { chromium } from '@playwright/test';
import { startServer } from '../helpers/server.mjs';

const PAGES = (process.env.PAGES || '/,/de/,/ar/,/ja/,/privacy/,/support/').split(',');
const RUNS = Number(process.env.RUNS) || 3; // Lighthouse in a container is noisy: judge each page by its median run
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const BUDGET = { performance: 0.9, accessibility: 0.98, 'best-practices': 0.95, seo: 1 };
const CWV = { 'largest-contentful-paint': 2500, 'cumulative-layout-shift': 0.1, 'total-blocking-time': 350 };

const srv = await startServer();
const chrome = await launch({ chromePath: process.env.CHROME_PATH || chromium.executablePath(), chromeFlags: ['--headless=new', '--no-sandbox'] });
let failed = 0;
for (const form of ['mobile', 'desktop']) {
  for (const p of PAGES) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) {
      const { lhr } = await lighthouse(srv.url + p, { port: chrome.port, output: 'json', logLevel: 'error', formFactor: form, screenEmulation: form === 'desktop' ? { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false } : undefined, throttlingMethod: 'simulate', onlyCategories: Object.keys(BUDGET) }, form === 'desktop' ? { extends: 'lighthouse:default', settings: { formFactor: 'desktop', throttling: { rttMs: 40, throughputKbps: 10240, cpuSlowdownMultiplier: 1 } } } : undefined);
      runs.push(lhr);
    }
    const lhr = runs.sort((a, b) => a.categories.performance.score - b.categories.performance.score)[Math.floor(runs.length / 2)];
    const row = Object.fromEntries(Object.entries(BUDGET).map(([k]) => [k, lhr.categories[k].score]));
    const m = Object.fromEntries(Object.keys(CWV).map((k) => [k, lhr.audits[k].numericValue]));
    const bad = [...Object.entries(BUDGET).filter(([k, v]) => row[k] < v).map(([k]) => `${k} ${row[k]}`), ...Object.entries(CWV).filter(([k, v]) => m[k] > v).map(([k]) => `${k} ${m[k].toFixed(2)}`)];
    console.log(form.padEnd(8), p.padEnd(10), JSON.stringify(row), `LCP ${Math.round(m['largest-contentful-paint'])}ms CLS ${m['cumulative-layout-shift'].toFixed(3)} TBT ${Math.round(m['total-blocking-time'])}ms`, bad.length ? `FAIL: ${bad.join(', ')}` : 'ok');
    if (bad.length) failed++;
    if (process.env.DETAIL) for (const a of Object.values(lhr.audits)) if (a.score !== null && a.score < 0.9 && a.scoreDisplayMode !== 'informative' && a.scoreDisplayMode !== 'notApplicable') console.log('   -', a.id, a.score, a.displayValue || '');
  }
}
await chrome.kill(); await srv.close();
process.exit(failed ? 1 : 0);
