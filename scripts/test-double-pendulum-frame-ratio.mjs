import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../sy_double_pendulum_6pos_ver_26_1218-f-ad-angle-v6.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const scoring = script.slice(script.indexOf('    function unwrapDegrees('), script.indexOf('    function renderMetrics('));
const validation = script.slice(script.indexOf('    function isSavedAnalysisResult('), script.indexOf('    const setStatus'));
const keys = ['S0', 'S1', 'S2', 'S3', 'S4', 'S5'];
const points = keys.map((slot, i) => ({
  slot, p0_x: 0, p0_y: 0, p1_x: Math.sin(i * 0.2), p1_y: Math.cos(i * 0.2),
  p2_x: Math.sin(i * 0.2) + Math.cos(i * 0.3),
  p2_y: Math.cos(i * 0.2) + Math.sin(i * 0.3),
}));

function setup(frames, fps = 120) {
  const c = vm.createContext({
    SLOTS: keys.map(key => ({ key, name: key })),
    FRAME_RATIO_MODE: 'v7_angle_50_frame_ratio_50_post_pre',
    PREVIOUS_CORRECTED_ANGLE_FRAME_RATIO_MODE: 'v7_angle_effective_lag_completed_release_frame_ratio_50_post_pre',
    PREVIOUS_60_FRAME_RATIO_MODE: 'v7_angle_effective_lag_completed_release_frame_ratio_60_s0_s3',
    PREVIOUS_TARGET_30_FRAME_RATIO_MODE: 'v7_angle_effective_lag_completed_release_frame_ratio_60_s0_s3_target30',
    PREVIOUS_DISCRIMINATIVE_FRAME_RATIO_MODE: 'v7_angle_effective_lag_completed_release_frame_ratio_60_s0_s3_target30_zero50',
    DISCRIMINATIVE_ANGLE_FRAME_RATIO_MODE: 'v7_discriminative_angle_frame_ratio_50_50_s0_s3_target30_zero50',
    PREVIOUS_FRAME_RATIO_MODE: 'v7_angle_50_frame_ratio_50',
    LEGACY_FRAME_RATIO_MODE: 'v7_angle_50_frame_ratio_25_omega_ratio_25',
    state: { slotData: points.map((p, i) => p && { ...p, frame: frames[i] }), fps, lastResult: null, analysisDone: false },
    getSlotFrame: i => frames[i],
    isComplete: d => d && ['p0_x', 'p0_y', 'p1_x', 'p1_y', 'p2_x', 'p2_y'].every(k => Number.isFinite(d[k])),
    useDfGuard: { checked: false },
    warnBox: { textContent: '', innerHTML: '', classList: { add() {}, remove() {} } },
    completeBox: { classList: { add() {}, remove() {} } },
    completeMeta: { textContent: '' },
    renderMetrics() {},
    updateGuide() {},
    setStatus(msg) { c.status = msg; },
    invalidateResult() { c.state.lastResult = null; c.state.analysisDone = false; },
    isValidSavedSession: () => true,
  });
  vm.runInContext(scoring + validation, c);
  return c;
}

function setupWithAngles(theta1, theta2, frames) {
  const c = setup(frames);
  c.state.slotData = keys.map((slot, i) => {
    const t1 = theta1[i] * Math.PI / 180;
    const t2 = theta2[i] * Math.PI / 180;
    const p1_x = Math.sin(t1), p1_y = Math.cos(t1);
    return {
      slot, frame: frames[i], p0_x: 0, p0_y: 0, p1_x, p1_y,
      p2_x: p1_x + Math.sin(t1 + t2),
      p2_y: p1_y + Math.cos(t1 + t2),
    };
  });
  c.recalculate();
  return c;
}

test('S3-to-S5 over S0-to-S3 frame ratio and 50:50 score weighting are used', () => {
  const c = setup([0, 10, 20, 25, 30, 35]);
  c.recalculate(true);
  const m = c.state.lastResult.metrics;
  assert.equal(m.df_s0_s2, 20);
  assert.equal(m.df_s0_s3, 25);
  assert.equal(m.df_s3_s5, 10);
  assert.equal(m.frame_ratio_pre_post, 2.5);
  assert.equal(m.frame_ratio_post_pre, 0.4);
  assert.equal(m.frame_share_pre, 0.7143);
  assert.equal(m.ratio_score_10, 5);
  assert.equal(m.vel_score_10, m.omega_ratio_score_10);
  assert.ok(Math.abs(m.whip_score_10 - (m.angle_score_10 * 0.5 + m.ratio_score_10 * 0.5)) <= 0.06);
  assert.equal(c.state.lastResult.scoring_mode, 'v7_discriminative_angle_frame_ratio_50_50_s0_s3_target30_zero50');
  assert.equal(c.state.analysisDone, true);
});

