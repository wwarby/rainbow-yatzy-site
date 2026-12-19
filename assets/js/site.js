/* Rainbow Yatzy · marketing site behaviour.
   1. Page chrome: sticky nav, active section, scroll reveal, phone tilt, language menu.
   2. The "try a turn" demo: a solitaire game of Rainbow on the page, scored with
      the same rules as the app's RainbowGameEngine (including the Yatzy bonus and joker). */
(function () {
  'use strict';
  var doc = document.documentElement;
  doc.classList.add('js');
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Chrome ---------- */
  var nav = document.querySelector('[data-nav]');
  function onScroll() { if (nav) nav.classList.toggle('is-scrolled', window.scrollY > 8); }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Language menus: remember the choice so automatic language detection never overrides it.
  document.querySelectorAll('[data-lang-menu]').forEach(function (menu) {
    menu.addEventListener('change', function () {
      var opt = menu.options[menu.selectedIndex];
      try { localStorage.setItem('lang', opt.getAttribute('data-code')); } catch (e) { /* private mode */ }
      window.location.href = menu.value;
    });
  });

  if ('IntersectionObserver' in window) {
    var revealables = document.querySelectorAll('.section__head, .mode, .combo, .feature, .plan, .promise, .qa, .closing__tray, .board__card, .board__table');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    revealables.forEach(function (el, i) {
      el.classList.add('reveal');
      el.style.transitionDelay = (i % 4) * 70 + 'ms';
      io.observe(el);
    });

    var links = document.querySelectorAll('.nav__links a');
    if (links.length) {
      var byId = {};
      links.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
      var spy = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          var a = byId[e.target.id];
          if (a && e.isIntersecting) {
            links.forEach(function (l) { l.classList.remove('is-active'); });
            a.classList.add('is-active');
          }
        });
      }, { rootMargin: '-45% 0px -50% 0px' });
      Object.keys(byId).forEach(function (id) { var s = document.getElementById(id); if (s) spy.observe(s); });
    }
  }

  var phone = document.querySelector('[data-tilt]');
  if (phone && !reduceMotion && window.matchMedia('(hover: hover) and (min-width: 901px)').matches) {
    var rtl = doc.dir === 'rtl';
    var stage = phone.parentElement;
    stage.addEventListener('pointermove', function (e) {
      var r = stage.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      phone.style.transform = 'translate(' + (rtl ? '50%' : '-50%') + ', -50%) rotateY(' + ((rtl ? 14 : -14) + x * 14) + 'deg) rotateX(' + (6 - y * 10) + 'deg) rotateZ(' + (rtl ? -2 : 2) + 'deg)';
    });
    stage.addEventListener('pointerleave', function () { phone.style.transform = ''; });
  }

  /* ---------- Demo ---------- */
  var board = document.querySelector('[data-demo]');
  var textEl = document.getElementById('demo-text');
  if (!board || !textEl) return;
  var T = JSON.parse(textEl.textContent);

  var PIPS = { 1: ['c'], 2: ['tl', 'br'], 3: ['tl', 'c', 'br'], 4: ['tl', 'tr', 'bl', 'br'], 5: ['tl', 'tr', 'c', 'bl', 'br'], 6: ['tl', 'tr', 'ml', 'mr', 'bl', 'br'] };
  var COLOURS = ['red', 'green', 'blue'];
  var UPPER = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'];
  var ALL = UPPER.concat(['three_kind', 'four_kind', 'full_house', 'small_straight', 'large_straight', 'chance', 'yatzy', 'red', 'green', 'blue', 'colour_full', 'flush']);

  var tray = board.querySelector('.tray');
  var felt = board.querySelector('[data-felt]');
  var rack = board.querySelector('[data-rack]');
  var layer = board.querySelector('[data-dice]');
  var hint = board.querySelector('[data-hint]');
  var rollBtn = board.querySelector('[data-roll]');
  var rollLabel = board.querySelector('[data-roll-label]');
  var rollDots = rollBtn.querySelectorAll('.rolls i');
  var scoreBtn = board.querySelector('[data-score-btn]');
  var scoreName = board.querySelector('[data-score-name]');
  var scorePts = board.querySelector('[data-score-pts]');
  var msg = board.querySelector('[data-msg]');
  var tiles = {};
  board.querySelectorAll('[data-cat]').forEach(function (b) { tiles[b.getAttribute('data-cat')] = b; });

  var state;
  var dice = [];

  function rand(n) {
    if (window.crypto && window.crypto.getRandomValues) {
      var a = new Uint32Array(1); window.crypto.getRandomValues(a); return a[0] % n;
    }
    return Math.floor(Math.random() * n);
  }
  function fmt(s, vars) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; }); }

  function newGame() {
    state = { scores: {}, yatzyBonus: 0, rollsLeft: 3, rolled: false, selected: null, ctaShown: state ? state.ctaShown : false };
    dice.forEach(function (d) { d.el.remove(); });
    dice = [];
    for (var i = 0; i < 5; i++) {
      var el = document.createElement('button');
      el.type = 'button';
      el.className = 'die die--red is-out';
      el.tabIndex = -1;
      el.addEventListener('click', toggleKeep.bind(null, i));
      layer.appendChild(el);
      dice.push({ el: el, v: 1, c: 'red', kept: false, slot: -1, fx: 0.5, fy: 0.5, rot: 0 });
    }
    board.querySelector('[data-gameover]').hidden = true;
    msg.textContent = '';
    render();
  }

  function drawFace(d) {
    d.el.className = d.el.className.replace(/die--(red|green|blue)/, 'die--' + d.c);
    d.el.setAttribute('data-v', d.v);
    d.el.innerHTML = PIPS[d.v].map(function (p) { return '<i class="pip pip--' + p + '"></i>'; }).join('');
  }

  /* Geometry: where the felt and the rack slots sit inside the tray. */
  function geometry() {
    var tr = tray.getBoundingClientRect(), fr = felt.getBoundingClientRect();
    var size = Math.round(Math.min(64, Math.max(34, fr.width * 0.16)));
    var slots = Array.prototype.map.call(rack.querySelectorAll('.rack__slot'), function (s) {
      var r = s.getBoundingClientRect();
      return { x: r.left - tr.left + r.width / 2, y: r.top - tr.top + r.height / 2 };
    });
    return { felt: { x: fr.left - tr.left, y: fr.top - tr.top, w: fr.width, h: fr.height }, size: size, slots: slots };
  }

  function place(d, g, animate) {
    var x, y, rot;
    if (d.kept) { x = g.slots[d.slot].x; y = g.slots[d.slot].y; rot = 0; }
    else { x = g.felt.x + d.fx * g.felt.w; y = g.felt.y + d.fy * g.felt.h; rot = d.rot; }
    d.el.style.setProperty('--s', g.size + 'px');
    if (!animate) d.el.style.transition = 'none';
    d.el.style.transform = 'translate(' + (x - g.size / 2) + 'px,' + (y - g.size / 2) + 'px) rotate(' + rot + 'deg)';
    if (!animate) { d.el.offsetWidth; d.el.style.transition = ''; }
  }

  /* Scatter loose dice on the felt without overlaps, like the app does after a throw. */
  function scatter(list, g) {
    var taken = dice.filter(function (d) { return !d.kept && list.indexOf(d) < 0; }).map(function (d) { return { x: d.fx * g.felt.w, y: d.fy * g.felt.h }; });
    var min = g.size * 1.5, pad = g.size * 0.85;
    list.forEach(function (d) {
      var best = null;
      for (var tries = 0; tries < 60; tries++) {
        var px = pad + Math.random() * (g.felt.w - pad * 2), py = pad + Math.random() * (g.felt.h - pad * 2.2);
        var ok = taken.every(function (p) { return Math.hypot(p.x - px, p.y - py) > min; });
        best = { x: px, y: py };
        if (ok) break;
      }
      taken.push(best);
      d.fx = best.x / g.felt.w; d.fy = best.y / g.felt.h;
      d.rot = rand(70) - 35;
    });
  }

  function roll() {
    if (state.rollsLeft <= 0 || state.rolling) return;
    var g = geometry();
    var loose = dice.filter(function (d) { return !d.kept; });
    if (!loose.length) return;
    state.rollsLeft--;
    state.rolled = true;
    state.selected = null;
    state.rolling = true;
    loose.forEach(function (d) { d.v = 1 + rand(6); d.c = COLOURS[rand(3)]; });
    scatter(loose, g);
    hint.style.opacity = 0;

    var duration = reduceMotion ? 0 : 900;
    var done = 0;
    loose.forEach(function (d, i) {
      d.el.classList.remove('is-out');
      d.el.tabIndex = 0;
      var endX = g.felt.x + d.fx * g.felt.w - g.size / 2, endY = g.felt.y + d.fy * g.felt.h - g.size / 2;
      var startX = g.felt.x + g.felt.w * (0.3 + Math.random() * 0.4) - g.size / 2, startY = g.felt.y + g.felt.h + g.size;
      var midX = (startX + endX) / 2 + (Math.random() - 0.5) * g.size * 2, midY = Math.min(startY, endY) - g.size * (0.6 + Math.random());
      var spin = (Math.random() < 0.5 ? -1 : 1) * (360 + rand(360));
      // The die keeps the face and colour it lands on for the whole throw, and tumbles onto it.
      drawFace(d);
      place(d, g, false);
      if (duration && d.el.animate) {
        var anim = d.el.animate([
          { transform: 'translate(' + startX + 'px,' + startY + 'px) rotate(' + (d.rot - spin) + 'deg) scale(1.1)' },
          { transform: 'translate(' + midX + 'px,' + midY + 'px) rotate(' + (d.rot - spin * 0.35) + 'deg) scale(1.18)', offset: 0.45 },
          { transform: 'translate(' + endX + 'px,' + (endY - g.size * 0.12) + 'px) rotate(' + (d.rot + 6) + 'deg) scale(1.02)', offset: 0.8 },
          { transform: 'translate(' + endX + 'px,' + endY + 'px) rotate(' + d.rot + 'deg) scale(1)' }
        ], { duration: duration + i * 70, easing: 'cubic-bezier(.25,.7,.3,1)' });
        anim.onfinish = function () {
          if (++done === loose.length) settle();
        };
      } else {
        if (++done === loose.length) settle();
      }
    });
    render();
  }

  function settle() {
    state.rolling = false;
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) { /* not supported */ } }
    render();
  }

  function toggleKeep(i) {
    var d = dice[i];
    if (!state.rolled || state.rolling || state.rollsLeft === 0) return;
    var g = geometry();
    if (d.kept) {
      d.kept = false; d.slot = -1;
      scatter([d], g);
    } else {
      var used = dice.filter(function (x) { return x.kept; }).map(function (x) { return x.slot; });
      for (var s = 0; s < 5; s++) if (used.indexOf(s) < 0) { d.slot = s; break; }
      d.kept = true;
    }
    place(d, g, true);
    render();
  }

  /* Scoring, as in RainbowGameEngine.possibleScores. */
  function potentials() {
    var values = dice.map(function (d) { return d.v; });
    var total = values.reduce(function (a, b) { return a + b; }, 0);
    var vc = {}, cc = {};
    dice.forEach(function (d) { vc[d.v] = (vc[d.v] || 0) + 1; cc[d.c] = (cc[d.c] || 0) + 1; });
    var counts = Object.keys(vc).map(function (k) { return vc[k]; });
    var ccounts = Object.keys(cc).map(function (k) { return cc[k]; });
    var has = function (n) { return values.indexOf(n) >= 0; };
    var run = function (a) { return a.every(has); };
    function normal(cat) {
      switch (cat) {
        case 'ones': return (vc[1] || 0) * 1;
        case 'twos': return (vc[2] || 0) * 2;
        case 'threes': return (vc[3] || 0) * 3;
        case 'fours': return (vc[4] || 0) * 4;
        case 'fives': return (vc[5] || 0) * 5;
        case 'sixes': return (vc[6] || 0) * 6;
        case 'three_kind': return counts.some(function (c) { return c >= 3; }) ? total : 0;
        case 'four_kind': return counts.some(function (c) { return c >= 4; }) ? total : 0;
        case 'full_house': return counts.indexOf(3) >= 0 && counts.indexOf(2) >= 0 ? 25 : 0;
        case 'small_straight': return run([1, 2, 3, 4]) || run([2, 3, 4, 5]) || run([3, 4, 5, 6]) ? 30 : 0;
        case 'large_straight': return run([1, 2, 3, 4, 5]) || run([2, 3, 4, 5, 6]) ? 40 : 0;
        case 'chance': return total;
        case 'yatzy': return counts.indexOf(5) >= 0 ? 50 : 0;
        case 'red': case 'green': case 'blue':
          return dice.filter(function (d) { return d.c === cat; }).reduce(function (a, d) { return a + d.v; }, 0);
        case 'colour_full': return ccounts.indexOf(3) >= 0 && ccounts.indexOf(2) >= 0 ? 15 : 0;
        case 'flush': return ccounts.indexOf(5) >= 0 ? 35 : 0;
      }
      return 0;
    }
    var out = {};
    var isYatzy = counts.indexOf(5) >= 0;
    var joker = isYatzy && state.scores.yatzy === 50;
    var upperCat = UPPER[values[0] - 1];
    ALL.forEach(function (cat) {
      if (state.scores[cat] != null) return;
      if (!joker) { out[cat] = normal(cat); return; }
      if (state.scores[upperCat] == null) { out[cat] = cat === upperCat ? values[0] * 5 : 0; return; }
      switch (cat) {
        case 'full_house': out[cat] = 25; break;
        case 'small_straight': out[cat] = 30; break;
        case 'large_straight': out[cat] = 40; break;
        case 'three_kind': case 'four_kind': case 'chance': out[cat] = total; break;
        case 'red': case 'green': case 'blue': case 'colour_full': case 'flush': out[cat] = normal(cat); break;
        default: out[cat] = 0;
      }
    });
    return { scores: out, joker: joker };
  }

  function upperSum() { return UPPER.reduce(function (a, c) { return a + (state.scores[c] || 0); }, 0); }
  function grandTotal() {
    var s = ALL.reduce(function (a, c) { return a + (state.scores[c] || 0); }, 0);
    return s + (upperSum() >= 63 ? 35 : 0) + state.yatzyBonus * 100;
  }
  function scoredCount() { return ALL.filter(function (c) { return state.scores[c] != null; }).length; }

  function selectTile(cat) {
    if (state.scores[cat] != null || state.rolling) return;
    if (!state.rolled) { msg.textContent = T.categories[cat].name + ': ' + T.categories[cat].rule; return; }
    if (state.selected === cat) { commit(); return; }
    state.selected = cat;
    render();
  }

  function commit() {
    var cat = state.selected;
    if (!cat) return;
    var p = potentials();
    var pts = p.scores[cat] || 0;
    if (p.joker) state.yatzyBonus++;
    state.scores[cat] = pts;
    state.selected = null;
    state.rolled = false;
    state.rollsLeft = 3;
    tiles[cat].classList.add('is-fresh');
    setTimeout(function () { tiles[cat].classList.remove('is-fresh'); }, 700);
    msg.textContent = p.joker ? T.bonus_yatzy : '';
    dice.forEach(function (d) { d.kept = false; d.slot = -1; d.el.classList.add('is-out'); d.el.tabIndex = -1; });
    hint.style.opacity = '';
    var n = scoredCount();
    if (n === 3 && !state.ctaShown) {
      state.ctaShown = true;
      msg.innerHTML = '';
      msg.appendChild(document.createTextNode(T.turn_cta + ' '));
      var a = document.createElement('a'); a.href = '#pricing'; a.textContent = '→';
      a.setAttribute('aria-label', document.querySelector('.nav__links a[href="#pricing"]') ? document.querySelector('.nav__links a[href="#pricing"]').textContent : 'Pricing');
      msg.appendChild(a);
    }
    render();
    if (n === ALL.length) setTimeout(gameOver, 500);
  }

  function gameOver() {
    var total = grandTotal();
    board.querySelector('[data-final]').textContent = total;
    board.querySelector('[data-final-body]').textContent = fmt(T.game_over_body, { score: total });
    var go = board.querySelector('[data-gameover]');
    go.hidden = false;
    go.querySelector('[data-new-game]').focus();
  }

  function render() {
    var p = state.rolled && !state.rolling ? potentials().scores : {};
    var round = Math.min(18, scoredCount() + 1);
    board.querySelectorAll('[data-round]').forEach(function (el) { el.textContent = round; });
    board.querySelector('[data-total]').textContent = grandTotal();
    var up = upperSum();
    board.querySelector('[data-upper]').textContent = up;
    board.querySelector('[data-bonus-fill]').style.width = Math.min(100, up / 63 * 100) + '%';
    board.querySelector('[data-bonus-chip]').classList.toggle('is-won', up >= 63);

    ALL.forEach(function (cat) {
      var t = tiles[cat], scoreEl = t.querySelector('[data-score]');
      var scored = state.scores[cat] != null;
      var opt = !scored && p[cat] != null;
      t.classList.toggle('is-scored', scored);
      t.classList.toggle('is-option', opt && p[cat] > 0 && state.selected !== cat);
      t.classList.toggle('is-zero', opt && p[cat] === 0 && state.selected !== cat);
      t.classList.toggle('is-selected', state.selected === cat);
      t.disabled = scored;
      scoreEl.textContent = scored ? state.scores[cat] : (opt ? p[cat] : '');
      var name = T.categories[cat].name;
      t.setAttribute('aria-label', scored ? fmt(T.scored_label, { name: name, score: state.scores[cat] }) : (opt ? fmt(T.score_label, { name: name, score: p[cat] }) : name));
      t.setAttribute('aria-pressed', state.selected === cat ? 'true' : 'false');
    });

    rollDots.forEach(function (dot, i) { dot.classList.toggle('is-used', i >= state.rollsLeft); });
    rollLabel.textContent = state.rolled ? (state.rollsLeft ? T.roll_again : T.rolls_left_0) : T.roll;
    rollBtn.setAttribute('aria-label', rollLabel.textContent + ', ' + T['rolls_left_' + state.rollsLeft]);
    var allKept = dice.every(function (d) { return d.kept; });
    rollBtn.disabled = state.rollsLeft === 0 || state.rolling || (state.rolled && allKept);

    if (state.selected) {
      scoreBtn.hidden = false;
      scoreName.textContent = T.categories[state.selected].name;
      scorePts.textContent = p[state.selected];
      rollBtn.hidden = true;
    } else {
      scoreBtn.hidden = true;
      rollBtn.hidden = false;
    }
    if (state.rolled && !state.rolling && !state.selected && !msg.textContent) {
      msg.textContent = state.rollsLeft ? T.keep_hint : T.pick_box;
    } else if (state.rolled && !state.rolling && !state.selected && (msg.textContent === T.keep_hint || msg.textContent === T.pick_box)) {
      msg.textContent = state.rollsLeft ? T.keep_hint : T.pick_box;
    }

    board.querySelector('[data-kept-count]').textContent = dice.filter(function (d) { return d.kept; }).length;
    dice.forEach(function (d, i) {
      d.el.setAttribute('aria-label', fmt(T.dice_label, { n: i + 1, value: d.v, colour: T['colour_' + d.c] }) + (d.kept ? ', ' + T.kept_label : ''));
      d.el.setAttribute('aria-pressed', d.kept ? 'true' : 'false');
    });
  }

  function relayout() {
    var g = geometry();
    dice.forEach(function (d) { place(d, g, false); });
  }

  rollBtn.addEventListener('click', roll);
  scoreBtn.addEventListener('click', commit);
  Object.keys(tiles).forEach(function (cat) { tiles[cat].addEventListener('click', function () { selectTile(cat); }); });
  board.querySelector('[data-new-game]').addEventListener('click', function () { newGame(); rollBtn.focus(); });
  felt.addEventListener('click', function (e) { if (e.target === felt || e.target.closest('.felt__seal, .felt__hint')) { if (!state.rolled) roll(); } });

  var resizeTimer;
  window.addEventListener('resize', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(relayout, 80); });

  newGame();
  relayout();
})();

