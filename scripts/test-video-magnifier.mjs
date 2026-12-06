import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../index4.html', import.meta.url), 'utf8');

function setup(zoom = 1) {
  const listeners = () => ({
    events: {},
    addEventListener(name, fn) { (this.events[name] ||= []).push(fn); },
    emit(name, event = {}) { for (const fn of this.events[name] || []) fn(event); },
  });
  const rect = { left: 10, top: 20, right: 410, bottom: 320, width: 400, height: 300 };
  const canvas = { ...listeners(), getBoundingClientRect: () => rect,
    parentElement: { getBoundingClientRect: () => rect } };
  const video = { ...listeners(), paused: true, seeking: false, readyState: 2,
    videoWidth: 1600, videoHeight: 900 };
  const operations = [];
  const ctx = {
    setTransform() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    drawImage(...args) { operations.push(args); },
  };
  const magnifier = { style: {}, getContext: () => ctx };
  const control = listeners();
  const win = listeners();
  const timers = new Map();
  let nextTimer = 0;
  const context = vm.createContext({
    window: win,
    setTimeout(fn) { const id = ++nextTimer; timers.set(id, fn); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  for (const name of ['getVideoMetrics', 'getNormalizedCoords', 'setupVideoMagnifier']) {
    const source = html.match(new RegExp(`  function ${name}\\([\\s\\S]*?\\n  }`));
    assert.ok(source, name);
    vm.runInContext(source[0], context);
  }
  context.setupVideoMagnifier(canvas, video, magnifier, () => zoom, control);
  const move = (x, y, extra = {}) => canvas.emit('pointermove',
    { pointerType: 'mouse', buttons: 0, clientX: x, clientY: y, ...extra });
  function fireTimers() {
    const callbacks = [...timers.values()];
    timers.clear();
    callbacks.forEach(fn => fn());
  }
  return { canvas, video, magnifier, operations, control, win, move, fireTimers, timers };
}

test('magnifier waits for a stationary mouse and centers the zoomed video at the selected coordinate', () => {
  const c = setup(2);
  c.move(210, 170);
  c.move(260, 170);
  assert.equal(c.timers.size, 1);
  assert.notEqual(c.magnifier.style.display, 'block');
  c.fireTimers();
  assert.equal(c.magnifier.style.display, 'block');
  const [, x, y, width, height] = c.operations.at(-1);
  assert.equal(width, 2400);
  assert.equal(height, 1350);
  assert.equal(x + 0.5625 * width, 72);
  assert.equal(y + 0.5 * height, 72);
  c.move(310, 170, { buttons: 1 });
  assert.equal(c.operations.length, 2, 'visible magnifier follows dragging');
});

test('letterbox, playback, seeking and pointer exit prevent or hide a stale magnifier', () => {
  const c = setup();
  c.move(210, 30);
  c.fireTimers();
  assert.equal(c.operations.length, 0, 'letterbox is not selectable');
  c.move(210, 170, { pointerType: 'touch' });
  c.fireTimers();
  assert.equal(c.operations.length, 0);
  c.move(210, 170);
  c.fireTimers();
  assert.equal(c.magnifier.style.display, 'block');
  c.video.paused = false;
  c.video.emit('play');
  assert.equal(c.magnifier.style.display, 'none');
  c.move(210, 170);
  c.fireTimers();
  assert.equal(c.operations.length, 1);
  c.video.paused = true;
  c.move(210, 170);
  c.video.emit('seeking');
  c.fireTimers();
  assert.equal(c.magnifier.style.display, 'none');
  c.move(210, 170);
  c.fireTimers();
  c.canvas.emit('pointerleave');
  assert.equal(c.magnifier.style.display, 'none');
});

test('zoom and layout changes hide the magnifier without changing selection handlers', () => {
  const c = setup();
  c.move(210, 170);
  c.fireTimers();
  c.control.emit('input');
  assert.equal(c.magnifier.style.display, 'none');
  c.move(210, 170);
  c.fireTimers();
  c.win.emit('scroll');
  assert.equal(c.magnifier.style.display, 'none');
  assert.equal(c.canvas.events.pointerdown, undefined);
  assert.match(html, /\.video-magnifier\s*\{[^}]*pointer-events:\s*none/s);
});
