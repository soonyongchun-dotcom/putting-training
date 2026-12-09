import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index4.html', import.meta.url), 'utf8');
const start = html.indexOf('  function getPosePathIndex(');
const end = html.indexOf('  async function findVideoPosition(', start);
assert.ok(start >= 0 && end > start);
const context = vm.createContext({
  backswingActive: true, uiLanguage: 'en',
  backswingPhaseSelect: { value: 'address' }, selectedSegment: 'frame1',
  clamp: (value, min, max) => Math.min(max, Math.max(min, value)),
  frameStateHistory: { front: {}, side: {} }, videoFileIdentity: { front: null, side: null },
  backswingFrames: {}, backswingSourceIdentity: null,
  getSwingUiText: (_ko, en) => en,
  isFixedViewWorkflow: () => false,
});
vm.runInContext(html.slice(start, end), context);
const featureStart = html.indexOf('  function getPoseMotionFeatures(');
const featureEnd = html.indexOf('  async function scanVideoPoses(', featureStart);
assert.ok(featureStart >= 0 && featureEnd > featureStart);
vm.runInContext(html.slice(featureStart, featureEnd), context);

function samples(heights, times = heights.map((_, index) => index * 0.12)) {
  return heights.map((handHeight, index) => ({
    time: times[index], handHeight, handX: 0, hipX: 0.5, hipY: 0.5,
  }));
}

const address = Array(8).fill(0);
const rise = [0.05, 0.15, 0.3, 0.5, 0.7, 0.9, 1, 1];
const fall = [0.8, 0.5, 0.2, 0, -0.1];

test('side-view address remains trackable when either wrist is occluded', () => {
  const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  landmarks[11].y = landmarks[12].y = 0.3;
  landmarks[15].y = landmarks[16].y = 0.55;
  for (const occluded of [15, 16]) {
    landmarks[15].visibility = landmarks[16].visibility = 1;
    landmarks[occluded].visibility = 0.1;
    const features = context.getPoseMotionFeatures(landmarks);
    assert.ok(features);
    assert.ok(Math.abs(features.handHeight + 0.25) < 1e-9);
  }
  landmarks[15].visibility = landmarks[16].visibility = 0.1;
  assert.equal(context.getPoseMotionFeatures(landmarks), null);
});

test('normal swing resolves top, backswing checkpoints and P5', () => {
  const input = samples([...address, ...rise, ...fall]);
  const top = context.findPoseTargetIndex(input, 'top');
  assert.ok(top >= 13 && top <= 16);
  const startIndex = context.findPoseTargetIndex(input, 'backswingStart');
  assert.ok(startIndex >= 6 && startIndex <= 9);
  let previous = startIndex;
  for (const target of ['backswing25', 'backswing50', 'backswing82', 'top', 'downswingP5']) {
    const index = context.findPoseTargetIndex(input, target);
    assert.ok(index >= previous && index < input.length, target);
    previous = index;
  }
});

test('motion search anchors to the selected address frame instead of an earlier swing', () => {
  const firstSwing = [...address, ...rise, ...fall];
  const addressIndex = firstSwing.length;
  const input = samples([...firstSwing, ...address, ...rise, ...fall]);
  assert.ok(context.findPoseTargetIndex(input, 'top') < addressIndex);
  assert.equal(context.findPoseTargetIndex(input, 'address', addressIndex), addressIndex);
  assert.ok(context.findPoseTargetIndex(input, 'top', addressIndex) > addressIndex);

  context.videoFileIdentity.front = 'video-a';
  context.frameStateHistory.front.frame1 = {
    sourceIdentity: 'video-a', videoTime: input[addressIndex].time,
  };
  assert.equal(context.getMotionSearchAddressTime('front'), input[addressIndex].time);
  context.videoFileIdentity.side = 'video-b';
  assert.equal(context.getMotionSearchAddressTime('side'), null,
    'address timing from another source must not be used');
  context.backswingSourceIdentity = 'video-b';
  context.backswingFrames.address = { time: 0.6 };
  assert.equal(context.getMotionSearchAddressTime('side'), 0.6,
    'a matching saved backswing address can anchor the same source');
});

test('motion targets earlier than the previous selected checkpoint are rejected', () => {
  const input = samples([...address, ...rise, ...fall]);
  const targetIndex = context.findPoseTargetIndex(input, 'backswing25');
  assert.equal(context.findPoseTargetIndex(input, 'backswing25', null, targetIndex), targetIndex);
  assert.throws(() => context.findPoseTargetIndex(input, 'backswing25', null, targetIndex + 1),
    /after the previously selected frame/);
});

