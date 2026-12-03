import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../sy_short_game_emulators.html', import.meta.url), 'utf8');
const start = html.indexOf('    function calculateHoleScore(h) {');
const end = html.indexOf('    function updateHoleField(', start);
const defaultsStart = html.indexOf('    function createDefaultHoles() {');
const defaultsEnd = html.indexOf('    let holesData =', defaultsStart);
assert.ok(start >= 0 && end > start);
assert.ok(defaultsStart >= 0 && defaultsEnd > defaultsStart);
const context = vm.createContext({});
vm.runInContext('const TEE_PROXIMITY_OVER_SEVEN = 8, RECOVERY_PROXIMITY_OVER_THREE = 4;\n' + html.slice(defaultsStart, defaultsEnd) + html.slice(start, end), context);
const roundStart = html.indexOf('    function calculateRoundScore(holes) {');
const roundEnd = html.indexOf('    function showToast(', roundStart);
assert.ok(roundStart >= 0 && roundEnd > roundStart);
vm.runInContext(html.slice(roundStart, roundEnd), context);
const score = context.calculateHoleScore;

const hole = {
  greenHit: true,
  teeProximity: 6,
  recoveryType: 'chip',
  chipDifficulty: 2,
  bunkerDifficulty: 'mid',
  chipProximity: 4,
  putts: 1,
};

test('tee hole-in adds ten points to the existing proximity score', () => {
  const result = score({ ...hole, putts: 0 });
  assert.equal(result.wedgePts, 13);
  assert.equal(result.puttDist, 0);
  assert.equal(result.puttPts, 0);
  assert.equal(result.holeNet, 13);
});

test('chip and bunker hole-ins add five points to their proximity scores', () => {
  for (const recoveryType of ['chip', 'bunker']) {
    const result = score({ ...hole, greenHit: false, recoveryType, putts: 0 });
    assert.equal(result.wedgePts, -3);
    assert.equal(result.chipPts, 7);
    assert.equal(result.puttDist, 0);
    assert.equal(result.holeNet, 4);
  }
});

test('non-hole-in scoring remains unchanged, even at zero proximity', () => {
  const tee = score({ ...hole, teeProximity: 0 });
  assert.equal(tee.wedgePts, 3);
  assert.equal(tee.puttPts, 1);
  const chip = score({ ...hole, greenHit: false, chipProximity: 0 });
  assert.equal(chip.chipPts, 2);
  assert.equal(chip.puttPts, 1);
});

test('reset holes are unscored and do not treat unselected putts as a hole-in', () => {
  const holes = context.createDefaultHoles();
  assert.equal(holes.length, 9);
  for (const empty of holes) {
    assert.equal(empty.distance, 0);
    assert.equal(empty.putts, null);
    assert.equal(score(empty).holeNet, 0);
    assert.equal(score({ ...empty, greenHit: true }).holeNet, 0);
  }
  assert.equal(score({ ...holes[0], greenHit: true, putts: 0 }).holeNet, 13);
});

test('an unfinished recovery does not invent a difficulty or proximity score', () => {
  const empty = context.createDefaultHoles()[0];
  assert.equal(score({ ...empty, greenHit: false }).holeNet, -3);
  assert.equal(score({ ...empty, greenHit: false, recoveryType: 'chip' }).chipPts, 0);
  assert.equal(score({ ...empty, greenHit: false, recoveryType: 'chip', putts: 0 }).chipPts, 5);
  assert.equal(score({ ...empty, greenHit: false, recoveryType: 'chip', chipDifficulty: 2, putts: 0 }).chipPts, 7);
});

