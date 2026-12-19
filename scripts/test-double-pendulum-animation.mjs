import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../sy_double_pendulum_6pos_ver_26_1218-f-ad-angle-v6.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const animation = script.slice(script.indexOf('    function animationSegmentDuration('), script.indexOf('    clearPts.onclick ='));
const trails = script.slice(script.indexOf('    function drawPointTrails('), script.indexOf('    function renderStage('));
const pointKeys = ['p0_x', 'p0_y', 'p1_x', 'p1_y', 'p2_x', 'p2_y'];
const poses = [
  [0.2, 0.3, 0.1, 0.8, 0.8, 0.4],
  [0.8, 0.3, 0.3, 0.6, 0.3, 0.8],
  [0.8, 0.7, 0.7, 0.6, 0.3, 0.2],
  [0.1, 0.7, 0.6, 0.1, 0.9, 0.3],
  [0.3, 0.2, 0.4, 0.3, 0.4, 0.9],
  [0.6, 0.4, 0.8, 0.5, 0.1, 0.7],
].map((values, i) => ({
  slot: `S${i}`, frame: i * 30, ...Object.fromEntries(pointKeys.map((key, j) => [key, values[j]])),
}));

function setup(data = poses) {
  const c = vm.createContext({
    SLOTS: poses.map(p => ({ key: p.slot })),
    state: { slotData: data.map(p => ({ ...p })), fps: 120, animRunning: false },
    getSlotFrame: i => data[i].frame,
    isComplete: d => d && pointKeys.every(key => Number.isFinite(d[key])),
    animBtn: { textContent: '' },
    animSpeed: { value: '1' },
    frameSlider: { value: '' },
    performance: { now: () => 0 },
    selectSlot() {},
    renderStage() {},
    setStatus(msg) { c.status = msg; },
    requestAnimationFrame(fn) { c.next = fn; return 1; },
    stopAnimation() { c.state.animRunning = false; c.state.animPose = null; },
  });
  vm.runInContext(animation + trails, c);
  return c;
}

test('animation follows curved hand and shaft paths, linear shoulder, and every exact pose', () => {
  const c = setup();
  c.animBtn.onclick();
  assert.equal(c.state.animPose.label, 'S0');
  for (const key of pointKeys) assert.equal(c.state.animPose[key], poses[0][key]);

  c.next(125);
  for (const key of ['p0_x', 'p0_y']) {
    assert.ok(Math.abs(c.state.animPose[key] - (poses[0][key] + poses[1][key]) / 2) < 1e-12, key);
  }
  for (const key of ['p1_x', 'p2_x']) {
    assert.ok(Math.abs(c.state.animPose[key] - (poses[0][key] + poses[1][key]) / 2) > 1e-4, key);
    assert.equal(c.state.animPose[key], c.interpolateAnimationCoordinate(poses, 0, key, 0.5));
  }
  c.next(250);
  for (const key of pointKeys) assert.equal(c.state.animPose[key], poses[1][key]);
  assert.equal(c.state.animPose.label, 'S1');

  for (let i = 2; i < poses.length; i++) {
    c.next(i * 1000);
    assert.equal(c.state.animPose.label, `S${i}`);
    for (const key of pointKeys) assert.equal(c.state.animPose[key], poses[i][key], `${i}: ${key}`);
  }
  c.next(6000);
  assert.equal(c.state.animPose.label, 'S0');
  for (const key of pointKeys) assert.equal(c.state.animPose[key], poses[0][key]);
});

test('curved interpolation stays between each pair of selected coordinates at unequal frame intervals', () => {
  const data = poses.map((p, i) => ({ ...p, frame: [0, 3, 60, 75, 120, 300][i] }));
  const c = setup(data);
  for (let i = 0; i < data.length - 1; i++) {
    for (const key of pointKeys) {
      for (let n = 0; n <= 100; n++) {
        const value = c.interpolateAnimationCoordinate(data, i, key, n / 100);
        assert.ok(value >= Math.min(data[i][key], data[i + 1][key]) - 1e-12, `${i} ${key} lower`);
        assert.ok(value <= Math.max(data[i][key], data[i + 1][key]) + 1e-12, `${i} ${key} upper`);
      }
    }
  }
});

test('animation rejects missing points and non-increasing frame numbers', () => {
  const missing = poses.map(p => ({ ...p }));
  delete missing[2].p2_x;
  const a = setup(missing);
  a.animBtn.onclick();
  assert.equal(a.state.animRunning, false);
  assert.match(a.status, /3점/);

  const duplicate = poses.map(p => ({ ...p }));
  duplicate[2].frame = duplicate[1].frame;
  const b = setup(duplicate);
  b.animBtn.onclick();
  assert.equal(b.state.animRunning, false);
  assert.match(b.status, /시간순/);
});