test('discriminative angle score separates swing quality and retains the supplied good-swing scores', () => {
  const examples = [
    {
      theta1: [-153.5573, -97.8054, -85.5444, -44.2179, -8.7891, 28.1652],
      theta2: [110.2280, 147.1604, 136.4138, 49.6551, 43.6467, 29.7496],
      frames: [89, 102, 105, 115, 119, 124],
      expectedAngle: 8.97,
      expectedRatio: 7.69,
      expectedWhip: 8.3,
    },
    {
      theta1: [-163.7975, -108.7223, -86.7712, -38.6453, 1.4302, 41.3535],
      theta2: [107.1757, 157.2384, 161.1925, 57.0957, 37.2525, 37.2669],
      frames: [98, 108, 111, 119, 122, 126],
      expectedAngle: 9.30,
      expectedRatio: 8.33,
      expectedWhip: 8.8,
    },
  ];

  for (const example of examples) {
    const c = setupWithAngles(example.theta1, example.theta2, example.frames);
    const metrics = c.state.lastResult.metrics;
    assert.equal(metrics.angle_score_10, example.expectedAngle);
    assert.equal(metrics.ratio_score_10, example.expectedRatio);
    assert.equal(metrics.whip_score_10, example.expectedWhip);
    assert.ok(metrics.angle_q_peak_10 >= 0 && metrics.angle_q_peak_10 <= 10);
    assert.ok(metrics.angle_q_drop_10 >= 0 && metrics.angle_q_drop_10 <= 10);
    assert.ok(metrics.angle_q_seq_10 >= 0 && metrics.angle_q_seq_10 <= 10);
    assert.equal(c.state.lastResult.scoring_mode, 'v7_discriminative_angle_frame_ratio_50_50_s0_s3_target30_zero50');
  }

  const poorSwing = setupWithAngles(
    [-160, -145, -130, -120, -50, 30],
    [110, 125, 120, 110, 100, 90],
    [0, 10, 20, 25, 30, 35],
  );
  assert.ok(poorSwing.state.lastResult.metrics.angle_score_10 < 4);

  const withoutS4 = setupWithAngles(examples[1].theta1, examples[1].theta2, examples[1].frames);
  withoutS4.state.slotData[4] = null;
  withoutS4.recalculate();
  assert.ok(withoutS4.state.lastResult.metrics.angle_score_10 < examples[1].expectedAngle);
});

test('changing omega estimates with the frame guard does not change the final score', () => {
  const c = setup([0, 1, 2, 4, 12, 24]);
  c.state.slotData[3].p2_x = c.state.slotData[3].p1_x + Math.cos(2.5);
  c.state.slotData[3].p2_y = c.state.slotData[3].p1_y + Math.sin(2.5);
  c.recalculate();
  const unguarded = c.state.lastResult.metrics;
  c.useDfGuard.checked = true;
  c.recalculate();
  const guarded = c.state.lastResult.metrics;
  assert.notEqual(unguarded.ref_W_peak_ratio, guarded.ref_W_peak_ratio);
  assert.equal(unguarded.angle_score_10, guarded.angle_score_10);
  assert.equal(unguarded.ratio_score_10, guarded.ratio_score_10);
  assert.equal(unguarded.whip_score_10, guarded.whip_score_10);
});

test('post/pre ratio scores 10 at or below 30%, falls linearly, and reaches zero at 50%', () => {
  const score = post => {
    const c = setup([0, 20, 90, 100, 100 + Math.floor(post / 2), 100 + post]);
    c.recalculate();
    return c.state.lastResult.metrics.ratio_score_10;
  };
  assert.equal(score(20), 10);
  assert.equal(score(30), 10);
  assert.equal(score(31), 9.5);
  assert.equal(score(40), 5);
  assert.equal(score(49), 0.5);
  assert.equal(score(50), 0);
  assert.equal(score(51), 0);
  assert.equal(score(65), 0);
  assert.equal(score(100), 0);
  assert.equal(score(120), 0);
});

test('doubling frames and fps preserves the ratio and score without the optional frame guard', () => {
  const a = setup([0, 10, 20, 25, 30, 35], 120);
  const b = setup([0, 20, 40, 50, 60, 70], 240);
  a.recalculate(); b.recalculate();
  for (const key of ['frame_ratio_pre_post', 'frame_ratio_post_pre', 'frame_share_pre', 'ratio_score_10', 'omega_ratio_score_10', 'whip_score_10']) {
    assert.equal(a.state.lastResult.metrics[key], b.state.lastResult.metrics[key], key);
  }
});