test('shoulder-height search finds separate rising and falling wrist crossings', () => {
  const input = samples([...address, ...rise, ...fall]);
  input.forEach(sample => { sample.handShoulderHeight = sample.handHeight - 0.6; });
  const top = context.findPoseTargetIndex(input, 'top');
  assert.ok(context.findPoseTargetIndex(input, 'backswingShoulder') < top);
  assert.ok(context.findPoseTargetIndex(input, 'downswingShoulder') > top);
  context.backswingPhaseSelect.value = 'backShoulder';
  assert.equal(context.getMotionSearchRequest('front').target, 'backswingShoulder');
  context.backswingPhaseSelect.value = 'downShoulder';
  assert.equal(context.getMotionSearchRequest('front').target, 'downswingShoulder');
  context.backswingPhaseSelect.value = 'address';
  input.forEach(sample => { sample.handShoulderHeight = -1; });
  assert.throws(() => context.findPoseTargetIndex(input, 'backswingShoulder'), /select the frame manually/);
});

test('early waggle does not restrict the real swing to the first 3.5 seconds', () => {
  const input = samples([...address, 0.16, 0.16, 0, ...Array(40).fill(0), ...rise, ...fall]);
  const top = context.findPoseTargetIndex(input, 'top');
  assert.ok(input[top].time > 6);
});

test('video ending in a held top is accepted without downswing', () => {
  const input = samples([...address, ...rise, ...Array(5).fill(1)]);
  assert.ok(context.findPoseTargetIndex(input, 'top') >= 13);
  assert.throws(() => context.findPoseTargetIndex(input, 'downswingP5'), /P5/);
  assert.throws(() => context.findPoseTargetIndex(input, 'downswing78'), /P6/);
});

test('still-rising or stationary footage is not reported as a top', () => {
  for (const heights of [Array(25).fill(0), [...address, 0.1, 0.3, 0.5, 0.7, 0.9]]) {
    assert.throws(() => context.findPoseTargetIndex(samples(heights), 'top'), /confirm the backswing/);
  }
});

test('irregular timestamps from missed detections still resolve the top', () => {
  const heights = [...address, ...rise, ...fall];
  const input = samples(heights, heights.map((_, index) => index * 0.12 + (index >= 10 ? 0.24 : 0)));
  assert.ok(context.findPoseTargetIndex(input, 'top') >= 13);
});

test('isolated tracking spike does not establish a backswing', () => {
  const input = samples([...address, 1, ...Array(10).fill(0)]);
  assert.equal(context.detectBackswingInterval(input, 0), null);
});

test('both modes use the same confirmed top despite an early small peak', () => {
  const input = samples([...address, 0.05, 0.16, 0.06, 0, ...address, ...rise, ...fall]);
  const backswingTop = context.findPoseTargetIndex(input, 'top');
  context.backswingActive = false;
  try {
    const top = context.findPoseTargetIndex(input, 'top');
    assert.equal(top, backswingTop);
    assert.ok(top >= 25 && top <= 28);
    for (const target of ['backswingStart', 'backswing25', 'backswing50', 'backswing82']) {
      const index = context.findPoseTargetIndex(input, target);
      assert.ok(index < top, target);
    }
    for (const target of ['downswingP5', 'downswing62', 'downswing78', 'preImpact', 'impact']) {
      const index = context.findPoseTargetIndex(input, target);
      assert.ok(index > top && index < input.length, target);
    }
  } finally {
    context.backswingActive = true;
  }
});

test('frame targets never fall back to a held top without a downswing', () => {
  const input = samples([...address, ...rise, ...Array(5).fill(1)]);
  context.backswingActive = false;
  try {
    for (const target of ['downswing62', 'downswing78', 'preImpact', 'impact']) {
      assert.throws(() => context.findPoseTargetIndex(input, target), /Include the downswing/);
    }
  } finally {
    context.backswingActive = true;
  }
});

test('downswing trough and rebound work even when address-height return is missed', () => {
  const input = samples([...Array(8).fill(-0.3), ...rise, 0.9, 0.65, 0.2, 0.7, 1.2, 1.3]);
  const top = context.findPoseTargetIndex(input, 'top');
  const end = context.getDownswingInterval(input, top, -0.3);
  assert.ok(end.hasImpactEvidence);
  assert.equal(input[end.endIndex].handHeight, 0.2);
  for (const target of ['downswingP5', 'downswing62', 'downswing78', 'preImpact', 'impact']) {
    const index = context.findPoseTargetIndex(input, target);
    assert.ok(index > top && index <= end.endIndex, target);
  }
});

