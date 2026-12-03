import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../sy_short_game_emulators.html', import.meta.url), 'utf8');
const start = html.lastIndexOf('  <script>') + '  <script>'.length;
const end = html.indexOf('</script>', start);
const script = html.slice(start, end);

function openPage(storage) {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        value: ({ 'input-base-score': '60', 'input-pass-score': '70' })[id] || '',
        textContent: '',
        listeners: {},
        addEventListener(type, handler) { this.listeners[type] = handler; },
      });
    }
    return elements.get(id);
  }
  const context = vm.createContext({
    window: {},
    document: { getElementById: element },
    localStorage: storage,
    console,
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(script, context);
  vm.runInContext('renderHoles = () => {}; updateDashboard = () => {}; showToast = () => {};', context);
  context.window.onload();
  return { context, element };
}

function makeStorage() {
  const data = new Map();
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
}

test('round inputs, metadata and an uncommitted numeric edit survive reopening', () => {
  const storage = makeStorage();
  const page = openPage(storage);
  page.element('meta-player').value = '선수';
  page.element('meta-player').listeners.input();
  page.element('meta-notes').value = '기록';
  page.element('meta-notes').listeners.input();
  page.element('input-base-score').value = '65';
  page.context.handleBaseScoreChange();
  page.element('input-base-score').listeners.input();
  page.context.updateHoleField(0, 'greenHit', true);
  page.context.updateHoleField(0, 'teeProximity', 3);
  page.context.updateHoleField(0, 'putts', 3);
  page.element('holes-container').listeners.input({
    target: { dataset: { holeIndex: '0', holeField: 'putts' }, value: '4', checkValidity: () => true },
  });

  const reopened = openPage(storage);
  assert.equal(reopened.element('meta-player').value, '선수');
  assert.equal(reopened.element('meta-notes').value, '기록');
  assert.equal(reopened.element('input-base-score').value, '65');
  assert.equal(vm.runInContext('baseScore', reopened.context), 65);
  assert.equal(vm.runInContext('holesData[0].putts', reopened.context), 4);
  assert.equal(vm.runInContext('holeInputDrafts["0:putts"]', reopened.context), '4');
  assert.equal(vm.runInContext('calculateHoleScore(holesData[0]).wedgePts', reopened.context), 1);
  reopened.context.updateHoleField(0, 'putts', 4);
  assert.equal(vm.runInContext('holeInputDrafts["0:putts"]', reopened.context), undefined);
  reopened.context.resetAllData();
  const afterReset = openPage(storage);
  assert.equal(vm.runInContext('holesData[0].greenHit', afterReset.context), null);
  assert.equal(afterReset.element('meta-notes').value, '');
  assert.equal(afterReset.element('input-base-score').value, '60');
});

test('an unfinished invalid numeric edit is retained without changing its score', () => {
  const storage = makeStorage();
  const page = openPage(storage);
  page.context.updateHoleField(0, 'putts', 3);
  page.element('holes-container').listeners.input({
    target: { dataset: { holeIndex: '0', holeField: 'putts' }, value: '', checkValidity: () => false },
  });
  const reopened = openPage(storage);
  assert.equal(vm.runInContext('holesData[0].putts', reopened.context), 3);
  assert.equal(vm.runInContext('holeInputDrafts["0:putts"]', reopened.context), '');
});
