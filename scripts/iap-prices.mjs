#!/usr/bin/env node
// Writes the full-game unlock's App Store price in every territory to
// _data/prices.json, so each visitor sees their own local price on the site.
// Prices come from App Store Connect: the in-app purchase's automatic prices
// (Apple's equalised price points), overridden by any manual price for the
// same territory. Re-run after changing the price in App Store Connect.
//
// Usage, from this repo with the app repo checked out beside it:
//   node scripts/iap-prices.mjs [productId]
// Uses the app repo's Tools/Release/asc.mjs, which reads the App Store Connect
// API key from ~/.config/rainbow-yatzy/secrets.env. APP_REPO overrides where the
// app repo is; PRICES_OUT overrides the output file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.resolve(HERE, '..');
const APP_REPO = process.env.APP_REPO ?? path.resolve(SITE, '../rainbow-yatzy');
const { asc } = await import(pathToFileURL(path.resolve(APP_REPO, 'Tools/Release/asc.mjs')).href);
const BUNDLE_ID = 'com.wwarby.rainbow-yatzy';
const PRODUCT_ID = process.argv[2] ?? 'com.wwarby.rainbowyatzy.fullgame';
const OUT = process.env.PRICES_OUT ?? path.resolve(SITE, '_data/prices.json');

// App Store Connect territory ids are ISO 3166 alpha-3; the site uses alpha-2.
const A3 = { AFG:'AF',ALB:'AL',DZA:'DZ',AGO:'AO',AIA:'AI',ATG:'AG',ARG:'AR',ARM:'AM',AUS:'AU',AUT:'AT',AZE:'AZ',BHS:'BS',BHR:'BH',BRB:'BB',BLR:'BY',BEL:'BE',BLZ:'BZ',BEN:'BJ',BMU:'BM',BTN:'BT',BOL:'BO',BIH:'BA',BWA:'BW',BRA:'BR',VGB:'VG',BRN:'BN',BGR:'BG',BFA:'BF',KHM:'KH',CMR:'CM',CAN:'CA',CPV:'CV',CYM:'KY',TCD:'TD',CHL:'CL',CHN:'CN',COL:'CO',COD:'CD',COG:'CG',CRI:'CR',CIV:'CI',HRV:'HR',CYP:'CY',CZE:'CZ',DNK:'DK',DMA:'DM',DOM:'DO',ECU:'EC',EGY:'EG',SLV:'SV',EST:'EE',SWZ:'SZ',FJI:'FJ',FIN:'FI',FRA:'FR',GAB:'GA',GMB:'GM',GEO:'GE',DEU:'DE',GHA:'GH',GRC:'GR',GRD:'GD',GTM:'GT',GNB:'GW',GUY:'GY',HND:'HN',HKG:'HK',HUN:'HU',ISL:'IS',IND:'IN',IDN:'ID',IRQ:'IQ',IRL:'IE',ISR:'IL',ITA:'IT',JAM:'JM',JPN:'JP',JOR:'JO',KAZ:'KZ',KEN:'KE',KOR:'KR',XKS:'XK',KWT:'KW',KGZ:'KG',LAO:'LA',LVA:'LV',LBN:'LB',LBR:'LR',LBY:'LY',LTU:'LT',LUX:'LU',MAC:'MO',MDG:'MG',MWI:'MW',MYS:'MY',MDV:'MV',MLI:'ML',MLT:'MT',MRT:'MR',MUS:'MU',MEX:'MX',FSM:'FM',MDA:'MD',MNG:'MN',MNE:'ME',MSR:'MS',MAR:'MA',MOZ:'MZ',MMR:'MM',NAM:'NA',NRU:'NR',NPL:'NP',NLD:'NL',NZL:'NZ',NIC:'NI',NER:'NE',NGA:'NG',MKD:'MK',NOR:'NO',OMN:'OM',PAK:'PK',PLW:'PW',PAN:'PA',PNG:'PG',PRY:'PY',PER:'PE',PHL:'PH',POL:'PL',PRT:'PT',QAT:'QA',ROU:'RO',RUS:'RU',RWA:'RW',KNA:'KN',LCA:'LC',VCT:'VC',STP:'ST',SAU:'SA',SEN:'SN',SRB:'RS',SYC:'SC',SLE:'SL',SGP:'SG',SVK:'SK',SVN:'SI',SLB:'SB',ZAF:'ZA',ESP:'ES',LKA:'LK',SUR:'SR',SWE:'SE',CHE:'CH',TWN:'TW',TJK:'TJ',TZA:'TZ',THA:'TH',TON:'TO',TTO:'TT',TUN:'TN',TUR:'TR',TKM:'TM',TCA:'TC',UGA:'UG',UKR:'UA',ARE:'AE',GBR:'GB',USA:'US',URY:'UY',UZB:'UZ',VUT:'VU',VEN:'VE',VNM:'VN',YEM:'YE',ZMB:'ZM',ZWE:'ZW',BGD:'BD',SOM:'SO',SSD:'SS',TLS:'TL',VAT:'VA',MCO:'MC',SMR:'SM',LIE:'LI',AND:'AD',GRL:'GL',GIB:'GI',FRO:'FO',PRI:'PR',GUM:'GU',ASM:'AS',ETH:'ET',SDN:'SD',SYR:'SY',IRN:'IR',CUB:'CU',PRK:'KP',BDI:'BI',CAF:'CF',COM:'KM',DJI:'DJ',GNQ:'GQ',ERI:'ER',GIN:'GN',HTI:'HT',KIR:'KI',LSO:'LS',MHL:'MH',PSE:'PS',WSM:'WS',TGO:'TG',TUV:'TV' };

