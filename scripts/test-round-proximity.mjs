import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../golf_rounddatanput(26.8.6f).html', import.meta.url), 'utf8');
const names = ['normResultKey', 'normalizeShotType', 'isGreenResult', 'isFairwayResult', 'isGreensideBunkerResult', 'isNoteShotMiss', 'isSuccessShot', 'isMissShot', 'mapResultToLieCategory', 'convertDistanceValue', 'convertPinOffset', 'convertFairwayOffset', 'getFairwayDirection', 'convertPuttStartDistanceValue', 'getImportedPuttStartYards', 'normalizeImportedPuttStart', 'getRecordedPuttStartYards', 'sortShotsByRoundOrder', 'getHoleShotGroups', 'getDirectionAndFirstPuttStats', 'formatAvgValue', 'fromCalcYardsToDisplay', 'toCalcYards', 'getRegulationProximity', 'buildSampleRound'];
const code = names.map(name => {
  const match = html.match(new RegExp(`function ${name}\\([^\\n]*\\)\\s*\\{[\\s\\S]*?\\n\\}`));
  assert.ok(match, `${name} exists`);
  return match[0];
}).join('\n');
const context = vm.createContext({});
vm.runInContext(`let DISTANCE_UNIT = 'yd';\n${code}`, context);
const measure = context.getRegulationProximity;
const shot = { shotType: '7Iron', shotMode: 'approach', result: 'Green', shotNumber: 2, pinOffset: { lateral: -3, longitudinal: -4 } };

test('sample analysis is available only in the server loading section', () => {
  assert.equal((html.match(/class="btn ghost sample-open"/g) || []).length, 1);
  assert.match(html, /class="btn ghost sample-open"[^>]*>18홀 샘플 분석<\/button>[\s\S]*?id="btnLoadSyncedRound"/);
});

test('quick record routes new par-3 tee shots according to the result', () => {
  const inputHtml = readFileSync(new URL('../index1.html', import.meta.url), 'utf8');
  const handler = inputHtml.match(/if\(btnSaveTee\) btnSaveTee\.addEventListener\('click', \(\)=>\{([\s\S]*?)\n  \}\);/);
  assert.ok(handler);
  const elements = {
    teeClubWood: { value: '' }, teeClubIron: { value: '7Iron' },
    teeResult: { value: 'Green' }, teePenalty: { value: '0' },
    teeNote: { value: '' }, teeDistance: { value: '' },
  };
  let mode;
  const quick = vm.createContext({
    document: { getElementById: id => elements[id] },
    roundData: { holes: [{ par: 3, shots: [{}] }] }, currentHole: 0,
    editingIndex: -1, readPinPosition: () => null, readFairwayPosition: () => null,
    getFairwayDirection: () => null, getPinDistance: () => null,
    saveShotToHole: () => { mode = 'approach'; },
    switchShotMode: value => { mode = value; }, alert: message => { throw new Error(message); },
  });
  vm.runInContext(`function saveTee(){${handler[1]}\n}`, quick);
  for (const [result, expected] of [['Green', 'putt'], ['AroundGreen', 'around'], ['Out', 'around'], ['InHole', 'tee']]) {
    elements.teeResult.value = result;
    quick.saveTee();
    assert.equal(mode, expected, result);
  }
  quick.roundData.holes[0].par = 4;
  elements.teeResult.value = 'Green';
  quick.saveTee();
  assert.equal(mode, 'approach');
  quick.roundData.holes[0].par = 3;
  quick.editingIndex = 0;
  quick.saveTee();
  assert.equal(mode, 'approach');
});

test('selected club highlighting follows select values and clears unselected clubs', () => {
  const inputHtml = readFileSync(new URL('../index1.html', import.meta.url), 'utf8');
  const helper = inputHtml.match(/function updateSelectedClubs\(\)\{[\s\S]*?\n\}/);
  assert.ok(helper);
  const selects = ['3Wood', ''].map(value => ({
    value, selected: false,
    classList: { toggle(name, selected) { this.owner.selected = selected; } },
  }));
  selects.forEach(select => { select.classList.owner = select; });
  const quick = vm.createContext({ document: { querySelectorAll: () => selects } });
  vm.runInContext(helper[0], quick);
  quick.updateSelectedClubs();
  assert.deepEqual(selects.map(select => select.selected), [true, false]);
  selects[0].value = '';
  selects[1].value = '8Iron';
  quick.updateSelectedClubs();
  assert.deepEqual(selects.map(select => select.selected), [false, true]);
});