test('S2 placement and angular-speed guard do not change the S0→S3 frame ratio score', () => {
  const a = setup([0, 5, 20, 25, 30, 35]);
  const b = setup([0, 5, 24, 25, 30, 35]);
  b.useDfGuard.checked = true;
  a.recalculate(); b.recalculate();
  assert.equal(a.state.lastResult.metrics.df_s0_s3, b.state.lastResult.metrics.df_s0_s3);
  assert.equal(a.state.lastResult.metrics.frame_ratio_pre_post, b.state.lastResult.metrics.frame_ratio_pre_post);
  assert.equal(a.state.lastResult.metrics.ratio_score_10, b.state.lastResult.metrics.ratio_score_10);
  assert.equal(b.state.lastResult.metrics.ref_df_guard_applied, true);
});

test('optional S1 and S4 may be omitted without changing the required frame ratio', () => {
  const c = setup([0, 10, 20, 25, 30, 35]);
  c.state.slotData[1] = null;
  c.state.slotData[4] = null;
  c.recalculate();
  assert.equal(c.state.lastResult.metrics.slots_used, 4);
  assert.equal(c.state.lastResult.metrics.frame_ratio_pre_post, 2.5);
  assert.equal(c.state.lastResult.metrics.ratio_score_10, 5);
});

test('missing, duplicate, or reversed required frames invalidate any previous score', () => {
  for (const frames of [[0, 1, 0, 3, 4, 5], [0, 1, 2, 3, 4, 3], [0, 3, 2, 4, 5, 6]]) {
    const c = setup(frames);
    c.state.lastResult = { old: true };
    c.recalculate(true);
    assert.equal(c.state.lastResult, null);
    assert.equal(c.state.analysisDone, false);
    assert.match(c.status, /시간순/);
  }
  const c = setup([0, 1, 2, 3, 4, 5]);
  c.state.slotData[3] = null;
  c.recalculate(true);
  assert.equal(c.state.lastResult, null);
  assert.match(c.status, /S3/);
});

test('new JSON requires ratio metrics while older saved scores remain readable', () => {
  const c = setup([0, 10, 20, 25, 30, 35]);
  c.recalculate();
  const result = JSON.parse(JSON.stringify(c.state.lastResult));
  assert.equal(result.version, '26.1219-f-v7');
  assert.equal(c.isSavedAnalysisResult(result), true);
  for (const key of ['angle_q_peak_10', 'angle_q_drop_10', 'angle_q_seq_10', 'early_release_penalty']) {
    delete result.metrics[key];
    assert.equal(c.isSavedAnalysisResult(result), false);
    result.metrics[key] = 5;
  }
  const previousCorrectedAngleResult = JSON.parse(JSON.stringify(result));
  previousCorrectedAngleResult.scoring_mode = 'v7_angle_effective_lag_completed_release_frame_ratio_50_post_pre';
  delete previousCorrectedAngleResult.metrics.df_s0_s3;
  assert.equal(c.isSavedAnalysisResult(previousCorrectedAngleResult), true);
  const previous60RatioResult = JSON.parse(JSON.stringify(result));
  previous60RatioResult.scoring_mode = 'v7_angle_effective_lag_completed_release_frame_ratio_60_s0_s3';
  assert.equal(c.isSavedAnalysisResult(previous60RatioResult), true);
  const previousTarget30Result = JSON.parse(JSON.stringify(result));
  previousTarget30Result.scoring_mode = 'v7_angle_effective_lag_completed_release_frame_ratio_60_s0_s3_target30';
  assert.equal(c.isSavedAnalysisResult(previousTarget30Result), true);
  delete result.metrics.df_s0_s3;
  assert.equal(c.isSavedAnalysisResult(result), false);
  result.metrics.df_s0_s3 = 25;
  const previousFrameResult = JSON.parse(JSON.stringify(result));
  previousFrameResult.scoring_mode = 'v7_angle_50_frame_ratio_50';
  delete previousFrameResult.metrics.frame_ratio_post_pre;
  assert.equal(c.isSavedAnalysisResult(previousFrameResult), true);
  const previousRatioResult = JSON.parse(JSON.stringify(result));
  previousRatioResult.scoring_mode = 'v7_angle_50_frame_ratio_25_omega_ratio_25';
  assert.equal(c.isSavedAnalysisResult(previousRatioResult), true);
  delete previousRatioResult.metrics.ratio_score_10;
  assert.equal(c.isSavedAnalysisResult(previousRatioResult), false);
  delete result.metrics.frame_ratio_post_pre;
  assert.equal(c.isSavedAnalysisResult(result), false);
  delete result.metrics.frame_ratio_pre_post;
  assert.equal(c.isSavedAnalysisResult(result), false);
  result.scoring_mode = 'v7_absolute_angle_70_velocity_30_ref_90_165_1_5';
  for (const version of ['26.1218-f-ad-v6', '26.1218-f-ad-v7']) {
    result.version = version;
    assert.equal(c.isSavedAnalysisResult(result), true);
  }
});
