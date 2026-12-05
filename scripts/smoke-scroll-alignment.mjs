import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { runNativeCheck } from './smoke-editor-layout.mjs';

// Measures editor/preview alignment at the shared reading row in the real app,
// across the blocks that used to drift: nested lists, tables, code, diagrams,
// images, quotes and alerts. Each short block is put on the reading row of the
// pane that drives the scroll; the other pane must show it on the same row.
// Font metrics differ between platforms by a few pixels.
const tolerance = 8;

function png(width, height) {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = table[(c ^ byte) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 140)]);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk(
      'IDAT',
      zlib.deflateSync(
        Buffer.concat(Array.from({ length: height }, () => row)),
      ),
    ),
    chunk('IEND', Buffer.alloc(0)),
  ]).toString('base64');
}

function note(image) {
  const prose =
    'Texto con palabras suficientes para que la línea se parta en varias filas visuales en el editor y en la vista previa. ';
  const lines = ['# Alineación', ''];
  for (let s = 1; s <= 6; s++) {
    lines.push(`## Sección ${s}`, '', prose.repeat((s % 3) + 1).trim(), '');
    if (s % 3 === 1) lines.push(`![Imagen ${s}](${image})`, '');
    if (s % 3 === 2) {
      lines.push('```js');
      for (let i = 0; i < 12; i++) lines.push(`const v${i} = ${i};`);
      lines.push('```', '');
      lines.push('```mermaid', 'graph TD', '  A --> B', '  B --> C', '```', '');
    }
    if (s % 3 === 0) {
      lines.push('| A | B |', '| --- | --- |');
      for (let i = 0; i < 8; i++)
        lines.push(`| fila ${s}.${i} | ${prose.slice(0, 40)} |`);
      lines.push('');
    }
    lines.push(
      `### Lista ${s}`,
      '',
      `- uno ${s}`,
      `  - uno.a ${s}`,
      `  - uno.b ${s}`,
      `- dos ${s}`,
      `- tres ${s}`,
      '',
      `> Cita ${s}: ${prose.slice(0, 80)}`,
      '',
      `Marcador ${s}`,
      '',
    );
  }
  return lines.join('\n');
}

const settle = (page, ms = 220) =>
  page.evaluate(
    (ms) =>
      new Promise((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => setTimeout(resolve, ms)),
        ),
      ),
    ms,
  );

