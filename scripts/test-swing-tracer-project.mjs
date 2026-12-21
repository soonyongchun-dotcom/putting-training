import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../SY_swingTracer.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/i)?.[1];
assert.ok(script, 'The tracer script must be present');

function setup() {
  const context = vm.createContext({ fetch, slots: [{ untouched: true }, { untouched: true }] });
  const definitions = script.slice(script.indexOf('    const EVENT_DEFS'), script.indexOf('    const TRAIL_META'));
  const joints = script.slice(script.indexOf('    const JOINTS'), script.indexOf('    const BONES'));
  const validation = script.slice(script.indexOf('    function validateProject'), script.indexOf('    async function saveProject'));
  const loading = script.slice(script.indexOf('    async function loadProject'), script.indexOf('    function loadFileIntoSlot'));
  vm.runInContext(`${definitions}\n${joints}\n${validation}\n${loading}`, context);
  const keys = vm.runInContext('EVENT_DEFS.map(e => e.key)', context);
  const makeSlot = role => ({
    role, frame: 0, fps: 60, fpsManual: null, fpsDetected: true, fpsBadge: 'FPS: 60',
    zoom: 1, panX: 0, panY: 0, graphMode: '2d', graphNorm: 'same', graphScale: 1,
    showHand: true, showShoulder: true, showPelvis: true,
    events: Array.from(keys, key => ({ key, frame: 0, locked: false })),
    selectedEventKey: 'ADR', scanCompleted: false, resumeAutoScan: false, poseCache: [], trailByFrame: [],
    finalHandTrail: [], swingRange: null, addressAnchor: null, lastValidPose: null, hist: [],
    lastAnalysisReport: null, analysisOpen: false,
    analysis: { ref: '', interp: '', metrics: [], table: [] }, video: null,
  });
  const project = {
    format: 'SY-SwingTracer', version: 1, nextSlotIndex: 1,
    toggles: { pose: true, trail: true, pin: true }, slots: [makeSlot('fo'), makeSlot('dtl')],
  };
  return { context, project };
}

test('the browser script is not truncated by nested script markup', () => {
  assert.doesNotMatch(script, /<script(?:\s|>)/i);
  assert.doesNotThrow(() => new vm.Script(script));
});

test('project validation accepts empty slots and rejects invalid analysis state', () => {
  const { context, project } = setup();
  assert.doesNotThrow(() => context.validateProject(project));
  project.slots[0].events[0].key = 'INVALID';
  assert.throws(() => context.validateProject(project), /올바르지 않습니다/);
});

test('a damaged embedded video is rejected before either slot is changed', async () => {
  const { context, project } = setup();
  project.slots[0].video = { name: 'swing.webm', type: 'video/webm', lastModified: 1, size: 2, data: 'data:video/webm;base64,AQ==' };
  await assert.rejects(context.loadProject({ text: async () => JSON.stringify(project) }), /손상/);
  assert.deepEqual(context.slots, [{ untouched: true }, { untouched: true }]);
});

