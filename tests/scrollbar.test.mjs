import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDemo } from '../skills/video-demo/scripts/demo-lib.mjs';

test('las barras de scroll de la página se ven en la grabación', async () => {
  const demo = await createDemo({ autoStart: false });
  try {
    await demo.page.setContent('<div id="box" style="height:100px;overflow-y:scroll"><p style="height:500px"></p></div>');
    const scrollbarWidth = await demo.page.locator('#box').evaluate((el) => el.offsetWidth - el.clientWidth);
    assert.ok(scrollbarWidth > 0);
  } finally {
    await demo.finish();
  }
});