test('tee proximity penalizes 7 yards and beyond without changing putting thresholds', () => {
  assert.equal(score({ ...hole, teeProximity: 2 }).wedgePts, 3);
  assert.equal(score({ ...hole, teeProximity: 2.01 }).wedgePts, 1);
  assert.equal(score({ ...hole, teeProximity: 3 }).wedgePts, 1);
  assert.equal(score({ ...hole, teeProximity: 3.01 }).wedgePts, 0);
  assert.equal(score({ ...hole, teeProximity: null }).wedgePts, 0);
  assert.equal(score({ ...hole, teeProximity: 6 }).wedgePts, 0);
  const seven = score({ ...hole, teeProximity: 7 });
  assert.equal(seven.wedgePts, -1);
  assert.equal(seven.puttPts, 4);
  const overSeven = score({ ...hole, teeProximity: 8 });
  assert.equal(overSeven.wedgePts, -1);
  assert.equal(overSeven.puttPts, 1);
  assert.equal(context.formatPuttDistance(hole, overSeven.puttDist), '7y 초과');
  assert.equal(context.formatPuttDistance({ ...hole, greenHit: false, chipProximity: 2 }, 8), '8.0yd');
  assert.equal(score({ ...hole, teeProximity: 8, putts: 0 }).wedgePts, 13);
});

test('recovery over 3 yards uses the separately selected putting range', () => {
  const recovery = { ...hole, greenHit: false, chipProximity: 4 };
  const pending = score(recovery);
  assert.equal(pending.chipPts, -3);
  assert.equal(pending.puttDist, null);
  assert.equal(pending.puttPts, 1);
  for (const [distance, onePutt, twoPutts, label] of [
    [5, 2, -2, '3y 초과~5y'],
    [7, 4, -1, '5y 초과~7y'],
    [8, 1, 0, '7y 초과'],
  ]) {
    const recorded = { ...recovery, recoveryPuttDistance: distance };
    assert.equal(score(recorded).chipPts, -3);
    assert.equal(score(recorded).puttPts, onePutt);
    assert.equal(score({ ...recorded, putts: 2 }).puttPts, twoPutts);
    assert.equal(context.formatPuttDistance(recorded, distance), label);
  }
  assert.equal(score({ ...recovery, putts: 0 }).chipPts, 7);
  assert.equal(score({ ...recovery, chipProximity: 3 }).chipPts, 0);
});

test('nine-hole under-par score adds one point per stroke up to nine', () => {
  const holes = Array.from({ length: 9 }, () => ({ greenHit: true, putts: 2, chipShots: 1 }));
  for (let under = 0; under <= 9; under++) {
    const round = context.calculateRoundScore(holes.map((h, i) => ({ ...h, putts: i < under ? 1 : 2 })));
    assert.equal(round.strokes, 27 - under);
    assert.equal(round.relativeToPar, -under || 0);
    assert.equal(round.bonus, under);
  }
  const holeInOnes = context.calculateRoundScore(holes.map(h => ({ ...h, putts: 0 })));
  assert.equal(holeInOnes.strokes, 9);
  assert.equal(holeInOnes.bonus, 9);
});

test('round score counts recovery shots and exact putts, with no over-par penalty', () => {
  const holes = Array.from({ length: 9 }, () => ({ greenHit: true, putts: 1, chipShots: 1 }));
  holes[0] = { greenHit: false, chipShots: 2, putts: 4 };
  const round = context.calculateRoundScore(holes);
  assert.equal(round.chipShots, 2);
  assert.equal(round.putts, 12);
  assert.equal(round.strokes, 23);
  assert.equal(round.bonus, 4);
  holes[0].putts = 9;
  assert.equal(context.calculateRoundScore(holes).bonus, 0);
});

test('incomplete holes never receive a round score bonus', () => {
  const holes = Array.from({ length: 9 }, () => ({ greenHit: true, putts: 1, chipShots: 1 }));
  assert.equal(context.calculateRoundScore(holes.slice(0, 8)), null);
  assert.equal(context.calculateRoundScore(holes.map((h, i) => i === 0 ? { ...h, greenHit: null } : h)), null);
  assert.equal(context.calculateRoundScore(holes.map((h, i) => i === 0 ? { ...h, putts: null } : h)), null);
  assert.equal(context.calculateRoundScore(holes.map((h, i) => i === 0 ? { ...h, greenHit: false, chipShots: 0 } : h)), null);
});
