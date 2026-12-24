import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createDemo } from '../skills/video-demo/scripts/demo-lib.mjs';

const hasFfmpeg = ['ffmpeg', 'ffprobe'].every((bin) => spawnSync(bin, ['-version']).status === 0);
const PREPARATION_MS = 2500;

let server;
let baseUrl;
let workDir;

before(async () => {
  workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'video-demo-test-'));
  server = http.createServer((req, res) => {
    const color = req.url === '/red' ? 'red' : 'blue';
    res
      .writeHead(200, { 'Content-Type': 'text/html', 'Content-Security-Policy': "default-src 'none'; style-src 'self'" })
      .end(`<!doctype html><body bgcolor="${color}">`);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
  fs.rmSync(workDir, { recursive: true, force: true });
});

function readFrameColors(videoPath) {
  const pixels = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-i', videoPath, '-vf', 'crop=20:20:20:20,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    { maxBuffer: 1024 * 1024 * 16 }
  );
  return Array.from({ length: pixels.length / 3 }, (_, i) => {
    const [red, green, blue] = pixels.subarray(i * 3, i * 3 + 3);
    if (red > 200 && green < 60 && blue < 60) return 'red';
    if (blue > 200 && red < 60 && green < 60) return 'blue';
    return 'other';
  });
}

test('sin configurar nada, el video empieza con la primera página ya visible', { skip: !hasFfmpeg }, async () => {
  const demo = await createDemo({ outputPath: path.join(workDir, 'start.mp4') });
  let result;
  try {
    await demo.goto(`${baseUrl}/red`);
  } finally {
    result = await demo.finish();
  }
  assert.equal(readFrameColors(result.videoPath)[0], 'red');
  assert.deepEqual(result.warnings, []);
});

test('la preparación de una transición queda fuera del video', { skip: !hasFfmpeg }, async () => {
  const demo = await createDemo({ outputPath: path.join(workDir, 'transition.mp4') });
  let result;
  const startedAt = Date.now();
  try {
    await demo.goto(`${baseUrl}/red`);
    await demo.pause(500);
    await demo.transition(
      'Al año siguiente',
      async () => {
        await demo.goto(`${baseUrl}/red`);
        await demo.pause(PREPARATION_MS);
        await demo.page.setContent('<a href="data:text/plain,acta" download="acta.txt">Descargar</a>');
        await demo.showDownload('a', { holdMs: 300 });
        await demo.goto(`${baseUrl}/blue`);
      },
      { holdMs: 800 }
    );
    await demo.pause(500);
  } finally {
    result = await demo.finish();
  }
  const elapsedSec = (Date.now() - startedAt) / 1000;
  const frames = readFrameColors(result.videoPath);
  const scenes = frames.filter((color, i) => color !== frames[i - 1]);

  assert.deepEqual(scenes, ['red', 'other', 'blue']);
  assert.ok(frames.length / 30 < elapsedSec - PREPARATION_MS / 1000, `el video dura ${frames.length / 30} s`);
  assert.deepEqual(result.warnings, []);
});

test('avisa si el video salta de pantalla sin explicarlo', { skip: !hasFfmpeg }, async () => {
  const demo = await createDemo({ outputPath: path.join(workDir, 'jump.mp4'), autoStart: false });
  let result;
  try {
    await demo.goto(`${baseUrl}/red`);
    await demo.startRecording();
    await demo.goto(`${baseUrl}/blue`);
  } finally {
    result = await demo.finish();
  }
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /\/blue/);
});

test('avisa si no se grabó nada', async () => {
  const demo = await createDemo({ autoStart: false });
  await demo.goto(`${baseUrl}/red`);
  const result = await demo.finish();
  assert.equal(result.videoPath, null);
  assert.equal(result.warnings.length, 1);
});

test('el cursor y los subtítulos conservan sus estilos con una CSP restrictiva', async () => {
  const demo = await createDemo({ autoStart: false });
  try {
    await demo.goto(`${baseUrl}/red`);
    await demo.caption('Subtítulo');
    const position = await demo.page.locator('.vd-caption').evaluate((el) => getComputedStyle(el).position);
    assert.equal(position, 'fixed');
  } finally {
    await demo.finish();
  }
});

test('la placa de una transición no se mueve si la página nueva no tiene barra de scroll', async () => {
  const demo = await createDemo({ autoStart: false });
  const card = demo.page.locator('.vd-transition');
  const readTextRects = () =>
    card.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return Array.from(range.getClientRects(), ({ x, y, width, height }) => ({ x, y, width, height }));
    });
  try {
    await demo.page.setContent('<div style="height: 3000px"></div>');
    let withScrollbar;
    const transition = demo.transition(
      'Meses después, en una nueva declaración con el acta vigente',
      async () => {
        withScrollbar = await readTextRects();
        await demo.goto(`${baseUrl}/blue`);
      },
      { holdMs: 300 }
    );
    await demo.page.waitForURL('**/blue');
    await card.waitFor();
    const withoutScrollbar = await readTextRects();
    await transition;
    assert.deepEqual(withoutScrollbar, withScrollbar);
  } finally {
    await demo.finish();
  }
});
