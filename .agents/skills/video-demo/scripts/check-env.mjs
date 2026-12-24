import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

function checkCommand(bin, args = ['-version']) {
  try {
    const out = execFileSync(bin, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return { found: true, firstLine: out.split(/\r?\n/)[0]?.trim() || '' };
  } catch {
    return { found: false, firstLine: null };
  }
}

function detectPlaywright() {
  const cacheDir = process.env.VIDEO_DEMO_CACHE_DIR || path.join(os.homedir(), '.cache', 'video-demo');
  const roots = [
    { source: 'project', base: path.join(process.cwd(), 'package.json') },
    { source: 'cache', base: path.join(cacheDir, 'package.json') },
  ];

  for (const root of roots) {
    const req = createRequire(root.base);
    for (const pkgName of ['playwright-core', 'playwright']) {
      try {
        const pkgJsonPath = req.resolve(`${pkgName}/package.json`);
        const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
        return {
          found: true,
          source: root.source,
          packageName: pkgName,
          version: pkg.version || null,
          cacheDir,
        };
      } catch {}
    }
  }

  return { found: false, source: null, packageName: null, version: null, cacheDir };
}

function detectBrowser(playwrightInfo) {
  const envBrowser = process.env.VIDEO_DEMO_BROWSER;
  if (envBrowser && fs.existsSync(envBrowser)) {
    return { found: true, channel: 'custom', path: envBrowser };
  }

  if (process.platform === 'win32') {
    const candidates = [
      { channel: 'chrome', path: path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe') },
      { channel: 'chrome', path: path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe') },
      { channel: 'chrome', path: path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe') },
      { channel: 'msedge', path: path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
      { channel: 'msedge', path: path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
    ];
    for (const c of candidates) {
      if (c.path && fs.existsSync(c.path)) return { found: true, ...c };
    }
  } else if (process.platform === 'darwin') {
    const candidates = [
      { channel: 'chrome', path: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' },
      { channel: 'msedge', path: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge' },
    ];
    for (const c of candidates) {
      if (fs.existsSync(c.path)) return { found: true, ...c };
    }
  } else {
    for (const [channel, bin] of [
      ['chrome', 'google-chrome'],
      ['chromium', 'chromium'],
      ['chromium', 'chromium-browser'],
      ['msedge', 'microsoft-edge'],
    ]) {
      const check = checkCommand('which', [bin]);
      if (check.found && check.firstLine) {
        return { found: true, channel, path: check.firstLine };
      }
    }
  }

  if (playwrightInfo.found) {
    try {
      const base = playwrightInfo.source === 'project'
        ? path.join(process.cwd(), 'package.json')
        : path.join(playwrightInfo.cacheDir, 'package.json');
      const pw = createRequire(base)(playwrightInfo.packageName);
      const execPath = pw.chromium?.executablePath?.();
      if (execPath && fs.existsSync(execPath)) {
        return { found: true, channel: 'playwright-chromium', path: execPath };
      }
    } catch {}
  }

  return { found: false, channel: null, path: null };
}

function main() {
  const major = Number(process.versions.node.split('.')[0]);
  const node = { version: process.versions.node, major, ok: major >= 20 };
  const playwright = detectPlaywright();
  const browser = detectBrowser(playwright);
  const ffmpegCheck = checkCommand('ffmpeg');
  const ffprobeCheck = checkCommand('ffprobe');

  const installCommand = !playwright.found
    ? process.platform === 'win32'
      ? `New-Item -ItemType Directory -Force "${playwright.cacheDir}" | Out-Null; $env:PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD='1'; npm install --prefix "${playwright.cacheDir}" playwright-core`
      : `mkdir -p "${playwright.cacheDir}" && PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --prefix "${playwright.cacheDir}" playwright-core`
    : null;

  console.log(
    JSON.stringify(
      {
        ready: Boolean(node.ok && playwright.found && browser.found),
        platform: process.platform,
        node,
        playwright,
        browser,
        ffmpeg: { found: ffmpegCheck.found, version: ffmpegCheck.firstLine },
        ffprobe: { found: ffprobeCheck.found },
        installCommand,
      },
      null,
      2
    )
  );
}

main();