export async function verifyScrollAlignment({ page }) {
  const original = await page.evaluate(() => window.inkNote.preferences.get());
  assert.equal(original.ok, true);
  const viewport = page.viewport();
  try {
    await page.setViewport({ width: 1400, height: 900 });
    const image = await page.evaluate(
      (base64) => window.inkNote.images.write(base64),
      png(800, 420),
    );
    assert.equal(image.ok, true);
    const created = await page.evaluate(
      (body) => window.inkNote.notes.create({ title: 'Alineación', body }),
      note(image.data.url),
    );
    assert.equal(created.ok, true);
    await page.evaluate(() =>
      window.inkNote.preferences.update({
        editorMode: 'split',
        splitRatio: 50,
        syncScroll: true,
        lineWrapping: 'all',
      }),
    );
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector('.inknote-shell');
    await page.$$eval('.note-list-item', (rows) =>
      rows.find((row) => row.textContent.includes('Alineación'))?.click(),
    );
    await page.waitForSelector('.mde-preview h1');
    await settle(page, 1500);
    await page.evaluate(() => {
      const view = document.querySelector('.cm-content').cmTile.root.view;
      const editor = view.scrollDOM;
      const preview = document.querySelector('.pane--preview');
      const reading = (pane) => {
        const height = pane.clientHeight;
        const row = height * 0.35;
        const rest = Math.max(0, pane.scrollHeight - height - pane.scrollTop);
        return Math.min(
          height,
          Math.min(row, pane.scrollTop) + Math.max(0, height - row - rest),
        );
      };
      const blocks = () =>
        [...preview.querySelectorAll('.mde-preview :is(h2, h3, li, p)')].filter(
          (element) =>
            element.closest('[data-source-line]') &&
            !element.closest('.markdown-alert, table, pre, .mermaid') &&
            element.textContent.trim(),
        );
      const lineOf = (element) =>
        Number(element.closest('[data-source-line]').dataset.sourceLine);
      const measure = (element) => {
        const line = view.state.doc.line(lineOf(element));
        const editorTop =
          view.coordsAtPos(line.from).top - editor.getBoundingClientRect().top;
        const previewTop =
          element.getBoundingClientRect().top -
          preview.getBoundingClientRect().top;
        return { editorTop, previewTop, delta: previewTop - editorTop };
      };
      window.__alignment = {
        view,
        editor,
        preview,
        reading,
        blocks,
        lineOf,
        measure,
      };
    });
    const count = await page.evaluate(() => window.__alignment.blocks().length);
    assert.ok(count > 40, `Expected many short blocks, found ${count}`);
    const failures = [];
    let worst = 0;
    for (const driver of ['editor', 'preview']) {
      for (let index = 0; index < count; index++) {
        await page.evaluate(
          (driver, index) => {
            const { view, editor, preview, reading, blocks, lineOf } =
              window.__alignment;
            const element = blocks()[index];
            const pane = driver === 'editor' ? editor : preview;
            pane.dispatchEvent(new WheelEvent('wheel', { bubbles: true }));
            const top =
              driver === 'editor'
                ? view.lineBlockAt(view.state.doc.line(lineOf(element)).from)
                    .top +
                  (view.documentTop -
                    editor.getBoundingClientRect().top +
                    editor.scrollTop)
                : element.getBoundingClientRect().top -
                  preview.getBoundingClientRect().top +
                  preview.scrollTop;
            // A few pixels into the block's first row, so rounding of the
            // scroll position never leaves the reading row on the row above.
            pane.scrollTop = top - reading(pane) + 3;
          },
          driver,
          index,
        );
        await settle(page, 60);
        await page.evaluate(
          (driver, index) => {
            const { view, editor, preview, reading, blocks, lineOf } =
              window.__alignment;
            const element = blocks()[index];
            const pane = driver === 'editor' ? editor : preview;
            const top =
              driver === 'editor'
                ? view.lineBlockAt(view.state.doc.line(lineOf(element)).from)
                    .top +
                  (view.documentTop -
                    editor.getBoundingClientRect().top +
                    editor.scrollTop)
                : element.getBoundingClientRect().top -
                  preview.getBoundingClientRect().top +
                  preview.scrollTop;
            // A few pixels into the block's first row, so rounding of the
            // scroll position never leaves the reading row on the row above.
            pane.scrollTop = top - reading(pane) + 3;
          },
          driver,
          index,
        );
        await settle(page);
        const result = await page.evaluate(
          (driver, index) => {
            const { editor, preview, reading, blocks, lineOf, measure } =
              window.__alignment;
            const element = blocks()[index];
            const pane = driver === 'editor' ? editor : preview;
            const value = measure(element);
            const own =
              driver === 'editor' ? value.editorTop : value.previewTop;
            return {
              ...value,
              line: lineOf(element),
              text: element.textContent.trim().slice(0, 30),
              // Near the ends the reading row slides, so a block may not
              // reach it; only blocks sitting on the row are compared.
              onRow: Math.abs(own - reading(pane)) < 30,
            };
          },
          driver,
          index,
        );
        if (result.onRow) worst = Math.max(worst, Math.abs(result.delta));
        if (result.onRow && Math.abs(result.delta) > tolerance)
          failures.push({ driver, ...result });
      }
    }
    console.log(
      `Scroll alignment: ${count} blocks in each direction, largest offset ${worst.toFixed(1)}px, ${failures.length} off by more than ${tolerance}px.`,
    );
    assert.deepEqual(
      failures,
      [],
      'Editor and preview must show the same block on the reading row',
    );
  } finally {
    await page.evaluate(
      (preferences) => window.inkNote.preferences.update(preferences),
      original.data.preferences,
    );
    await page.setViewport(viewport);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await runNativeCheck(verifyScrollAlignment);
