import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../skills/video-demo/scripts/postprocess.mjs', import.meta.url));
const hasFfmpeg = ['ffmpeg', 'ffprobe'].every((bin) => spawnSync(bin, ['-version']).status === 0);

test('el zoom conserva la duración cuando los fps de captura y de salida difieren', { skip: !hasFfmpeg }, () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'video-demo-test-'));
  try {
    const input = path.join(workDir, 'raw.mp4');
    execFileSync('ffmpeg', ['-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=60:duration=2', '-pix_fmt', 'yuv420p', input], { stdio: 'pipe' });
    const keyframes = [{ t: 0.5, scale: 1.4, cx: 0.5, cy: 0.5, transitionMs: 300 }];
    fs.writeFileSync(path.join(workDir, 'raw.camera.json'), JSON.stringify({ keyframes }));

    const result = JSON.parse(
      execFileSync(process.execPath, [script, '--input', input, '--output', path.join(workDir, 'out'), '--fps', '30'], { encoding: 'utf8' })
    );

    assert.equal(result.zoomApplied, true);
    assert.ok(Math.abs(result.outputs[0].durationSec - 2) < 0.1, `duración: ${result.outputs[0].durationSec}`);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});