/* The visitor's own App Store price for the full-game unlock. _data/prices.json
   (written from App Store Connect by scripts/iap-prices.mjs) holds the price in
   every territory; the country comes from the browser's language region, or its
   time zone when the language has none. Unknown countries keep the default. */
(function () {
  var spans = document.querySelectorAll('.js-price');
  var data = document.getElementById('store-prices');
  if (!spans.length || !data || !window.Intl || !Intl.NumberFormat) return;
  var table;
  try { table = JSON.parse(data.textContent); } catch (e) { return; }
  if (!table || !table.prices) return;
  var ZONES = {
    'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE', 'Europe/Madrid': 'ES',
    'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL', 'Europe/Brussels': 'BE', 'Europe/Vienna': 'AT', 'Europe/Zurich': 'CH',
    'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK', 'Europe/Helsinki': 'FI', 'Europe/Warsaw': 'PL',
    'Europe/Prague': 'CZ', 'Europe/Bratislava': 'SK', 'Europe/Budapest': 'HU', 'Europe/Bucharest': 'RO', 'Europe/Sofia': 'BG',
    'Europe/Athens': 'GR', 'Europe/Lisbon': 'PT', 'Europe/Istanbul': 'TR', 'Europe/Kyiv': 'UA', 'Europe/Kiev': 'UA',
    'Europe/Moscow': 'RU', 'Europe/Zagreb': 'HR', 'Europe/Belgrade': 'RS', 'Europe/Ljubljana': 'SI', 'Europe/Tallinn': 'EE',
    'Europe/Riga': 'LV', 'Europe/Vilnius': 'LT', 'Europe/Luxembourg': 'LU', 'Atlantic/Reykjavik': 'IS', 'Europe/Skopje': 'MK',
    'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR', 'Asia/Shanghai': 'CN', 'Asia/Hong_Kong': 'HK', 'Asia/Taipei': 'TW',
    'Asia/Singapore': 'SG', 'Asia/Kuala_Lumpur': 'MY', 'Asia/Bangkok': 'TH', 'Asia/Jakarta': 'ID', 'Asia/Manila': 'PH',
    'Asia/Ho_Chi_Minh': 'VN', 'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD',
    'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA', 'Asia/Jerusalem': 'IL', 'Asia/Tehran': 'IR', 'Asia/Almaty': 'KZ',
    'Africa/Cairo': 'EG', 'Africa/Johannesburg': 'ZA', 'Africa/Lagos': 'NG', 'Africa/Nairobi': 'KE', 'Africa/Casablanca': 'MA',
    'Africa/Addis_Ababa': 'ET', 'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Australia/Brisbane': 'AU',
    'Australia/Perth': 'AU', 'Australia/Adelaide': 'AU', 'Pacific/Auckland': 'NZ', 'America/Toronto': 'CA',
    'America/Vancouver': 'CA', 'America/Montreal': 'CA', 'America/Edmonton': 'CA', 'America/Mexico_City': 'MX',
    'America/Sao_Paulo': 'BR', 'America/Argentina/Buenos_Aires': 'AR', 'America/Buenos_Aires': 'AR', 'America/Santiago': 'CL',
    'America/Bogota': 'CO', 'America/Lima': 'PE', 'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US',
    'America/Los_Angeles': 'US', 'America/Phoenix': 'US', 'America/Anchorage': 'US', 'Pacific/Honolulu': 'US'
  };
  function country() {
    var langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    for (var i = 0; i < langs.length; i++) {
      var m = /^[a-z]{2,3}(?:-[A-Za-z]{4})?-([A-Z]{2})\b/i.exec(langs[i] || '');
      if (m) return m[1].toUpperCase();
    }
    try { return ZONES[Intl.DateTimeFormat().resolvedOptions().timeZone] || null; } catch (e) { return null; }
  }
  var c = country();
  var price = (c && table.prices[c]) || table['default'];
  if (!price || !price.currency) return;
  var locale = document.documentElement.lang || navigator.language || 'en';
  var whole = price.amount % 1 === 0;
  var text;
  try {
    text = new Intl.NumberFormat(locale, whole
      ? { style: 'currency', currency: price.currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }
      : { style: 'currency', currency: price.currency }).format(price.amount);
  } catch (e) { return; }
  spans.forEach(function (el) { el.textContent = text; });
})();