test('straight-line proximity and longitudinal distance error are independent', () => {
  const result = measure(shot, 4);
  assert.equal(result.proximity, 5);
  assert.equal(result.distanceError, 4);
  assert.equal(measure({ ...shot, pinOffset: { lateral: 5, longitudinal: 0 } }, 4).distanceError, 0);
  assert.equal(measure({ ...shot, pinOffset: { lateral: 0, longitudinal: 4 } }, 4).distanceError, 4);
});

test('only the selected regulation shot and on-green non-chip results count', () => {
  assert.equal(measure({ ...shot, shotNumber: 1, shotMode: 'tee' }, 3).proximity, 5);
  assert.equal(measure({ ...shot, shotNumber: 3 }, 5).proximity, 5);
  assert.equal(measure(shot, 5), null);
  assert.equal(measure({ ...shot, shotNumber: 3 }, 4), null);
  assert.equal(measure({ ...shot, shotMode: 'around' }, 4), null);
  assert.equal(measure({ ...shot, result: 'AroundGreen' }, 4), null);
  assert.equal(measure({ ...shot, shotType: 'Putter' }, 4), null);
  assert.equal(measure({ ...shot, shotNumber: 20, roundShotNumber: 2, parAtShot: 4 }, 5).proximity, 5);
});

test('legacy distances do not invent directional information', () => {
  const legacy = { ...shot, pinOffset: null, distanceToHole: 6 };
  assert.equal(measure(legacy, 4).proximity, 6);
  assert.equal(measure(legacy, 4).distanceError, null);
  assert.equal(measure({ ...legacy, shotMode: '' }, 4), null);
  assert.equal(measure({ ...legacy, shotMode: '', shotNumber: 1 }, 3).proximity, 6);
  assert.equal(measure({ ...legacy, distanceToHole: null }, 4), null);
  assert.equal(measure({ ...legacy, result: 'InHole', distanceToHole: null }, 4).distanceError, 0);
});

test('offsets and displayed calculations preserve units', () => {
  const converted = context.convertPinOffset(shot.pinOffset, 'yd', 'm');
  assert.ok(Math.abs(converted.lateral + 2.7432) < 1e-10);
  assert.ok(Math.abs(converted.longitudinal + 3.6576) < 1e-10);
  vm.runInContext("DISTANCE_UNIT = 'm'", context);
  const result = measure({ ...shot, pinOffset: converted }, 4);
  assert.ok(Math.abs(result.proximity - 5) < 0.0001);
  assert.ok(Math.abs(result.distanceError - 4) < 0.0001);
  vm.runInContext("DISTANCE_UNIT = 'yd'", context);
});

test('server restore and accumulated imports preserve shot type and position', () => {
  const restore = html.match(/function restoreRoundFromRemote\(row\)\{[\s\S]*?\n\}/);
  const append = html.match(/function appendRoundFromRemote\(row, options\)\{[\s\S]*?\n\}/);
  assert.ok(restore && append);
  Object.assign(context, {
    HOLES: [], shotsByHole: {},
    document: { getElementById: () => null },
    roundInfoCard: null, analysisCard: null,
    resolveRemoteRoundPar: () => 72,
    renderHoles: () => {}, recomputeRound: () => {},
    hasImportedRound: () => false,
  });
  vm.runInContext(`${restore[0]}\n${append[0]}`, context);
  const row = {
    id: 'one',
    round_meta: { distanceUnit: 'yd' },
    round_payload: { holes: [{ par: 4, yard: 400, shots: [
      { club: 'Driver', shotMode: 'tee', fairwayOffset: -12, fairwayDirection: 'left', distanceToHole: 150 },
      { ...shot, club: shot.shotType },
    ] }] },
  };
  context.restoreRoundFromRemote(row);
  assert.equal(context.shotsByHole[1][0].fairwayOffset, -12);
  assert.equal(context.shotsByHole[1][0].fairwayDirection, 'left');
  assert.equal(context.shotsByHole[1][1].shotMode, 'approach');
  assert.equal(context.shotsByHole[1][1].pinOffset.longitudinal, -4);
  vm.runInContext("DISTANCE_UNIT = 'm'", context);
  context.appendRoundFromRemote({ ...row, id: 'two' }, { deferRefresh: true, silent: true });
  const appended = context.shotsByHole[1][3];
  assert.ok(Math.abs(context.shotsByHole[1][2].fairwayOffset + 10.9728) < 1e-10);
  assert.equal(context.shotsByHole[1][2].fairwayDirection, 'left');
  assert.ok(Math.abs(context.shotsByHole[1][2].distanceToHole - 137.16) < 1e-10);
  assert.equal(appended.roundShotNumber, 2);
  assert.ok(Math.abs(appended.pinOffset.longitudinal + 3.6576) < 1e-10);
  assert.ok(Math.abs(measure(appended, 4).distanceError - 4) < 0.0001);
  vm.runInContext("DISTANCE_UNIT = 'yd'", context);
});