test('partial downswing permits intermediate targets but not an unobserved impact', () => {
  const input = samples([...address, ...rise, 0.9, 0.65, 0.4]);
  const top = context.findPoseTargetIndex(input, 'top');
  assert.ok(context.findPoseTargetIndex(input, 'downswing62') > top);
  for (const target of ['preImpact', 'impact']) {
    assert.throws(() => context.findPoseTargetIndex(input, target), /Include the downswing/);
  }
});

test('P phases and F frame A/B requests stay on their intended side of the top', () => {
  const input = samples([...address, ...rise, ...fall]);
  const top = context.findPoseTargetIndex(input, 'top');
  try {
    context.backswingActive = true;
    for (const phase of ['p1', 'p2', 'p3', 'p4', 'transition', 'downP6', 'impact']) {
      context.backswingPhaseSelect.value = phase;
      const request = context.getMotionSearchRequest('front');
      const index = context.findPoseTargetIndex(input, request.target);
      assert.ok(['transition', 'downP6', 'impact'].includes(phase) ? index > top : index < top, phase);
      if (phase === 'impact') assert.equal(request.target, 'impact');
      assert.equal(context.getMotionSearchRequest('side'), null);
    }
    context.backswingActive = false;
    const expected = {
      frame1: ['address', 'top'],
      frame2: ['address', 'downswing62'],
      frame3: ['downswing78', 'impact'],
      frame4: ['address', 'impact'],
      frame5: ['address', 'downswing62'],
      frame6: ['downswing78', 'impact'],
    };
    for (const [frame, targets] of Object.entries(expected)) {
      context.selectedSegment = frame;
      for (const [index, view] of ['front', 'side'].entries()) {
        const request = context.getMotionSearchRequest(view);
        assert.equal(request.target, targets[index], `${frame} ${view}`);
        const position = context.findPoseTargetIndex(input, request.target);
        assert.ok(request.target === 'address' ? position < top
          : request.target === 'top' ? position === top : position > top, `${frame} ${view}`);
      }
    }
  } finally {
    context.backswingActive = true;
    context.backswingPhaseSelect.value = 'address';
    context.selectedSegment = 'frame1';
  }
});

function pairedFinderContext() {
  const c = vm.createContext({
    console, uiLanguage: 'en', backswingActive: false, analysisGeneration: 0,
    selectedSegment: 'frame1', fixedEngineInputView: 'front',
    frameStateHistory: { front: {}, side: {} }, videoFileIdentity: { front: null, side: null },
    backswingFrames: {}, backswingSourceIdentity: null,
    isFixedViewWorkflow: () => true,
    isUnifiedFrameInputActive: () => true,
    getIntegratedPhaseLabel: phase => phase,
    getSwingUiText: (_ko, en) => en,
    translateUiText: value => value,
    unifiedFrameSession: { integrated: true, completed: false, phase: 'downP6' },
    frontVideo: { src: 'a', currentTime: 0, pause() {} },
    sideVideo: { src: 'b', currentTime: 0, pause() {} },
    frontFindPositionBtn: {}, sideFindPositionBtn: {},
    frontFindPositionStatus: { dataset: {} }, sideFindPositionStatus: { dataset: {} },
    getAnalysisAspect: () => 1,
    getIntegratedPathPose: () => null,
    getUnifiedPose(view, phase) {
      if (!['downP6', 'impact'].includes(phase)) return null;
      return { points: [{}], aspectRatio: 1,
        videoTime: (view === 'front' ? 5 : 45) + (phase === 'impact' ? 1 : 0) };
    },
    getUnifiedNextPoint: () => c.unifiedFrameSession.phase === 'downP6' ? undefined : 'c7',
    advances: 0,
    advanceIntegratedEnginePose() { c.advances++; c.unifiedFrameSession.phase = 'lateDown'; },
    scanVideoPoses() { throw new Error('Saved anchors should avoid scanning'); },
    assertAnalysisGeneration(generation) {
      if (generation !== c.analysisGeneration) throw new DOMException('Stale analysis.', 'AbortError');
    },
    redrawAnalysisOverlays() {},
    async seekVideoTo(video, time) { video.currentTime = time; },
  });
  const requestStart = html.indexOf('  function getMotionSearchAddressTime(');
  const finderEnd = html.indexOf('  function updateStatus()', requestStart);
  vm.runInContext(html.slice(requestStart, finderEnd), c);
  return c;
}