/* Shrink text that must stay on one line just enough to fit, for languages with long words:
   the one-word prices ("Free", "Pay once") and the scorecard's short box labels. */
(function () {
  var prices = document.querySelectorAll('.plan__price--word, .plan__price--fit');
  var labels = document.querySelectorAll('.tile__label');
  if (!prices.length && !labels.length) return;
  function textWidth(el) { var r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width; }
  function fit() {
    prices.forEach(function (el) {
      el.style.fontSize = '';
      var size = parseFloat(getComputedStyle(el).fontSize), guard = 40;
      while (el.scrollWidth > el.clientWidth + 1 && size > 18 && guard--) { size *= 0.95; el.style.fontSize = size + 'px'; }
    });
    labels.forEach(function (el) {
      el.style.fontSize = ''; el.style.letterSpacing = '';
      var room = (el.parentElement.clientWidth || 0) - 6;
      if (room <= 0 || textWidth(el) <= room) return;
      el.style.letterSpacing = '0';
      var size = parseFloat(getComputedStyle(el).fontSize), guard = 20;
      while (textWidth(el) > room && size > 6 && guard--) { size *= 0.94; el.style.fontSize = size + 'px'; }
    });
  }
  fit();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  window.addEventListener('resize', fit);
})();

// The privacy page's opt-out links are handled by the analytics script (/s.js); keep them from jumping to the top.
document.addEventListener('click', function (e) {
  if (e.target.closest && e.target.closest('[data-analytics-opt-out], [data-analytics-opt-in]')) e.preventDefault();
});