test('fairway offset distinguishes missing from a centered shot', () => {
  assert.equal(context.convertFairwayOffset(null, 'yd', 'm'), null);
  assert.equal(context.convertFairwayOffset(0, 'yd', 'm'), 0);
  assert.ok(Math.abs(context.convertFairwayOffset(-12, 'yd', 'm') + 10.9728) < 1e-10);
});

test('pin position replaces the old distance while legacy edits preserve it', () => {
  const inputHtml = readFileSync(new URL('../index1.html', import.meta.url), 'utf8');
  const helper = inputHtml.match(/function getPinDistance\(offset, previousShot, result\)\{[\s\S]*?\n\}/);
  assert.ok(helper);
  vm.runInContext(helper[0], context);
  assert.equal(context.getPinDistance({ lateral: -3, longitudinal: -4 }, null, 'Green'), 5);
  assert.equal(context.getPinDistance(null, { distanceToHole: 6, pinOffset: null }, 'Green'), 6);
  assert.equal(context.getPinDistance(null, { distanceToHole: 5, pinOffset: { lateral: 3, longitudinal: 4 } }, 'Green'), null);
  assert.equal(context.getPinDistance(null, null, 'InHole'), 0);
});

test('putt entry suggests the immediately preceding on-green distance without overwriting edits', () => {
  const inputHtml = readFileSync(new URL('../index1.html', import.meta.url), 'utf8');
  const functions = ['resetPuttDistanceEntry', 'prefillPuttDistance'].map(name => {
    const match = inputHtml.match(new RegExp(`function ${name}\\([^\\n]*\\)\\s*\\{[\\s\\S]*?\\n\\}`));
    assert.ok(match);
    return match[0];
  }).join('\n');
  const notice = { hidden: true };
  notice.classList = {
    add: () => { notice.hidden = true; },
    remove: () => { notice.hidden = false; },
  };
  const input = { value: '' };
  const ui = vm.createContext({
    puttDistanceEl: input, puttAutoDistanceNotice: notice, puttDistanceTouched: false,
    editingIndex: -1, currentHole: 0, roundData: { distanceUnit: 'yd', holes: [{ shots: [] }] },
  });
  vm.runInContext(functions, ui);
  const shots = ui.roundData.holes[0].shots;
  shots.push({ club: '7Iron', result: 'Green', distanceToHole: 5.25 });
  ui.prefillPuttDistance();
  assert.equal(Number(input.value), 5.25);
  assert.equal(notice.hidden, false);
  ui.resetPuttDistanceEntry();
  ui.roundData.distanceUnit = 'm';
  ui.prefillPuttDistance();
  assert.equal(Number(input.value), 5.25);
  ui.resetPuttDistanceEntry();
  ui.puttDistanceTouched = true;
  ui.prefillPuttDistance();
  assert.equal(input.value, '');
  ui.puttDistanceTouched = false;
  ui.editingIndex = 0;
  ui.prefillPuttDistance();
  assert.equal(input.value, '');
  ui.editingIndex = -1;
  input.value = '7';
  ui.prefillPuttDistance();
  assert.equal(input.value, '7');

  for (const previous of [
    { club: '7Iron', result: 'AroundGreen', distanceToHole: 5 },
    { club: '7Iron', result: 'InHole', distanceToHole: 0 },
    { club: '7Iron', result: 'Green', distanceToHole: null },
    { club: '7Iron', result: 'Green', distanceToHole: -1 },
    { club: 'Putter', shotMode: 'putt', result: 'Green', distanceToHole: 5 },
  ]) {
    ui.resetPuttDistanceEntry();
    shots[0] = previous;
    ui.prefillPuttDistance();
    assert.equal(input.value, '', JSON.stringify(previous));
    assert.equal(notice.hidden, true);
  }
});