test('drawn hand and shaft curves follow the same interpolation as the animation', () => {
  const c = setup();
  const paths = [];
  const ctx = {
    save() {}, restore() {}, beginPath() { this.points = []; },
    moveTo(x, y) { this.points.push({ kind: 'move', x, y }); },
    lineTo(x, y) { this.points.push({ kind: 'line', x, y }); },
    bezierCurveTo(x1, y1, x2, y2, x, y) { this.points.push({ kind: 'curve', x1, y1, x2, y2, x, y }); },
    stroke() { paths.push({ color: this.strokeStyle, width: this.lineWidth, points: this.points }); },
  };
  c.drawPointTrails(ctx, poses, { x: 10, y: 15, w: 100, h: 200 }, false);
  assert.deepEqual(paths.map(p => p.color), ['#38bdf8', '#f59e0b', '#22c55e']);
  paths.forEach((path, i) => {
    assert.equal(path.width, 1.25);
    assert.equal(path.points.length, 6);
    for (let j = 0; j < poses.length; j++) {
      const point = path.points[j];
      assert.equal(point.x, 10 + poses[j][`p${i}_x`] * 100);
      assert.equal(point.y, 15 + poses[j][`p${i}_y`] * 200);
      assert.equal(point.kind, j === 0 ? 'move' : i === 0 ? 'line' : 'curve');
      if (j > 0 && i > 0) {
        const t = 0.37, u = 1 - t, previous = path.points[j - 1];
        const x = u**3 * previous.x + 3*u*u*t*point.x1 + 3*u*t*t*point.x2 + t**3*point.x;
        const y = u**3 * previous.y + 3*u*u*t*point.y1 + 3*u*t*t*point.y2 + t**3*point.y;
        assert.ok(Math.abs(x - (10 + c.interpolateAnimationCoordinate(poses, j - 1, `p${i}_x`, t) * 100)) < 1e-10);
        assert.ok(Math.abs(y - (15 + c.interpolateAnimationCoordinate(poses, j - 1, `p${i}_y`, t) * 200)) < 1e-10);
      }
    }
  });
});

test('JSON and CSV exports use the selected or restored video filename', async () => {
  const downloads = [];
  let blob;
  const c = vm.createContext({
    SLOTS: poses.map(p => ({ key: p.slot, name: p.slot })),
    state: {
      lastResult: { metrics: {} }, slotData: poses, sourceVideoFileName: '이전 영상.mov',
      totalFrames: 150, currentFrame: 0, activeSlot: 0, analysisDone: true,
      slotLocked: poses.map(() => false), chartMode: 'both',
    },
    videoFile: { files: [{ name: '스윙.연습.MP4' }] },
    getSlotFrame: i => poses[i].frame,
    showAllOverlay: { checked: false }, fixedShaftLen: { checked: false },
    showTrailPath: { checked: false }, animSpeed: { value: '1' },
    exportJson: {}, exportCsv: {}, Blob,
    URL: { createObjectURL(value) { blob = value; return 'blob:test'; } },
    document: { createElement() { return { click() { downloads.push({ name: this.download, blob }); } }; } },
  });
  const exportCode = script.slice(script.indexOf('    function sourceVideoFileName('), script.indexOf('    calcBtn.onclick ='));
  vm.runInContext(exportCode, c);

  c.exportJson.onclick();
  c.exportCsv.onclick();
  assert.deepEqual(downloads.map(d => d.name), ['스윙.연습.json', '스윙.연습.csv']);
  const result = JSON.parse(await downloads[0].blob.text());
  assert.equal(result.session.videoFileName, '스윙.연습.MP4');

  c.videoFile.files = [];
  c.state.sourceVideoFileName = result.session.videoFileName;
  c.exportJson.onclick();
  assert.equal(downloads.at(-1).name, '스윙.연습.json');
  c.state.sourceVideoFileName = '확장자없는영상';
  c.exportCsv.onclick();
  assert.equal(downloads.at(-1).name, '확장자없는영상.csv');
  c.state.sourceVideoFileName = '';
  c.exportJson.onclick();
  c.exportCsv.onclick();
  assert.equal(downloads.at(-2).name, 'sy_double_pendulum_6pos_26_1219-f-v7.json');
  assert.equal(downloads.at(-1).name, 'p0_p1_p2_6pos_26_1219-f-v7.csv');
});
