import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../sy_double_pendulum_6pos_ver_26_1218-f-ad-angle-v6.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const code = script.slice(script.indexOf('    function mp4Boxes('), script.indexOf('    function resizeVideoTimeline('));
const context = vm.createContext({ DataView, Uint8Array });
vm.runInContext(code, context);

function box(type, ...contents) {
  const body = Buffer.concat(contents);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(body.length + 8);
  header.write(type, 4, 'ascii');
  return Buffer.concat([header, body]);
}

function track(handler, timescale, entries, version = 0, extra = [], trackExtra = []) {
  const hdlr = Buffer.alloc(12);
  hdlr.write(handler, 8, 'ascii');
  const mdhd = Buffer.alloc(version === 1 ? 24 : 16);
  mdhd[0] = version;
  mdhd.writeUInt32BE(timescale, version === 1 ? 20 : 12);
  const stts = Buffer.alloc(8 + entries.length * 8);
  stts.writeUInt32BE(entries.length, 4);
  entries.forEach(([count, delta], i) => {
    stts.writeUInt32BE(count, 8 + i * 8);
    stts.writeUInt32BE(delta, 12 + i * 8);
  });
  return box('trak', ...trackExtra, box('mdia', box('hdlr', hdlr), box('mdhd', mdhd),
    box('minf', box('stbl', box('stts', stts), ...extra))));
}

function video(...tracks) {
  return new Blob([box('ftyp', Buffer.alloc(8)), box('mdat', Buffer.alloc(32)), box('moov', ...tracks)]);
}

test('reads the video track timing independently of filename and display refresh rate', async () => {
  const file = video(track('soun', 48000, [[100, 1024]]), track('vide', 120000, [[240, 1000]], 1));
  file.name = '60fps.mp4';
  const result = await context.detectVideoFps(file);
  assert.equal(result.fps, 120);
  assert.equal(result.fpsExact, 120);
  assert.equal(result.sampleCount, 240);
  assert.equal(result.variable, false);
  const fractional = await context.detectVideoFps(video(track('vide', 30000, [[300, 1001]])));
  assert.equal(fractional.fps, 29.97);
  assert.equal(fractional.fpsExact, 30000 / 1001);
});

test('constant timing permits only verified unshifted composition and edit lists', async () => {
  const ctts = Buffer.alloc(16);
  ctts.writeUInt32BE(1, 4);
  ctts.writeUInt32BE(60, 8);
  const mvhd = Buffer.alloc(16);
  mvhd.writeUInt32BE(1000, 12);
  const elst = Buffer.alloc(20);
  elst.writeUInt32BE(1, 4);
  elst.writeUInt32BE(1000, 8);
  elst.writeInt16BE(1, 16);
  const compatible = () => video(box('mvhd', mvhd), track('vide', 60000, [[60, 1000]], 0, [box('ctts', ctts)], [box('edts', box('elst', elst))]));
  assert.equal((await context.detectVideoFps(compatible())).timingUnsupported, undefined);
  ctts.writeUInt32BE(1000, 12);
  assert.equal((await context.detectVideoFps(compatible())).timingUnsupported, true);
  ctts.writeUInt32BE(0, 12);
  elst.writeInt32BE(1, 12);
  assert.equal((await context.detectVideoFps(compatible())).timingUnsupported, true);
});

test('constant video uses exact FPS and sample count for frame positions', () => {
  const resize = script.slice(script.indexOf('    function resizeVideoTimeline('), script.indexOf('    video.addEventListener("loadedmetadata"'));
  Object.assign(context, {
    sourceVideoFps: { fpsExact: 60000 / 1001, sampleCount: 60 },
    state: { fps: 59.94, totalFrames: 0, currentFrame: 0, timingMode: 'constant' },
    video: { readyState: 2, duration: 1.02, currentTime: 0 },
    frameSlider: {}, frameCache: new Map(), interpolationGeneration: 0,
    cancelSliderSeek() {}, renderStage() {}, updateGuide() {},
  });
  vm.runInContext(resize, context);
  context.resizeVideoTimeline();
  assert.equal(context.state.totalFrames, 59);
  assert.equal(context.frameSlider.max, '59');
  assert.ok(Math.abs(context.frameTime(59) - 59 * 1001 / 60000) < 1e-12);
  assert.equal(context.frameAtTime(1.49 * 1001 / 60000), 1);
  context.sourceVideoFps = null;
  context.state.sourceFps = 60000 / 1001;
  assert.equal(context.frameTime(59, { frame: 59, time_sec: 1.002 }), 1.002);
  assert.ok(Math.abs(context.frameTime(59) - 59 * 1001 / 60000) < 1e-12);
});