test('paired Find position advances a completed pose once and independently seeks both cameras', async () => {
  const c = pairedFinderContext();
  await c.findVideoPosition('front');
  await c.findVideoPosition('side');
  assert.equal(c.advances, 1);
  assert.equal(c.unifiedFrameSession.phase, 'lateDown');
  assert.ok(c.frontVideo.currentTime > 5 && c.frontVideo.currentTime < 6);
  assert.ok(c.sideVideo.currentTime > 45 && c.sideVideo.currentTime < 46);
  assert.ok(Math.abs(c.sideVideo.currentTime - c.frontVideo.currentTime - 40) < 1e-9);
  assert.equal(c.frontFindPositionStatus.textContent, 'A side · lateDown · Approximate position');
  assert.equal(c.frontFindPositionBtn.disabled, false);
  assert.equal(c.sideFindPositionBtn.disabled, false);
});

test('paired requests use the same defined motion, and entered poses return to their saved times', async () => {
  const c = pairedFinderContext();
  c.getUnifiedNextPoint = () => 'c7';
  assert.equal(c.getMotionSearchRequest('front').target, 'downswing78');
  assert.equal(c.getMotionSearchRequest('side').target, 'downswing78');
  await c.findVideoPosition('front');
  assert.equal(c.frontVideo.currentTime, 5);
  assert.equal(c.frontFindPositionStatus.textContent, 'A side · downP6 · Saved position');
  c.backswingActive = true;
  c.backswingPhaseSelect = { value: 'backShoulder' };
  assert.equal(c.getMotionSearchRequest('front').target, 'backswingShoulder');
  assert.equal(c.getMotionSearchRequest('side').target, 'backswingShoulder');
  c.getAnalysisAspect = () => 2;
  assert.equal(c.getApproximateMotionSearchTime('front', 'lateDown'), null, 'wrong projection cannot anchor a seek');
});

