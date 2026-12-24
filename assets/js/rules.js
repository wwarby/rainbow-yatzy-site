/* Rainbow Yatzy scoring for the playable demo, the same rules as the app's
   RainbowGameEngine (including the Yatzy bonus and the joker rule). Pure functions with no DOM,
   so tests/unit/rules.test.mjs can run them in Node. Loaded before site.js. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RYRules = api;
})(globalThis, function () {
  'use strict';

  var UPPER = ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes'];
  var ALL = UPPER.concat(['three_kind', 'four_kind', 'full_house', 'small_straight', 'large_straight', 'chance', 'yatzy', 'red', 'green', 'blue', 'colour_full', 'flush']);

  /* What each open box would score for dice [{ v: 1..6, c: 'red'|'green'|'blue' }] given the
     scores already entered ({ box: points }). `joker` is true when the dice are a second Yatzy. */
  function potentials(dice, scores) {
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
    var joker = isYatzy && scores.yatzy === 50;
    var upperCat = UPPER[values[0] - 1];
    ALL.forEach(function (cat) {
      if (scores[cat] != null) return;
      if (!joker) { out[cat] = normal(cat); return; }
      if (scores[upperCat] == null) { out[cat] = cat === upperCat ? values[0] * 5 : 0; return; }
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

  function upperSum(scores) { return UPPER.reduce(function (a, c) { return a + (scores[c] || 0); }, 0); }
  function grandTotal(scores, yatzyBonus) {
    var s = ALL.reduce(function (a, c) { return a + (scores[c] || 0); }, 0);
    return s + (upperSum(scores) >= 63 ? 35 : 0) + (yatzyBonus || 0) * 100;
  }
  function scoredCount(scores) { return ALL.filter(function (c) { return scores[c] != null; }).length; }

  return { UPPER: UPPER, ALL: ALL, potentials: potentials, upperSum: upperSum, grandTotal: grandTotal, scoredCount: scoredCount };
});