test('manual FPS entry cannot override verified or unverified video timing', () => {
  const start = script.indexOf('    fpsSelect.onchange =');
  const handler = script.slice(start, script.indexOf('    languageSelect.onchange =', start));
  const c = vm.createContext({
    state: { fps: 30, sourceFps: 30.013, language: 'ko' },
    fpsSelect: {}, video: { src: 'blob:video' },
    setStatus(msg) { c.status = msg; },
  });
  vm.runInContext(handler, c);
  let event = { target: { value: '60' } };
  c.fpsSelect.onchange(event);
  assert.equal(c.state.fps, 30);
  assert.equal(event.target.value, '30');
  assert.match(c.status, /원본 FPS는 변경할 수 없습니다/);
  c.state.sourceFps = null;
  event = { target: { value: '60' } };
  c.fpsSelect.onchange(event);
  assert.equal(c.state.fps, 30);
  assert.match(c.status, /FPS 확인 후/);
});

test('FPS display warns for 30 FPS in both languages without warning for 60 FPS', () => {
  const start = script.indexOf('    function updateFpsInfo(');
  const c = vm.createContext({
    state: { sourceFps: 30, language: 'ko', timingMode: 'constant' },
    fpsInfoState: { kind: 'manual' }, fpsInfo: {}, fpsSelect: {},
    frameSlider: {}, video: { src: 'blob:video' }, sourceVideoFps: null,
  });
  vm.runInContext(script.slice(start, script.indexOf('    const translations =', start)), c);
  c.updateFpsInfo('detected', 30, 94);
  assert.match(c.fpsInfo.textContent, /영상 FPS: 30 · 94프레임/);
  assert.match(c.fpsInfo.textContent, /60fps 이상을 권장/);
  c.state.language = 'en';
  c.updateFpsInfo();
  assert.match(c.fpsInfo.textContent, /reduced timing\/angular-velocity precision/);
  c.state.sourceFps = 60;
  c.updateFpsInfo('detected', 60, 188);
  assert.equal(c.fpsInfo.textContent, 'Video FPS: 60 · 188 frames');
  c.state.sourceFps = null;
  c.updateFpsInfo('loading');
  assert.equal(c.fpsInfo.textContent, 'Checking video FPS...');
});

test('reports variable timing as an average and rejects missing or corrupt timing', async () => {
  const result = await context.detectVideoFps(video(track('vide', 60000, [[60, 1000], [30, 2000]])));
  assert.equal(result.fps, 45);
  assert.equal(result.variable, true);
  assert.equal(result.times.length, 90);
  assert.equal(result.times[60], 1);
  assert.equal(result.times[61], 1 + 1 / 30);
  const reordered = await context.detectVideoFps(video(track('vide', 60000, [[60, 1000], [30, 2000]], 0, [box('ctts', Buffer.alloc(8))])));
  assert.equal(reordered.timingUnsupported, true);
  assert.equal(reordered.times, undefined);
  assert.equal(await context.detectVideoFps(video(track('soun', 48000, [[1, 1024]]))), null);
  assert.equal(await context.detectVideoFps(video(track('vide', 60000, []))), null);
  await assert.rejects(context.detectVideoFps(new Blob([Buffer.from([0, 0, 0, 100, 109, 111, 111, 118])])));
});

test('variable video with a leading empty edit uses presentation timestamps', async () => {
  const mvhd = Buffer.alloc(16);
  mvhd.writeUInt32BE(10000, 12);
  const elst = Buffer.alloc(32);
  elst.writeUInt32BE(2, 4);
  elst.writeUInt32BE(1171, 8);
  elst.writeInt32BE(-1, 12);
  elst.writeInt16BE(1, 16);
  elst.writeUInt32BE(333, 20);
  elst.writeInt16BE(1, 28);
  const file = () => video(box('mvhd', mvhd),
    track('vide', 90000, [[1, 1499], [1, 1500]], 0, [], [box('edts', box('elst', elst))]));
  const result = await context.detectVideoFps(file());
  assert.equal(result.timingUnsupported, undefined);
  assert.equal(result.sampleCount, 2);
  assert.equal(result.times[0], 0.1171);
  assert.ok(Math.abs(result.times[1] - (0.1171 + 1499 / 90000)) < 1e-12);
  assert.ok(Math.abs(result.duration - (0.1171 + 2999 / 90000)) < 1e-12);
  elst.writeInt32BE(1, 24);
  assert.equal((await context.detectVideoFps(file())).timingUnsupported, true);
  elst.writeInt32BE(0, 24);
  elst.writeUInt32BE(200, 20);
  assert.equal((await context.detectVideoFps(file())).timingUnsupported, true);
});

test('CSV controls are removed while JSON actions remain available', () => {
  assert.doesNotMatch(html, /id="(?:csvFile|exportCsv)"/);
  assert.match(html, /id="jsonFile"/);
  assert.match(html, /id="exportJson"/);
});
