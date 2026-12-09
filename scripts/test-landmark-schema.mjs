import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index4.html', import.meta.url), 'utf8');
const clone = value => JSON.parse(JSON.stringify(value));
const point = (type, x = 0.4, y = 0.5) => ({ type, x, y });
const frameIds = Array.from({ length: 6 }, (_, i) => `frame${i + 1}`);

function setup(extraFunctions = []) {
  const controls = {
    analysis2dHandedness: { value: 'right' },
    landmarkCameraFront: { value: 'unknown' }, landmarkCameraSide: { value: 'unknown' },
    landmarkMirroredFront: { checked: false }, landmarkMirroredSide: { checked: false },
  };
  const c = vm.createContext({
    console, uiLanguage: 'en', ANALYSIS_FRAME_IDS: frameIds,
    document: { getElementById: id => controls[id] },
    selectedSegment: 'frame2', frameEditMode: false,
    analysisGeneration: 0, distanceReferenceActive: false, distanceMeasureActive: false,
    frameStateHistory: { front: {}, side: {} },
    videoFileIdentity: { front: 'swing|100|1', side: 'swing|100|1' },
    frontVideo: { src: 'a', currentTime: 2, videoWidth: 640, videoHeight: 360, pause() {} },
    sideVideo: { src: 'b', currentTime: 2, videoWidth: 640, videoHeight: 360, pause() {} },
    getFrameAnalysisPanel: view => view,
    getFrameAnalysisVideo: view => view === 'front' ? c.frontVideo : c.sideVideo,
    getFrameAnalysisSource: view => c.videoFileIdentity[view],
    isFixedViewWorkflow: () => false,
    frontPoints: [], sidePoints: [], frontLines: [], sideLines: [],
    analysisPointReuseStatus: null,
    analysisSegmentSelect: { value: 'frame1' },
    distanceMeasureBtn: { textContent: '', style: {} },
    distanceReferenceBtn: { textContent: '', style: {} },
    stanceReferenceBtn: { textContent: '', setAttribute() {} },
    frontFindPositionStatus: { textContent: '', dataset: {} },
    sideFindPositionStatus: { textContent: '', dataset: {} },
    frontCanvas: { height: 480 }, sideCanvas: { height: 480 },
    frontCtx: {}, sideCtx: {}, frontZoom: 1, sideZoom: 1,
    getSwingUiText: (ko, en) => en,
    translateUiText: text => text,
    referenceRatio: value => Number.isFinite(value) ? value : null,
    getHeightScale: () => 1, crossCorrectionContext: null,
    buildFrameMetricSummary: () => '',
    drawOverlay() {}, showGuide() {}, update2dCorrectionDiagnostics() {},
    recordFramePointUndo() {}, motionAnalysisFrame: null,
    guideView: 'front', guideStep: 1,
    baselineFrontResult: null, frameMetricsHistory: {}, frameSideMetricsHistory: {},
    segmentScoreHistory: {}, segmentDeltaHistory: {},
    alerts: [], alert(message) { c.alerts.push(message); },
  });
  vm.runInContext(html.slice(html.indexOf('  const FRAME_POINT_TYPES ='),
    html.indexOf('  function getReusableFrameGroup')), c);
  for (const name of [
    'hasMetric', 'clamp', 'getAnalysisAspect', 'areVideoSourcesSame', 'getReusableFrameGroup',
    'getBackswingPhaseForAnalysisFrame', 'getDiagnosticSemanticPoint',
    'hasFramePointType', 'areFramePointsComplete', 'isPanelComplete', 'getFramePointLabel', 'getAutoPointType',
    'getFrameMaxPoints', 'getGuideStepForPoints', 'getFrameReuseMessage',
    'createFrameInputState', 'saveFrameInputState', 'isFrameInputContextCurrent',
    'reuseSharedFramePoints', 'validateFrameLandmarkMetadata', 'validateFrameLandmarkPoint',
    'validateLandmarkCaptureSettings', 'isSafeProjectTree', 'validateAnalysisProject',
    'isProjectPoint', 'isProjectCoordinate', 'isProjectLine', 'validateFrameInputs',
    'computeFrameMetrics', 'computeThreePointSpread', 'isClubHeadPoint',
    'computeLandmarkAngle', 'computeAverageAngleDifference', 'normalizeLineAngleDeg',
    'createAnalysisResult', 'clearDerivedAnalysisState', 'refreshFrameInputAnalysis',
    'findNearestPointIndex', 'deletePoint', 'addPoint',
    ...extraFunctions,
  ]) {
    const source = html.match(new RegExp(`  function ${name}\\([\\s\\S]*?\\n  }`));
    assert.ok(source, name);
    vm.runInContext(source[0], c);
  }
  return { c, controls };
}

test('combined metric results default to collapsed without duplicating the analysis-1 side graph', () => {
  const { c, controls } = setup(['renderUnifiedFrameResults']);
  const element = tag => ({
    tagName: tag, children: [], open: false, hidden: false, style: {},
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
  });
  c.document.createElement = element;
  controls.analysisPanel = {
    prepend(node) { controls[node.id] = node; },
  };
  c.getStoredSegmentScore = () => 8;
  c.unifiedFrameSession = { completed: true };
  c.segmentDeltaHistory.frame6 = { fm: { releaseIndex: 1.25, sequenceIndex: 0.75, timeDeltaSec: 0.2 } };
  c.getUnifiedSideHandPathPoints = () => assert.fail('side graph belongs to analysis 1');
  c.renderUnifiedFrameResults();
  const output = controls.unifiedFrameResults;
  assert.equal(output.tagName, 'details');
  assert.equal(output.open, false);
  assert.equal(output.hidden, false);
  assert.equal(output.children[0].tagName, 'summary');
  assert.equal(output.children.length, 8, 'summary, explanation and all six metric rows remain');
  assert.match(output.children.at(-1).textContent, /Release Index: 1.25/);
  assert.match(output.children.at(-1).textContent, /200.0 ms/);
  output.open = true;
  c.renderUnifiedFrameResults();
  assert.equal(output.open, true, 'refresh preserves an explicitly expanded table');
  c.unifiedFrameSession.completed = false;
  c.renderUnifiedFrameResults();
  assert.equal(output.hidden, true);
  assert.equal(output.open, false);
});

