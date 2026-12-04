import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index4.html', import.meta.url), 'utf8');
const context = vm.createContext({
  frontVideo: { videoWidth: 1, videoHeight: 2 },
  sideVideo: { videoWidth: 1, videoHeight: 2 },
  videoFileIdentity: { front: 'video', side: 'video' },
  backswingSourceIdentity: 'video',
  backswingFrames: { top: { time: 1 }, transition: { time: 2 }, downP6: { time: 3 } },
  backswingClassification: { planeChecks: [true, true, true, true, true, true, false], p5ToP6ShallowDelta: 30 },
  getLockedReferenceLineLength: () => 1,
  getSelectedAnalysisClubType: () => 'iron',
  getStoredSegmentScore: frame => frame === 'frame5' ? 9.7 : 0.8,
  getSwingUiText: (ko, en) => en,
  formatPercent: value => `${value.toFixed(1)}%`,
});
for (const name of [
  'isFixedViewWorkflow', 'getFrameAnalysisPanel', 'getFrameAnalysisVideo', 'getFrameAnalysisSource', 'areFrameAnalysisSourcesSame',
  'hasMetric', 'clamp', 'roundToStep', 'rampScore', 'getAnalysisAspect',
  'areVideoSourcesSame', 'getPanelReferenceLength', 'getDownswingSideEvidence',
  'computeFrameMetrics', 'computeThreePointSpread',
  'getF6DownswingSideEvidence', 'computeF6DisplacementObservation', 'computeTempoSequenceReport',
  'computeRawSegmentScore', 'computeSegmentScore', 'getConsistencyMotionSummary', 'buildSwingNarrative',
]) {
  const source = html.match(new RegExp(`  function ${name}\\([\\s\\S]*?\\n  }`));
  assert.ok(source, name);
  vm.runInContext(source[0], context);
}

test('F6 endpoint displacement never produces a quality score, even with a matching path', () => {
  const base = { sequenceBasis6: 'address', sequenceIndex: 1.6, pelvisNetP6: 0.16,
    c7NetP7: 0.089, c7TopShift6: 0.062, releaseIndex: 43, timeDeltaSec: 0.3127 };
  for (const input of [
    base,
    { ...base, pelvisNetP6: 0.012476985161521625, sequenceIndex: 1.2476985161521625 },
    { ...base, pelvisNetP6: -0.1, sequenceIndex: 0 },
    { ...base, pelvisNetP6: 0.04, sequenceIndex: 3 },
    { ...base, sequenceBasis6: 'top-unsigned' },
    {},
  ]) {
    const before = structuredClone(input);
    for (const evidence of [null, { pathFit: 0.7, penalty: 30 }]) {
      const report = context.computeTempoSequenceReport(input, evidence);
      assert.equal(report.score100, null);
      assert.equal(report.observationOnly, true);
      assert.equal(report.grade, null);
      assert.equal(report.sequenceWeight, 0);
      assert.equal(report.downswingWeight, 0);
      assert.equal(report.downswingPathFit, evidence?.pathFit ?? null);
    }
    assert.deepEqual(input, before, 'raw observations remain unchanged');
  }
});

test('legacy F6 scores are discarded and cannot lower the F5 consistency aggregate', () => {
  const result = { fm: { sequenceIndex: 1.2477, pelvisNetP6: 0.01248,
    _tempo: { score100: 8, grade: 'D - Needs Improvement' } }, segmentScore: 0.8 };
  assert.equal(context.computeSegmentScore(result, 'frame6'), null);
  assert.equal(result.fm._tempo.score100, null);
  const summary = context.getConsistencyMotionSummary();
  assert.equal(summary.score, 9.7);
  assert.equal(summary.frame6, null);
  context.getStoredSegmentScore = () => null;
  assert.equal(context.getConsistencyMotionSummary().score, null);
  context.getStoredSegmentScore = frame => frame === 'frame5' ? 9.7 : 0.8;
});

