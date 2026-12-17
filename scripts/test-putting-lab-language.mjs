import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../putting-performance-lab.html', import.meta.url), 'utf8');
const script = html.match(/<script>\s*(const I18N_EN = [\s\S]*?)<\/script>/)?.[1];
assert.ok(script, 'Putting Lab localization script not found');

test('language observer settles on startup and after both language changes', () => {
  const pending = [];
  let observer;
  const attrs = { 'aria-label': 'Switch language' };
  let text = 'English';
  const button = {
    nodeType: 1, tagName: 'BUTTON', id: 'language-toggle', childNodes: [],
    get textContent() { return text; },
    set textContent(value) {
      text = value;
      pending.push({ type: 'childList', addedNodes: [] });
    },
    getAttribute(name) { return attrs[name] ?? null; },
    setAttribute(name, value) {
      attrs[name] = value;
      pending.push({ type: 'attributes', target: button });
    },
  };
  const body = {
    nodeType: 1, tagName: 'BODY', childNodes: [button],
    hasAttribute() { return false; },
  };
  const context = vm.createContext({
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
    document: { body, documentElement: {}, getElementById() { return null; } },
    localStorage: { getItem() { return null; }, setItem() {} },
    MutationObserver: class {
      constructor(callback) { observer = callback; }
      observe() {}
    },
    console,
  });
  function settle() {
    let turns = 0;
    while (pending.length && turns++ < 10) observer(pending.splice(0));
    assert.equal(pending.length, 0, 'localization observer must not trigger itself indefinitely');
  }

  vm.runInContext(script, context);
  settle();
  assert.equal(attrs['aria-label'], '언어 전환');
  vm.runInContext('toggleLanguage()', context);
  settle();
  assert.equal(text, '한국어');
  assert.equal(attrs['aria-label'], 'Switch language');
  const scriptText = { nodeType: 3, nodeValue: '1. 기본 설정', parentElement: { tagName: 'SCRIPT' } };
  observer([{ type: 'childList', addedNodes: [scriptText] }]);
  assert.equal(scriptText.nodeValue, '1. 기본 설정', 'script source must not be translated');
  vm.runInContext('toggleLanguage()', context);
  settle();
  assert.equal(text, 'English');
  assert.equal(attrs['aria-label'], '언어 전환');
});
