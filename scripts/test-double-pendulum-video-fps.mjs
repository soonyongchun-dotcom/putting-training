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

function track(handler, timescale, entries, version = 0, extra = []) {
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
  return box('trak', box('mdia', box('hdlr', hdlr), box('mdhd', mdhd),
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
  assert.equal(result.variable, false);
  const fractional = await context.detectVideoFps(video(track('vide', 30000, [[300, 1001]])));
  assert.equal(fractional.fps, 29.97);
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

test('CSV controls are removed while JSON actions remain available', () => {
  assert.doesNotMatch(html, /id="(?:csvFile|exportCsv)"/);
  assert.match(html, /id="jsonFile"/);
  assert.match(html, /id="exportJson"/);
});
