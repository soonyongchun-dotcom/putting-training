import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index4.html', import.meta.url), 'utf8');
const context = vm.createContext({
  Math,
  hasMetric: Number.isFinite,
  getFrameScoreParts: () => [{ value: 1, weight: 1 }],
  getCompressionTransitionEvidence: () => ({ f4Bonus: 0, frame4ReferenceFit: 0 }),
});

for (const name of [
  'clamp', 'smoothstep01', 'bandScore', 'rampScore', 'roundToStep',
  'weightedAvg01', 'combineMetricScores', 'scoreExponentialReferenceBand', 'scoreImpactHeadPelvisGap',
  'scoreImpactDownswingCoupling', 'getThreePointProfilePenalty',
  'computeRawSegmentScore', 'computeSegmentScore',
  'computeHeadPelvisDifferentialShift', 'computeHeadPelvisCoupling',
]) {
  const source = html.match(new RegExp(`  function ${name}\\([\\s\\S]*?\\n  }`));
  assert.ok(source, name);
  vm.runInContext(source[0], context);
}

test('F4 caps overlapping experimental trajectory and separation deductions at three points', () => {
  const result = { fm: { impactSeparationDelta4: 0, c7CouplingDown4: 2 } };

  assert.equal(context.computeSegmentScore(result, 'frame4'), 7);
  assert.ok(result.fm.headPelvisPenalty4 > 2.9);
  assert.equal(result.fm.compressionProfilePenalty4, 1.5);
  assert.equal(result.fm.totalExperimentalPenalty4, 3);
});

test('F4 preserves opposite-direction separation and mirrored footage without changing F1 coupling', () => {
  const opposite = context.computeHeadPelvisDifferentialShift(0.5, 0.42, 0.5, 0.54);
  assert.ok(Math.abs(opposite.separationDelta - 12) < 1e-10);
  assert.ok(opposite.c7Shift < 0);
  assert.ok(opposite.pelvisShift > 0);
  const mirrored = context.computeHeadPelvisDifferentialShift(0.5, 0.58, 0.5, 0.46);
  assert.ok(Math.abs(mirrored.separationDelta - opposite.separationDelta) < 1e-10);
  assert.equal(context.computeHeadPelvisCoupling(0.5, 0.42, 0.5, 0.54, true), 0);
  assert.equal(context.computeHeadPelvisCoupling(0.5, 0.58, 0.5, 0.46, true), 0);
  assert.ok(Math.abs(context.computeHeadPelvisCoupling(0.5, 0.42, 0.5, 0.54) - 2) < 1e-10,
    'the F1 magnitude-based reverse-pivot check is unchanged');
  const slide = context.computeHeadPelvisDifferentialShift(0.5, 0.58, 0.5, 0.58);
  assert.equal(slide.separationDelta, 0);
  assert.equal(context.computeHeadPelvisCoupling(0.5, 0.58, 0.5, 0.58, true), 1);
  assert.equal(context.computeHeadPelvisDifferentialShift(null, 0.42, 0.5, 0.54), null);
  assert.equal(context.computeHeadPelvisCoupling(null, 0.42, 0.5, 0.54, true), null);
});

test('F4 analysis applies directional coupling before scoring, not just in the helper', () => {
  const c = vm.createContext({
    areVideoSourcesSame: () => true,
    referenceRatio: value => Number.isFinite(value) ? value : null,
    referencePositionX: value => Number.isFinite(value) ? value : null,
    getAddressC7DriftPercent: () => ({ value: null, directional: false }),
    computeHeightPercentDisplacement: () => ({ xPercent: 0, yPercent: 0 }),
    frameMetricsHistory: { frame1: { c7NormX: 0.5, pelvisNormX: 0.5 } },
    frameSideMetricsHistory: { frame1: { c7NormX: 0.52, pelvisNormX: 0.46 } },
    getFrameScoreParts: () => [{ value: 1, weight: 1 }],
    getCompressionTransitionEvidence: () => ({ frame4ReferenceFit: 1, f4Bonus: 0 }),
  });
  for (const name of [
    'isFixedViewWorkflow', 'areFrameAnalysisSourcesSame',
    'hasMetric', 'clamp', 'smoothstep01', 'rampScore', 'roundToStep', 'weightedAvg01',
    'combineMetricScores', 'scoreExponentialReferenceBand', 'scoreImpactHeadPelvisGap',
    'scoreImpactDownswingCoupling', 'getThreePointProfilePenalty', 'getThreePointSpreadChange',
    'computeHeadPelvisDifferentialShift', 'computeHeadPelvisCoupling',
    'computeMetricDelta', 'computeRawSegmentScore', 'computeSegmentScore', 'createDeltaResult',
  ]) {
    const source = html.match(new RegExp(`  function ${name}\\([\\s\\S]*?\\n  }`));
    assert.ok(source, name);
    vm.runInContext(source[0], c);
  }
  const result = c.createDeltaResult({ frameMetrics: {} },
    { frameMetrics: { c7NormX: 0.42, pelvisCenterNormX: 0.54 } }, 'frame4');
  assert.ok(Math.abs(result.fm.impactSeparationDelta4 - 12) < 1e-10);
  assert.equal(result.fm.c7CouplingDown4, 0);
  assert.equal(result.fm.headPelvisPenalty4, 0);
  assert.equal(result.segmentScore, 10);
  c.areVideoSourcesSame = () => false;
  const unavailable = c.createDeltaResult({ frameMetrics: {} },
    { frameMetrics: { c7NormX: 0.42, pelvisCenterNormX: 0.54 } }, 'frame4');
  assert.equal(unavailable.fm.impactSeparationDelta4, null);
  assert.equal(unavailable.fm.c7CouplingDown4, null);
});