test('analysis tooltips describe the current reference and displacement directions', () => {
  const context = vm.createContext({});
  vm.runInContext(script.slice(script.indexOf('    function applyAnalysisTooltips'), script.indexOf('    function runSnapshotAnalysis')), context);
  const element = (tagName = 'DIV') => ({
    tagName, classList: { add(name) { this.name = name; } },
  });
  const card = label => ({
    ...element(),
    querySelector: () => ({ textContent: label }),
  });
  const loop = card('FO 루프 폭비');
  const dtl = card('DTL 기울기 차');
  const hand = card('PS_LHIP 손중심 ΔX');
  const rows = ['TH', 'TD'].map(tag => ({ cells: Array.from({ length: 6 }, () => element(tag)) }));
  const view = {
    refInfoEl: { textContent: '기준: ADR 골반 너비(100%)' },
    analysisMetricsEl: { querySelectorAll: () => [loop, dtl, hand] },
    shiftTableEl: { rows },
  };
  context.applyAnalysisTooltips(view);
  assert.match(loop.title, /max\(0\.05/);
  assert.equal(loop.tabIndex, 0);
  assert.equal(dtl.title, undefined);
  assert.match(hand.title, /ADR 골반 너비/);
  assert.match(hand.title, /영상 방향에 따라/);
  assert.match(rows[1].cells[2].title, /어깨 중심.*수평/);
  assert.match(rows[1].cells[3].title, /\+는 위로 상승/);
  assert.match(rows[1].cells[4].title, /코어\(골반\) 중심.*수평/);
  assert.equal(rows[0].cells[2].tabIndex, 0);
  assert.equal(rows[1].cells[2].tabIndex, undefined);
  view.refInfoEl.textContent = '기준: ADR 상체 길이(100%)';
  context.applyAnalysisTooltips(view);
  assert.match(hand.title, /ADR 상체 길이/);
  assert.doesNotMatch(hand.title, /골반 너비/);
});

test('cross-view judgment applies strict thresholds and priority to displayed snapshot values', () => {
  const context = vm.createContext({});
  vm.runInContext(script.slice(script.indexOf('    function getCrossViewJudgment'), script.indexOf('    function renderCrossViewJudgment')), context);
  const view = (role, secondVal, pvDy) => ({
    role, hasVideo: true, lastAnalysisReport: { secondVal, rows: [{ key: 'PS_LHIP', pvDy }] },
  });
  const fo = view('fo', '0.21', '+13.0%');
  const dtl = view('dtl', '0.26', '+13.0%');
  const judgment = () => context.getCrossViewJudgment([dtl, fo]);
  assert.equal(judgment().title, '오버더탑·가파른 진입 주의');
  fo.lastAnalysisReport.secondVal = '0.36';
  dtl.lastAnalysisReport.secondVal = '-0.26';
  assert.equal(judgment().title, '포스트업 리프트/얼리익스텐션 교차검증 필요');
  fo.lastAnalysisReport.rows[0].pvDy = '+12.1%';
  dtl.lastAnalysisReport.rows[0].pvDy = '+11.9%';
  assert.equal(judgment().coreSum, 24);
  assert.equal(judgment().title, '언더플레인·스턱 주의');
  fo.lastAnalysisReport.secondVal = '0.35';
  assert.equal(judgment().title, '균형적 샬로잉·동조 조합');
  fo.lastAnalysisReport.secondVal = '0.36';
  dtl.lastAnalysisReport.secondVal = '-0.25';
  assert.equal(judgment().title, '균형적 샬로잉·동조 조합');
  fo.lastAnalysisReport.secondVal = '0.22';
  dtl.lastAnalysisReport.secondVal = '0.26';
  assert.equal(judgment().title, '균형적 샬로잉·동조 조합');
  fo.lastAnalysisReport.secondVal = '0.21';
  dtl.lastAnalysisReport.secondVal = '0.25';
  assert.equal(judgment().title, '균형적 샬로잉·동조 조합');
  dtl.lastAnalysisReport.rows[0].pvDy = 'invalid';
  assert.equal(judgment(), null);
  dtl.lastAnalysisReport = null;
  assert.equal(judgment(), null);
  dtl.role = 'fo';
  assert.equal(judgment(), null);
  dtl.role = 'dtl';
  dtl.hasVideo = false;
  assert.equal(judgment(), null);
});

test('cross-view display clears when a snapshot is unavailable', () => {
  const elements = Object.fromEntries(['crossJudgment', 'crossJudgmentTitle', 'crossJudgmentMeaning', 'crossJudgmentValues'].map(id => [id, {}]));
  const views = ['fo', 'dtl'].map(role => ({
    role, hasVideo: true, lastAnalysisReport: {
      secondVal: role === 'fo' ? '0.21' : '0.26',
      rows: [{ key: 'PS_LHIP', pvDy: '+1.0%' }],
    },
  }));
  const context = vm.createContext({ slots: views, document: { getElementById: id => elements[id] } });
  vm.runInContext(script.slice(script.indexOf('    function getCrossViewJudgment'), script.indexOf('    function runSnapshotAnalysis')), context);
  context.renderCrossViewJudgment();
  assert.equal(elements.crossJudgment.hidden, false);
  assert.match(elements.crossJudgmentTitle.textContent, /오버더탑/);
  assert.match(elements.crossJudgmentValues.textContent, /코어 ΔY 합 2\.0%/);
  views[0].lastAnalysisReport = null;
  context.renderCrossViewJudgment();
  assert.equal(elements.crossJudgment.hidden, true);
});