test('fixed engine inputs preserve B source, independent times and B geometry despite a different A camera', () => {
  const { c, controls } = setup();
  c.engineVideoWorkflow = 'fixed-views';
  c.videoFileIdentity = { front: 'side-swing', side: 'front-swing' };
  c.frontVideo.videoWidth = 1920;
  c.frontVideo.currentTime = 9;
  c.sideVideo.videoWidth = 360;
  controls.landmarkCameraFront.value = 'dtl';
  controls.landmarkCameraSide.value = 'front';
  c.selectedSegment = 'frame4';
  const points = [point('pelvisCenter', 0.3, 0.6), point('handMid', 0.6, 0.6)];
  c.frontPoints = clone(points);
  c.saveFrameInputState('front');
  c.sideVideo.currentTime = 3;
  c.sidePoints = clone(points);
  c.saveFrameInputState('side');
  const history = clone(c.frameStateHistory);
  assert.equal(c.areVideoSourcesSame(), false, 'physical identity is not relabeled');
  assert.equal(c.areFrameAnalysisSourcesSame(), true);
  assert.equal(history.front.frame4.sourceIdentity, 'front-swing');
  assert.equal(history.side.frame4.sourceIdentity, 'front-swing');
  assert.equal(history.front.frame4.videoTime, 2);
  assert.equal(history.side.frame4.videoTime, 3);
  assert.equal(history.front.frame4.cameraView, 'front');
  assert.equal(history.front.frame4.aspectRatio, 1);
  const fixed = c.createAnalysisResult(points, [], 'front', 'A');
  c.engineVideoWorkflow = 'legacy-pair';
  c.frontVideo = { ...c.sideVideo };
  const legacy = c.createAnalysisResult(points, [], 'front', 'A');
  assert.deepEqual(clone(fixed.frameMetrics), clone(legacy.frameMetrics));
  assert.equal(c.validateFrameInputs(history), true);
});

test('fixed pose seeking and reuse use B checkpoints, never A backswing seconds', () => {
  const { c } = setup(['seekFixedEnginePose', 'getAnalysisFrameMotionCheckpoint']);
  c.engineVideoWorkflow = 'fixed-views';
  c.videoFileIdentity = { front: 'side-swing', side: 'front-swing' };
  c.frontVideo.currentTime = 9;
  c.sideVideo.pause = () => {};
  c.backswingSourceIdentity = 'side-swing';
  c.backswingFrames = { downP6: { time: 9 } };
  c.sidePoints = [point('handMid'), point('c7'), point('pelvis')];
  c.saveFrameInputState('side');
  c.selectedSegment = 'frame6';
  c.sidePoints = [];
  c.sideVideo.currentTime = 4;
  c.seekFixedEnginePose('front');
  assert.equal(c.frontVideo.currentTime, 9);
  assert.equal(c.sideVideo.currentTime, 2);
  assert.equal(c.getAnalysisFrameMotionCheckpoint('frame6', 'front'), null);
  assert.equal(c.reuseSharedFramePoints('frame6', 'front').count, 3);
  assert.equal(c.frameStateHistory.front.frame6.sourceIdentity, 'front-swing');
});

test('fixed input waits for decoded B frames and distinct, ordered reference/comparison times', () => {
  const { c } = setup(['canSelectFixedEnginePoint']);
  c.fixedEngineInputView = 'side';
  c.sideVideo.readyState = 4;
  c.sideVideo.seeking = false;
  c.statusSpan = { textContent: '' };
  c.frameStateHistory.front.frame2 = { points: [point('handMid')], videoTime: 2 };
  assert.equal(c.canSelectFixedEnginePoint(), false);
  assert.match(c.statusSpan.textContent, /comparison 2 after reference 1/);
  c.sideVideo.currentTime = 3;
  assert.equal(c.canSelectFixedEnginePoint(), true);
  c.sideVideo.seeking = true;
  assert.equal(c.canSelectFixedEnginePoint(), false);
  assert.match(c.statusSpan.textContent, /seeking has finished/);
});

test('fixed guides name physical B, the motion, temporal role and actual next joint', () => {
  const { c } = setup(['getFixedEnginePhaseLabel', 'getFixedEngineGuideMessage']);
  c.fixedEngineInputView = 'front';
  c.distanceReferenceActive = false;
  c.distanceMeasureActive = false;
  c.selectedSegment = 'frame1';
  assert.match(c.getFixedEngineGuideMessage(), /B front · F1 · 1\. Reference Address.*\nSelect Projected C7/);
  c.selectedSegment = 'frame3';
  assert.match(c.getFixedEngineGuideMessage(), /Select Left hip/);
  assert.match(c.getFixedEngineGuideMessage(), /does not measure a ground-force peak/);
  c.selectedSegment = 'frame4';
  c.frontPoints = [point('wrist'), point('club')];
  assert.match(c.getFixedEngineGuideMessage(), /Select Left wrist/);
  c.selectedSegment = 'frame6';
  c.fixedEngineInputView = 'side';
  assert.match(c.getFixedEngineGuideMessage(), /2\. Comparison Impact \(P7\)/);
  assert.match(c.getFixedEngineGuideMessage(), /numeric observations.*release-shape score/);
});

