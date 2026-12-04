import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index4.html', import.meta.url), 'utf8');

test('completed F1–F6 input produces an accessible, explicit completion message', () => {
  const context = vm.createContext({
    selectedSegment: 'frame6',
    guideView: 'side',
    uiLanguage: 'ko',
    frameProgressNotice: null,
    analysisSegmentSelect: { selectedOptions: [{ textContent: 'Frame 6 — Impact' }] },
    isPanelComplete: () => true,
    isFixedViewWorkflow: () => false,
    translateUiText: value => value,
  });
  const source = html.match(/  function getGuideMessage\(\) \{[\s\S]*?\n  }/);
  assert.ok(source);
  vm.runInContext(source[0], context);
  const legacy = html.match(/  function getLegacyGuideMessage\(\) \{[\s\S]*?\n  }/);
  assert.ok(legacy);
  vm.runInContext(legacy[0], context);

  assert.match(context.getGuideMessage(), /분석을 위한 전체 선택이 완료되었습니다!/);
  context.uiLanguage = 'en';
  assert.match(context.getGuideMessage(), /All selections for analysis are complete!/);
  assert.match(html, /id="analysisGuide" role="status" aria-live="polite"/);
});

test('fixed-engine workflow also reports completion after all frame selections', () => {
  const context = vm.createContext({
    selectedSegment: 'frame6',
    fixedEngineInputView: 'side',
    uiLanguage: 'ko',
    sideVideo: { src: 'video' },
    distanceReferenceActive: false,
    distanceMeasureActive: false,
    isFixedViewWorkflow: () => true,
    isPanelComplete: () => true,
    getFixedEnginePhaseLabel: () => 'F6 · Impact',
    getSwingUiText: (ko, en) => ko,
    getFramePointTypesForView: () => [],
    hasFramePointType: () => true,
    frontPoints: [],
    sidePoints: [],
    ANALYSIS_FRAME_IDS: Array.from({ length: 6 }, (_, index) => `frame${index + 1}`),
  });
  const source = html.match(/  function getFixedEngineGuideMessage\(\) \{[\s\S]*?\n  }/);
  assert.ok(source);
  vm.runInContext(source[0], context);

  assert.match(context.getFixedEngineGuideMessage(), /분석을 위한 전체 선택이 완료되었습니다!/);
});
