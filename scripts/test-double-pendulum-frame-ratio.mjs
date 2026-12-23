import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../sy_double_pendulum_6pos_ver_26_1218-f-ad-angle-v6.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const scoring = script.slice(script.indexOf('    function unwrapDegrees('), script.indexOf('    function renderMetrics('));
const validation = script.slice(script.indexOf('    function isSavedAnalysisResult('), script.indexOf('    const setStatus'));
const fpsGuard = script.slice(script.indexOf('    function fpsAnalysisError('), script.indexOf('    const translations ='));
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
    PREVIOUS_V7_DISCRIMINATIVE_FRAME_RATIO_MODE: 'v7_discriminative_angle_frame_ratio_50_50_s0_s3_target30_zero50',
    PREVIOUS_DISCRIMINATIVE_FRAME_RATIO_MODE: 'v7_angle_effective_lag_completed_release_frame_ratio_60_s0_s3_target30_zero50',
    DISCRIMINATIVE_ANGLE_FRAME_RATIO_MODE: 'v8_angle_lag_gated_gaussian_ratio_65_35_s0_s2_s3_s5',
    CALIBRATED_V8_SCORING_MODE: 'v8_angle_lag_gated_gaussian_ratio_65_35_interpolated',
    LINEAR_FRAME_RATIO_SCORING_MODE: 'v8_angle_lag_gated_linear_ratio_65_35_s0_s3_target30_zero50_interpolated',
    EQUAL_WEIGHT_SCORING_MODE: 'v8.3_s3_lag_s2_release_ratio_50_50_direct',
    ANGLE_70_FRAME_30_SCORING_MODE: 'v8.4_s3_lag_s2_release_ratio_70_30_direct',
    RELAXED_FRAME_RATIO_SCORING_MODE: 'v8.5_s3_lag_s2_release_ratio_70_30_50pct3_60pct0',
    PREVIOUS_TIME_RATIO_SCORING_MODE: 'v8.6_aspect_time_ratio_70_30_50pct3_60pct0',
    PREVIOUS_V87_TIME_RATIO_SCORING_MODE: 'v8.7_aspect_time_ratio_70_30_50pct3_60pct0',
    TIME_RATIO_SCORING_MODE: 'v8.7_aspect_time_share_70_30_50pct3_60pct0',
    TIME_OMEGA_SCORING_MODE: 'v8.8_aspect_time_share_omega_70_10_20',
    PREVIOUS_ANGLE_INCREASE_SCORING_MODE: 'v8.9_angle_increase_30_70_time_omega_70_10_20',
    PREVIOUS_INTERIOR_ANGLE_SCORING_MODE: 'v8.10_interior_angle_increase_30_70_time_omega_70_10_20',
    PREVIOUS_RETENTION_SCORING_MODE: 'v8.11_interior_angle_increase_20_40_30_70_time_omega_70_10_20',
    PREVIOUS_SEQUENCE_SCORING_MODE: 'v8.12_sequence_retention_20_40_time_omega_70_10_20',
    PREVIOUS_S4_BONUS_SCORING_MODE: 'v8.13_s4_retention_bonus_sequence_time_omega_70_10_20',
    ANGLE_INCREASE_SCORING_MODE: 'v8.14_angle_increase_cap3_s4_bonus_sequence_time_omega_70_10_20',
    PREVIOUS_FRAME_RATIO_MODE: 'v7_angle_50_frame_ratio_50',
    LEGACY_FRAME_RATIO_MODE: 'v7_angle_50_frame_ratio_25_omega_ratio_25',
    state: { slotData: points.map((p, i) => p && { ...p, frame: frames[i] }), fps, sourceFps: fps, videoAspectRatio: 1, timingMode: 'constant', lastResult: null, analysisDone: false },
    frameTime: (frame, slot) => c.state.timingMode === 'variable' ? slot?.time_sec : frame / c.state.fps,
    getSlotFrame: i => frames[i],
    isComplete: d => d && ['p0_x', 'p0_y', 'p1_x', 'p1_y', 'p2_x', 'p2_y'].every(k => Number.isFinite(d[k])),
    isHalfFrame: value => Number.isFinite(value) && value >= 0 && Number.isInteger(value * 2),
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
  vm.runInContext(fpsGuard + scoring + validation, c);
  return c;
}