test('F6 narrative preserves observations and never suggests a low-score diagnosis', () => {
  const fm = { phaseTimeA6: 3, phaseTimeB6: 3.3, sequenceBasis6: 'address',
    sequenceIndex: 1.25, pelvisNetP6: 0.0125, c7NetP7: -0.08,
    timeDeltaSec: 0.3, releaseIndex: 31,
    _tempo: { score100: 8, grade: 'D - Needs Improvement' } };
  const narrative = context.buildSwingNarrative({}, {}, { fm }, 'frame6');
  assert.match(narrative, /observation only.*no score or grade/);
  assert.match(narrative, /300\.0ms/);
  assert.match(narrative, /Relative displacement ratio 1\.25/);
  assert.match(narrative, /Side P5→P6 path fit 70%/);
  assert.doesNotMatch(narrative, /Needs Improvement|full credit|80%|penalty|NaN|undefined/);
});

test('F6 accepts path only for the same source and matching, ordered swing checkpoints', () => {
  const fm = { phaseTimeA6: 3.05, phaseTimeB6: 3.3 };
  assert.ok(context.getF6DownswingSideEvidence(fm));
  assert.ok(context.getF6DownswingSideEvidence({ ...fm, phaseTimeA6: 3.1 }));
  assert.equal(context.getF6DownswingSideEvidence({ ...fm, phaseTimeA6: 3.11 }), null);
  assert.equal(context.getF6DownswingSideEvidence({ ...fm, phaseTimeB6: 2.9 }), null);
  context.backswingFrames.transition.time = 3.2;
  assert.equal(context.getF6DownswingSideEvidence(fm), null);
  context.backswingFrames.transition.time = 2;
  context.backswingSourceIdentity = 'other';
  assert.equal(context.getF6DownswingSideEvidence(fm), null);
  context.backswingSourceIdentity = 'video';
  context.videoFileIdentity.side = 'other';
  assert.equal(context.getF6DownswingSideEvidence(fm), null);
  context.videoFileIdentity.side = 'video';
});

test('F6 displacement observation uses aspect-corrected endpoint distances and rejects unreliable inputs', () => {
  const a = { handNormX6: 0, handNormY6: 0, headNormX6: 0, headNormY6: 0 };
  const b = { handNormX6: 0.2, handNormY6: 0, headNormX6: 0, headNormY6: 0.4 };
  const calculate = (start = a, end = b, time = 0.2, same = true) =>
    context.computeF6DisplacementObservation(start, end, time, same);
  const result = calculate();
  assert.ok(Math.abs(result.ratio - 4) < 1e-10);
  assert.ok(Math.abs(result.handShift - 0.1) < 1e-10);
  assert.equal(calculate(a, b, 0.2, false).reason, 'source');
  assert.equal(calculate(a, b, 0).reason, 'time');
  assert.equal(calculate(a, { ...b, headNormY6: null }).reason, 'points');
  assert.equal(calculate(a, { ...b, handNormX6: 0.01 }).reason, 'smallHand');
  assert.equal(calculate(a, { ...b, crossCorrected: true }).reason, 'correction');
  const points = (hand, head) => [{ type: 'handMid', ...hand }, { type: 'clubHead', ...head }];
  const metricsA = context.computeFrameMetrics(points({ x: 0, y: 0 }, { x: 0, y: 0 }), [], 'frame6', 1, 1, 0.5);
  const metricsB = context.computeFrameMetrics(points({ x: 0.2, y: 0 }, { x: 0, y: 0.4 }), [], 'frame6', 1, 1, 0.5);
  assert.ok(Math.abs(calculate(metricsA, metricsB).ratio - 4) < 1e-10);
  context.sideVideo.videoWidth = 0;
  assert.equal(calculate().reason, 'aspect');
  context.sideVideo.videoWidth = 1;
  context.getLockedReferenceLineLength = () => null;
  assert.equal(calculate().reason, 'reference');
});
