import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../sy_double_pendulum_6pos_ver_26_1218-f-ad-angle-v6.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const motion = script.slice(script.indexOf('    function estimateBlockMotion('), script.indexOf('    function waitForVideoEvent('));
const validation = script.slice(script.indexOf('    function isValidSavedSession('), script.indexOf('    function isSavedAnalysisResult('));
const readiness = script.slice(script.indexOf('    function isFrameLoading('), script.indexOf('    setStartFromCurrent.onclick'));
const fpsGuard = script.slice(script.indexOf('    function fpsAnalysisError('), script.indexOf('    const translations ='));
const recordPoint = script.slice(script.indexOf('    function recordPointAtStageCoords('), script.indexOf('    // Pointer events for hover'));
const c = vm.createContext({
  SLOTS: Array.from({ length: 6 }, (_, i) => ({ key: `S${i}` })),
  isHalfFrame: value => Number.isFinite(value) && value >= 0 && Number.isInteger(value * 2),
});
vm.runInContext(motion + validation, c);

test('block motion estimates displacement in both directions, not just a crossfade', () => {
  const width = 64, height = 48;
  const first = new Uint8ClampedArray(width * height * 4);
  const second = new Uint8ClampedArray(first.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = ((x * 37 + y * 61 + x * y * 17) % 251);
      for (let channel = 0; channel < 3; channel++) {
        first[(y * width + x) * 4 + channel] = value;
        if (x + 4 < width) second[(y * width + x + 4) * 4 + channel] = value;
      }
    }
  }
  const forward = c.estimateBlockMotion(first, second, width, height).find(v => v.x === 24 && v.y === 16);
  const backward = c.estimateBlockMotion(second, first, width, height).find(v => v.x === 32 && v.y === 16);
  assert.equal(forward.dx, 4);
  assert.equal(forward.dy, 0);
  assert.equal(backward.dx, -4);
  assert.equal(backward.dy, 0);
  const stationary = c.estimateBlockMotion(first, first, width, height).find(v => v.x === 24 && v.y === 16);
  assert.equal(stationary.dx, 0);
  assert.equal(stationary.dy, 0);
});

test('session v2 supports half frames and v1 remains integer-only', () => {
  const session = {
    version: 1, totalFrames: 100, currentFrame: 10, activeSlot: 0, analysisDone: false,
    slots: Array.from({ length: 6 }, (_, i) => ({ slot: `S${i}`, frame: i + 10 })),
    slotLocked: Array(6).fill(false), chartMode: 'both',
    showAllOverlay: false, fixedShaftLen: false, showTrailPath: false, animSpeed: 1,
  };
  assert.equal(c.isValidSavedSession(session), true);
  session.currentFrame = 10.5;
  session.slots[0].frame = 10.5;
  assert.equal(c.isValidSavedSession(session), false);
  session.version = 2;
  assert.equal(c.isValidSavedSession(session), true);
  session.slots[0].frame = 10.25;
  assert.equal(c.isValidSavedSession(session), false);
});

function pointSelection(frame, slotFrame) {
  const slots = Array.from({ length: 6 }, (_, i) => ({ key: `S${i}`, name: `S${i}` }));
  const frames = [60, 71.5, slotFrame, 80, 90, 100];
  const context = vm.createContext({
    SLOTS: slots,
    state: {
      currentFrame: frame, activeSlot: 2, activePt: 'p1', lastResult: { metrics: {} },
      analysisDone: true, language: 'ko', timingMode: 'constant', sourceFps: 60, drawRect: { x: 0, y: 0, w: 100, h: 100 },
      slotData: frames.map((f, i) => ({ slot: `S${i}`, frame: f, p0_x: 0.1, p0_y: 0.1, p1_x: 0.2, p1_y: 0.2 })),
    },
    video: { src: 'blob:video', paused: true, seeking: false, readyState: 2 },
    frameCache: new Map([[frame, {}]]), sliderSeekTimer: null, seekInFlight: false, seekQueue: null,
    interpolationFailure: '', completeBox: { classList: { remove() {} } },
    getSlotFrame: i => frames[i],
    frameTime: f => f / 60,
    syncSlotFrame(i, f) { frames[i] = f; context.state.slotData[i].frame = f; },
    stageToWorld: (x, y) => [x, y],
    invalidateResult() { context.state.lastResult = null; },
    setStatus(message) { context.status = message; },
    renderStage() {}, lockSlot() {}, selectSlot() {}, recalculate() {},
  });
  vm.runInContext(fpsGuard + readiness + recordPoint, context);
  return context;
}

