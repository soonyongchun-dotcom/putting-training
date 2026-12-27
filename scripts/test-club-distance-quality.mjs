import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../SY Golf 클럽 비거리 추정 (통합 개선 버전).html', import.meta.url), 'utf8');
const inlineScript = html.match(/<script>\s*([\s\S]*?)<\/script>/);
assert.ok(inlineScript);
new vm.Script(inlineScript[1]);

const elements = new Map();
function element(id) {
  if (!elements.has(id)) {
    const classes = new Set(['hidden']);
    elements.set(id, {
      classList: {
        add: value => classes.add(value),
        remove: value => classes.delete(value),
        toggle: (value, force) => force ? classes.add(value) : classes.delete(value),
        contains: value => classes.has(value),
      },
      textContent: '',
    });
  }
  return elements.get(id);
}
const context = vm.createContext({
  document: { getElementById: element },
  video: { videoWidth: 1920, videoHeight: 1080 },
  state: {
    peakHandSpeedMs: 4, signalQuality: { level: 'good', reasons: [] },
    framingQuality: null, rawDetectedFps: 30,
  },
  getSelectedPoseMode: () => 1,
  setTimeout, clearTimeout,
});
for (const name of ['getQualityBadges', 'updateQualityBadges', 'updateFpsUI', 'estimateVideoFps']) {
  const source = html.match(new RegExp(`    (?:async )?function ${name}\\([\\s\\S]*?\\n    }`));
  assert.ok(source, name);
  vm.runInContext(source[0], context);
}

test('graph, dimensions and FPS have independent severity and boundary checks', () => {
  const quality = (width, height, fps) => context.getQualityBadges(
    { level: 'good', reasons: [] }, null, width, height, fps,
  );
  assert.deepEqual(
    [quality(1920, 1080, 30).graph.level, quality(1920, 1080, 30).video.level, quality(1920, 1080, 30).fps.level],
    ['good', 'good', 'good'],
  );
  assert.equal(quality(720, 480, 29).video.level, 'good');
  assert.equal(quality(720, 480, 29).fps.level, 'warn');
  assert.equal(quality(640, 360, 26).video.level, 'warn');
  assert.equal(quality(640, 360, 26).fps.level, 'warn');
  assert.equal(quality(359, 640, 25.9).video.level, 'bad');
  assert.equal(quality(640, 359, 25.9).fps.level, 'bad');
  assert.equal(quality(0, 0, null).video.level, 'unknown');
  assert.equal(quality(0, 0, null).fps.level, 'unknown');
  assert.equal(quality(1080, 1920, 59.94).video.level, 'good');
  assert.equal(quality(1080, 1920, 59.94).fps.level, 'good');
});

test('framing and graph warnings remain separate and details are concise and expandable', () => {
  context.state.signalQuality = { level: 'bad', reasons: ['이중 봉우리 감지'] };
  context.state.framingQuality = { reasons: ['인물이 너무 작음'] };
  context.state.rawDetectedFps = 30;
  context.updateQualityBadges();
  assert.match(element('graphQualityBadge').textContent, /그래프: 낮음/);
  assert.match(element('videoQualityBadge').textContent, /영상 크기\/구도: 주의/);
  assert.match(element('fpsQualityBadge').textContent, /FPS: 양호/);
  assert.match(element('graphQualityBadge').className, /quality-bad/);
  assert.match(element('videoQualityBadge').className, /quality-warn/);
  assert.match(element('fpsQualityBadge').className, /quality-good/);
  assert.match(element('qualityDetailsText').textContent, /이중 봉우리 감지/);
  assert.match(element('qualityDetailsText').textContent, /인물이 너무 작음/);
  assert.equal(element('qualityDetails').classList.contains('hidden'), false);
  context.state.peakHandSpeedMs = 0;
  context.updateQualityBadges();
  assert.match(element('graphQualityBadge').textContent, /확인 불가/);
  assert.match(element('videoQualityBadge').textContent, /주의/);
  context.state.framingQuality = null;
  context.updateQualityBadges();
  assert.equal(element('qualityBadges').classList.contains('hidden'), true);
  assert.equal(element('qualityDetails').classList.contains('hidden'), true);
});

test('unknown FPS uses the existing 30fps calculation without claiming it was detected', async () => {
  assert.equal(await context.estimateVideoFps({ duration: 10 }), null);
  context.state.peakHandSpeedMs = 4;
  context.state.signalQuality = { level: 'good', reasons: [] };
  context.state.framingQuality = null;
  context.updateFpsUI(null);
  assert.equal(context.state.rawDetectedFps, null);
  assert.equal(context.state.detectedFps, 30);
  assert.match(element('detectedFpsText').textContent, /확인 불가 \(30fps 가정\)/);
  assert.match(element('fpsQualityBadge').textContent, /확인 불가/);
  context.updateFpsUI(24);
  assert.equal(context.state.rawDetectedFps, 24);
  assert.match(element('fpsQualityBadge').textContent, /낮음 · 24.0/);
});
