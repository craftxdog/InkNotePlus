// Real Inkdrop catalog plugins in the packaged app (needs the network): the
// catalog shows only Inkdrop 6 plugins, the prioritised plugins install and
// run, mermaid's full screen covers the window, and Preferences lists them.
// Run: node scripts/smoke-plugins.mjs [--binary=<path to InkNote>]
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const puppeteer = require('puppeteer-core');
const metadata = JSON.parse(
  await readFile(path.join(root, 'package.json'), 'utf8'),
);
const binary =
  process.argv
    .find((argument) => argument.startsWith('--binary='))
    ?.slice('--binary='.length) ??
  path.join(
    root,
    'out',
    `${metadata.productName}-${process.platform}-${process.arch}`,
    `${metadata.productName}.app`,
    'Contents',
    'MacOS',
    metadata.productName,
  );
const profile = await mkdtemp(path.join(tmpdir(), 'inknote-plugins-smoke-'));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const plugins = [
  'narrow-note',
  'narrow-book',
  'narrow-tag',
  'mermaid',
  'transparency',
];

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
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    };
    app.stdout.on('data', collect);
    app.stderr.on('data', collect);
  });
  const browser = await puppeteer.connect({
    browserWSEndpoint: endpoint,
    defaultViewport: null,
    protocolTimeout: 300_000,
  });
  let page;
  for (let attempt = 0; attempt < 80 && !page; attempt++) {
    page = (await browser.pages()).find(
      (candidate) => !candidate.url().startsWith('devtools'),
    );
    if (!page) await wait(250);
  }
  await page.waitForSelector('.pane--sidebar', { timeout: 30_000 });
  await page.setViewport({ width: 1400, height: 900 });
  return {
    page,
    close() {
      browser.disconnect();
      app.kill('SIGTERM');
    },
  };
}

const dispatch = (page, command) =>
  page.evaluate(
    (command) => window.inkdrop.commands.dispatch(document.body, command),
    command,
  );
const selected = (page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '.pane--sidebar [aria-current="page"], .pane--sidebar [data-active="true"]',
      ),
    ]
      .map((element) => element.textContent)
      .join(' '),
  );

let session = await launch();
try {
  const { page } = session;
  const catalog = await page.evaluate(() => window.inkNote.plugins.browse({}));
  assert.equal(catalog.ok, true, 'The Inkdrop catalog must answer');
  const names = catalog.data.map((row) => row.name);
  assert.ok(names.includes('vim'), 'Inkdrop 6 plugins are listed');
  assert.ok(!names.includes('table-editor'), 'Inkdrop 5 plugins are hidden');
  const old = await page.evaluate(() =>
    window.inkNote.plugins.installFromCatalog('table-editor'),
  );
  assert.equal(old.ok && old.data.ok, false, 'Inkdrop 5 plugins are refused');
  for (const name of plugins) {
    const result = await page.evaluate(
      (name) => window.inkNote.plugins.installFromCatalog(name),
      name,
    );
    assert.ok(result.ok && result.data.ok, `${name} installs`);
  }
  await page.evaluate(async (plugins) => {
    const book = await window.inkNote.library.createNotebook({
      name: 'Proyectos',
    });
    await window.inkNote.notes.create({
      title: 'Tareas',
      body: '- [ ] comprar pan',
    });
    await window.inkNote.notes.create({
      title: 'Diagrama',
      body: '# Flujo\n\n```mermaid\ngraph TD\n  A[Inicio] --> B[Fin]\n```\n',
      metadata: {
        notebookId: book.ok ? book.data.id : null,
        status: 'none',
        tags: ['Idea'],
        isTemplate: false,
      },
    });
    await window.inkNote.preferences.update({
      enabledPlugins: plugins,
      editorMode: 'split',
      theme: 'inknote-dark',
      followSystemTheme: false,
    });
  }, plugins);
} finally {
  session.close();
}
await wait(2000);