test('points on a manually selected original frame use that frame, not the old slot frame', () => {
  const context = pointSelection(72, 71);
  context.recordPointAtStageCoords(50, 60);
  assert.equal(context.state.slotData[2].frame, 72);
  assert.ok(context.state.slotData[2].frame > context.state.slotData[1].frame);
  assert.equal(context.state.slotData[2].p0_x, 0.5);
  assert.equal(context.state.slotData[2].p1_x, undefined);
  assert.equal(context.state.activePt, 'p1');
  assert.equal(context.state.lastResult, null);
  context.recordPointAtStageCoords(70, 80);
  assert.equal(context.state.slotData[2].frame, 72);
  assert.equal(context.state.slotData[2].p0_x, 0.5);
  assert.equal(context.state.slotData[2].p1_x, 0.7);
});

test('estimated frames still bind to their own frame and unavailable frames cannot be marked', () => {
  const context = pointSelection(72.5, 71);
  context.seekInFlight = true;
  context.recordPointAtStageCoords(50, 60);
  assert.equal(context.state.slotData[2].frame, 71);
  assert.match(context.status, /기다리세요/);
  context.seekInFlight = false;
  context.frameCache.clear();
  context.recordPointAtStageCoords(50, 60);
  assert.equal(context.state.slotData[2].frame, 71);
  assert.match(context.status, /추정 화면/);
  context.frameCache.set(72.5, {});
  context.recordPointAtStageCoords(50, 60);
  assert.equal(context.state.slotData[2].frame, 72.5);
  assert.equal(context.state.slotData[2].p0_x, 0.5);
});

test('low or unverified FPS prevents selecting points on a frame', () => {
  const context = pointSelection(72, 71);
  for (const fps of [29.969, null]) {
    context.state.sourceFps = fps;
    context.recordPointAtStageCoords(50, 60);
    assert.equal(context.state.slotData[2].frame, 71);
    assert.match(context.status, /분석할 수 없/);
  }
});

function spanSelection() {
  const c = vm.createContext({
    SLOTS: Array.from({ length: 6 }, (_, i) => ({ key: `S${i}` })),
    SPAN_RATIOS: [0, 0.36, 0.45, 0.75, 0.87, 1],
    state: { currentFrame: 40, totalFrames: 100, sourceFps: 60, timingMode: 'constant', language: 'ko', slotLocked: Array(6).fill(false) },
    video: { src: 'blob:video', paused: true, seeking: false, readyState: 2 },
    frameCache: new Map(), sliderSeekTimer: null, seekInFlight: true, seekQueue: null,
    interpolationFailure: '', pendingSpanSelection: null,
    spanStartInput: { value: '10' }, spanEndInput: { value: '70' }, frameSlider: { value: '40' },
    setStartFromCurrent: {}, setEndFromCurrent: {}, applySpanBtn: {},
    roundHalfFrame: value => Math.round(value * 2) / 2,
    syncSlotFrame(i, f) {
      if (i === 0) c.spanStartInput.value = String(f);
      if (i === 5) c.spanEndInput.value = String(f);
    },
    selectSlot(i) { c.selectedSlot = i; c.state.currentFrame = Number(c.spanStartInput.value); },
    refreshLockUI() {}, updateSpanSummary() {}, updateGuide() {}, renderStage() {},
    setStatus(msg) { c.status = msg; },
  });
  const span = script.slice(script.indexOf('    function normalizeSpanFrames('), script.indexOf('    function refreshLockUI('));
  vm.runInContext(fpsGuard + span, c);
  return c;
}

test('S0 and S5 selection waits for the requested frame to finish seeking', () => {
  const c = spanSelection();
  c.setStartFromCurrent.onclick();
  assert.equal(c.spanStartInput.value, '10');
  assert.match(c.status, /40F 화면이 표시되면 S0/);
  c.seekInFlight = false;
  c.completePendingSpanSelection();
  assert.equal(c.spanStartInput.value, '40');
  assert.match(c.status, /40F로 설정/);

  c.state.currentFrame = 65;
  c.seekInFlight = true;
  c.setEndFromCurrent.onclick();
  assert.equal(c.spanEndInput.value, '70');
  c.seekInFlight = false;
  c.completePendingSpanSelection();
  assert.equal(c.spanEndInput.value, '65');
  assert.equal(c.selectedSlot, 0);
  assert.equal(c.state.currentFrame, 40);
});

test('S0 and S5 buttons replace the initial span with the current original frames', () => {
  const c = spanSelection();
  c.state.totalFrames = 200;
  c.spanStartInput.value = '84';
  c.spanEndInput.value = '176';
  c.state.currentFrame = 110;
  c.seekInFlight = false;
  c.setStartFromCurrent.onclick();
  assert.equal(c.spanStartInput.value, '110');
  c.state.currentFrame = 140;
  c.setEndFromCurrent.onclick();
  assert.equal(c.spanStartInput.value, '110');
  assert.equal(c.spanEndInput.value, '140');
  assert.equal(c.state.currentFrame, 110);
});

