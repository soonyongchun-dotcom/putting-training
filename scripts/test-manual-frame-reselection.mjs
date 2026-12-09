import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index4.html', import.meta.url), 'utf8');
const start = html.indexOf('  function isFrameInputContextCurrent(');
const end = html.indexOf('  function refreshFrameInputAnalysis(', start);
assert.ok(start >= 0 && end > start);

function setup({ currentTime = 2, confirmed = true } = {}) {
  const c = vm.createContext({
    selectedSegment: 'frame3',
    frameStateHistory: {
      front: {},
      side: {
        frame3: { sourceIdentity: 'video-b', videoTime: 1, points: [{ type: 'leftHip' }] },
      },
    },
    currentTime,
    confirmCalls: 0,
    undoCalls: 0,
    refreshCalls: 0,
    video: { get currentTime() { return c.currentTime; } },
    getFrameAnalysisVideo: () => c.video,
    getFrameAnalysisSource: () => 'video-b',
    hasMetric: Number.isFinite,
    confirm() { c.confirmCalls++; return confirmed; },
    getSwingUiText: (ko, en) => en,
    recordFramePointUndo() { c.undoCalls++; },
    refreshFrameInputAnalysis() { c.refreshCalls++; },
  });
  vm.runInContext(html.slice(start, end), c);
  return c;
}

test('manual time change confirms and clears only the active view before re-entry', () => {
  const c = setup();
  const points = [{ type: 'leftHip' }];
  const lines = [{ start: { x: 0, y: 0 }, end: { x: 1, y: 1 } }];

  assert.equal(c.prepareFrameInputForCurrentVideoTime('side', points, lines), true);
  assert.equal(c.confirmCalls, 1);
  assert.equal(c.undoCalls, 1);
  assert.equal(c.refreshCalls, 1);
  assert.deepEqual(points, []);
  assert.deepEqual(lines, []);
  assert.equal(c.frameStateHistory.side.frame3, undefined);
  assert.deepEqual(Object.keys(c.frameStateHistory.front), []);
});

test('declining manual frame replacement preserves the saved points', () => {
  const c = setup({ confirmed: false });
  const points = [{ type: 'leftHip' }];
  const lines = [];

  assert.equal(c.prepareFrameInputForCurrentVideoTime('side', points, lines), false);
  assert.equal(c.confirmCalls, 1);
  assert.equal(c.undoCalls, 0);
  assert.equal(c.refreshCalls, 0);
  assert.equal(points.length, 1);
  assert.equal(c.frameStateHistory.side.frame3.videoTime, 1);
});

test('matching saved time remains editable without clearing points', () => {
  const c = setup({ currentTime: 1 });
  const points = [{ type: 'leftHip' }];

  assert.equal(c.prepareFrameInputForCurrentVideoTime('side', points, []), true);
  assert.equal(c.confirmCalls, 0);
  assert.equal(c.undoCalls, 0);
  assert.equal(c.frameStateHistory.side.frame3.points.length, 1);
});