session = await launch();
try {
  const { page } = session;
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.reload();
  await page.waitForSelector('.pane--sidebar');
  await wait(4000);

  await dispatch(page, 'narrow-note:open');
  await page.waitForSelector('.modal-container .narrow-note-dialog');
  // The plugin focuses its input and loads its list shortly after opening.
  await wait(1200);
  await page.keyboard.type('Tareas');
  await wait(800);
  await page.keyboard.press('Enter');
  await wait(1200);
  assert.equal(
    await page.evaluate(
      () => document.querySelector('.document-title-input')?.value,
    ),
    'Tareas',
    'narrow-note opens the chosen note',
  );

  await dispatch(page, 'narrow-tag:open');
  await page.waitForSelector('.modal-container .narrow-tag-dialog');
  // The plugin focuses its input and loads its list shortly after opening.
  await wait(1200);
  await page.keyboard.type('Idea');
  await wait(500);
  await page.keyboard.press('Enter');
  await wait(2000);
  assert.match(await selected(page), /Idea/, 'narrow-tag filters by the tag');

  await dispatch(page, 'narrow-book:open');
  await page.waitForSelector('.modal-container .narrow-book-dialog');
  // The plugin focuses its input and loads its list shortly after opening.
  await wait(1200);
  await page.keyboard.type('Proyectos');
  await wait(500);
  await page.keyboard.press('Enter');
  await wait(2000);
  assert.match(
    await selected(page),
    /Proyectos/,
    'narrow-book opens the notebook',
  );

  await page.$$eval('.note-list-item', (rows) =>
    rows.find((row) => row.textContent.includes('Diagrama'))?.click(),
  );
  await page.waitForSelector('.mde-preview .plugin-code-block svg', {
    timeout: 20_000,
  });
  const openFullScreen = async () => {
    await page.evaluate(() =>
      document
        .querySelector(
          '.mde-preview .plugin-code-block button[title="Full screen"]',
        )
        .click(),
    );
    await page.waitForSelector('.modal-container.mermaid-fullscreen svg');
  };
  await openFullScreen();
  const box = await page.evaluate(() =>
    document
      .querySelector('.mermaid-fullscreen .modal-content')
      .getBoundingClientRect()
      .toJSON(),
  );
  assert.deepEqual(
    [box.x, box.y, box.width, box.height],
    [0, 0, 1400, 900],
    'mermaid full screen covers the whole window',
  );
  // Real pointer input, not programmatic clicks: the view sat visibly on top
  // but let every click through to the app underneath.
  assert.ok(
    await page.evaluate(() =>
      document
        .querySelector('.mermaid-fullscreen')
        .contains(document.elementFromPoint(700, 450)),
    ),
    'the full screen view receives the pointer',
  );
  await page.mouse.move(700, 450);
  await page.mouse.down();
  await page.mouse.move(760, 480, { steps: 6 });
  await page.mouse.up();
  const close = await page.$('.mermaid-fullscreen .close-button');
  const closeBox = await close.boundingBox();
  await page.mouse.click(
    closeBox.x + closeBox.width / 2,
    closeBox.y + closeBox.height / 2,
  );
  await wait(500);
  assert.equal(
    await page.evaluate(() => !!document.querySelector('.mermaid-fullscreen')),
    false,
    'the close button closes the full screen view',
  );
  await openFullScreen();
  await page.keyboard.press('Escape');
  await wait(500);
  assert.equal(
    await page.evaluate(() => !!document.querySelector('.mermaid-fullscreen')),
    false,
    'Escape closes the full screen view',
  );
  assert.ok(
    await page.evaluate(() => !!document.querySelector('.inknote-shell')),
    'The app stays on screen after the full screen view',
  );

  const toggle = await page.$('.editor-toolbar .mde-toolbar-item');
  assert.ok(toggle, 'transparency adds its editor toolbar button');
  await toggle.click();
  await wait(800);
  assert.ok(
    await page.evaluate(
      () =>
        !!document.querySelector('.editor-toolbar .mde-toolbar-item.active'),
    ),
    'transparency turns on',
  );

  await page.click('button[aria-label="Preferencias"]');
  await page.waitForSelector('[role="tab"]');
  await page.evaluate(() =>
    [...document.querySelectorAll('[role="tab"]')]
      .find((tab) => tab.textContent.trim() === 'Plugins')
      .click(),
  );
  await page.waitForSelector('article.preferences-card');
  const cards = await page.$$eval('article.preferences-card', (cards) =>
    cards.map((card) => ({
      name: card.getAttribute('aria-label'),
      on: card.querySelector('[role="switch"]').checked,
      error: card.querySelector('[role="alert"]')?.textContent ?? null,
    })),
  );
  for (const name of plugins) {
    const card = cards.find((item) => item.name === name);
    assert.ok(card?.on, `${name} is listed and on in Preferences`);
    assert.equal(card.error, null, `${name} runs without errors`);
  }
  assert.deepEqual(errors, [], 'No uncaught page errors');
  console.log(
    `Plugins smoke passed: ${plugins.length} catalog plugins installed and used.`,
  );
} finally {
  session.close();
}