test('fairway position validates left, right, center and conflicting inputs', () => {
  const inputHtml = readFileSync(new URL('../index1.html', import.meta.url), 'utf8');
  const helper = inputHtml.match(/function readFairwayPosition\(\)\{[\s\S]*?\n\}/);
  assert.ok(helper);
  const left = { value: '', validity: { badInput: false }, dataset: { direction: 'left' } };
  const center = { value: '', validity: { badInput: false }, dataset: { direction: 'center' } };
  const right = { value: '', validity: { badInput: false }, dataset: { direction: 'right' } };
  const container = { querySelectorAll: () => [left, center, right] };
  const ui = vm.createContext({ document: { getElementById: () => container } });
  vm.runInContext(helper[0], ui);
  assert.equal(ui.readFairwayPosition(), null);
  center.value = '150';
  assert.equal(ui.readFairwayPosition().direction, 'center');
  assert.equal(ui.readFairwayPosition().distance, 150);
  center.value = '';
  left.value = '145';
  assert.equal(ui.readFairwayPosition().direction, 'left');
  assert.equal(ui.readFairwayPosition().distance, 145);
  right.value = '130';
  assert.throws(() => ui.readFairwayPosition(), /한 위치/);
  left.value = '';
  assert.equal(ui.readFairwayPosition().direction, 'right');
  assert.equal(ui.readFairwayPosition().distance, 130);
  right.value = '0';
  assert.equal(ui.readFairwayPosition().direction, 'right');
  assert.equal(ui.readFairwayPosition().distance, 0);
  right.value = '-1';
  assert.throws(() => ui.readFairwayPosition(), /0 이상/);
});

test('first putt uses the source unit and survives restore and accumulated conversion', () => {
  const putt = { club: 'Putter', shotMode: 'putt', puttStartDistance: 6 };
  const row = { id: 'putt-one', round_meta: { distanceUnit: 'yd' }, round_payload: { holes: [{ par: 4, yard: 400, shots: [putt] }] } };
  context.restoreRoundFromRemote(row);
  assert.equal(context.shotsByHole[1][0].puttStartYards, 6);
  assert.equal(context.shotsByHole[1][0].puttStartDistance, 18);
  vm.runInContext("DISTANCE_UNIT = 'm'", context);
  context.appendRoundFromRemote({ ...row, id: 'putt-two' }, { deferRefresh: true, silent: true });
  assert.equal(context.shotsByHole[1][1].puttStartYards, 6);
  assert.ok(Math.abs(context.shotsByHole[1][1].puttStartDistance - 5.4864) < 1e-10);
  assert.ok(Math.abs(context.getImportedPuttStartYards({ ...putt, puttStartDistance: 5.4864 }, 'm') - 6) < 0.0001);
  assert.equal(context.getImportedPuttStartYards({ puttStartDistance: 18 }, 'yd'), 6);
  assert.equal(context.getImportedPuttStartYards({ ...putt, puttStartYards: 6, puttStartDistance: 2 }, 'yd'), 6);
  vm.runInContext("DISTANCE_UNIT = 'yd'", context);
});

test('direction and first putt use each round and never substitute a later putt', () => {
  vm.runInContext("DISTANCE_UNIT = 'yd'", context);
  context.HOLES = Array.from({ length: 19 }, () => ({ par: 4 }));
  context.shotsByHole = {
    1: [
      { roundId: 'a', roundShotNumber: 3, shotType: 'Putter', puttStartYards: 9, lie: 'Fringe' },
      { roundId: 'a', roundShotNumber: 1, shotType: 'Driver', fairwayOffset: -2 },
      { roundId: 'a', roundShotNumber: 4, shotType: 'Putter', puttStartYards: 1 },
      { roundId: 'b', roundShotNumber: 1, shotType: 'Driver', fairwayDirection: 'right' },
      { roundId: 'b', roundShotNumber: 2, shotType: 'Putter', puttStartYards: 3 },
    ],
    2: [
      { roundShotNumber: 1, shotType: 'Driver', fairwayOffset: 0 },
      { roundShotNumber: 2, shotType: 'Putter', puttStartYards: null },
      { roundShotNumber: 3, shotType: 'Putter', puttStartYards: 2 },
    ],
    3: [{ roundShotNumber: 1, shotType: 'Driver', parAtShot: 3, fairwayOffset: -1 }],
    4: [{ roundShotNumber: 1, shotType: 'Driver', fairwayOffset: null }],
  };
  const result = context.getDirectionAndFirstPuttStats();
  assert.equal(result.directionText, 'Left (1) / Right (1)');
  assert.match(result.puttText, /^6(?:\.0+)? yd \(2 holes\)$/);
  vm.runInContext("DISTANCE_UNIT = 'm'", context);
  assert.match(context.getDirectionAndFirstPuttStats().puttText, /^5\.49 m \(2 holes\)$/);
  context.shotsByHole = {};
  assert.equal(context.getDirectionAndFirstPuttStats().directionText, '-');
  assert.equal(context.getDirectionAndFirstPuttStats().puttText, '-');
  context.shotsByHole = { 1: [{ roundShotNumber: 1, shotType: 'Driver', fairwayDirection: 'center', distanceToHole: 150 }] };
  assert.equal(context.getDirectionAndFirstPuttStats().directionText, '-');
  vm.runInContext("DISTANCE_UNIT = 'yd'", context);
});