test('overlapping requests for one camera are serialized', async () => {
  const c = pairedFinderContext();
  c.getUnifiedNextPoint = () => 'c7';
  c.getUnifiedPose = () => null;
  let active = 0, maximum = 0;
  c.scanVideoPoses = async () => {
    maximum = Math.max(maximum, ++active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    return [{ time: 7 }, { time: 7.1 }, { time: 7.2 }, { time: 7.3 }];
  };
  c.findPoseTargetIndex = () => 0;
  await Promise.all([c.findVideoPosition('front'), c.findVideoPosition('front')]);
  assert.equal(maximum, 1);
  assert.equal(c.frontVideo.currentTime, 7);
  assert.equal(c.frontFindPositionStatus.dataset.kind, 'success');
});

test('queued position searches are discarded after analysis reset', async () => {
  const c = pairedFinderContext();
  c.getUnifiedNextPoint = () => 'c7';
  c.getUnifiedPose = () => null;
  let markStarted;
  let resumeScan;
  const started = new Promise(resolve => { markStarted = resolve; });
  const pendingScan = new Promise(resolve => { resumeScan = resolve; });
  let scanCount = 0;
  c.scanVideoPoses = () => {
    scanCount++;
    markStarted();
    return pendingScan;
  };
  c.findPoseTargetIndex = () => 0;
  const first = c.findVideoPosition('front', { advance: false });
  await started;
  const queued = c.findVideoPosition('front', { advance: false });
  c.analysisGeneration++;
  resumeScan([{ time: 7 }]);
  await Promise.all([first, queued]);
  assert.equal(scanCount, 1, 'a stale queued search must not restart after reset');
});

test('motion scan is invalidated when the selected frame changes even if the pose target is the same', async () => {
  const c = pairedFinderContext();
  c.getUnifiedNextPoint = () => 'c7';
  c.getApproximateMotionSearchTime = () => null;
  c.scanVideoPoses = async (_video, _progress, _generation, isCurrent) => {
    c.selectedSegment = 'frame4';
    assert.equal(isCurrent(), false);
    return [{ time: 7 }];
  };
  await c.findVideoPosition('front', { advance: false });
  assert.notEqual(c.frontFindPositionStatus.dataset.kind, 'success');
  assert.equal(c.frontVideo.currentTime, 0, 'a stale scan must not seek to its former frame');
});

test('automatic scan stops when the requested motion changes and restores the previous position', async () => {
  let current = true, detections = 0;
  const c = vm.createContext({
    DOMException, setTimeout, analysisGeneration: 0,
    POSE_SAMPLE_LIMIT: 1200, POSE_SAMPLE_INTERVAL: 0.12,
    poseSampleCache: new WeakMap(),
    assertAnalysisGeneration() {}, async ensureVideoReady() {},
    async getPoseLandmarker() {
      return { detect() { detections++; current = false; return { landmarks: [[]] }; } };
    },
    getPoseMotionFeatures: () => ({ handX: 0, handHeight: 1 }),
    async seekVideoTo(video, time) { video.currentTime = time; },
  });
  const scanStart = html.indexOf('  async function scanVideoPoses(');
  vm.runInContext(html.slice(scanStart, html.indexOf('  function getPosePathIndex(', scanStart)), c);
  const video = { src: 'a', duration: 1, currentTime: 0.42, pause() {} };
  await assert.rejects(c.scanVideoPoses(video, () => {}, 0, () => current), { name: 'AbortError' });
  assert.equal(detections, 1);
  assert.equal(video.currentTime, 0.42);
  assert.equal(c.poseSampleCache.has(video), false);
});

test('pose scan samples only the address-to-shorter-remaining-video interval', async () => {
  const seekTimes = [];
  let detections = 0;
  const c = vm.createContext({
    DOMException, setTimeout, analysisGeneration: 0,
    POSE_SAMPLE_LIMIT: 1200, POSE_SAMPLE_INTERVAL: 0.12,
    poseSampleCache: new WeakMap(),
    assertAnalysisGeneration() {}, async ensureVideoReady() {},
    async getPoseLandmarker() {
      return { detect() { detections++; return { landmarks: [[]] }; } };
    },
    getPoseMotionFeatures: () => ({ handX: 0, handHeight: 1 }),
    async seekVideoTo(video, time) { seekTimes.push(time); video.currentTime = time; },
  });
  const scanStart = html.indexOf('  async function scanVideoPoses(');
  vm.runInContext(html.slice(scanStart, html.indexOf('  function getPosePathIndex(', scanStart)), c);
  const video = { src: 'a', duration: 10, currentTime: 6, pause() {} };
  const window = { start: 2, end: 2.48 };

  const firstScan = await c.scanVideoPoses(video, () => {}, 0, () => true, window);
  assert.equal(firstScan.length, 5);
  assert.ok(seekTimes.every(time => time >= window.start && time <= window.end));
  assert.equal(seekTimes[0], window.start);
  assert.ok(Math.abs(seekTimes[seekTimes.length - 1] - window.end) < 1e-9);
  await c.scanVideoPoses(video, () => {}, 0, () => true, window);
  assert.equal(detections, 5, 'the same bounded interval reuses its pose samples');

  const nextWindow = { start: 3, end: 3.36 };
  const nextScan = await c.scanVideoPoses(video, () => {}, 0, () => true, nextWindow);
  assert.equal(nextScan.length, 4);
  assert.ok(seekTimes.slice(5).every(time => time >= nextWindow.start && time <= nextWindow.end));
  assert.equal(detections, 9, 'a different interval does not reuse out-of-window samples');
});

test('motion search window starts at address and matches the shorter remaining video span', () => {
  const c = vm.createContext({
    hasMetric: value => typeof value === 'number' && Number.isFinite(value),
    frameStateHistory: { front: { frame1: { sourceIdentity: 'a', videoTime: 2 } } },
    backswingFrames: {}, backswingSourceIdentity: null,
    videoFileIdentity: { front: 'a', side: 'b' },
    frontVideo: { src: 'a', duration: 20 },
    sideVideo: { src: 'b', duration: 9 },
  });
  for (const name of ['getMotionSearchAddressTime', 'getMotionSearchWindow']) {
    vm.runInContext(html.match(new RegExp(`  function ${name}\\(([\\s\\S]*?)\\n  }`))[0], c);
  }
  assert.equal(c.getMotionSearchWindow('side'), null, 'no address anchor keeps the full scan');
  assert.deepEqual({ ...c.getMotionSearchWindow('front') }, { start: 2, end: 19.98 },
    'a single anchored video is limited only by its own remaining length');
  c.backswingSourceIdentity = 'b';
  c.backswingFrames.address = { time: 1 };
  assert.deepEqual({ ...c.getMotionSearchWindow('front') }, { start: 2, end: 9.98 },
    'the longer video adopts the shorter remaining span after address');
  assert.deepEqual({ ...c.getMotionSearchWindow('side') }, { start: 1, end: 8.98 });
  c.sideVideo.src = '';
  c.frontVideo.duration = 2;
  assert.deepEqual({ ...c.getMotionSearchWindow('front') }, { start: 2, end: 2 },
    'a saved address at the end of the video must not fall back to a full-video scan');
});

test('integrated position search starts after the latest compatible prior checkpoint', () => {
  const c = pairedFinderContext();
  c.unifiedFrameSession.integrated = true;
  c.getUnifiedPose = (view, phase) => phase === 'top'
    ? { points: [{}], videoTime: view === 'front' ? 6 : 46, aspectRatio: 1 }
    : null;
  assert.equal(c.getMotionSearchStartTime('front', 'downP6'), 6);
  assert.equal(c.getMotionSearchStartTime('side', 'downP6'), 46);
  assert.equal(c.getMotionSearchStartTime('front', 'top'), null,
    'address fallback is unavailable when no address time was saved');
});

test('seek completion ignores stale seeked events while the requested seek is still pending', async () => {
  const c = vm.createContext({ setTimeout, clearTimeout, Number, Math });
  const seekStart = html.indexOf('  function seekVideoTo(');
  const seekEnd = html.indexOf('\n  let poseLandmarkerPromise', seekStart);
  assert.ok(seekStart >= 0 && seekEnd > seekStart);
  vm.runInContext(html.slice(seekStart, seekEnd), c);

  const listeners = new Map();
  let time = 2;
  const video = {
    seeking: true,
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(listener);
    },
    removeEventListener(type, listener) { listeners.get(type)?.delete(listener); },
    dispatch(type) {
      for (const listener of [...(listeners.get(type) || [])]) listener({ type });
    },
    get currentTime() { return time; },
    set currentTime(value) { time = value; },
  };
  let settled = false;
  const seek = c.seekVideoTo(video, 2).then(() => { settled = true; });
  video.dispatch('seeked');
  await Promise.resolve();
  assert.equal(settled, false, 'a stale event must not complete an active seek');
  video.seeking = false;
  video.dispatch('seeked');
  await seek;
  assert.equal(settled, true);
});

