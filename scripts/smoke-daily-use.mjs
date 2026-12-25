// Everyday use in the packaged app: reopening at the same line, the bars that
// float when the editor's bar is hidden, wide tables, reading width, the find
// card and the tag browser. Uses a temporary profile.
// Run: node scripts/smoke-daily-use.mjs [--binary=<path to InkNote>]
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const puppeteer = createRequire(path.join(root, 'package.json'))(
  'puppeteer-core',
);
const { productName } = JSON.parse(
  await readFile(path.join(root, 'package.json'), 'utf8'),
);
const binary =
  process.argv
    .find((argument) => argument.startsWith('--binary='))
    ?.slice('--binary='.length) ??
  path.join(
    root,
    'out',
    `${productName}-${process.platform}-${process.arch}`,
    `${productName}.app`,
    'Contents',
    'MacOS',
    productName,
  );
const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
const profile = await mkdtemp(path.join(tmpdir(), 'inknote-daily-smoke-'));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function launch() {
  const app = spawn(
    binary,
    [
      `--user-data-dir=${profile}`,
      '--remote-debugging-port=0',
      '--use-mock-keychain',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let output = '';
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`InkNote did not start.\n${output.slice(-2000)}`)),
      45_000,
    );
    const collect = (chunk) => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/\S+)/);
      if (!match) return;
      clearTimeout(timer);
      resolve(match[1]);
    };
    app.stdout.on('data', collect);
    app.stderr.on('data', collect);
  });
  const browser = await puppeteer.connect({
    browserWSEndpoint: endpoint,
    defaultViewport: null,
  });
  const target = await browser.waitForTarget(
    (candidate) =>
      candidate.type() === 'page' && candidate.url().startsWith('file:'),
  );
  const page = await target.page();
  await (
    await page.createCDPSession()
  ).send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.waitForSelector('.inknote-shell');
  return {
    page,
    errors,
    async quit() {
      const closed = new Promise((resolve) => app.once('exit', resolve));
      await browser.close().catch(() => {});
      await Promise.race([closed, wait(8000)]);
      if (app.exitCode === null) app.kill();
    },
  };
}

const prose = 'texto que ocupa varias líneas al llegar al borde. '.repeat(6);
const body = [
  '# Inicio',
  '![foto](https://example.com/a.png)',
  `| a | b |\n| --- | --- |\n| ${'celda '.repeat(80)} | 2 |`,
  ...Array.from({ length: 150 }, (_, i) => `## Parte ${i}\n\n${i} ${prose}`),
].join('\n\n');
const firstVisibleLine = (page) =>
  page.evaluate(() => {
    const top = document
      .querySelector('.cm-scroller')
      .getBoundingClientRect().top;
    const line = [...document.querySelectorAll('.cm-line')].find(
      (element) =>
        // Blank lines all look alike and would prove nothing.
        element.textContent.trim() &&
        element.getBoundingClientRect().bottom > top + 1,
    );
    return {
      note: document.querySelector('.document-title-input').value,
      text: line.textContent.slice(0, 30),
      offset: Math.round(line.getBoundingClientRect().top - top),
    };
  });

