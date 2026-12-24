// The demo's scoring rules, checked box by box and against the app's own engine tests' cases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
// rules.js is a plain browser script that sets window.RYRules; in Node it sets the same name on globalThis.
import '../../assets/js/rules.js';
const R = globalThis.RYRules;

const dice = (spec) => spec.split(' ').map((s) => ({ v: Number(s[0]), c: { r: 'red', g: 'green', b: 'blue' }[s[1]] }));
const score = (spec, cat, scores = {}) => R.potentials(dice(spec), scores).scores[cat];

test('lists 18 boxes, six of them the upper section', () => {
  assert.equal(R.ALL.length, 18);
  assert.equal(new Set(R.ALL).size, 18);
  assert.deepEqual(R.UPPER, ['ones', 'twos', 'threes', 'fours', 'fives', 'sixes']);
});

test('upper boxes count only matching faces', () => {
  const d = '3r 3g 3b 5r 1g';
  assert.equal(score(d, 'ones'), 1);
  assert.equal(score(d, 'twos'), 0);
  assert.equal(score(d, 'threes'), 9);
  assert.equal(score(d, 'fives'), 5);
  assert.equal(score(d, 'sixes'), 0);
});

test('three and four of a kind score the dice total, or nothing', () => {
  assert.equal(score('4r 4g 4b 2r 1g', 'three_kind'), 15);
  assert.equal(score('4r 4g 4b 2r 1g', 'four_kind'), 0);
  assert.equal(score('4r 4g 4b 4r 1g', 'four_kind'), 17);
  assert.equal(score('4r 4g 4b 4r 4g', 'three_kind'), 20);
  assert.equal(score('1r 2g 3b 4r 6g', 'three_kind'), 0);
});

test('full house needs exactly three and two; five of a kind is not one', () => {
  assert.equal(score('2r 2g 5b 5r 5g', 'full_house'), 25);
  assert.equal(score('2r 2g 2b 5r 6g', 'full_house'), 0);
  assert.equal(score('2r 2g 2b 2r 2g', 'full_house'), 0);
  assert.equal(score('2r 2g 2b 2r 5g', 'full_house'), 0);
});

test('straights', () => {
  assert.equal(score('1r 2g 3b 4r 6g', 'small_straight'), 30);
  assert.equal(score('2r 3g 4b 5r 5g', 'small_straight'), 30);
  assert.equal(score('3r 4g 5b 6r 6g', 'small_straight'), 30);
  assert.equal(score('1r 2g 3b 5r 6g', 'small_straight'), 0);
  assert.equal(score('1r 2g 3b 4r 5g', 'large_straight'), 40);
  assert.equal(score('6r 2g 3b 4r 5g', 'large_straight'), 40);
  assert.equal(score('1r 2g 3b 4r 6g', 'large_straight'), 0);
  assert.equal(score('1r 2g 3b 4r 5g', 'small_straight'), 30);
});

test('chance is the total', () => {
  assert.equal(score('6r 6g 6b 6r 6g', 'chance'), 30);
  assert.equal(score('1r 1g 1b 1r 1g', 'chance'), 5);
});

test('yatzy is 50 only for five equal faces whatever the colours', () => {
  assert.equal(score('4r 4g 4b 4r 4g', 'yatzy'), 50);
  assert.equal(score('4r 4g 4b 4r 5g', 'yatzy'), 0);
});

test('colour boxes sum the faces of that colour', () => {
  const d = '6r 2r 5g 3b 4g';
  assert.equal(score(d, 'red'), 8);
  assert.equal(score(d, 'green'), 9);
  assert.equal(score(d, 'blue'), 3);
  assert.equal(score('6r 6r 6r 6r 6r', 'green'), 0);
});