test('a pending frame selection follows the slider target and cancels if it changes', () => {
  const c = spanSelection();
  c.seekInFlight = false;
  c.sliderSeekTimer = 1;
  c.frameSlider.value = '40.5';
  c.setStartFromCurrent.onclick();
  c.completePendingSpanSelection();
  assert.equal(c.spanStartInput.value, '10');
  c.sliderSeekTimer = null;
  c.state.currentFrame = 40.5;
  c.completePendingSpanSelection();
  assert.equal(c.spanStartInput.value, '10');
  c.frameCache.set(40.5, {});
  c.completePendingSpanSelection();
  assert.equal(c.spanStartInput.value, '40.5');

  c.state.currentFrame = 55;
  c.seekInFlight = true;
  c.setEndFromCurrent.onclick();
  c.cancelPendingSpanForFrame(56);
  c.seekInFlight = false;
  c.state.currentFrame = 56;
  c.completePendingSpanSelection();
  assert.equal(c.spanEndInput.value, '70');
  assert.match(c.status, /선택을 취소/);
});

test('FPS restrictions and endpoint limits still prevent invalid frame selections', () => {
  const c = spanSelection();
  c.state.sourceFps = 29.969;
  c.setStartFromCurrent.onclick();
  assert.equal(c.pendingSpanSelection, null);
  assert.match(c.status, /30fps 미만은/);
  c.state.sourceFps = 60;
  c.seekInFlight = false;
  c.state.currentFrame = 100;
  c.setStartFromCurrent.onclick();
  assert.equal(c.spanStartInput.value, '10');
  assert.match(c.status, /마지막 프레임/);
  c.state.currentFrame = 0;
  c.setEndFromCurrent.onclick();
  assert.equal(c.spanEndInput.value, '70');
  assert.match(c.status, /첫 프레임/);
});

function frameNavigation(variable) {
  const c = vm.createContext({
    state: { currentFrame: 40, totalFrames: 100, fps: 60, timingMode: variable ? 'variable' : 'constant', language: 'ko' },
    video: { src: 'blob:video', duration: 2, currentTime: 40.5 / 60, readyState: 2, pause() {} },
    videoFile: { files: [{ name: 'video.mp4' }] },
    sourceVideoFps: { fps: 60, fpsExact: 60, variable },
    frameCache: new Map(), frameSlider: { value: '40' },
    interpolationGeneration: 0, interpolationFailure: '', pendingSpanSelection: null,
    seekQueue: null, seekInFlight: false, seekTargetFrame: null,
    prevFrame: {}, nextFrame: {}, interpolateFrameBtn: {},
    FRAME_CACHE_MAX: 180,
    roundHalfFrame: value => Math.round(value * 2) / 2,
    cancelSliderSeek() {}, cancelPendingSpanForFrame() {}, stopAnimation() {},
    renderStage() {}, completePendingSpanSelection() {},
    frameTime: frame => frame / 60,
    setStatus(message) { c.status = message; },
    generateMiddleFrame() { return Promise.reject(new Error('decode failed')); },
  });
  const guard = script.slice(script.indexOf('    function middleFrameError('), script.indexOf('    async function generateMiddleFrame('));
  const navigation = script.slice(script.indexOf('    function seekFrame('), script.indexOf('    function animationSegmentDuration('));
  vm.runInContext(guard + navigation, c);
  return c;
}

test('slider offers half frames only for verified constant-frame video', () => {
  const c = vm.createContext({
    state: { language: 'ko', timingMode: 'constant', sourceFps: 60 },
    video: { src: 'blob:video' }, sourceVideoFps: { variable: false },
    frameSlider: {}, fpsInfo: {}, fpsInfoState: { kind: 'manual' },
  });
  const updateFpsInfo = script.slice(script.indexOf('    function updateFpsInfo('), script.indexOf('    function selectFps('));
  vm.runInContext(fpsGuard + updateFpsInfo, c);
  c.updateFpsInfo('detected', 60, 100);
  assert.equal(c.frameSlider.step, '0.5');
  c.sourceVideoFps.variable = true;
  c.state.timingMode = 'variable';
  c.updateFpsInfo('variable', 60, 100);
  assert.equal(c.frameSlider.step, '1');
  c.sourceVideoFps = null;
  c.updateFpsInfo('unavailable');
  assert.equal(c.frameSlider.step, '1');
});

test('unsupported middle frames leave the original frame available for navigation', () => {
  const c = frameNavigation(true);
  c.interpolateFrameBtn.onclick();
  assert.equal(c.state.currentFrame, 40);
  assert.equal(c.frameSlider.value, '40');
  assert.match(c.status, /고정 프레임 영상이 필요/);
  c.nextFrame.onclick();
  assert.equal(c.state.currentFrame, 41);
});

test('failed middle-frame decoding restores the previous frame', async () => {
  const c = frameNavigation(false);
  c.interpolateFrameBtn.onclick();
  assert.equal(c.state.currentFrame, 40.5);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(c.state.currentFrame, 40);
  assert.equal(c.frameSlider.value, '40');
  assert.match(c.status, /decode failed/);
});