test('iron direction counts each recorded axis across rounds without inventing directions', () => {
  context.HOLES = Array.from({ length: 19 }, () => ({ par: 4 }));
  context.shotsByHole = {
    1: [
      { roundId: 'a', shotType: '7Iron', pinOffset: { lateral: -3, longitudinal: -4 } },
      { roundId: 'b', shotType: '8iron', pinOffset: { lateral: 5, longitudinal: 0 } },
      { roundId: 'b', shotType: 'PW', pinOffset: { lateral: 0, longitudinal: 3 } },
      { shotType: 'SW', pinOffset: { lateral: 1, longitudinal: 1 } },
      { shotType: '7Iron', pinOffset: { lateral: 0, longitudinal: 0 } },
      { shotType: '7Iron', result: 'InHole', pinOffset: { lateral: 1, longitudinal: 1 } },
      { shotType: '7Iron', distanceToHole: 6 },
      { shotType: '7Iron', pinOffset: { lateral: null, longitudinal: 2 } },
    ],
  };
  assert.equal(context.getDirectionAndFirstPuttStats().ironDirectionText, 'Front (1) / Back (1) / Left (1) / Right (1)');
  context.shotsByHole = { 1: [{ shotType: '7Iron', pinOffset: { lateral: 0, longitudinal: 0 } }] };
  assert.equal(context.getDirectionAndFirstPuttStats().ironDirectionText, '-');
});

test('trouble selections preserve legacy results while requiring a subtype', () => {
  const inputHtml = readFileSync(new URL('../index1.html', import.meta.url), 'utf8');
  const functions = ['getApproachTroubleChoice', 'selectResultBtn', 'chooseApproachResult'].map(name => {
    const match = inputHtml.match(new RegExp(`function ${name}\\([^\\n]*\\)\\s*\\{[\\s\\S]*?\\n\\}`));
    assert.ok(match);
    return match[0];
  }).join('\n');
  const makeButton = value => {
    const button = { dataset: { value }, active: false };
    button.classList = { toggle: (name, active) => { button.active = active; } };
    return button;
  };
  const mainButtons = ['Green', 'AroundGreen', 'Trouble', 'InHole'].map(makeButton);
  const subButtons = ['Bunker', 'Rough', 'Hazard', 'Out', 'TroubleOther'].map(makeButton);
  const grid = { dataset: {}, querySelectorAll: () => mainButtons };
  const group = { hidden: true, querySelectorAll: () => subButtons };
  group.classList = { toggle: (name, hidden) => { group.hidden = hidden; } };
  const input = { value: 'Green' };
  const legacy = { textContent: '' };
  let center;
  const elements = { approachResultBtns: grid, approachResult: input, approachTroubleGroup: group, approachLegacyResult: legacy };
  const ui = vm.createContext({ document: { getElementById: id => elements[id] }, setPinPosition: (mode, value) => { center = { mode, value }; } });
  vm.runInContext(functions, ui);

  ui.selectResultBtn('approach', 'Trouble');
  assert.equal(input.value, '');
  assert.equal(group.hidden, false);
  assert.equal(mainButtons[2].active, true);
  ui.selectResultBtn('approach', 'Bunker_Fairway');
  assert.equal(input.value, 'Bunker_Fairway');
  assert.equal(subButtons[0].active, true);
  ui.selectResultBtn('approach', 'AroundGreen_Rough');
  assert.equal(input.value, 'AroundGreen_Rough');
  assert.equal(subButtons[1].active, true);
  ui.selectResultBtn('approach', 'Water');
  assert.equal(input.value, 'Water');
  assert.equal(subButtons[2].active, true);
  ui.selectResultBtn('approach', 'Fairway');
  assert.equal(input.value, 'Fairway');
  assert.match(legacy.textContent, /Fairway/);
  ui.chooseApproachResult('InHole');
  assert.equal(input.value, 'InHole');
  assert.equal(group.hidden, true);
  assert.equal(center.mode, 'approach');
  assert.equal(center.value.lateral, 0);
  assert.equal(center.value.longitudinal, 0);
});

