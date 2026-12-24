import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createDemo } from '../skills/video-demo/scripts/demo-lib.mjs';

const FAST = { holdMs: 300, scrollMs: 300 };
let demo;

before(async () => {
  demo = await createDemo({ autoStart: false });
});

after(() => demo.finish());

async function offerDownload(fileName, content) {
  await demo.page.setContent('<button>Descargar</button>');
  await demo.page.evaluate(
    ({ name, base64 }) => {
      document.querySelector('button').onclick = () => {
        const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
        const href = URL.createObjectURL(new Blob([bytes]));
        Object.assign(document.createElement('a'), { href, download: name }).click();
        URL.revokeObjectURL(href);
      };
    },
    { name: fileName, base64: content.toString('base64') }
  );
}

async function createTwoPagePdf() {
  await demo.page.setContent('<h1>Hoja uno</h1><h1 style="break-before: page">Hoja dos</h1>');
  return demo.page.pdf({ format: 'A4' });
}

test('muestra el contenido de cada hoja del PDF descargado y después lo quita', async () => {
  await offerDownload('acta.pdf', await createTwoPagePdf());
  const sheets = demo.page.locator('.vd-file-page');

  const showing = demo.showDownload('button', { ...FAST, pages: 5 });
  await sheets.first().waitFor();
  const sheetsWithText = await sheets.evaluateAll(
    (canvases) =>
      canvases.filter((canvas) => {
        const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
        const isDark = (_, i) => i % 4 === 0 && data[i] < 100;
        return data.some(isDark) && data[(canvas.width * (canvas.height - 20) + canvas.width / 2) * 4] > 240;
      }).length
  );
  const result = await showing;

  assert.equal(sheetsWithText, 2);
  assert.equal(result.pagesShown, 2);
  assert.equal(await sheets.count(), 0);
});

test('un formato que el navegador no puede mostrar no corta la demo', async () => {
  await offerDownload('planilla.xlsx', Buffer.from('contenido'));
  const result = await demo.showDownload('button', FAST);
  assert.equal(result.fileName, 'planilla.xlsx');
  assert.equal(result.rendered, false);
});

test('avisa si la descarga no es el PDF que dice ser', async () => {
  await offerDownload('acta.pdf', Buffer.from('{"error":"sin acta"}'));
  await assert.rejects(demo.showDownload('button', FAST), /no es un PDF válido/);
});

test('avisa si quedan hojas del PDF sin mostrar', async () => {
  await offerDownload('acta.pdf', await createTwoPagePdf());
  const result = await demo.showDownload('button', { ...FAST, pages: 1 });
  assert.equal(result.pagesShown, 1);
  assert.equal(result.truncated, true);
});
