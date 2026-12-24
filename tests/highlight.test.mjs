import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDemo } from '../skills/video-demo/scripts/demo-lib.mjs';

let demo;

before(async () => {
  demo = await createDemo({ autoStart: false });
});

after(() => demo.finish());

test('el recuadro sigue al elemento cuando la página scrollea', async () => {
  await demo.page.setContent('<div style="height: 2000px; padding-top: 300px"><p id="target">Resultado</p></div>');
  await demo.highlight('#target', { durationMs: 5000, padding: 0 });
  await demo.scrollBy(150);

  const target = await demo.page.locator('#target').boundingBox();
  const highlight = await demo.page.locator('.vd-highlight').boundingBox();
  assert.ok(Math.abs(target.y - highlight.y) <= 2, `elemento en ${target.y}, recuadro en ${highlight.y}`);
});

test('el recuadro se oculta si el elemento sale de su contenedor con scroll', async () => {
  await demo.page.setContent(
    '<div id="box" style="height: 200px; overflow-y: auto"><p id="target">Resultado</p><div style="height: 900px"></div></div>'
  );
  await demo.highlight('#target', { durationMs: 5000 });
  const highlight = demo.page.locator('.vd-highlight');
  await highlight.waitFor({ state: 'visible' });
  await demo.scrollBy(500, { container: '#box' });
  await highlight.waitFor({ state: 'hidden', timeout: 2000 });
});
