# Rainbow Yatzy website

The marketing site for the Rainbow Yatzy iPhone game, live at
[rainbow-yatzy.wwarby.com](https://rainbow-yatzy.wwarby.com).

It's a plain Jekyll site that GitHub Pages builds on every push to `main`, the same setup as
[pacemaker.wwarby.com](https://github.com/wwarby/pacemaker-site). There are no build tools or
dependencies to install: edit, commit, push.

```
bundle install && bundle exec jekyll serve      # optional local preview at http://localhost:4000
```

## Tests

Everything that can break is covered, and the same checks run on every pull request (`.github/workflows/test.yml`) and, for the live site, every morning.

```
bundle install && npm ci
npm run build          # builds _site/ exactly as GitHub Pages does (LANG must be UTF-8; the script sets it)
npm run test:unit      # the demo's scoring rules (tests/unit) and the contact worker
npm run test:static    # all 175 built pages and the translations (tests/static)
npx playwright install --with-deps chromium firefox webkit
npm run test:e2e       # real browsers (tests/e2e)
npm run perf           # Lighthouse, mobile and desktop, with budgets (needs the build)
npm run test:live      # the smoke and language tests against the live site
```

| Layer | What it checks |
| --- | --- |
| `tests/unit` | `assets/js/rules.js`: every scoring box, the joker rule, the bonuses, all 7,776 rolls |
| `tests/static/structure` | the 58 languages × 3 pages exist, the sitemap lists them with every `hreflang` alternate, robots, CNAME, nothing source-only is published |
| `tests/static/head` | titles, descriptions, canonical, `hreflang` (complete and reciprocal), Open Graph, JSON-LD, `lang` and `dir` on every page |
| `tests/static/content` | one `h1`, heading order, unique ids, every link and anchor resolves, only known external hosts, image alt and sizes, no template leftovers, copy rules |
| `tests/static/i18n` | every language file has English's keys, placeholders, markup and links |
| `tests/static/assets` | fonts, images, social card sizes, price table, byte budgets |
| `tests/e2e` | a smoke test, a whole game of the demo, language detection and saved choice, local prices, axe accessibility on all 58 languages, 14 screen sizes, every language at 320, 768 and 1280 px, the header in every language, no layout shift, loading weight, no JavaScript, no WebGL. Run in Chromium, Firefox, WebKit, Pixel 7, iPhone 14 and iPad Pro 11 profiles |

After adding a store badge run `node scripts/badge-sizes.mjs` (the static tests fail until `_data/badge_sizes.json` matches the files).

## Where things are

| What | Where |
| --- | --- |
| Product name, price, free-tier limits, App Store link | `_config.yml` |
| Every word on the site, per language | `_data/i18n/<code>.yml` |
| The list of languages and which are switched on | `_data/languages.yml` |
| Page structure | `_layouts/home.html` (landing page), `_layouts/page.html` (privacy, support), `_layouts/base.html` (head, nav, footer) |
| Styles and the playable demo | `assets/css/site.css`, `assets/js/site.js` (scoring rules in `assets/js/rules.js`, the hero dice in `assets/js/dice3d.js`) |
| Social card and icons | `assets/img/og.png`, `favicon.png`, `favicon-32.png`, `assets/img/icon-128.png`, `apple-touch-icon.png` (icons are cut from the app icon; the social card source is `scripts/og.html`) |

## Common changes

**Rename the game.** Change `app.name` (and `app.monogram`, the initials on the felt) in
`_config.yml`. Text uses the `{app}` placeholder, so every language follows. Then regenerate
`assets/img/og.png` from `scripts/og.html`, and update `CNAME` if the domain changes.

**App Store.** Live since 2026-12-09 as Apple ID 6843219615: `store.url` and `store.app_id` in
`_config.yml`. With `app_id` set, Safari on iPhone shows a Smart App Banner.

**Go live on Google Play.** Set `store.play_live: true` in `_config.yml` to show the Google Play
badge (it links to `store.play_url`).

**Change the price or the free tier.** `store.price`, `free.players` and `free.games_per_day` in
`_config.yml` (shown wherever the text says `{price}`, `{free_players}` or `{free_games}`).

**Support email.** Set `app.support_email`. The support page shows a contact button once it's set.

**Screenshots.** The hero phone shows `assets/img/screens/game-<lang>.webp` (with a `.jpg`
fallback), 581×1259 or any 1179×2556-shaped image.

## Adding a language

1. `scripts/new-language.sh fr` creates `fr/`, `fr/privacy/` and `fr/support/` and copies
   `en.yml` to `_data/i18n/fr.yml`.
2. Translate `_data/i18n/fr.yml`. Keep the keys, the `{placeholders}` and any `<em>`/`<strong>` tags.
3. Optionally add `assets/img/badges/app-store-fr.svg` (Apple's localised badge, from
   [Apple's marketing tools](https://toolbox.marketingtools.apple.com/en-us/app-store/)) and
   localised screenshots. English versions are used until then.
4. Set `enabled: true` for the language in `_data/languages.yml`. The footer gets a language menu,
   and `hreflang` links and the sitemap pick it up automatically. Right-to-left languages
   (Arabic, Hebrew, Persian, Urdu) are laid out right to left.

## Hosting

GitHub Pages serves the `main` branch at the custom domain in `CNAME`. DNS for wwarby.com is on
Cloudflare: `rainbow-yatzy` is a CNAME to `wwarby.github.io`, DNS only (not proxied), so GitHub
can issue the HTTPS certificate.

The apps' support form posts to `contact-worker/`, a Cloudflare Worker at
`rainbow-yatzy-api.wwarby.com/app` that emails the support inbox through Resend, with the
sender's address (if given) as Reply-To, so the inbox address is never shown. Test with
`node --test` in that folder; deploy with `npx wrangler deploy` there. Its secret
`RESEND_API_KEY` is set once with `npx wrangler secret put`. It also has a `/contact` route for
a future website form (needs a Turnstile widget and `TURNSTILE_SECRET`).

## Credits

Fonts: [Jost](https://github.com/indestructible-type/Jost), [Inter](https://rsms.me/inter/) and
[Fraunces](https://github.com/undercasetype/Fraunces), all under the SIL Open Font License, self-hosted.
App Store badge © Apple Inc., used under Apple's
[marketing guidelines](https://developer.apple.com/app-store/marketing/guidelines/).

## Local prices

The pricing card shows each visitor the full-game price in their own currency. `_data/prices.json` holds the App Store price in every territory, and `assets/js/site.js` picks the visitor's country from their browser's language region (or time zone). Regenerate it after changing the price in App Store Connect:

```
node scripts/iap-prices.mjs   # needs ../rainbow-yatzy and its App Store Connect key
```

Until it has been run, or for a country it doesn't list, the card shows the default (US$4.99).
