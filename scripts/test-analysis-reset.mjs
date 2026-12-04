import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';

const html = readFileSync(new URL('../index4.html', import.meta.url), 'utf8');
const begin = html.indexOf('  function invalidateLinkedAnalysisReports()');
const end = html.indexOf("  document.getElementById('analysisWorkflowReset').addEventListener", begin);
function setup(id) {
  const control = () => ({ value: 'retained', textContent: '', disabled: false, hidden: false,
    style: {}, setAttribute() {}, replaceChildren() {} });
  const calls = [];
  const c = vm.createContext({
    computing2dCorrectionScenario: false, linkedAnalysisReportsReady: true,
    r10GeneratedReport: { old: true }, r10ReportPreview: control(),
    geminiReportLanguage: 'ko', geminiReportBlock: control(),
    analysisWorkflowState: { index: 0 }, ANALYSIS_WORKFLOW_STEPS: [{ id }],
    analysisGeneration: 0, distanceEstimateMuscleAnchor: { old: true },
    cached2dCorrectionScenarioKey: 'old-key', cached2dCorrectionScenario: { old: true },
    getSwingUiText: (ko, en) => en, confirm: () => true,
    analysisKnownDistanceInput: control(), analysisBodyMassInput: control(),
    geminiAnalysisBtn: control(), languageSelect: control(),
    r10ClearBtn: { click: () => calls.push('clear-r10') },
    document: { getElementById: control },
    pauseBothVideos() {}, cancelPointer() {},
    resetBackswing: () => calls.push('reset-backswing'),
    refreshScoresForBackswingEvidence: () => calls.push('scores'),
    refreshSwingClassificationViews: () => calls.push('views'),
    update2dCorrectionDiagnostics() {}, checkButtonsEnabled() {},
    refreshAnalysisWorkflow() {}, openAnalysisWorkflowStage: () => calls.push('open'),
    motionAnalysisFrame: null, frameStateHistory: { front: { old: true }, side: { old: true } },
    analysisSegmentSelect: control(), distanceReferenceBtn: control(), distanceMeasureBtn: control(),
    stanceReferenceBtn: control(), translateUiText: text => text,
    clearFramePointUndoHistory() {},
    frontVideo: {}, sideVideo: {}, frontCanvas: {}, sideCanvas: {}, frontCtx: {}, sideCtx: {},
    frontZoom: 1, sideZoom: 1,
    clearDerivedAnalysisState: () => calls.push('derived'),
    clearAnalysisResults() {}, resetViewAnalysis() {}, updateAllFramesMetricBar() {},
    showGuide() {}, drawOverlay() {},
  });
  vm.runInContext(html.slice(begin, end), c);
  return { c, calls };
}
for (const id of ['backswing', 'engine', 'swingtype', 'distance', 'r10', 'correction']) {
  test(`${id} reset clears only its inputs and invalidates linked outputs`, () => {
    const { c, calls } = setup(id);
    c.resetCurrentAnalysisStage();
    assert.equal(c.analysisBodyMassInput.value, 'retained');
    assert.equal(c.r10GeneratedReport, null);
    assert.equal(c.r10ReportPreview.hidden, true);
    assert.equal(c.geminiReportBlock.textContent, '');
    assert.equal(c.distanceEstimateMuscleAnchor, null);
    assert.ok(calls.includes('scores'));
    assert.ok(calls.includes('views'));
    if (id === 'backswing') assert.ok(calls.includes('reset-backswing'));
    if (id === 'engine' || id === 'swingtype') {
      assert.equal(Object.keys(c.frameStateHistory.front).length, 0);
      assert.equal(c.selectedSegment, 'frame1');
      assert.ok(calls.includes('derived'));
    }
    if (id === 'distance') assert.equal(c.analysisKnownDistanceInput.value, '');
    if (id === 'r10') assert.ok(calls.includes('clear-r10'));
    if (id === 'correction') {
      assert.equal(c.cached2dCorrectionScenarioKey, null);
      assert.equal(c.cached2dCorrectionScenario, null);
    }
  });
}
test('cancelled reset leaves input and report untouched', () => {
  const { c, calls } = setup('distance');
  c.confirm = () => false;
  c.resetCurrentAnalysisStage();
  assert.equal(c.analysisKnownDistanceInput.value, 'retained');
  assert.notEqual(c.r10GeneratedReport, null);
  assert.equal(calls.length, 0);
});

test('fixed-workflow reset clears partial inputs, automatic progression and stale search status', () => {
  const start = html.indexOf('  function clearFixedEngineInputs()');
  const end = html.indexOf('\n  function loadFixedWorkflowVideo', start);
  const status = () => ({ textContent: 'searching', dataset: { kind: 'progress' } });
  const c = vm.createContext({
    unifiedFrameSession: { stale: true }, unifiedFrameUndo: [{}],
    cancelPointer() {}, motionAnalysisFrame: null, cancelAnimationFrame() {},
    autoFrameAdvanceTarget: 'frame3', frameProgressNotice: { from: 'frame1', to: 'frame3' },
    frontPoints: [{}], sidePoints: [{}], frontLines: [{}], sideLines: [{}],
    frameStateHistory: { front: { frame1: {} }, side: { frame1: {} } },
    clearDerivedAnalysisState() {}, clearAnalysisResults() {}, clearFramePointUndoHistory() {},
    distanceLinesByView: {}, distancePendingPoints: {}, distanceReferencePendingPoints: {},
    distanceReferenceLinesByView: {}, frame1ReferenceSnapshot: {},
    stanceReferenceLineFront: {}, cached2dCorrectionScenarioKey: 'stale',
    cached2dCorrectionScenario: {}, crossViewCorrectionData: {},
    crossCorrectionMode: 'cross', fixedEngineInputView: 'side',
    guideView: 'side', guideStep: 5, frameEditMode: true, selectedSegment: 'frame6',
    frontFindPositionStatus: status(), sideFindPositionStatus: status(),
    analysisPointReuseStatus: { hidden: false, textContent: 'stale reuse' },
    analysisSegmentSelect: { value: 'frame6' },
    stanceReferenceActive: true, stanceReferencePendingPoints: [{}],
    distanceMeasureActive: true, distanceReferenceActive: true, stanceReferenceBtn: null,
    distanceMeasureBtn: { textContent: '', style: {} }, distanceReferenceBtn: { textContent: '', style: {} },
    translateUiText: text => text,
  });
  vm.runInContext(html.slice(start, end), c);
  c.clearFixedEngineInputs();
  assert.equal(c.unifiedFrameSession, null);
  assert.deepEqual(Array.from(c.unifiedFrameUndo), []);
  assert.deepEqual(Array.from(c.frontPoints), []);
  assert.deepEqual(Object.keys(c.frameStateHistory.front), []);
  assert.equal(c.autoFrameAdvanceTarget, null);
  assert.equal(c.frameProgressNotice, null);
  assert.equal(c.frameEditMode, false);
  assert.equal(c.selectedSegment, 'frame1');
  assert.equal(c.analysisSegmentSelect.value, 'frame1');
  assert.equal(c.frontFindPositionStatus.textContent, '');
  assert.equal(c.frontFindPositionStatus.dataset.kind, undefined);
  assert.equal(c.analysisPointReuseStatus.hidden, true);
  assert.equal(c.analysisPointReuseStatus.textContent, '');
});

test('loading a changed fixed-workflow video always clears saved analysis inputs', () => {
  assert.match(html, /if \(changed\) clearFixedEngineInputs\(\);/);
  assert.doesNotMatch(html, /if \(changed && view === 'side'\) clearFixedEngineInputs\(\)/);
});