let session = await launch();
try {
  let { page } = session;
  await page.evaluate(async (body) => {
    const { notes, preferences } = window.inkNote;
    for (let index = 0; index < 12; index++)
      await notes.create({
        title: `Nota ${index}`,
        body: '',
        metadata: {
          notebookId: null,
          status: 'none',
          tags: [`etiqueta-${index}`],
          isTemplate: false,
        },
      });
    await notes.create({ title: 'Lectura', body });
    await notes.create({ title: 'Reciente', body: 'otra' });
    await preferences.update({
      editorMode: 'edit',
      showToolbar: false,
      readableLineLength: true,
      readableWidth: 500,
      lineWrapping: 'cursor',
    });
  }, body);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.note-list-item');
  await page.$$eval('.note-list-item', (items) =>
    items.find((item) => item.textContent.includes('Lectura')).click(),
  );
  await page.waitForFunction(() =>
    document.querySelector('.cm-content')?.textContent.includes('# Inicio'),
  );
  await wait(300);

  const layout = await page.evaluate(() => {
    const box = (selector) =>
      document.querySelector(selector).getBoundingClientRect();
    const scroller = document.querySelector('.cm-scroller');
    return {
      gap: box('.cm-content').left - box('.cm-gutters').right,
      room: box('.cm-scroller').width,
      overflow: scroller.scrollWidth - scroller.clientWidth,
    };
  });
  assert.ok(layout.room > 560, 'The window must be wider than the text.');
  assert.ok(
    layout.gap < 4,
    `Text with a reading width starts at the left (gap ${layout.gap}).`,
  );
  assert.ok(layout.overflow <= 1, 'A wide table does not scroll the note.');

  await page.click('.cm-line');
  await page.keyboard.press('Home');
  await page.keyboard.down('Shift');
  await page.keyboard.press('End');
  await page.keyboard.up('Shift');
  await page.waitForSelector('.inknote-floating-format:not([hidden]) button');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await page.waitForSelector('.inknote-floating-image:not([hidden]) button');

  const firstTop = () =>
    page.$eval('.cm-line', (line) => line.getBoundingClientRect().top);
  const before = await firstTop();
  await page.keyboard.down(modifier);
  await page.keyboard.press('f');
  await page.keyboard.up(modifier);
  await page.waitForSelector('.cm-search');
  assert.equal(await firstTop(), before, 'The find card moves no text.');
  await page.type('.cm-search input[name="search"]', 'parte 14');
  await page.waitForFunction(
    () =>
      document.querySelector('.cm-search [role="status"]').textContent ===
      '1 de 11',
  );
  await page.keyboard.press('Escape');
  await page.waitForSelector('.cm-search', { hidden: true });

  const menuOverflow = (menu) =>
    page.$eval(menu, (element) => {
      const box = element.getBoundingClientRect();
      return [...element.querySelectorAll('button')].filter((button) => {
        const { left, right } = button.getBoundingClientRect();
        return left < box.left || right > box.right;
      }).length;
    });
  for (const menu of ['.editor-share', '.editor-more', '.sort-menu']) {
    await page.click(`${menu} > summary`);
    await page.waitForSelector(`${menu}[open] .popover button`);
    assert.equal(
      await menuOverflow(`${menu} .popover`),
      0,
      `The buttons of ${menu} stay inside the menu.`,
    );
    await page.screenshot({ path: path.join(profile, `menu${menu}.png`) });
    await page.click(`${menu} > summary`);
  }
  await page.click('.note-list-item[data-active="true"]', {
    button: 'right',
  });
  await page.waitForSelector('.context-menu button');
  assert.equal(await menuOverflow('.context-menu'), 0, 'Context menu fits.');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.context-menu', { hidden: true });

  await page.click('.sidebar-all-tags');
  await page.waitForSelector('.tag-browser[open]');
  assert.equal(
    (await page.$$('.tag-browser-list li')).length,
    12,
    'The tag browser lists every tag.',
  );
  await page.keyboard.press('Escape');

  await page.$eval('.cm-scroller', (element) => {
    element.scrollTop = element.scrollHeight * 0.6;
  });
  await wait(800);
  const left = await firstVisibleLine(page);
  assert.deepEqual(session.errors, []);
  await session.quit();

  session = await launch();
  page = session.page;
  await page.waitForSelector('.cm-line');
  await wait(1200);
  const back = await firstVisibleLine(page);
  assert.equal(back.note, left.note, 'InkNote reopens the same note.');
  assert.equal(back.text, left.text, 'InkNote reopens at the same line.');
  assert.ok(
    Math.abs(back.offset - left.offset) <= 6,
    `The line keeps its place: ${JSON.stringify({ left, back })}`,
  );
  assert.deepEqual(session.errors, []);
  console.log(`Daily use passed: reopened at «${back.text}». ${profile}`);
} finally {
  await session.quit();
}