test('fixed engine status refreshes as soon as the selected frame changes', () => {
  const listener = html.match(
    /if \(analysisSegmentSelect\) \{\s*analysisSegmentSelect\.addEventListener\('change', \(e\) => \{([\s\S]*?)\n    \}\);/
  );
  assert.ok(listener);
  const calls = [];
  const c = vm.createContext({
    cancelPointer() {},
    isFixedViewWorkflow: () => true,
    unifiedFrameSession: null,
    backswingActive: false,
    swingCompareActive: false,
    motionAnalysisFrame: null,
    selectedSegment: 'frame1',
    fixedEngineInputView: 'front',
    lastDistanceSegment: 'frame1',
    lastConsistencySegment: 'frame5',
    frameStateHistory: { front: {}, side: {} },
    frontPoints: [], frontLines: [], sidePoints: [], sideLines: [],
    frameEditMode: false,
    copyProjectValue: value => value,
    updateFixedEngineControls() { calls.push(['refresh', c.selectedSegment]); },
    beginIntegratedEnginePose() { calls.push(['begin', c.selectedSegment]); },
    drawOverlay() {},
    frontCtx: {}, frontCanvas: {}, frontVideo: {}, frontZoom: 1,
    sideCtx: {}, sideCanvas: {}, sideVideo: {}, sideZoom: 1,
  });
  const onChange = vm.runInContext(`(e) => {${listener[1]}}`, c);

  onChange({ target: { value: 'frame2' } });

  assert.deepEqual(calls, [['refresh', 'frame2'], ['begin', 'frame2']]);
});

test('B click and long-press route to the selected reference slot, never A or the inactive slot', () => {
  const { c } = setup(['onCanvasClick', 'startPointer', 'canSelectFixedEnginePoint', 'getVideoMetrics']);
  c.engineVideoWorkflow = 'fixed-views';
  c.fixedEngineInputView = 'front';
  c.backswingActive = false;
  c.swingCompareActive = false;
  c.distanceMeasureActive = false;
  c.distanceReferenceActive = false;
  c.stanceReferenceActive = false;
  c.activePointer = null;
  c.longPressTimer = null;
  c.sideVideo.readyState = 4;
  c.sideCanvas.getBoundingClientRect = () => ({ width: 640, height: 480 });
  c.getNormalizedCoords = () => ({ x: 0.2, y: 0.3 });
  c.captureActivePointer = () => true;
  c.LONG_PRESS_MS = 500;
  c.clearTimeout = () => {};
  c.setTimeout = callback => { c.pressCallback = callback; return 1; };
  c.refreshStoredFrameAnalyses = () => {};
  const event = { preventDefault() {}, pointerId: 1, pointerType: 'mouse', button: 0 };
  c.onCanvasClick(event, c.frontPoints, c.frontLines, c.frontCtx, c.frontCanvas, c.frontVideo, () => 1, 'front');
  assert.equal(c.frontPoints.length, 0);
  c.onCanvasClick(event, c.sidePoints, c.sideLines, c.sideCtx, c.sideCanvas, c.sideVideo, () => 1, 'side');
  assert.equal(c.frontPoints.length, 1);
  assert.equal(c.sidePoints.length, 0);
  c.startPointer(event, c.sidePoints, c.sideLines, c.sideCtx, c.sideCanvas, c.sideVideo, () => 1, 'side');
  assert.equal(c.activePointer.view, 'front');
  assert.equal(c.activePointer.points, c.frontPoints);
  c.pressCallback();
  assert.equal(c.longPressTriggered, true);
  assert.equal(c.frontPoints.length, 0);
  assert.equal(c.sidePoints.length, 0);
});

test('loading B clears only engine inputs and preserves the loaded A source and partial backswing', () => {
  const { c, controls } = setup(['clearFixedEngineInputs', 'loadFixedWorkflowVideo', 'getVideoFileIdentity']);
  c.engineVideoWorkflow = 'fixed-views';
  c.backswingActive = true;
  c.backswingFrames = { address: { points: [point('handMid')], time: 1 } };
  const backswing = clone(c.backswingFrames);
  const sourceA = c.frontVideo.src;
  c.analysisVideoFiles = {};
  c.poseSampleCache = new Map();
  c.analysisSegmentSelect = {};
  c.pauseBothVideos = c.cancelPointer = c.clearAnalysisResults = c.clearFramePointUndoHistory = () => {};
  c.resetBackswing = () => { throw new Error('B must not reset A backswing'); };
  c.loaded = [];
  c.loadVideo = (video, file) => c.loaded.push([video, file]);
  c.setFileName = c.resetSwingCompareData = c.setSelectedView = c.checkButtonsEnabled = () => {};
  c.updateStatus = c.refreshSwingClassificationViews = c.saveBackswingClassificationCache = c.renderUnifiedFrameInput = () => {};
  c.frontPoints = [point('handMid')];
  c.saveFrameInputState('front');
  const file = { name: 'front.webm', size: 100, lastModified: 2 };
  c.loadFixedWorkflowVideo('side', file);
  assert.deepEqual(clone(c.backswingFrames), backswing);
  assert.equal(c.backswingActive, true);
  assert.equal(c.frontVideo.src, sourceA);
  assert.deepEqual(clone(c.frameStateHistory), { front: {}, side: {} });
  assert.equal(c.loaded[0][0], c.sideVideo);
  assert.equal(c.videoFileIdentity.side, 'front.webm|100|2');
  assert.equal(controls.landmarkCameraSide.value, 'front');
});
test('legacy landmark meanings work across every frame and panel without changing geometry', () => {
  const { c } = setup();
  for (const view of ['front', 'side']) {
    for (const frame of frameIds) {
      const points = c.getFramePointTypesForView(frame, view)
        .map((type, i) => point(type, 0.2 + i * 0.05, 0.2 + i * 0.07));
      const normalized = c.normalizeFrameLandmarkPoints(points, frame);
      assert.deepEqual(clone(c.computeFrameMetrics(normalized, [], frame, 1, 480, 16 / 9)),
        clone(c.computeFrameMetrics(points, [], frame, 1, 480, 16 / 9)));
      c.frameStateHistory[view][frame] = { points: normalized };
      const semantics = vm.runInContext(`FRAME_POINT_SEMANTICS.${view}.${frame}`, c);
      semantics.forEach((semantic, i) => {
        assert.deepEqual(clone(c.getDiagnosticSemanticPoint(view, frame, semantic)), clone(normalized[i]));
      });
    }
  }
  const oldHand = point('wrist');
  assert.equal(c.getFrameLandmarks([oldHand], 'frame2').handMid, oldHand);
  assert.equal(c.getFrameLandmarks([oldHand], 'frame3').handMid, undefined);
});

test('lead/trail depend on handedness, not mirrored image coordinates; unknown stays anatomical', () => {
  const { c, controls } = setup();
  const points = [point('club', 0.8), point('shoulder', 0.2)];
  const right = c.getFrameLandmarks(points, 'frame1', 'right');
  const left = c.getFrameLandmarks(points, 'frame1', 'left');
  assert.equal(right.leadShoulder, points[1]);
  assert.equal(left.leadShoulder, points[0]);
  controls.landmarkMirroredFront.checked = true;
  assert.equal(c.getFrameLandmarks(points, 'frame1', 'right').leadShoulder, points[1]);
  assert.equal(c.getFrameLandmarks(points, 'frame1').leadShoulder, undefined);
});

test('legacy JSON migration and a second round trip preserve coordinates, unknown provenance, and references', () => {
  const { c } = setup();
  const history = { front: { frame3: {
    points: [point('wrist'), point('pelvisCenter'), point('club')],
    lines: [], videoTime: 2, aspectRatio: 16 / 9,
  } }, side: {} };
  const original = clone(history);
  const migrated = c.normalizeFrameInputHistory(history, c.videoFileIdentity);
  assert.deepEqual(history, original);
  assert.equal(migrated.front.frame3.points[0].landmarkId, 'leftHip');
  assert.equal(migrated.front.frame3.points[1].landmarkId, 'pelvisCenter');
  assert.equal(migrated.front.frame3.handedness, null);
  assert.equal(migrated.front.frame3.mirrored, null);
  assert.equal(migrated.front.frame3.points[0].method, 'legacy');
  assert.equal(migrated.front.frame3.points[0].confidence, null);
  assert.equal(c.validateFrameInputs(migrated), true);
  const roundTrip = c.normalizeFrameInputHistory(clone(migrated), c.videoFileIdentity,
    { handedness: 'right', views: { front: { cameraView: 'front', mirrored: false } } });
  assert.deepEqual(clone(roundTrip), clone(migrated));
  assert.equal(c.getFrameLandmarks(migrated.front.frame3.points, 'frame3').handMid, undefined);
});

test('versioned inputs reject unsupported versions, conflicting anatomy and invalid confidence', () => {
  const { c } = setup();
  c.frontPoints = [point('handMid')];
  c.saveFrameInputState('front');
  const history = clone(c.frameStateHistory);
  assert.equal(c.validateFrameInputs(history), true);
  for (const mutate of [
    e => { e.landmarkSchemaVersion = 99; },
    e => { e.points[0].landmarkId = 'leftHip'; },
    e => { e.points[0].confidence = 1.1; },
    e => { e.points[0].x = NaN; },
    e => { e.metricVersion = 'unvalidated'; },
  ]) {
    const bad = clone(history);
    mutate(bad.front.frame2);
    assert.equal(c.validateFrameInputs(bad), false);
  }
});

test('project validation reports an unsupported landmark version or invalid camera settings', () => {
  const { c } = setup();
  c.ANALYSIS_PROJECT_FORMAT = 'sy-gsap-analysis-project';
  c.ANALYSIS_PROJECT_VERSION = 1;
  c.r10Text = (ko, en) => en;
  for (const settings of [
    { version: 99, capture: c.getLandmarkCaptureSettings() },
    { version: 1, capture: { handedness: 'right', views: { front: { cameraView: 'invalid' } } } },
  ]) {
    const project = vm.runInContext('JSON.parse(' + JSON.stringify(JSON.stringify({
      format: c.ANALYSIS_PROJECT_FORMAT, version: 1, media: {}, r10: {},
      analysis: { landmarkSchemaVersion: settings.version, landmarkSettings: settings.capture },
    })) + ')', c);
    assert.throws(() => c.validateAnalysisProject(project, false), /landmark schema version or camera/);
  }
});

test('reuse remaps the same physical point across panels only at the same source, phase and time', () => {
  const { c } = setup();
  c.selectedSegment = 'frame2';
  c.sidePoints = [point('c7', 0.3, 0.25), point('handMid', 0.4, 0.6), point('pelvis', 0.4, 0.7)];
  c.saveFrameInputState('side');
  c.selectedSegment = 'frame6';
  c.sidePoints = [];
  const result = c.reuseSharedFramePoints('frame6', 'front');
  assert.equal(result.count, 3);
  assert.equal(c.frontPoints.find(p => p.type === 'c7').x, 0.3);
  assert.equal(c.frameStateHistory.front.frame6.points[0].reusedFrom.view, 'side');
  assert.equal(c.frameStateHistory.front.frame6.videoTime, 2);
  assert.equal(c.validateFrameInputs(c.frameStateHistory), true);
  c.frontPoints.splice(0, 1);
  assert.equal(c.reuseSharedFramePoints('frame6', 'front').count, 0, 'saved edits are not replenished');
});

test('front F4 address reuse seeks back to the saved F1 address before copying points', () => {
  const { c } = setup();
  c.selectedSegment = 'frame1';
  c.frontPoints = [point('handMid')];
  c.saveFrameInputState('front');
  c.selectedSegment = 'frame4';
  c.frontPoints = [];
  c.frontVideo.currentTime = 12;

  const result = c.reuseSharedFramePoints('frame4', 'front');

  assert.equal(c.frontVideo.currentTime, 2);
  assert.ok(result.count > 0);
});

test('reuse withholds mismatched or unknown source, adjacent time, projection and phase', () => {
  for (const mutate of [
    e => { e.sourceIdentity = 'another-video'; },
    e => { e.sourceIdentity = null; },
    e => { e.videoTime += 1 / 60; },
    e => { e.videoTime = null; },
    e => { e.aspectRatio = 1; },
    e => { e.aspectRatio = null; },
    e => { e.mirrored = true; },
    e => { e.cameraView = 'dtl'; },
  ]) {
    const { c, controls } = setup();
    controls.landmarkCameraFront.value = 'front';
    c.frontPoints = [point('handMid'), point('c7')];
    c.saveFrameInputState('front');
    mutate(c.frameStateHistory.front.frame2);
    c.selectedSegment = 'frame5';
    c.frontPoints = [];
    const result = c.reuseSharedFramePoints('frame5', 'front');
    assert.equal(result.count, 0);
    assert.match(c.getFrameReuseMessage(result), /not reused/);
  }
  const { c } = setup();
  c.selectedSegment = 'frame1';
  c.sidePoints = [point('wrist')];
  c.saveFrameInputState('side');
  c.selectedSegment = 'frame6';
  assert.equal(c.reuseSharedFramePoints('frame6', 'front').count, 0, 'top is not P6');
});

test('partial frames retain measurable radius without inventing hip or wrist angles', () => {
  const { c } = setup();
  c.selectedSegment = 'frame4';
  const points = [point('pelvisCenter', 0.4, 0.6), point('handMid', 0.5, 0.7)];
  const result = c.createAnalysisResult(points, [], 'front', 'A');
  assert.ok(result.frameMetrics.coreHandRadiusRaw > 0);
  assert.equal(result.frameMetrics.armShaftAngleDeg, null);
  assert.match(result.summary, /Missing landmarks/);
  assert.equal(c.computeFrameMetrics([
    point('pelvisCenter'), point('club'), point('shoulder'),
  ], [], 'frame3', 1, 480, 1).kneeExtensionDeg, null);
  const empty = c.createAnalysisResult([], [], 'front', 'A');
  assert.equal(empty.rawMomentProxy, null);
  assert.equal(empty.frameMetrics.coreHandRadiusRaw, null);
  assert.doesNotMatch(JSON.stringify(empty), /NaN|Infinity/);
});

test('deletion refreshes derived caches while preserving another frame and the saved pose timestamp', () => {
  const { c } = setup();
  c.frameStateHistory.front.frame5 = { points: [point('handMid')], lines: [], videoTime: 2 };
  const other = clone(c.frameStateHistory.front.frame5);
  c.selectedSegment = 'frame4';
  c.frontPoints = [point('shoulder', 0.5, 0.5), point('pelvisCenter'), point('handMid', 0.6)];
  c.saveFrameInputState('front');
  c.frontVideo.currentTime = 3;
  c.frameMetricsHistory.frame4 = { armShaftAngleDeg: 170 };
  c.segmentScoreHistory.frame4 = 9;
  let refreshes = 0;
  c.refreshStoredFrameAnalyses = () => {
    refreshes++;
    c.frameMetricsHistory.frame4 = c.computeFrameMetrics(c.frontPoints, [], 'frame4', 1, 480, 1);
  };
  c.getVideoMetrics = () => ({ drawWidth: 1000, drawHeight: 500 });
  const canvas = { getBoundingClientRect: () => ({ width: 1000, height: 500 }) };
  c.deletePoint(c.frontPoints, [], { x: 0.5, y: 0.5 }, {}, canvas, c.frontVideo, 1, 0.03, 'front');
  assert.equal(refreshes, 1);
  assert.equal(c.frameMetricsHistory.frame4.armShaftAngleDeg, null);
  assert.equal(c.segmentScoreHistory.frame4, null);
  assert.equal(c.frameStateHistory.front.frame4.videoTime, 2);
  assert.deepEqual(clone(c.frameStateHistory.front.frame5), other);
  c.addPoint(c.frontPoints, [], { x: 0.5, y: 0.5 }, {}, canvas, c.frontVideo, 1, 'front');
  assert.equal(c.alerts.length, 1);
  assert.equal(c.frontPoints.length, 2, 'do not combine landmarks from different times');
});

test('completed unified input blocks legacy clicks and deletion until pose editing is selected', () => {
  const { c } = setup(['onCanvasClick', 'onCanvasContextMenu', 'blockLegacyUnifiedFrameEdit']);
  c.unifiedFrameSession = { active: false, completed: true, poses: { front: {}, side: {} } };
  c.backswingActive = c.swingCompareActive = false;
  c.statusSpan = { textContent: '' };
  c.getNormalizedCoords = () => { throw new Error('Legacy geometry must not be edited'); };
  const points = [point('c7')];
  const event = { preventDefault() {} };
  for (const fn of [c.onCanvasClick, c.onCanvasContextMenu]) {
    fn(event, points, [], {}, c.sideCanvas, c.sideVideo, () => 1, 'side');
    assert.deepEqual(points, [point('c7')]);
    assert.match(c.statusSpan.textContent, /existing frame.*analysis button/);
  }
});

function unifiedFixture(functions = []) {
  const { c, controls } = setup(['getSelectedAnalysisClubType', 'scoreImpactAlignment',
    'rampScore', 'smoothstep01', 'scoreTopShaftAngle', 'bandScore', 'weightedAvg01', ...functions]);
  controls.analysisClubTypeSelect = { value: 'driver' };
  c.videoFileIdentity = { front: 'side-clip', side: 'front-clip' };
  c.engineVideoWorkflow = 'fixed-views';
  c.unifiedFrameSession = { version: 1, phase: 'impact', active: false,
    completed: true, poses: { front: {}, side: {} } };
  const phases = ['address', 'top', 'downWaist', 'downP6', 'lateDown', 'preImpact', 'impact'];
  for (const view of ['front', 'side']) {
    phases.forEach((phase, i) => {
      c.unifiedFrameSession.poses[view][phase] = {
        sourceIdentity: c.videoFileIdentity[view], videoTime: i + (view === 'front' ? 1 : 11),
        aspectRatio: view === 'front' ? 2 : 1,
        points: c.getUnifiedPointIds(view, phase).map(type => point(type)), skipped: [],
      };
    });
    for (const phase of ['downWaist', 'downP6', 'impact']) {
      const pose = c.unifiedFrameSession.poses[view][phase];
      const positions = {
        c7: [0.5, 0.2], pelvis: [0.5, 0.6], handCenter: [0.5, 0.5],
        clubHead: phase === 'impact' ? [0.5, 0.8] : [0.8, 0.5],
        leftShoulder: [0.5, 0.25], leftWrist: [0.5, 0.5], rightShoulder: [0.5, 0.3],
      };
      pose.points.forEach(p => { if (positions[p.type]) [p.x, p.y] = positions[p.type]; });
    }
  }
  return { c, controls };
}

test('unified phases select each physical point once and remap all six front frame pairs', () => {
  const { c } = unifiedFixture();
  const phases = ['address', 'top', 'downWaist', 'downP6', 'lateDown', 'impact'];
  assert.equal(phases.reduce((n, p) => n + c.getUnifiedPointIds('front', p).length, 0), 32);
  assert.equal(phases.reduce((n, p) => n + c.getUnifiedPointIds('side', p).length, 0), 40);
  assert.equal(c.getUnifiedPointIds('side', 'address').filter(id => id === 'c7').length, 1);
  for (const frame of frameIds) {
    for (const slot of ['front', 'side']) {
      const points = c.getUnifiedFramePoints('side', frame, slot);
      assert.deepEqual([...points.map(p => p.type)], [...c.getFramePointTypesForView(frame, slot)]);
    }
  }
  const addr1 = c.getUnifiedFramePoints('side', 'frame1', 'front').find(p => p.type === 'wrist');
  const addr4 = c.getUnifiedFramePoints('side', 'frame4', 'front').find(p => p.type === 'wrist');
  assert.deepEqual(clone(addr1), clone(addr4));
});

test('legacy F3 projects load without using pre-impact coordinates as impact measurements', () => {
  const { c } = unifiedFixture(['validateUnifiedFrameSession', 'validateIntegratedPathPoses', 'getUnifiedNextPoint']);
  const session = c.unifiedFrameSession;
  session.version = 2;
  session.integrated = true;
  session.pathPoses = { front: {}, side: {} };
  c.BACKSWING_PHASES = [];
  for (const view of ['front', 'side']) {
    const impact = session.poses[view].impact;
    const preImpact = session.poses[view].preImpact;
    for (const [index, id] of ['leftHip', 'leftKnee', 'leftAnkle'].entries()) {
      impact.points = impact.points.filter(point => point.type !== id);
      const point = preImpact.points.find(item => item.type === id);
      point.x = 0.1 + index * 0.1;
    }
    const frame3 = c.getUnifiedFramePoints(view, 'frame3', 'side');
    assert.equal(frame3.length, c.getFramePointTypesForView('frame3', 'side').length - 3);
    assert.equal(c.getUnifiedCameraMetrics(view, 'frame3', 'side').kneeExtensionDeg, null,
      'pre-impact leg coordinates must not be relabelled as impact measurements');
  }
  assert.equal(c.validateUnifiedFrameSession(session, c.videoFileIdentity), true);

  for (const view of ['front', 'side']) {
    const preImpact = session.poses[view].preImpact;
    preImpact.points = preImpact.points.filter(p => p.type !== 'leftHip');
    preImpact.skipped.push('leftHip');
  }
  assert.equal(c.validateUnifiedFrameSession(session, c.videoFileIdentity, true), null,
    'legacy pre-impact unobservable landmarks do not block project loading');
  const saved = clone(session);
  assert.equal(c.validateUnifiedFrameSession(saved, c.videoFileIdentity), true,
    'compatibility survives saving the restored session again');
  assert.equal(c.getUnifiedNextPoint('front', 'impact'), 'leftHip',
    'missing impact landmarks remain selectable at the actual impact frame');
  const a = { frameMetrics: { kneeExtensionDeg: 130 } };
  const b = { frameMetrics: { kneeExtensionDeg: 170 } };
  c.applyUnifiedMetricViews(a, b, 'frame3');
  assert.equal(b.frameMetrics.kneeExtensionDeg, null,
    'a saved pre-impact measurement cannot survive as an impact fallback');
  assert.equal(b.frameMetrics.metricSources.kneeExtensionDeg.reason, 'landmarks-unavailable');
  for (const view of ['front', 'side']) {
    const impact = session.poses[view].impact;
    impact.points.push(point('leftHip', 0.5, 0.2), point('leftKnee', 0.5, 0.5),
      point('leftAnkle', 0.5, 0.8));
    assert.equal(c.getUnifiedCameraMetrics(view, 'frame3', 'side').kneeExtensionDeg, 180,
      're-entered impact landmarks provide the measurement');
  }
  assert.equal(c.validateUnifiedFrameSession(session, c.videoFileIdentity), true);
});

test('unversioned pre-integrated projects without path poses remain loadable', () => {
  const { c } = unifiedFixture(['validateUnifiedFrameSession']);
  const session = c.unifiedFrameSession;
  delete session.version;
  delete session.integrated;
  delete session.pathPoses;
  for (const view of ['front', 'side']) {
    session.poses[view].impact.points =
      session.poses[view].impact.points.filter(point => !['leftHip', 'leftKnee', 'leftAnkle'].includes(point.type));
  }
  assert.equal(c.validateUnifiedFrameSession(session, c.videoFileIdentity), true);
  assert.equal(c.validateUnifiedFrameSession(session, c.videoFileIdentity, true), null);
  const legacyIntegrated = clone(session);
  legacyIntegrated.integrated = true;
  assert.equal(c.validateUnifiedFrameSession(legacyIntegrated, c.videoFileIdentity), true,
    'legacy integrated sessions without a pathPoses map remain loadable');
  assert.equal(c.validateUnifiedFrameSession(legacyIntegrated, c.videoFileIdentity, true), null);

  const legacyWithoutPreImpact = clone(legacyIntegrated);
  for (const view of ['front', 'side']) {
    delete legacyWithoutPreImpact.poses[view].preImpact;
    legacyWithoutPreImpact.poses[view].impact.points =
      legacyWithoutPreImpact.poses[view].impact.points.filter(point =>
        !['leftHip', 'leftKnee', 'leftAnkle'].includes(point.type));
  }
  assert.equal(c.validateUnifiedFrameSession(legacyWithoutPreImpact, c.videoFileIdentity), true,
    'legacy integrated sessions without impact leg points remain loadable');

  const versionedWithoutPreImpact = clone(legacyWithoutPreImpact);
  versionedWithoutPreImpact.version = 2;
  assert.equal(c.validateUnifiedFrameSession(versionedWithoutPreImpact, c.videoFileIdentity), false,
    'versioned sessions still require impact leg points or a pre-impact fallback');
});

test('metric view selection uses side projection without moving front coordinates or choosing the best score', () => {
  const { c } = unifiedFixture();
  const source = c.unifiedFrameSession.poses.front;
  source.address.points.find(p => p.type === 'rightShoulder').y = 0.2;
  source.address.points.find(p => p.type === 'handCenter').y = 0.5;
  source.address.points.find(p => p.type === 'clubHead').x = 0.9;
  const a = { frameMetrics: { laggingAngleDeg: 110, c7NormX2: 0.2, pelvisNormX: 0.3 } };
  const b = { frameMetrics: { laggingAngleDeg: 150, c7NormX2: 0.4, pelvisNormX: 0.6 } };
  c.applyUnifiedMetricViews(a, b, 'frame2');
  assert.equal(b.frameMetrics.laggingAngleDeg, 90, 'priority is determined by camera, not the larger angle');
  assert.equal(b.frameMetrics.c7NormX2, 0.4);
  assert.equal(b.frameMetrics.pelvisNormX, 0.6);
  assert.equal(b.frameMetrics.metricSources.laggingAngleDeg.view, 'A/DTL');
  assert.deepEqual([...b.frameMetrics.metricSources.laggingAngleDeg.times], [1, 3]);
  source.downWaist.points = source.downWaist.points.filter(p => p.type !== 'rightShoulder');
  const fallback = { frameMetrics: { laggingAngleDeg: 150 } };
  c.applyUnifiedMetricViews({ frameMetrics: { laggingAngleDeg: 110 } }, fallback, 'frame2');
  assert.equal(fallback.frameMetrics.laggingAngleDeg, 150);
  assert.match(fallback.frameMetrics.metricSources.laggingAngleDeg.reason, /fallback/);
});

test('unified F1 shaft scoring uses B/front while spine angle keeps the A/DTL projection', () => {
  const { c } = unifiedFixture(['applyUnifiedMetricViews']);
  const a = { frameMetrics: { spineAngleDeg: 12, topShaftAngleDeg: -59 } };
  const b = { frameMetrics: { spineAngleDeg: 24, topShaftAngleDeg: 2.9 } };

  c.applyUnifiedMetricViews(a, b, 'frame1');

  assert.equal(b.frameMetrics.topShaftAngleDeg, 2.9);
  assert.equal(b.frameMetrics.metricSources.topShaftAngleDeg.view, 'B/front');
  assert.equal(b.frameMetrics.spineAngleDeg, a.frameMetrics.spineAngleDeg);
  assert.equal(b.frameMetrics.metricSources.spineAngleDeg.view, 'A/DTL');
});

test('unified F3 extension compares B/front late downswing and impact instead of A/DTL', () => {
  const { c } = unifiedFixture(['applyUnifiedMetricViews']);
  const coordinates = {
    front: {
      lateDown: [[0.2, 0.35], [0.5, 0.55], [0.5, 0.95]],
      impact: [[0.4, 0.2], [0.5, 0.55], [0.5, 0.95]],
    },
    side: {
      lateDown: [[0.2, 0.35], [0.5, 0.55], [0.55, 0.95]],
      impact: [[0.45, 0.2], [0.5, 0.55], [0.5, 0.95]],
    },
  };
  for (const [view, phases] of Object.entries(coordinates)) {
    for (const [phase, points] of Object.entries(phases)) {
      ['leftHip', 'leftKnee', 'leftAnkle'].forEach((id, index) => {
        const point = c.unifiedFrameSession.poses[view][phase].points.find(item => item.type === id);
        [point.x, point.y] = points[index];
      });
    }
  }
  const expectedA = c.getUnifiedCameraMetrics('side', 'frame3', 'front').kneeExtensionDeg;
  const expectedB = c.getUnifiedCameraMetrics('side', 'frame3', 'side').kneeExtensionDeg;
  const oldCameraA = c.getUnifiedCameraMetrics('front', 'frame3', 'front').kneeExtensionDeg;
  const a = { frameMetrics: {} }, b = { frameMetrics: {} };

  c.applyUnifiedMetricViews(a, b, 'frame3');

  assert.equal(a.frameMetrics.kneeExtensionDeg, expectedA);
  assert.equal(b.frameMetrics.kneeExtensionDeg, expectedB);
  assert.notEqual(a.frameMetrics.kneeExtensionDeg, oldCameraA);
  assert.equal(b.frameMetrics.metricSources.kneeExtensionDeg.view, 'B/front');
  assert.equal(b.frameMetrics.metricSources.kneeExtensionDeg.sourceIdentity, c.videoFileIdentity.side);
  assert.deepEqual([...b.frameMetrics.metricSources.kneeExtensionDeg.times], [15, 17]);
});

test('unified project round trips preserve independent camera times and reject source and point conflicts', () => {
  const { c } = unifiedFixture();
  const state = clone(c.unifiedFrameSession);
  assert.equal(c.validateUnifiedFrameSession(state, c.videoFileIdentity), true);
  assert.equal(c.validateUnifiedFrameSession(null, c.videoFileIdentity), true, 'old JSON remains supported');
  assert.equal(state.poses.front.downWaist.videoTime, 3);
  assert.equal(state.poses.side.downWaist.videoTime, 13);
  const legacy = clone(state);
  for (const view of ['front', 'side']) {
    delete legacy.poses[view].downWaist;
    legacy.poses[view].downP6.points.push({ type: 'rightShoulder', x: 0.5, y: 0.3 });
  }
  assert.equal(c.validateUnifiedFrameSession(legacy, c.videoFileIdentity), true,
    'completed sessions saved before the waist checkpoint stay loadable');
  const current = c.unifiedFrameSession;
  c.unifiedFrameSession = legacy;
  assert.equal(c.getUnifiedPose('front', 'downWaist'), legacy.poses.front.downP6,
    'legacy F2/F5 keep their original P6-time measurements');
  c.unifiedFrameSession = current;
  const wrongSource = clone(state);
  wrongSource.poses.front.downP6.sourceIdentity = 'front-clip';
  assert.equal(c.validateUnifiedFrameSession(wrongSource, c.videoFileIdentity), false);
  assert.equal(c.validateUnifiedFrameSession(wrongSource, c.videoFileIdentity, true),
    'poses.front.downP6.sourceIdentity');
  const wrongTime = clone(state);
  wrongTime.poses.side.impact.videoTime = 11;
  assert.equal(c.validateUnifiedFrameSession(wrongTime, c.videoFileIdentity), false);
  const duplicated = clone(state);
  duplicated.poses.front.impact.skipped.push('leftWrist');
  assert.equal(c.validateUnifiedFrameSession(duplicated, c.videoFileIdentity), false);
  const outside = clone(state);
  outside.poses.side.address.points[0].x = 1.1;
  assert.equal(c.validateUnifiedFrameSession(outside, c.videoFileIdentity), false);
});

test('F6 release shape scores observed opening and actual impact alignment, never pelvis net shift', () => {
  const { c } = unifiedFixture();
  const result = c.computeUnifiedReleaseShape();
  assert.equal(result.score, 10);
  assert.equal(result.progress, 1);
  assert.equal(result.alignment, 1);
  assert.equal(result.view, 'A/DTL');
  assert.deepEqual([...result.times], [4, 7]);
  c.unifiedFrameSession.poses.front.impact.points.find(p => p.type === 'pelvis').x = 0.99;
  assert.equal(c.computeUnifiedReleaseShape().score, 10);
  for (const view of ['front', 'side']) {
    c.unifiedFrameSession.poses[view].impact.points =
      c.unifiedFrameSession.poses[view].impact.points.filter(p => p.type !== 'leftWrist');
  }
  assert.equal(c.computeUnifiedReleaseShape().score, null, 'do not infer a wrist or silently zero missing evidence');
});

test('F6 fallback keeps all release terms in one camera and F5/F6 combination requires both scores', () => {
  const { c } = unifiedFixture(['getConsistencyMotionSummary']);
  c.unifiedFrameSession.poses.front.impact.points =
    c.unifiedFrameSession.poses.front.impact.points.filter(p => p.type !== 'leftWrist');
  const shape = c.computeUnifiedReleaseShape();
  assert.equal(shape.view, 'B/front');
  assert.deepEqual([...shape.times], [14, 17], 'never use the A timestamp with B geometry');
  assert.match(shape.selectionReason, /fallback/);
  c.getStoredSegmentScore = frame => frame === 'frame5' ? 8 : shape.score;
  assert.equal(c.getConsistencyMotionSummary().score, 9);
  c.getStoredSegmentScore = frame => frame === 'frame5' ? 8 : null;
  assert.equal(c.getConsistencyMotionSummary().score, null);
});

test('unified input rejects moving video frames and timestamp mixing independently in A and B', () => {
  const { c } = unifiedFixture(['getUnifiedEditablePose']);
  c.statusSpan = { textContent: '' };
  c.unifiedFrameSession.active = true;
  c.unifiedFrameSession.completed = false;
  c.unifiedFrameSession.phase = 'address';
  Object.assign(c.frontVideo, { readyState: 4, seeking: false, currentTime: 1, pause() {} });
  Object.assign(c.sideVideo, { readyState: 4, seeking: false, currentTime: 11, pause() {} });
  assert.equal(c.getUnifiedEditablePose('front').videoTime, 1);
  assert.equal(c.getUnifiedEditablePose('side').videoTime, 11);
  c.frontVideo.currentTime = 1.002;
  assert.equal(c.getUnifiedEditablePose('front'), null);
  assert.match(c.statusSpan.textContent, /saved time/);
  c.frontVideo.currentTime = 1;
  c.frontVideo.seeking = true;
  assert.equal(c.getUnifiedEditablePose('front'), null);
  assert.match(c.statusSpan.textContent, /seeking/);
});

test('paired guides name the next point, completed pose and next actual motion without duplicate setup', () => {
  const { c, controls } = setup(['getUnifiedPointLabel', 'getUnifiedNextPoint', 'getUnifiedInputGuide',
    'renderUnifiedFrameInput', 'updateFixedEngineControls']);
  c.engineVideoWorkflow = 'fixed-views';
  c.backswingActive = c.swingCompareActive = false;
  c.selectedSegment = 'frame1';
  c.guideView = c.fixedEngineInputView = 'front';
  c.getIntegratedPhaseLabel = phase => phase;
  c.analysisSegmentSelect = { options: frameIds.map(value => ({ value, textContent: value, dataset: {} })) };
  c.analysisGuide = {};
  c.analysisGuideStep = {};
  c.analysisGuideNextBtn = {};
  for (const id of ['frontGuideBubble', 'sideGuideBubble']) controls[id] = {
    style: {}, classList: { add() {} },
  };
  controls.fixedEngineControls = {};
  controls.analysisFrontSectionTitle = {};
  controls.landmarkCaptureControls = {};
  controls.fixedEngineInputStatus = {};
  controls.fixedEngineInputView = { options: [
    { value: 'front', textContent: '① 기준 시점' },
    { value: 'side', textContent: '② 비교 시점' },
  ] };
  c.document.body = { dataset: {} };
  c.document.querySelector = () => null;
  c.unifiedFrameSession = { integrated: true, active: true, phase: 'address',
    poses: { front: {}, side: {} } };
  c.renderUnifiedFrameInput();
  assert.equal(c.analysisGuideStep.textContent, '');
  assert.equal(controls.frontGuideBubble.textContent, 'A side · F1 address · C7 (neck base) (1/7)');
  assert.equal(c.analysisGuide.textContent.split('\n').length, 2);
  c.unifiedFrameSession.poses.front.address = {
    sourceIdentity: c.videoFileIdentity.front, aspectRatio: 1,
    points: [point('handCenter'), point('clubHead'), point('rightElbow')], skipped: [],
  };
  assert.match(c.getUnifiedInputGuide('front'), /\(3\/7\)/, 'optional classifier elbow does not inflate engine progress');
  for (const view of ['front', 'side']) {
    c.unifiedFrameSession.poses[view].address = {
      sourceIdentity: c.videoFileIdentity[view], aspectRatio: 1,
      points: c.getUnifiedPointIds(view, 'address').map(type => point(type)), skipped: [],
    };
  }
  c.renderUnifiedFrameInput();
  assert.equal(c.analysisGuideStep.textContent, '');
  assert.equal(controls.sideGuideBubble.textContent, 'B front · F1 address · Complete');
  assert.equal(c.analysisGuide.textContent.split('\n').length, 2);
  assert.equal(c.analysisGuideNextBtn.textContent, 'Next motion');
  c.updateFixedEngineControls();
  assert.equal(controls.analysisFrontSectionTitle.hidden, true);
  assert.equal(controls.landmarkCaptureControls.hidden, true);
  assert.equal(controls.fixedEngineInputStatus.hidden, true);
  assert.deepEqual(controls.fixedEngineInputView.options.map(option => option.textContent), ['① 기준 시점', '② 비교 시점']);
  c.engineVideoWorkflow = 'legacy-pair';
  c.updateFixedEngineControls();
  assert.equal(controls.analysisFrontSectionTitle.hidden, false);
  c.unifiedFrameSession.active = false;
  c.unifiedFrameSession.completed = true;
  c.renderUnifiedFrameInput();
  assert.equal(controls.frontGuideBubble.textContent, 'A side · F1 address · Complete');
  assert.equal(controls.sideGuideBubble.textContent, 'B front · F1 address · Complete');
  assert.equal(c.analysisGuideNextBtn.hidden, true);
});

test('changing engine pose clears both canvases immediately without deleting saved landmarks', () => {
  const { c } = setup(['drawOverlay', 'getVideoMetrics', 'getUnifiedPointLabel']);
  c.backswingSourceIdentity = null;
  c.engineVideoWorkflow = 'fixed-views';
  c.backswingActive = c.swingCompareActive = false;
  c.selectedSegment = 'frame1';
  c.syncCanvasSize = () => {};
  c.requireAnalysisClubSelection = () => true;
  c.renderUnifiedFrameResults = c.renderUnifiedFrameInput = () => {};
  c.moveToCurrentMotion = () => Promise.resolve();
  const canvas = () => ({ width: 640, height: 360,
    getBoundingClientRect: () => ({ width: 640, height: 360 }) });
  const ctx = () => ({
    dots: [], clearRect() { this.dots = []; }, save() {}, restore() {},
    beginPath() {}, arc(x, y) { this.dots.push({ x, y }); }, fill() {}, fillText() {},
  });
  c.frontCanvas = canvas(); c.sideCanvas = canvas();
  c.frontCtx = ctx(); c.sideCtx = ctx();
  c.frontVideo.readyState = c.sideVideo.readyState = 4;
  c.frontVideo.pause = () => {};
  const address = view => ({ sourceIdentity: c.videoFileIdentity[view],
    videoTime: 2, aspectRatio: 640 / 360, points: [point('handCenter')], skipped: [] });
  c.unifiedFrameSession = { integrated: true, active: true, completed: false, phase: 'address',
    poses: { front: { address: address('front') }, side: { address: address('side') } },
    pathPoses: { front: {}, side: {} } };
  c.redrawAnalysisOverlays();
  assert.equal(c.frontCtx.dots.length, 1);
  assert.equal(c.sideCtx.dots.length, 1);
  const saved = c.unifiedFrameSession.poses.front.address;
  c.beginIntegratedEnginePose('side');
  assert.equal(c.unifiedFrameSession.phase, 'top');
  assert.equal(c.frontCtx.dots.length, 0, 'previous A pixels are cleared before searching the next pose');
  assert.equal(c.sideCtx.dots.length, 0, 'previous B pixels are cleared before searching the next pose');
  assert.equal(c.unifiedFrameSession.poses.front.address, saved);
  assert.equal(saved.points.length, 1);
  c.unifiedFrameSession.phase = 'address';
  c.unifiedFrameSession.active = false;
  c.unifiedFrameSession.completed = true;
  c.redrawAnalysisOverlays();
  assert.equal(c.frontCtx.dots.length, 1, 'completed browsing uses the current physical camera pose');
  c.frontVideo.currentTime = 3;
  c.sideVideo.seeking = true;
  c.redrawAnalysisOverlays();
  assert.equal(c.frontCtx.dots.length, 0, 'points are hidden away from their saved video time');
  assert.equal(c.sideCtx.dots.length, 0, 'points are hidden while seeking');
});