function setupWithAngles(theta1, theta2, frames, fps = 120) {
  const c = setup(frames, fps);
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

test('angle increase penalty is zero through 20 degrees and increases linearly to 5 at 40', () => {
  const c = setup([0, 10, 20, 30, 40, 50]);
  for (const [degrees, expected] of [[-5, 0], [0, 0], [19.999, 0], [20, 0], [20.001, 0.00025],
    [25, 1.25], [30, 2.5], [35, 3.75], [39.999, 4.99975], [40, 5], [50, 5]]) {
    assert.ok(Math.abs(c.angleIncreasePenalty(degrees) - expected) < 1e-10);
  }
});

test('S3 interior angle below 90 exempts only the S2-to-S3 increase penalty', () => {
  for (const [s3Theta2, expectedS2S3, expectedTotal] of [
    [90.1, 0, 0.75],
    [90, 5, 3],
    [89.9, 5, 3],
  ]) {
    const c = setupWithAngles([0, 20, 40, 60, 80, 100], [150, 180, 150, s3Theta2, 60, 30],
      [0, 10, 20, 30, 40, 50]);
    const m = c.state.lastResult.metrics;
    assert.ok(m.angle_increase_s2_s3 > 40);
    assert.equal(m.angle_increase_penalty_s1_s2, 2.5);
    assert.equal(m.angle_increase_penalty_s2_s3, expectedS2S3);
    assert.equal(m.angle_increase_penalty_10, expectedTotal);
    assert.equal(m.angle_q_seq_10, 0);
    const raw = Math.max(0, Math.min(10, 0.35 * m.angle_q_peak_10 + 0.35 * m.angle_q_drop_10 +
      0.30 * m.angle_q_seq_10 - m.early_release_penalty - expectedTotal + m.s4_retention_bonus_10));
    assert.ok(Math.abs(m.angle_score_raw_10 - raw) < 0.02);
  }
  const example = setupWithAngles([0, 20, 40, 60, 80, 100], [150, 150, 144.1, 103.3, 60, 30],
    [0, 10, 20, 30, 40, 50]).state.lastResult.metrics;
  assert.equal(example.angle_increase_s1_s2, 5.9);
  assert.equal(example.angle_increase_s2_s3, 40.8);
  assert.equal(example.angle_increase_penalty_10, 0);
});

test('sequence favors S2-to-S3 retention or narrowing, with the agreed 20-to-40 degree transition', () => {
  for (const [s3, expected] of [[120, 9.17], [110, 9.17], [100, 9.17], [90, 9.17], [80, 4.58], [70, 0]]) {
    const c = setupWithAngles([0, 20, 40, 60, 80, 100], [120, 120, 110, s3, 60, 30],
      [0, 10, 20, 30, 40, 50], 120);
    assert.ok(Math.abs(c.state.lastResult.metrics.angle_q_seq_10 - expected) < 0.011);
  }
});

test('sequence retains the S4-to-S5 arm rotation adjustment', () => {
  const angles = [120, 120, 110, 100, 60, 30];
  const noRotation = setupWithAngles([0, 20, 40, 60, 80, 80], angles, [0, 10, 20, 30, 40, 50]);
  const sixtyDegrees = setupWithAngles([0, 20, 40, 60, 80, 140], angles, [0, 10, 20, 30, 40, 50]);
  assert.equal(noRotation.state.lastResult.metrics.angle_q_seq_10, 10);
  assert.equal(sixtyDegrees.state.lastResult.metrics.angle_q_seq_10, 7.5);
});

test('S3-to-S4 opening receives the agreed bonus without rewarding additional opening', () => {
  const expected = [[0, 1], [60, 1], [75, 0.5], [90, 0], [100, 0]];
  let releaseScore;
  for (const [opening, bonus] of expected) {
    const c = setupWithAngles([0, 20, 40, 60, 80, 100], [110, 130, 130, 100, 100 - opening, 70],
      [0, 10, 20, 30, 40, 50], 120);
    const m = c.state.lastResult.metrics;
    assert.ok(Math.abs(m.s4_opening_s3_s4 - opening) < 0.001);
    assert.ok(Math.abs(m.s4_retention_bonus_10 - bonus) < 0.001);
    if (releaseScore === undefined) releaseScore = m.angle_q_drop_10;
    assert.equal(m.angle_q_drop_10, releaseScore);
    const raw = 0.35 * m.angle_q_peak_10 + 0.35 * m.angle_q_drop_10 + 0.30 * m.angle_q_seq_10 -
      m.early_release_penalty - m.angle_increase_penalty_10 + bonus;
    assert.ok(Math.abs(m.angle_score_raw_10 - raw) < 0.02);
  }
});

test('missing S4 preserves the previous result and requests S4 points', () => {
  const c = setup([0, 10, 20, 30, 40, 50]);
  c.state.slotData[4] = null;
  assert.equal(c.recalculate(), false);
  assert.equal(c.state.lastResult, null);
  assert.match(c.status, /S4의 3점이 필요/);
  const d = setup([0, 10, 20, 30, 40, 50]);
  d.recalculate();
  const previous = d.state.lastResult;
  d.state.slotData[4] = null;
  assert.equal(d.recalculate(), false);
  assert.equal(d.state.lastResult, previous);
  assert.match(d.status, /기존 점수는 보존/);
});

test('angle increase penalties use 30:70 weights capped at 3 before the lag gate', () => {
  const c = setupWithAngles([0, 20, 40, 60, 80, 100], [160, 130, 100, 60, 45, 20], [0, 10, 20, 30, 40, 50], 120);
  const m = c.state.lastResult.metrics;
  assert.equal(m.angle_increase_s1_s2, 30);
  assert.equal(m.angle_increase_s2_s3, 40);
  assert.equal(m.angle_increase_penalty_s1_s2, 2.5);
  assert.equal(m.angle_increase_penalty_s2_s3, 5);
  assert.equal(m.angle_increase_penalty_10, 3);
  const raw = Math.max(0, Math.min(10, 0.35 * m.angle_q_peak_10 + 0.35 * m.angle_q_drop_10 +
    0.30 * m.angle_q_seq_10 - m.early_release_penalty - m.angle_increase_penalty_10 + m.s4_retention_bonus_10));
  assert.ok(Math.abs(m.angle_score_raw_10 - raw) < 0.02);
  assert.ok(Math.abs(m.angle_score_10 - raw * m.angle_lag_gate) < 0.02);
  assert.ok(Math.abs(m.whip_score_10 - (0.7 * m.angle_score_10 + 0.1 * m.ratio_score_10 +
    0.2 * m.omega_ratio_score_10)) < 0.11);

  const decreasing = setupWithAngles([0, 20, 40, 60, 80, 100], [70, 80, 85, 95, 60, 30],
    [0, 10, 20, 30, 40, 50], 120).state.lastResult.metrics;
  assert.equal(decreasing.angle_increase_s1_s2, 0);
  assert.equal(decreasing.angle_increase_s2_s3, 0);
  assert.equal(decreasing.angle_increase_penalty_10, 0);
});

test('a large S2-to-S3 interior-angle increase receives the maximum segment penalty', () => {
  const c = setupWithAngles([0, 20, 40, 60, 80, 100], [96, 104.3, 95.0, 41.3, 2, 32],
    [0, 8, 10, 15, 18, 23], 60);
  const m = c.state.lastResult.metrics;
  assert.ok(Math.abs(m.angle_increase_s1_s2 - 9.3) < 0.001);
  assert.ok(Math.abs(m.angle_increase_s2_s3 - 53.7) < 0.001);
  assert.equal(m.angle_increase_penalty_s2_s3, 5);
  assert.equal(m.angle_increase_penalty_s1_s2, 0);
  assert.equal(m.angle_increase_penalty_10, 3);
});

test('angle increase weighting remains linear below the cap and caps at 3', () => {
  for (const [s1, s2, s3, expected] of [
    [100, 99.7, 88.8, 0],
    [140, 110, 85, 1.625],
    [150, 120, 90, 2.5],
    [150, 120, 87.2, 2.99],
    [150, 120, 87.1, 3],
    [150, 120, 87, 3],
    [160, 120, 80, 3],
  ]) {
    const c = setupWithAngles([0, 20, 40, 60, 80, 100], [150, s1, s2, s3, 60, 30],
      [0, 10, 20, 30, 40, 50]);
    assert.ok(Math.abs(c.state.lastResult.metrics.angle_increase_penalty_10 - expected) < 0.0001);
  }
});

test('a Nelly-like 19.2 degree S2-to-S3 increase has no penalty', () => {
  const c = setupWithAngles([0, 20, 40, 60, 80, 100], [100, 131.5, 138.1, 118.9, 60, 16],
    [0, 5, 7, 10, 12, 14], 60);
  const m = c.state.lastResult.metrics;
  assert.equal(m.angle_increase_s2_s3, 19.2);
  assert.equal(m.angle_increase_penalty_s2_s3, 0);
  assert.equal(m.angle_increase_penalty_10, 0);
});

test('a missing or changed S1 does not overwrite the previous result without a valid saved angle', () => {
  const c = setup([0, 10, 20, 30, 40, 50]);
  c.state.slotData[1] = null;
  assert.equal(c.recalculate(), false);
  assert.equal(c.state.lastResult, null);
  assert.match(c.status, /S1의 3점 또는 이전에 계산된 S1 각도가 필요/);

  const d = setup([0, 10, 20, 30, 40, 50]);
  d.recalculate();
  const previous = d.state.lastResult;
  d.state.slotData[1] = { frame: 11 };
  assert.equal(d.recalculate(), false);
  assert.equal(d.state.lastResult, previous);
  d.state.slotData[1] = { frame: 10, p0_x: 0.2 };
  assert.equal(d.recalculate(), false);
  assert.equal(d.state.lastResult, previous);
});

test('S3-to-S5 over S0-to-S5 time share and 70:10:20 score weighting are used', () => {
  const c = setup([0, 10, 20, 25, 30, 35]);
  c.recalculate(true);
  const m = c.state.lastResult.metrics;
  assert.equal(m.df_s0_s2, 20);
  assert.equal(m.df_s0_s3, 25);
  assert.equal(m.df_s3_s5, 10);
  assert.equal(m.frame_ratio_pre_post, 2);
  assert.equal(m.frame_ratio_post_pre, 0.5);
  assert.equal(m.frame_share_pre, 0.6667);
  assert.equal(m.frame_ratio_s3_s5_s0_s3, 0.4);
  assert.equal(m.time_share_s3_s5_s0_s5, 0.2857);
  assert.equal(m.ratio_score_10, 10);
  assert.equal(m.vel_score_10, m.omega_ratio_score_10);
  assert.ok(Math.abs(m.whip_score_raw_10 - (m.angle_score_10 * 0.7 + m.ratio_score_10 * 0.1 + m.omega_ratio_score_10 * 0.2)) <= 0.055);
  assert.equal(m.whip_score_10, m.whip_score_raw_10);
  assert.equal(c.state.lastResult.scoring_mode, c.ANGLE_INCREASE_SCORING_MODE);
  assert.equal(c.state.analysisDone, true);
});

test('tour and beginner examples both receive a maximum S2-to-S3 segment penalty', () => {
  const examples = [
    {
      theta1: [-160.3500, -107.4464, -88.4475, -46.9476, 23.6223, 52.0047],
      theta2: [107.7323, 154.1013, 156.1260, 44.3595, 65.1961, 16.8374],
      frames: [55, 61, 62, 67, 69, 71],
      fps: 60,
      expectedAngle: 4.92,
      expectedRatio: 10,
      expectedWhip: 5.4,
    },
    {
      theta1: [180, 243.8973, 262.8039, 293.2373, 329.4161, 377.3353],
      theta2: [83.5729, 131.9808, 123.5093, 27.3183, 14.8234, 18.3354],
      frames: [1404, 1445, 1456, 1490, 1504, 1519],
      fps: 240,
      expectedAngle: 2.45,
      expectedRatio: 10,
      expectedWhip: 3.9,
    },
  ];

  for (const example of examples) {
    const c = setupWithAngles(example.theta1, example.theta2, example.frames, example.fps);
    const metrics = c.state.lastResult.metrics;
    assert.equal(metrics.angle_score_10, example.expectedAngle);
    assert.equal(metrics.ratio_score_10, example.expectedRatio);
    assert.equal(metrics.whip_score_10, example.expectedWhip);
    assert.equal(metrics.angle_increase_penalty_s2_s3, 5);
    assert.ok(metrics.angle_score_raw_10 > metrics.angle_score_10);
    assert.ok(metrics.angle_lag_gate >= 0 && metrics.angle_lag_gate <= 1);
    assert.ok(metrics.angle_q_peak_10 >= 0 && metrics.angle_q_peak_10 <= 10);
    assert.ok(metrics.angle_q_drop_10 >= 0 && metrics.angle_q_drop_10 <= 10);
    assert.ok(metrics.angle_q_seq_10 >= 0 && metrics.angle_q_seq_10 <= 10);
    assert.equal(c.state.lastResult.scoring_mode, c.ANGLE_INCREASE_SCORING_MODE);
    assert.equal(metrics.slow_motion_flag, false);
    assert.equal(metrics.frame_order_warn, false);
  }

  assert.ok(examples[0].expectedWhip > examples[1].expectedWhip);

  const earlyCast = setupWithAngles(
    [-160, -120, -90, -45, 0, 40],
    [110, 150, 120, 55, 30, 20],
    [0, 10, 20, 30, 40, 50],
  );
  assert.equal(earlyCast.state.lastResult.metrics.early_release_penalty, 0.83);
});

test('current score remains direct while legacy interpolation preserves its anchors', () => {
  const c = setupWithAngles(
    [180, 252.730258, 262.220042, 307.972762, 333.1100235, 368.81346675],
    [91.908316, 141.934411, 132.984416, 41.7934855, 34.705043, 12.5282214],
    [1755, 1850, 1874, 1954, 1986, 2020],
    120,
  );
  const metrics = c.state.lastResult.metrics;
  assert.equal(metrics.angle_score_10, 3.94);
  assert.equal(metrics.ratio_score_10, 10);
  assert.equal(metrics.whip_score_raw_10, 5.2);
  assert.equal(metrics.whip_score_10, metrics.whip_score_raw_10);

  const anchors = [[0, 0], [3.7, 3.7], [5.4, 7.5], [8.9, 8.9], [10, 10]];
  for (const [raw, calibrated] of anchors) {
    assert.equal(c.interpolateFinalScore(raw), calibrated);
  }
  const samples = [0, 1, 3.7, 4.5, 5.4, 7, 8.9, 9.5, 10].map(c.interpolateFinalScore);
  assert.ok(samples.every((score, i) => i === 0 || score >= samples[i - 1]));
});

test('frame guard changes the angular-speed component and final score', () => {
  const c = setupWithAngles(
    [-56, 95, -40, 67, -32, -17],
    [98, 106, 48, 75, 156, 52],
    [0, 1, 3, 7, 10, 20],
  );
  c.recalculate();
  const unguarded = c.state.lastResult.metrics;
  c.useDfGuard.checked = true;
  c.recalculate();
  const guarded = c.state.lastResult.metrics;
  assert.notEqual(unguarded.ref_W_peak_ratio, guarded.ref_W_peak_ratio);
  assert.equal(unguarded.angle_score_10, guarded.angle_score_10);
  assert.equal(unguarded.ratio_score_10, guarded.ratio_score_10);
  assert.notEqual(unguarded.omega_ratio_score_10, guarded.omega_ratio_score_10);
  assert.notEqual(unguarded.whip_score_10, guarded.whip_score_10);
  for (const metrics of [unguarded, guarded]) {
    assert.ok(Math.abs(metrics.whip_score_10 - (metrics.angle_score_10 * 0.7 + metrics.ratio_score_10 * 0.1 + metrics.omega_ratio_score_10 * 0.2)) <= 0.055);
  }
});

test('undefined angular-speed ratios invalidate the score instead of awarding points', () => {
  const c = setupWithAngles(
    [30, 30, 30, 30, 30, 30],
    [80, 90, 100, 70, 50, 30],
    [0, 5, 10, 15, 20, 25],
  );
  c.state.lastResult = { previous: true };
  assert.equal(c.recalculate(), false);
  assert.equal(c.state.lastResult, null);
  assert.match(c.status, /1차 각도 변화가 없어 각속도비/);
});

test('time share is 10 at 30%, 3 at 50%, and 0 at or above 60%', () => {
  const score = (total, post) => {
    const pre = total - post;
    const c = setup([0, 5, 10, pre, pre + Math.floor(post / 2), total]);
    c.recalculate();
    return c.state.lastResult.metrics.ratio_score_10;
  };
  assert.equal(score(100, 20), 10);
  assert.equal(score(100, 30), 10);
  assert.equal(score(100, 35), 8.25);
  assert.equal(score(100, 40), 6.5);
  assert.equal(score(100, 45), 4.75);
  assert.equal(score(100, 50), 3);
  assert.equal(score(100, 55), 1.5);
  assert.equal(score(100, 60), 0);
  assert.equal(score(100, 70), 0);
});

test('doubling frames and fps preserves the ratio and score without the optional frame guard', () => {
  const a = setup([0, 10, 20, 25, 30, 35], 120);
  const b = setup([0, 20, 40, 50, 60, 70], 240);
  a.recalculate(); b.recalculate();
  for (const key of ['frame_ratio_pre_post', 'frame_ratio_post_pre', 'frame_ratio_s3_s5_s0_s3', 'time_share_s3_s5_s0_s5', 'frame_share_pre', 'ratio_score_10', 'omega_ratio_score_10', 'whip_score_10']) {
    assert.equal(a.state.lastResult.metrics[key], b.state.lastResult.metrics[key], key);
  }
});

test('below 29.97 FPS cannot be analyzed, including manual FPS overrides', () => {
  for (const sourceFps of [24, 25, 29.5, 29.9699]) {
    const c = setup([0, 10, 20, 25, 30, 35], 60);
    c.state.sourceFps = sourceFps;
    c.state.lastResult = { previous: true };
    assert.equal(c.recalculate(), false);
    assert.equal(c.state.lastResult, null);
    assert.match(c.status, /30fps 미만은 분석할 수 없습니다/);
  }
  const c = setup([0, 10, 20, 25, 30, 35], 60);
  c.state.sourceFps = 30.5;
  assert.equal(c.recalculate(), true);
  assert.ok(c.state.lastResult);
  c.state.sourceFps = null;
  assert.equal(c.recalculate(), false);
  assert.match(c.status, /FPS를 확인할 수 없어/);
});

test('30 FPS including fractional timing is analyzed with a precision warning', () => {
  for (const fps of [29.97, 30000 / 1001, 30, 30.013, 30.499]) {
    const c = setup([0, 10, 20, 25, 30, 35], fps);
    assert.equal(c.recalculate(), true);
    assert.equal(c.state.lastResult.metrics.fps_exact, fps);
    assert.match(c.warnBox.innerHTML, /시간·각속도 정밀도가 낮습니다/);
    assert.equal(c.state.lastResult.metrics.span_sec, +(35 / fps).toFixed(3));
  }
  const c = setup([0, 10, 20, 25, 30, 35], 60);
  assert.equal(c.recalculate(), true);
  assert.equal(c.fpsAnalysisWarning(), '');
});

test('slow-motion span is flagged but does not affect the score', () => {
  const slow = setup([0, 10, 20, 25, 30, 95], 60);
  const normal = setup([0, 10, 20, 25, 30, 95], 120);
  slow.recalculate(); normal.recalculate();
  assert.equal(slow.state.lastResult.metrics.slow_motion_flag, true);
  assert.equal(normal.state.lastResult.metrics.slow_motion_flag, false);
  assert.equal(slow.state.lastResult.metrics.whip_score_10, normal.state.lastResult.metrics.whip_score_10);
});

test('S2 placement and the angular-speed guard do not affect the S3-based frame score', () => {
  const a = setup([0, 5, 20, 25, 30, 35]);
  const b = setup([0, 5, 24, 25, 30, 35]);
  a.recalculate(); b.recalculate();
  assert.notEqual(a.state.lastResult.metrics.df_s0_s2, b.state.lastResult.metrics.df_s0_s2);
  assert.notEqual(a.state.lastResult.metrics.frame_ratio_pre_post, b.state.lastResult.metrics.frame_ratio_pre_post);
  assert.equal(a.state.lastResult.metrics.frame_ratio_s3_s5_s0_s3, b.state.lastResult.metrics.frame_ratio_s3_s5_s0_s3);
  assert.equal(a.state.lastResult.metrics.time_share_s3_s5_s0_s5, b.state.lastResult.metrics.time_share_s3_s5_s0_s5);
  assert.equal(a.state.lastResult.metrics.ratio_score_10, b.state.lastResult.metrics.ratio_score_10);
  const unguardedScore = b.state.lastResult.metrics.ratio_score_10;
  b.useDfGuard.checked = true;
  b.recalculate();
  assert.equal(b.state.lastResult.metrics.ratio_score_10, unguardedScore);
  assert.equal(b.state.lastResult.metrics.ref_df_guard_applied, true);
});

test('a saved S1 angle preserves the frame ratio', () => {
  const c = setup([0, 10, 20, 25, 30, 35]);
  c.recalculate();
  c.state.slotData[1] = null;
  assert.equal(c.recalculate(), true);
  assert.equal(c.state.lastResult.metrics.slots_used, 5);
  assert.equal(c.state.lastResult.metrics.s1_angle_source, 'saved');
  assert.equal(c.state.lastResult.metrics.frame_ratio_pre_post, 2);
  assert.equal(c.state.lastResult.metrics.frame_ratio_s3_s5_s0_s3, 0.4);
  assert.equal(c.state.lastResult.metrics.time_share_s3_s5_s0_s5, 0.2857);
  assert.equal(c.state.lastResult.metrics.ratio_score_10, 10);
  const score = c.state.lastResult.metrics.whip_score_10;
  assert.equal(c.recalculate(), true);
  assert.equal(c.state.lastResult.metrics.whip_score_10, score);
  assert.equal(c.state.lastResult.metrics.s1_angle_source, 'saved');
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

test('importing a session recalculates when timing and aspect data are available', async () => {
  const c = setup([0, 10, 20, 25, 30, 35]);
  c.state.timingMode = 'variable';
  const times = [0, 0.04, 0.1, 0.2, 0.26, 0.317];
  c.state.slotData.forEach((slot, i) => { slot.time_sec = times[i]; });
  c.recalculate();
  const current = JSON.parse(JSON.stringify(c.state.lastResult));
  const previous = JSON.parse(JSON.stringify(current));
  previous.version = '26.1219-f-v8.4';
  previous.scoring_mode = c.ANGLE_70_FRAME_30_SCORING_MODE;
  previous.metrics.whip_score_raw_10 = 0;
  previous.session = {
    slots: c.state.slotData, totalFrames: 100, currentFrame: 0, activeSlot: 0,
    analysisDone: true, slotLocked: keys.map(() => false), chartMode: 'both',
    showAllOverlay: false, fixedShaftLen: false, showTrailPath: false, animSpeed: 1,
    videoFileName: '원본 영상.mp4',
  };
  const fields = new Map();
  Object.assign(c, {
    fpsDetectionId: 0, interpolationGeneration: 0, frameCache: new Map(), cancelSliderSeek() {},
    jsonFile: {}, fpsSelect: {}, showAllOverlay: {}, fixedShaftLen: {}, showTrailPath: {}, video: { src: '' }, sourceVideoFps: null,
    animSpeed: { options: [{ value: '1' }] }, frameSlider: {}, spanStartInput: {}, spanEndInput: {},
    document: { getElementById(id) { if (!fields.has(id)) fields.set(id, {}); return fields.get(id); } },
    stopAnimation() {}, refreshLockUI() {}, updateSpanSummary() {}, setChartMode() {},
    selectFps(fps) { c.state.fps = fps; }, updateFpsInfo() {},
    selectSlot() {}, seekFrame() {}, renderStage() {},
  });
  const importStart = script.indexOf('    jsonFile.onchange =');
  const importer = script.slice(importStart, script.indexOf('\n    };', importStart) + '\n    };'.length);
  vm.runInContext(importer, c);
  await c.jsonFile.onchange({ target: { files: [{ name: 'previous.json', text: async () => JSON.stringify(previous) }] } });
  assert.equal(c.state.lastResult.scoring_mode, c.ANGLE_70_FRAME_30_SCORING_MODE);
  assert.equal(c.state.lastResult.metrics.whip_score_raw_10, 0);
  assert.equal(c.state.legacySession, true);
  assert.equal(c.state.sourceVideoFileName, '원본 영상.mp4');
  assert.match(c.status, /이전 점수를 보존/);

  current.session = {
    ...previous.session,
    videoAspectRatio: 1,
    timingMode: 'variable',
    slots: previous.session.slots,
  };
  for (const [version, mode] of [
    ['26.1219-f-v8.6', c.PREVIOUS_TIME_RATIO_SCORING_MODE],
    ['26.1221-f-v8.7', c.PREVIOUS_TIME_RATIO_SCORING_MODE],
    ['26.1221-f-v8.7', c.PREVIOUS_V87_TIME_RATIO_SCORING_MODE],
    ['26.1221-f-v8.7', c.TIME_RATIO_SCORING_MODE],
    ['26.1221-f-v8.8', c.TIME_OMEGA_SCORING_MODE],
    ['26.1221-f-v8.9', c.PREVIOUS_ANGLE_INCREASE_SCORING_MODE],
    ['26.1221-f-v8.10', c.PREVIOUS_INTERIOR_ANGLE_SCORING_MODE],
    ['26.1221-f-v8.11', c.PREVIOUS_RETENTION_SCORING_MODE],
    ['26.1221-f-v8.12', c.PREVIOUS_SEQUENCE_SCORING_MODE],
    ['26.1221-f-v8.13', c.PREVIOUS_S4_BONUS_SCORING_MODE],
    ['26.1221-f-v8.14', c.ANGLE_INCREASE_SCORING_MODE],
    ['26.1221-f-v8.15', c.ANGLE_INCREASE_SCORING_MODE],
  ]) {
    const imported = JSON.parse(JSON.stringify(current));
    imported.version = version;
    imported.scoring_mode = mode;
    imported.metrics.whip_score_10 = 1.2;
    if (![c.TIME_RATIO_SCORING_MODE, c.TIME_OMEGA_SCORING_MODE, c.PREVIOUS_ANGLE_INCREASE_SCORING_MODE, c.PREVIOUS_INTERIOR_ANGLE_SCORING_MODE, c.PREVIOUS_RETENTION_SCORING_MODE, c.PREVIOUS_SEQUENCE_SCORING_MODE, c.PREVIOUS_S4_BONUS_SCORING_MODE, c.ANGLE_INCREASE_SCORING_MODE].includes(mode)) {
      delete imported.metrics.dt_s0_s5;
      delete imported.metrics.time_share_s3_s5_s0_s5;
    }
    await c.jsonFile.onchange({ target: { files: [{ name: 'current.json', text: async () => JSON.stringify(imported) }] } });
    assert.equal(c.state.lastResult.version, '26.1221-f-v8.15');
    assert.equal(c.state.lastResult.scoring_mode, c.ANGLE_INCREASE_SCORING_MODE);
    assert.equal(c.state.legacySession, false);
    assert.equal(c.state.lastResult.metrics.time_share_s3_s5_s0_s5, 0.3691);
    assert.equal(c.state.lastResult.metrics.ratio_score_10, 7.58);
    assert.equal(c.state.lastResult.metrics.whip_score_10, current.metrics.whip_score_10);
    assert.match(c.completeMeta.textContent, new RegExp(`점수 ${current.metrics.whip_score_10}/10`));
    assert.match(c.status, /현재 점수 기준으로 다시 계산/);
  }

  const missingS4 = JSON.parse(JSON.stringify(current));
  missingS4.version = '26.1221-f-v8.12';
  missingS4.scoring_mode = c.PREVIOUS_SEQUENCE_SCORING_MODE;
  missingS4.session.slots[4] = null;
  await c.jsonFile.onchange({ target: { files: [{ name: 'no-s4.json', text: async () => JSON.stringify(missingS4) }] } });
  assert.equal(c.state.lastResult.scoring_mode, c.PREVIOUS_SEQUENCE_SCORING_MODE);
  assert.equal(c.state.lastResult.metrics.whip_score_10, missingS4.metrics.whip_score_10);
  assert.match(c.completeMeta.textContent, new RegExp(`점수 ${missingS4.metrics.whip_score_10}/10`));
  assert.match(c.status, /S4의 3점이 필요/);

  const missingS1 = JSON.parse(JSON.stringify(current));
  missingS1.version = '26.1221-f-v8.11';
  missingS1.scoring_mode = c.PREVIOUS_RETENTION_SCORING_MODE;
  missingS1.session.slots[1] = null;
  await c.jsonFile.onchange({ target: { files: [{ name: 'saved-s1.json', text: async () => JSON.stringify(missingS1) }] } });
  assert.equal(c.state.lastResult.scoring_mode, c.ANGLE_INCREASE_SCORING_MODE);
  assert.equal(c.state.lastResult.metrics.s1_angle_source, 'saved');
  const savedScore = c.state.lastResult.metrics.whip_score_10;
  const savedAgain = JSON.parse(JSON.stringify(c.state.lastResult));
  savedAgain.session = missingS1.session;
  assert.equal(c.isSavedAnalysisResult(savedAgain), true);
  await c.jsonFile.onchange({ target: { files: [{ name: 'round-trip.json', text: async () => JSON.stringify(savedAgain) }] } });
  assert.equal(c.state.lastResult.metrics.s1_angle_source, 'saved');
  assert.equal(c.state.lastResult.metrics.whip_score_10, savedScore);

  const unavailableS1 = JSON.parse(JSON.stringify(missingS1));
  unavailableS1.version = '26.1221-f-v8.8';
  unavailableS1.scoring_mode = c.TIME_OMEGA_SCORING_MODE;
  unavailableS1.series = unavailableS1.series.filter(row => row.slot !== 'S1');
  unavailableS1.metrics.slots_used = unavailableS1.series.length;
  delete unavailableS1.metrics.s1_theta2_for_penalty;
  delete unavailableS1.metrics.s1_frame_for_penalty;
  await c.jsonFile.onchange({ target: { files: [{ name: 'no-s1.json', text: async () => JSON.stringify(unavailableS1) }] } });
  assert.equal(c.state.lastResult.scoring_mode, c.TIME_OMEGA_SCORING_MODE);
  assert.equal(c.state.lastResult.metrics.whip_score_10, unavailableS1.metrics.whip_score_10);
  assert.match(c.completeMeta.textContent, new RegExp(`점수 ${unavailableS1.metrics.whip_score_10}/10`));
  assert.match(c.status, /S1의 3점 또는 이전에 계산된 S1 각도가 필요/);

  const invalid = JSON.parse(JSON.stringify(current));
  invalid.session.slots[0].p2_x = invalid.session.slots[0].p1_x;
  invalid.session.slots[0].p2_y = invalid.session.slots[0].p1_y;
  await c.jsonFile.onchange({ target: { files: [{ name: 'invalid.json', text: async () => JSON.stringify(invalid) }] } });
  assert.equal(c.state.lastResult, null);
  assert.match(c.status, /겹칩니다/);

  const lowFps = JSON.parse(JSON.stringify(current));
  lowFps.metrics.fps = 30;
  lowFps.metrics.fps_exact = 30;
  await c.jsonFile.onchange({ target: { files: [{ name: '30fps.json', text: async () => JSON.stringify(lowFps) }] } });
  assert.ok(c.state.lastResult);
  assert.equal(c.state.slotData[0].frame, lowFps.session.slots[0].frame);
  assert.match(c.warnBox.innerHTML, /시간·각속도 정밀도가 낮습니다/);

  lowFps.metrics.fps = 30.5;
  lowFps.metrics.fps_exact = 30.4999;
  await c.jsonFile.onchange({ target: { files: [{ name: 'rounded.json', text: async () => JSON.stringify(lowFps) }] } });
  assert.ok(c.state.lastResult);
  assert.match(c.warnBox.innerHTML, /시간·각속도 정밀도가 낮습니다/);

  lowFps.metrics.fps = 29.969;
  lowFps.metrics.fps_exact = 29.969;
  await c.jsonFile.onchange({ target: { files: [{ name: 'low-fps.json', text: async () => JSON.stringify(lowFps) }] } });
  assert.equal(c.state.lastResult, null);
  assert.match(c.status, /30fps 미만은 분석할 수 없습니다/);

  delete previous.session;
  previous.metrics.whip_score_10 = 4.2;
  await c.jsonFile.onchange({ target: { files: [{ name: 'legacy.json', text: async () => JSON.stringify(previous) }] } });
  assert.equal(c.state.lastResult.scoring_mode, c.ANGLE_70_FRAME_30_SCORING_MODE);
  assert.equal(c.state.lastResult.metrics.whip_score_10, 4.2);
  assert.match(c.status, /이전 점수를 보존/);
});

test('JSON validation accepts fractional FPS and rejects invalid FPS', () => {
  const c = setup([0, 10, 20, 25, 30, 35], 60);
  c.recalculate();
  const result = JSON.parse(JSON.stringify(c.state.lastResult));
  result.version = '26.1219-f-v8.5';
  result.scoring_mode = c.RELAXED_FRAME_RATIO_SCORING_MODE;
  result.metrics.fps = 29.97;
  delete result.metrics.fps_exact;
  assert.equal(c.isSavedAnalysisResult(result), true);
  for (const fps of [0, -1, 1001]) {
    result.metrics.fps = fps;
    assert.equal(c.isSavedAnalysisResult(result), false);
  }
});

test('half-frame selections retain their true intervals in scoring', () => {
  const c = setup([0, 0.5, 1, 1.5, 2, 2.5]);
  c.recalculate();
  const result = c.state.lastResult;
  assert.equal(result.series[1].df, 0.5);
  assert.equal(result.series[1].frame_source, 'estimated');
  assert.equal(result.metrics.df_s0_s3, 1.5);
  assert.equal(result.metrics.df_s3_s5, 1);
  assert.equal(result.metrics.frame_ratio_s3_s5_s0_s3, 0.6667);
  const saved = JSON.parse(JSON.stringify(result));
  saved.version = '26.1219-f-v8.5';
  saved.scoring_mode = c.RELAXED_FRAME_RATIO_SCORING_MODE;
  assert.equal(c.isSavedAnalysisResult(saved), true);
});

test('70:10:20 scoring retains estimated frame intervals and applies the relaxed time score', () => {
  const c = setup([68, 71.5, 72, 74.5, 75, 77.5], 60);
  c.recalculate();
  const m = c.state.lastResult.metrics;
  assert.equal(m.df_s0_s3, 6.5);
  assert.equal(m.df_s3_s5, 3);
  assert.equal(m.frame_ratio_s3_s5_s0_s3, 0.4615);
  assert.equal(m.time_share_s3_s5_s0_s5, 0.3158);
  assert.equal(m.ratio_score_10, 9.45);
  assert.ok(Math.abs(m.whip_score_10 - (m.angle_score_10 * 0.7 + m.ratio_score_10 * 0.1 + m.omega_ratio_score_10 * 0.2)) <= 0.055);
});

test('angle calculations respect the source aspect ratio and reject coincident points', () => {
  const c = setup([0, 1, 2, 3, 4, 5]);
  c.state.videoAspectRatio = 0.5;
  c.recalculate();
  const p = c.state.slotData[0];
  const x1 = (p.p1_x - p.p0_x) * 0.5, y1 = p.p1_y - p.p0_y;
  const x2 = (p.p2_x - p.p1_x) * 0.5, y2 = p.p2_y - p.p1_y;
  const expected = Math.acos((x1 * x2 + y1 * y2) / Math.hypot(x1, y1) / Math.hypot(x2, y2)) * 180 / Math.PI;
  assert.ok(Math.abs(c.state.lastResult.series[0].theta2 - expected) < 1e-10);
  c.state.slotData[0].p2_x = p.p1_x;
  c.state.slotData[0].p2_y = p.p1_y;
  c.recalculate();
  assert.equal(c.state.lastResult, null);
  assert.match(c.status, /겹칩니다/);
});

test('variable-frame scoring uses elapsed time rather than frame counts', () => {
  const c = setup([0, 1, 2, 3, 4, 5], 60);
  c.state.timingMode = 'variable';
  const times = [0, 0.04, 0.08, 0.2, 0.24, 0.3];
  c.state.slotData.forEach((slot, i) => { slot.time_sec = times[i]; });
  c.recalculate();
  const m = c.state.lastResult.metrics;
  assert.equal(m.df_s0_s3, 3);
  assert.equal(m.df_s3_s5, 2);
  assert.equal(m.dt_s0_s3, 0.2);
  assert.ok(Math.abs(m.dt_s3_s5 - 0.1) < 1e-12);
  assert.equal(m.frame_ratio_s3_s5_s0_s3, 0.5);
  assert.equal(m.time_share_s3_s5_s0_s5, 0.3333);
  assert.equal(m.ratio_score_10, 8.83);
  assert.ok(Math.abs(m.whip_score_10 - (m.angle_score_10 * 0.7 + 8.83 * 0.1 + m.omega_ratio_score_10 * 0.2)) <= 0.055);
  delete c.state.slotData[2].time_sec;
  c.recalculate();
  assert.equal(c.state.lastResult, null);
  assert.match(c.status, /실제 시각/);
});

test('imported variable-frame span uses saved timestamps instead of average FPS', () => {
  const c = setup([0, 10, 20, 25, 30, 35]);
  c.state.timingMode = 'variable';
  c.state.slotData[0].time_sec = 1.0156;
  c.state.slotData[5].time_sec = 1.2988333333333333;
  Object.assign(c, {
    spanStartInput: { value: '0' }, spanEndInput: { value: '35' }, spanSummary: {},
    roundHalfFrame: value => Math.round(value * 2) / 2,
    frameTime: (frame, slot) => slot?.frame === frame ? slot.time_sec : NaN,
  });
  const start = script.indexOf('    function updateSpanSummary(');
  vm.runInContext(script.slice(start, script.indexOf('    function normalizeSpanFrames(', start)), c);
  c.updateSpanSummary();
  assert.equal(c.spanSummary.textContent, 'ΔF: 35F | Δt: 0.283s');
  c.spanEndInput.value = '34';
  c.updateSpanSummary();
  assert.equal(c.spanSummary.textContent, 'ΔF: 34F | Δt: -');
});

test('reported 0.117s over a 0.317s full interval scores approximately 7.6', () => {
  const c = setup([0, 1, 2, 3, 4, 5], 60);
  c.state.timingMode = 'variable';
  const times = [0, 0.04, 0.1, 0.2, 0.26, 0.317];
  c.state.slotData.forEach((slot, i) => { slot.time_sec = times[i]; });
  c.recalculate();
  const m = c.state.lastResult.metrics;
  assert.ok(Math.abs(m.dt_s0_s5 - 0.317) < 1e-12);
  assert.equal(m.time_share_s3_s5_s0_s5, 0.3691);
  assert.equal(m.ratio_score_10, 7.58);
});

test('score display labels the current and previous denominators correctly', () => {
  const c = setup([0, 1, 2, 3, 4, 5], 60);
  c.state.timingMode = 'variable';
  const times = [0, 0.04, 0.1, 0.2, 0.26, 0.317];
  c.state.slotData.forEach((slot, i) => { slot.time_sec = times[i]; });
  c.recalculate();
  for (const name of ['mBench', 'mD1Pre', 'mD2Pre', 'mD1Post', 'mD2Post', 'mSpan', 'bSpan', 'mWpeak', 'omegaLabel', 'omegaHint', 'phaseSummary', 'seriesBody', 'mapList']) {
    c[name] = {};
  }
  c.slotName = slot => slot.name;
  c.requestAnimationFrame = () => {};
  const start = script.indexOf('    function renderMetrics(');
  vm.runInContext(script.slice(start, script.indexOf('    function syncCanvasSize(', start)), c);
  c.renderMetrics(c.state.lastResult);
  assert.match(c.phaseSummary.innerHTML, /S3→S5 \/ S0→S5 시간:<\/b> 0\.117s \/ 0\.317s = 36\.9%/);
  assert.match(c.phaseSummary.innerHTML, /각도 70% \+ 시간 비율 10% \+ 각속도비 20%/);
  assert.match(c.phaseSummary.innerHTML, /가속도 아님/);
  assert.match(c.phaseSummary.innerHTML, /V8\.15 구간 점수/);
  assert.match(c.phaseSummary.innerHTML, /S2→S3 각도 유지·S4→S5 팔 회전 반영/);
  assert.match(c.phaseSummary.innerHTML, /S3→S4 안쪽 각도 증가 가점/);
  assert.match(c.phaseSummary.innerHTML, /안쪽 각도 증가 감점/);
  assert.match(c.phaseSummary.innerHTML, /20° 이하 0점, 40° 이상 5점, 구간 직선 보간/);
  assert.match(c.phaseSummary.innerHTML, /최대 감점 3점/);
  assert.match(c.phaseSummary.innerHTML, /S3 내각 90° 미만이면 S2→S3 감점 제외/);
  assert.match(c.omegaHint.textContent, /점수 20% 반영 · 가드 꺼짐/);
  const oldCap = JSON.parse(JSON.stringify(c.state.lastResult));
  oldCap.version = '26.1221-f-v8.14';
  c.renderMetrics(oldCap);
  assert.match(c.phaseSummary.innerHTML, /V8\.14 이전 기준/);
  assert.doesNotMatch(c.phaseSummary.innerHTML, /S3 내각 90° 미만이면/);
  const oldS4Bonus = JSON.parse(JSON.stringify(c.state.lastResult));
  oldS4Bonus.scoring_mode = c.PREVIOUS_S4_BONUS_SCORING_MODE;
  oldS4Bonus.version = '26.1221-f-v8.13';
  oldS4Bonus.metrics.angle_increase_penalty_10 = 4.25;
  c.renderMetrics(oldS4Bonus);
  assert.match(c.phaseSummary.innerHTML, /V8\.13 이전 기준/);
  assert.match(c.phaseSummary.innerHTML, /S3→S4 안쪽 각도 증가 가점/);
  assert.doesNotMatch(c.phaseSummary.innerHTML, /최대 감점 3점/);
  const oldIncrease = JSON.parse(JSON.stringify(c.state.lastResult));
  oldIncrease.scoring_mode = c.PREVIOUS_ANGLE_INCREASE_SCORING_MODE;
  oldIncrease.version = '26.1221-f-v8.9';
  c.renderMetrics(oldIncrease);
  assert.match(c.phaseSummary.innerHTML, /V8\.9 이전 기준/);
  assert.match(c.phaseSummary.innerHTML, /벡터 각도 증가 감점/);
  assert.match(c.omegaHint.textContent, /점수 20% 반영/);
  const oldInterior = JSON.parse(JSON.stringify(c.state.lastResult));
  oldInterior.scoring_mode = c.PREVIOUS_INTERIOR_ANGLE_SCORING_MODE;
  oldInterior.version = '26.1221-f-v8.10';
  c.renderMetrics(oldInterior);
  assert.match(c.phaseSummary.innerHTML, /V8\.10 이전 기준/);
  assert.match(c.phaseSummary.innerHTML, /안쪽 각도 증가 감점/);
  assert.doesNotMatch(c.phaseSummary.innerHTML, /20° 이하 0점/);
  const oldRetention = JSON.parse(JSON.stringify(c.state.lastResult));
  oldRetention.scoring_mode = c.PREVIOUS_RETENTION_SCORING_MODE;
  oldRetention.version = '26.1221-f-v8.11';
  c.renderMetrics(oldRetention);
  assert.match(c.phaseSummary.innerHTML, /V8\.11 이전 기준/);
  assert.doesNotMatch(c.phaseSummary.innerHTML, /S2→S3 각도 유지·S4→S5 팔 회전 반영/);
  assert.match(c.phaseSummary.innerHTML, /20° 이하 0점/);
  const oldSequence = JSON.parse(JSON.stringify(c.state.lastResult));
  oldSequence.scoring_mode = c.PREVIOUS_SEQUENCE_SCORING_MODE;
  oldSequence.version = '26.1221-f-v8.12';
  c.renderMetrics(oldSequence);
  assert.match(c.phaseSummary.innerHTML, /V8\.12 이전 기준/);
  assert.match(c.phaseSummary.innerHTML, /S2→S3 각도 유지·S4→S5 팔 회전 반영/);
  assert.doesNotMatch(c.phaseSummary.innerHTML, /S3→S4 안쪽 각도 증가 가점/);
  const oldFullSpan = JSON.parse(JSON.stringify(c.state.lastResult));
  oldFullSpan.scoring_mode = c.TIME_RATIO_SCORING_MODE;
  oldFullSpan.version = '26.1221-f-v8.7';
  c.renderMetrics(oldFullSpan);
  assert.match(c.phaseSummary.innerHTML, /V8\.7 이전 기준/);
  assert.match(c.phaseSummary.innerHTML, /S3→S5 \/ S0→S5 시간:<\/b> 0\.117s \/ 0\.317s = 36\.9%/);
  assert.match(c.omegaHint.textContent, /점수 미반영/);
  const previous = JSON.parse(JSON.stringify(c.state.lastResult));
  previous.scoring_mode = c.PREVIOUS_V87_TIME_RATIO_SCORING_MODE;
  delete previous.metrics.dt_s0_s5;
  delete previous.metrics.time_share_s3_s5_s0_s5;
  c.renderMetrics(previous);
  assert.match(c.phaseSummary.innerHTML, /V8\.7 이전 기준/);
  assert.match(c.phaseSummary.innerHTML, /S3→S5 \/ S0→S3 시간:<\/b> 0\.117s \/ 0\.200s = 58\.5%/);
});

test('new saved analyses require a source aspect ratio and ordered timestamps', () => {
  const c = setup([0, 1, 2, 3, 4, 5], 60);
  c.recalculate();
  const result = JSON.parse(JSON.stringify(c.state.lastResult));
  result.session = {
    videoAspectRatio: 0.5,
    timingMode: 'variable',
    slots: c.state.slotData.map((slot, i) => ({ ...slot, time_sec: i * 0.04 })),
  };
  assert.equal(c.isSavedAnalysisResult(result), true);
  result.metrics.angle_increase_penalty_10 = 3.01;
  assert.equal(c.isSavedAnalysisResult(result), false);
  result.version = '26.1221-f-v8.13';
  result.scoring_mode = c.PREVIOUS_S4_BONUS_SCORING_MODE;
  assert.equal(c.isSavedAnalysisResult(result), true);
  result.version = '26.1221-f-v8.15';
  result.scoring_mode = c.ANGLE_INCREASE_SCORING_MODE;
  result.metrics.angle_increase_penalty_10 = 3;
  const bonus = result.metrics.s4_retention_bonus_10;
  delete result.metrics.s4_retention_bonus_10;
  assert.equal(c.isSavedAnalysisResult(result), false);
  result.metrics.s4_retention_bonus_10 = 1.01;
  assert.equal(c.isSavedAnalysisResult(result), false);
  result.metrics.s4_retention_bonus_10 = bonus;
  const omega = result.metrics.omega_ratio_score_10;
  delete result.metrics.omega_ratio_score_10;
  assert.equal(c.isSavedAnalysisResult(result), false);
  result.metrics.omega_ratio_score_10 = omega;
  const share = result.metrics.time_share_s3_s5_s0_s5;
  delete result.metrics.time_share_s3_s5_s0_s5;
  assert.equal(c.isSavedAnalysisResult(result), false);
  result.metrics.time_share_s3_s5_s0_s5 = share;
  result.version = '26.1219-f-v8.6';
  result.scoring_mode = c.PREVIOUS_TIME_RATIO_SCORING_MODE;
  assert.equal(c.isSavedAnalysisResult(result), true);
  result.session.videoAspectRatio = 0;
  assert.equal(c.isSavedAnalysisResult(result), false);
  result.session.videoAspectRatio = 0.5;
  result.session.slots[3].time_sec = result.session.slots[2].time_sec;
  assert.equal(c.isSavedAnalysisResult(result), false);
});

test('new JSON requires ratio metrics while older saved scores remain readable', () => {
  const c = setup([0, 10, 20, 25, 30, 35]);
  c.recalculate();
  const result = JSON.parse(JSON.stringify(c.state.lastResult));
  assert.equal(result.version, '26.1221-f-v8.15');
  result.version = '26.1219-f-v8.5';
  result.scoring_mode = c.RELAXED_FRAME_RATIO_SCORING_MODE;
  assert.equal(c.isSavedAnalysisResult(result), true);
  delete result.metrics.frame_ratio_s3_s5_s0_s3;
  assert.equal(c.isSavedAnalysisResult(result), false);
  result.metrics.frame_ratio_s3_s5_s0_s3 = 0.4;
  delete result.metrics.whip_score_raw_10;
  assert.equal(c.isSavedAnalysisResult(result), false);
  result.metrics.whip_score_raw_10 = 5;
  const previousV8Result = JSON.parse(JSON.stringify(result));
  previousV8Result.scoring_mode = 'v8_angle_lag_gated_gaussian_ratio_65_35_s0_s2_s3_s5';
  delete previousV8Result.metrics.whip_score_raw_10;
  assert.equal(c.isSavedAnalysisResult(previousV8Result), true);
  const previousCalibratedResult = JSON.parse(JSON.stringify(result));
  previousCalibratedResult.scoring_mode = 'v8_angle_lag_gated_gaussian_ratio_65_35_interpolated';
  delete previousCalibratedResult.metrics.frame_ratio_s3_s5_s0_s3;
  assert.equal(c.isSavedAnalysisResult(previousCalibratedResult), true);
  const previousLinearResult = JSON.parse(JSON.stringify(result));
  previousLinearResult.scoring_mode = c.LINEAR_FRAME_RATIO_SCORING_MODE;
  assert.equal(c.isSavedAnalysisResult(previousLinearResult), true);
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
  const previousV7DiscriminativeResult = JSON.parse(JSON.stringify(result));
  previousV7DiscriminativeResult.scoring_mode = 'v7_discriminative_angle_frame_ratio_50_50_s0_s3_target30_zero50';
  for (const key of ['angle_q_peak_10', 'angle_q_drop_10', 'angle_q_seq_10', 'early_release_penalty', 'angle_score_raw_10', 'angle_lag_gate', 'slow_motion_flag', 'frame_order_warn']) {
    delete previousV7DiscriminativeResult.metrics[key];
  }
  assert.equal(c.isSavedAnalysisResult(previousV7DiscriminativeResult), true);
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
