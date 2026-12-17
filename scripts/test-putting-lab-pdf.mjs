import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const html = readFileSync(new URL('../putting-performance-lab.html', import.meta.url), 'utf8');
const helper = html.match(/    async function renderReportPdf\(sheet, filename\) \{[\s\S]*?\n    \}\n\n    async function exportDistPDF/);
assert.ok(helper, 'PDF rendering helper not found');
const source = helper[0].slice(0, helper[0].lastIndexOf('\n\n    async function exportDistPDF'));
const saving = html.match(/    async function requestPdfSaveDestination\(filename\) \{[\s\S]*?\n    \}\n\n    \/\/ ===/);
assert.ok(saving, 'PDF saving helpers not found');
const savingSource = saving[0].slice(0, saving[0].lastIndexOf('\n\n    // ==='));

for (const fails of [false, true]) {
  test(`PDF export positions the capture and restores the sheet ${fails ? 'after failure' : 'after success'}`, async () => {
    const sibling = {};
    const parent = {
      insertBefore(node, next) {
        assert.equal(next, sibling);
        node.parentElement = this;
        this.restored = true;
      }
    };
    sibling.parentNode = parent;
    const sheet = { id: 'pdf-read-sheet', parentElement: parent, nextSibling: sibling };
    const container = { style: {} };
    let stage;
    let options;
    const worker = {
      set(value) { options = value; return this; },
      from(value) { assert.equal(value, sheet); return this; },
      toContainer() { return this; },
      async get() { return container; },
      toPdf() { return this; },
      async outputPdf() {
        assert.equal(container.style.left, '0');
        assert.equal(container.style.right, 'auto');
        assert.equal(container.style.margin, '0');
        if (fails) throw new Error('render failed');
        return 'pdf';
      }
    };
    const context = vm.createContext({
      document: {
        createElement() {
          stage = {
            style: {},
            appendChild(node) { node.parentElement = this; },
            remove() { this.removed = true; }
          };
          return stage;
        },
        body: { appendChild() {} }
      },
      html2pdf: () => worker
    });
    vm.runInContext(source, context);
    if (fails) {
      await assert.rejects(context.renderReportPdf(sheet, 'test.pdf'), /render failed/);
    } else {
      assert.equal(await context.renderReportPdf(sheet, 'test.pdf'), 'pdf');
      assert.equal(options.html2canvas.windowWidth, 750);
    }
    assert.equal(sheet.parentElement, parent);
    assert.equal(parent.restored, true);
    assert.equal(stage.removed, true);
  });
}

test('PDF destination receives complete data and incomplete files are rejected', async () => {
  const messages = [];
  let written;
  const destination = {
    async createWritable() {
      return {
        async write(blob) { written = blob; },
        async close() {}
      };
    },
    async getFile() { return written; }
  };
  const context = vm.createContext({
    Blob,
    navigator: { userAgent: 'desktop' },
    window: { async showSaveFilePicker() { return destination; } },
    showToast(message) { messages.push(message); }
  });
  vm.runInContext(savingSource, context);

  assert.equal(await context.requestPdfSaveDestination('test.pdf'), destination);
  const pdf = new Blob(['%PDF-1.4\nvalid content\n%%EOF']);
  await context.savePdfBlobUniversal(pdf, 'test.pdf', 'test', destination);
  assert.equal(await written.text(), await pdf.text());
  assert.equal(messages.length, 1);

  destination.getFile = async () => new Blob([]);
  await assert.rejects(context.savePdfBlobUniversal(pdf, 'test.pdf', 'test', destination), /size does not match/);
  await assert.rejects(context.savePdfBlobUniversal(new Blob([]), 'test.pdf', 'test', destination), /empty or invalid/);
  await assert.rejects(context.savePdfBlobUniversal(new Blob(['%PDF-1.4\ntruncated']), 'test.pdf', 'test', destination), /empty or invalid/);
  assert.equal(messages.length, 1, 'failed saves must not report success');
});