test('generic trouble results retain their analysis meaning', () => {
  assert.equal(context.mapResultToLieCategory('Bunker'), 'sand');
  assert.equal(context.isGreensideBunkerResult('Bunker'), false);
  assert.equal(context.isGreensideBunkerResult('Bunker_Greenside'), true);
  assert.equal(context.mapResultToLieCategory('Rough'), 'rough');
  assert.equal(context.mapResultToLieCategory('Hazard'), 'recovery');
  assert.equal(context.mapResultToLieCategory('Out'), 'recovery');
  assert.equal(context.mapResultToLieCategory('TroubleOther'), 'recovery');
  for (const result of ['Bunker', 'Rough', 'Hazard', 'Out', 'TroubleOther']) {
    assert.equal(context.isMissShot('approach', { result }, 1), true, result);
    assert.equal(context.isMissShot('shortgame', { result }, 1), true, result);
  }
});

test('18-hole sample yields the independently specified regulation-shot values', () => {
  const sample = context.buildSampleRound();
  assert.equal(sample.round_payload.holes.length, 18);
  context.restoreRoundFromRemote(sample);
  const expected = {
    1:[5,4], 2:[5,0], 3:[0,0], 6:[6,null], 7:[4,4], 8:[2,2], 9:[5,4],
    10:[0,0], 12:[4,0], 13:[0,0], 14:[6,6], 15:[10,8], 16:[3,null], 18:[5,5],
  };
  const proximity = [];
  const errors = [];
  for (let hole = 1; hole <= 18; hole++) {
    const results = context.shotsByHole[hole].map(sh => measure(sh, context.HOLES[hole].par)).filter(Boolean);
    if (!expected[hole]) {
      assert.equal(results.length, 0, `hole ${hole} is excluded`);
      continue;
    }
    assert.equal(results.length, 1, `hole ${hole} contributes once`);
    assert.equal(results[0].proximity, expected[hole][0], `hole ${hole} proximity`);
    assert.equal(results[0].distanceError, expected[hole][1], `hole ${hole} longitudinal error`);
    proximity.push(results[0].proximity);
    if (results[0].distanceError != null) errors.push(results[0].distanceError);
  }
  assert.equal(proximity.length, 14);
  assert.equal(errors.length, 12);
  assert.equal((proximity.reduce((a,b) => a+b, 0) / proximity.length).toFixed(2), '3.93');
  assert.equal((errors.reduce((a,b) => a+b, 0) / errors.length).toFixed(2), '2.75');
  assert.equal(context.getDirectionAndFirstPuttStats().ironDirectionText, 'Front (3) / Back (3) / Left (2) / Right (2)');
  assert.equal(context.shotsByHole[1][2].puttStartYards, 12);
  assert.equal(measure(context.shotsByHole[1][1], 4).proximity, 5);
});

test('sample import in meters retains yard-normalized metrics and mode', () => {
  vm.runInContext("DISTANCE_UNIT = 'm'", context);
  context.HOLES = Array.from({ length: 19 }, (_, hole) => ({ hole, par:4, yard:'' }));
  context.shotsByHole = Object.fromEntries(Array.from({ length: 18 }, (_, i) => [i+1, []]));
  context.appendRoundFromRemote({ ...context.buildSampleRound(), id:'sample-m' }, { deferRefresh:true, silent:true });
  const target = context.shotsByHole[9][2];
  assert.equal(target.shotMode, 'approach');
  assert.ok(Math.abs(measure(target, 5).proximity - 5) < 0.0001);
  assert.ok(Math.abs(measure(target, 5).distanceError - 4) < 0.0001);
  assert.equal(measure(context.shotsByHole[4][1], 5), null);
  vm.runInContext("DISTANCE_UNIT = 'yd'", context);
});