test('colour full house is three of one colour and two of another; one colour for all five is the 35-point box', () => {
  assert.equal(score('1r 2r 3r 4g 5g', 'colour_full'), 15);
  assert.equal(score('1r 2r 3r 4g 5b', 'colour_full'), 0);
  assert.equal(score('1r 2r 3r 4r 5g', 'colour_full'), 0);
  assert.equal(score('1b 2b 3b 4b 5b', 'colour_full'), 0);
  assert.equal(score('1b 2b 3b 4b 5b', 'flush'), 35);
  assert.equal(score('1b 2b 3b 4b 5g', 'flush'), 0);
});

test('boxes already filled are not offered', () => {
  const p = R.potentials(dice('1r 2g 3b 4r 5g'), { ones: 3, chance: 20 }).scores;
  assert.equal('ones' in p, false);
  assert.equal('chance' in p, false);
  assert.equal(Object.keys(p).length, 16);
});

test('no joker for a first Yatzy, or a Yatzy after a zero in the Yatzy box', () => {
  assert.equal(R.potentials(dice('5r 5g 5b 5r 5g'), {}).joker, false);
  assert.equal(R.potentials(dice('5r 5g 5b 5r 5g'), { yatzy: 0 }).joker, false);
  assert.equal(score('5r 5g 5b 5r 5g', 'yatzy', { yatzy: 0 }), undefined);
});

test('joker with the matching upper box open offers only that box', () => {
  const p = R.potentials(dice('4r 4g 4b 4r 4g'), { yatzy: 50 });
  assert.equal(p.joker, true);
  assert.equal(p.scores.fours, 20);
  for (const cat of R.ALL) if (cat !== 'fours' && cat in p.scores) assert.equal(p.scores[cat], 0, cat);
});

test('joker with the upper box filled scores the lower boxes at their fixed values; colour boxes score normally', () => {
  const p = R.potentials(dice('2r 2g 2b 2r 2g'), { yatzy: 50, twos: 6 });
  assert.equal(p.joker, true);
  assert.equal(p.scores.full_house, 25);
  assert.equal(p.scores.small_straight, 30);
  assert.equal(p.scores.large_straight, 40);
  assert.equal(p.scores.three_kind, 10);
  assert.equal(p.scores.four_kind, 10);
  assert.equal(p.scores.chance, 10);
  assert.equal(p.scores.ones, 0);
  assert.equal(p.scores.red, 4);
  assert.equal(p.scores.green, 4);
  assert.equal(p.scores.blue, 2);
  assert.equal(p.scores.colour_full, 0);
  assert.equal(p.scores.flush, 0);
  const mono = R.potentials(dice('2r 2r 2r 2r 2r'), { yatzy: 50, twos: 6 });
  assert.equal(mono.scores.flush, 35);
  assert.equal(mono.scores.red, 10);
});

test('upper bonus is 35 from 63 points; each Yatzy bonus is 100', () => {
  const sixty3 = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 };
  assert.equal(R.upperSum(sixty3), 63);
  assert.equal(R.grandTotal(sixty3, 0), 63 + 35);
  const sixty2 = { ...sixty3, ones: 2 };
  assert.equal(R.grandTotal(sixty2, 0), 62);
  assert.equal(R.grandTotal({ yatzy: 50 }, 2), 250);
  assert.equal(R.grandTotal({}, 0), 0);
});

test('counts scored boxes', () => {
  assert.equal(R.scoredCount({}), 0);
  assert.equal(R.scoredCount({ ones: 0, chance: 12 }), 2);
  assert.equal(R.scoredCount({ nonsense: 5 }), 0);
});

test('a full sweep of 5-dice rolls never throws and always offers 18 open boxes with sane values', () => {
  const cols = ['red', 'green', 'blue'];
  let n = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) for (let d = 1; d <= 6; d++) for (let e = 1; e <= 6; e++) {
    const roll = [a, b, c, d, e].map((v, i) => ({ v, c: cols[(a + b * 2 + i * c + d) % 3] }));
    const { scores } = R.potentials(roll, {});
    assert.equal(Object.keys(scores).length, 18);
    for (const v of Object.values(scores)) assert.ok(Number.isInteger(v) && v >= 0 && v <= 50);
    n++;
  }
  assert.equal(n, 7776);
});