test('fixed-engine frame selection seeks the selected reference/comparison time in physical B', () => {
  let paused = false;
  let automaticSearches = 0;
  const c = vm.createContext({
    isFixedViewWorkflow: () => true,
    selectedSegment: 'frame2',
    fixedEngineInputView: 'side',
    videoFileIdentity: { side: 'physical-b' },
    sideVideo: { src: 'blob:b', currentTime: 0, duration: 12, pause() { paused = true; } },
    unifiedFrameSession: null,
    UNIFIED_FRAME_PAIRS: { frame2: ['address', 'downWaist'] },
    moveToCurrentMotion: () => { automaticSearches++; },
    frameStateHistory: {
      front: { frame2: { points: [{ type: 'c7' }], sourceIdentity: 'physical-b', videoTime: 2 } },
      side: { frame2: { points: [{ type: 'c7' }], sourceIdentity: 'physical-b', videoTime: 7 } },
    },
    getBackswingPhaseForAnalysisFrame: () => null,
  });
  const start = html.indexOf('  function seekFixedEnginePose(');
  const end = html.indexOf('\n  function canSelectFixedEnginePoint()', start);
  assert.ok(start >= 0 && end > start);
  vm.runInContext(html.slice(start, end), c);

  c.fixedEngineInputView = 'front';
  c.seekSelectedFixedEnginePose();
  assert.equal(paused, true);
  assert.equal(c.sideVideo.currentTime, 2);
  c.fixedEngineInputView = 'side';
  c.seekSelectedFixedEnginePose();
  assert.equal(c.sideVideo.currentTime, 7);
  c.unifiedFrameSession = { active: true };
  c.seekSelectedFixedEnginePose();
  assert.equal(c.unifiedFrameSession.phase, 'downWaist');
  assert.equal(c.sideVideo.currentTime, 7);
  delete c.frameStateHistory.side.frame2;
  c.seekSelectedFixedEnginePose();
  assert.equal(automaticSearches, 1, 'automatic detection is used only when no saved pose time exists');
});