async function all(urlPath) {
  const data = [], included = [];
  let next = urlPath;
  while (next) {
    const r = await asc('GET', next);
    data.push(...r.data); included.push(...(r.included ?? []));
    next = r.links?.next ? r.links.next.replace('https://api.appstoreconnect.apple.com', '') : null;
  }
  return { data, included };
}

// Find the in-app purchase by its product id.
const apps = await asc('GET', `/v1/apps?filter[bundleId]=${encodeURIComponent(BUNDLE_ID)}`);
const appId = apps.data[0]?.id;
if (!appId) throw new Error(`No app with bundle id ${BUNDLE_ID}`);
const iaps = (await all(`/v1/apps/${appId}/inAppPurchasesV2?limit=200`)).data;
const iap = iaps.find((x) => x.attributes.productId === PRODUCT_ID);
if (!iap) throw new Error(`No in-app purchase ${PRODUCT_ID}; found: ${iaps.map((x) => x.attributes.productId).join(', ') || 'none'}`);

const today = new Date().toISOString().slice(0, 10);
const current = (p) => !p.attributes.startDate || p.attributes.startDate <= today;
const q = 'include=inAppPurchasePricePoint,territory&limit=200';
const byTerritory = {};
const unmapped = new Set();
for (const kind of ['automaticPrices', 'manualPrices']) {
  const { data, included } = await all(`/v1/inAppPurchasePriceSchedules/${iap.id}/${kind}?${q}`);
  const points = Object.fromEntries(included.filter((x) => x.type === 'inAppPurchasePricePoints').map((x) => [x.id, x]));
  const terrs = Object.fromEntries(included.filter((x) => x.type === 'territories').map((x) => [x.id, x]));
  // Latest current price per territory; manual (second pass) overrides automatic.
  const best = {};
  for (const p of data.filter(current)) {
    const t = p.relationships.territory.data.id;
    if (!best[t] || (p.attributes.startDate ?? '') > (best[t].attributes.startDate ?? '')) best[t] = p;
  }
  for (const [t, p] of Object.entries(best)) {
    const point = points[p.relationships.inAppPurchasePricePoint.data.id];
    const code = A3[t];
    if (!code) { unmapped.add(t); continue; }
    byTerritory[code] = { currency: terrs[t]?.attributes.currency, amount: Number(point.attributes.customerPrice) };
  }
}

const prices = Object.fromEntries(Object.entries(byTerritory).sort(([a], [b]) => a.localeCompare(b)));
if (!Object.keys(prices).length) throw new Error('No prices found: is the price schedule set in App Store Connect?');
const old = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const out = { updated: today, default: prices.US ?? old.default, prices };
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
console.error(`Wrote ${Object.keys(prices).length} territory prices to ${OUT}`);
if (unmapped.size) console.error(`Unmapped territories (add to A3): ${[...unmapped].join(', ')}`);
