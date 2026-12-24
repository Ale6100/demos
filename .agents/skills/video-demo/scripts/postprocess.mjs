import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { deflateSync } from 'node:zlib';

function hasBinary(bin) {
  try {
    execFileSync(bin, ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function probeVideo(filePath) {
  if (!hasBinary('ffprobe')) return null;
  try {
    const raw = execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height,codec_name,r_frame_rate:format=duration,size',
        '-of',
        'json',
        filePath,
      ],
      { encoding: 'utf8' }
    );
    const parsed = JSON.parse(raw);
    const stream = parsed.streams?.[0] || {};
    const format = parsed.format || {};
    return {
      width: stream.width ?? null,
      height: stream.height ?? null,
      codec: stream.codec_name ?? null,
      durationSec: format.duration ? Number(Number(format.duration).toFixed(2)) : null,
      bytes: fs.existsSync(filePath) ? fs.statSync(filePath).size : null,
    };
  } catch {
    return null;
  }
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function buildRoundedMaskPng(width, height, radius, destPath) {
  // Generamos un PNG en escala de grises (color type 0) con antialiasing en las esquinas
  // para no depender de librsvg ni evaluar geq cuadro por cuadro en ffmpeg.
  const stride = width + 1;
  const raw = Buffer.alloc(stride * height);
  const r = Math.max(1, radius);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * stride;
    raw[rowOffset] = 0;
    for (let x = 0; x < width; x++) {
      let alpha = 255;
      const cx = x < r ? r - 0.5 : x >= width - r ? width - r - 0.5 : null;
      const cy = y < r ? r - 0.5 : y >= height - r ? height - r - 0.5 : null;
      if (cx !== null && cy !== null) {
        const dist = Math.hypot(x - cx, y - cy);
        const coverage = Math.max(0, Math.min(1, r + 0.5 - dist));
        alpha = Math.round(coverage * 255);
      }
      raw[rowOffset + 1 + x] = alpha;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 0;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(destPath, png);
  return true;
}

function resolveScaledDimensions(sourceWidth, sourceHeight, maxWidth) {
  if (!sourceWidth || !sourceHeight) return { width: null, height: null };
  if (!maxWidth || sourceWidth <= maxWidth) {
    return {
      width: Math.floor(sourceWidth / 2) * 2,
      height: Math.floor(sourceHeight / 2) * 2,
    };
  }
  const width = Math.floor(maxWidth / 2) * 2;
  const height = Math.floor(((sourceHeight * width) / sourceWidth) / 2) * 2;
  return { width, height };
}

function buildZoompanFilter({ keyframes, trimStart = 0, targetW, targetH, fps }) {
  const sorted = [...keyframes].sort((a, b) => a.t - b.t);
  let prev = { scale: 1, cx: 0.5, cy: 0.5 };
  const zTerms = [];
  const xTerms = [];
  const yTerms = [];

  for (const kf of sorted) {
    const dur = Math.max(0.05, (kf.transitionMs ?? 450) / 1000);
    const t0 = Number((kf.t - trimStart).toFixed(4));
    const dz = kf.scale - prev.scale;
    const dcx = kf.cx - prev.cx;
    const dcy = kf.cy - prev.cy;
    const smoothTerm = `(st(0,clip((it-(${t0}))/${dur.toFixed(4)},0,1))*ld(0)*(3-2*ld(0)))`;

    if (Math.abs(dz) > 0.0001) {
      zTerms.push(`${dz >= 0 ? '+' : ''}${dz.toFixed(4)}*${smoothTerm}`);
    }
    if (Math.abs(dcx) > 0.0001) {
      xTerms.push(`${dcx >= 0 ? '+' : ''}${dcx.toFixed(4)}*${smoothTerm}`);
    }
    if (Math.abs(dcy) > 0.0001) {
      yTerms.push(`${dcy >= 0 ? '+' : ''}${dcy.toFixed(4)}*${smoothTerm}`);
    }

    prev = { scale: kf.scale, cx: kf.cx, cy: kf.cy };
  }

  const zExpr = zTerms.length ? `max(1,1${zTerms.join('')})` : '1';
  const cxExpr = xTerms.length ? `0.5${xTerms.join('')}` : '0.5';
  const cyExpr = yTerms.length ? `0.5${yTerms.join('')}` : '0.5';
  const xExpr = `clip((${cxExpr})*iw-(iw/zoom)/2,0,iw-iw/zoom)`;
  const yExpr = `clip((${cyExpr})*ih-(ih/zoom)/2,0,ih-ih/zoom)`;

  return `zoompan=z='${zExpr}':x='${xExpr}':y='${yExpr}':d=1:s=${targetW}x${targetH}:fps=${fps}`;
}

function buildBaseFilterChain({ speed, fps, frame, maxWidth, sourceWidth, sourceHeight, maskPath, cameraData, trimStart }) {
  const filters = [];
  const scaled = resolveScaledDimensions(sourceWidth, sourceHeight, maxWidth);
  const hasZoom = Boolean(cameraData?.keyframes?.length && scaled.width && scaled.height);

  if (hasZoom) {
    // zoompan emite un cuadro por cada cuadro de entrada: si los fps difieren, cambia la duración.
    filters.push(`fps=${fps}`);
    filters.push(
      buildZoompanFilter({
        keyframes: cameraData.keyframes,
        trimStart: trimStart || 0,
        targetW: scaled.width,
        targetH: scaled.height,
        fps,
      })
    );
    if (speed && speed !== 1) {
      filters.push(`setpts=PTS/${speed}`);
      filters.push(`fps=${fps}`);
    }
  } else {
    if (speed && speed !== 1) {
      filters.push(`setpts=PTS/${speed}`);
    }
    filters.push(`fps=${fps}`);
    if (maxWidth && sourceWidth && sourceWidth > maxWidth && scaled.width && scaled.height) {
      filters.push(`scale=${scaled.width}:${scaled.height}:flags=lanczos`);
    }
  }

  if (frame && scaled.width && scaled.height) {
    const padX = Math.max(36, Math.round(scaled.width * 0.045));
    const padY = Math.max(36, Math.round(scaled.height * 0.06));
    const canvasW = Math.floor((scaled.width + padX * 2) / 2) * 2;
    const canvasH = Math.floor((scaled.height + padY * 2) / 2) * 2;
    const radius = 14;

    if (maskPath && buildRoundedMaskPng(scaled.width, scaled.height, radius, maskPath)) {
      return {
        useComplex: true,
        filterComplex: [
          `color=c=#0f172a:s=${canvasW}x${canvasH}:r=${fps}[bg]`,
          `[0:v]${filters.join(',')},scale=trunc(iw/2)*2:trunc(ih/2)*2,format=rgba[fg]`,
          `[1:v]format=gray[alpha]`,
          `[fg][alpha]alphamerge[rounded]`,
          `[bg][rounded]overlay=(W-w)/2:(H-h)/2:shortest=1,scale=trunc(iw/2)*2:trunc(ih/2)*2[vout]`,
        ].join(';'),
        extraInputs: ['-i', maskPath],
      };
    }

    filters.push(`pad=${canvasW}:${canvasH}:(ow-iw)/2:(oh-ih)/2:#0f172a`);
  }

  filters.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');
  return { useComplex: false, vf: filters.join(','), extraInputs: [] };
}

function buildTrimArgs(trimStart, trimEnd) {
  const args = [];
  if (trimStart !== undefined) args.push('-ss', String(trimStart));
  if (trimEnd !== undefined) args.push('-to', String(trimEnd));
  return args;
}

function resolveOutputPaths(outputArg, format) {
  const ext = path.extname(outputArg).toLowerCase();
  const base = ext === '.mp4' || ext === '.gif' || ext === '.webm'
    ? outputArg.slice(0, -ext.length)
    : outputArg;

  return {
    mp4: format === 'mp4' || format === 'both' ? `${base}.mp4` : null,
    gif: format === 'gif' || format === 'both' ? `${base}.gif` : null,
    base,
  };
}

function renderMp4(inputPath, outputPath, opts, probe) {
  const maskPath = opts.frame ? path.join(opts.tempDir, 'mask.png') : null;
  const chain = buildBaseFilterChain({
    speed: opts.speed,
    fps: opts.fps,
    frame: opts.frame,
    maxWidth: opts.maxWidth,
    sourceWidth: probe?.width,
    sourceHeight: probe?.height,
    maskPath,
    cameraData: opts.cameraData,
    trimStart: opts.trimStart,
  });

  const args = [
    '-y',
    ...buildTrimArgs(opts.trimStart, opts.trimEnd),
    '-i',
    inputPath,
    ...chain.extraInputs,
  ];

  if (chain.useComplex) {
    args.push('-filter_complex', chain.filterComplex, '-map', '[vout]');
  } else {
    args.push('-vf', chain.vf);
  }

  args.push(
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    String(opts.crf ?? 19),
    '-preset',
    opts.preset || 'medium',
    '-movflags',
    '+faststart',
    '-an',
    outputPath
  );

  execFileSync('ffmpeg', args, { stdio: 'pipe' });
}

function renderGif(inputPath, outputPath, opts) {
  const palettePath = path.join(opts.tempDir, 'palette.png');
  const filters = [];
  if (opts.speed && opts.speed !== 1) filters.push(`setpts=PTS/${opts.speed}`);
  filters.push(`fps=${opts.gifFps}`);
  filters.push(`scale=min(iw\\,${opts.gifWidth}):-1:flags=lanczos`);

  const baseVf = filters.join(',');
  const trimArgs = buildTrimArgs(opts.trimStart, opts.trimEnd);

  execFileSync(
    'ffmpeg',
    ['-y', ...trimArgs, '-i', inputPath, '-vf', `${baseVf},palettegen=stats_mode=diff`, palettePath],
    { stdio: 'pipe' }
  );

  execFileSync(
    'ffmpeg',
    [
      '-y',
      ...trimArgs,
      '-i',
      inputPath,
      '-i',
      palettePath,
      '-lavfi',
      `${baseVf} [x]; [x][1:v] paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle`,
      outputPath,
    ],
    { stdio: 'pipe' }
  );
}

function renderContactSheets(videoPath, destPath, tempDir) {
  const sheetsDir = path.join(tempDir, 'sheets');
  fs.mkdirSync(sheetsDir);
  const frames = 'fps=1,scale=480:-1';
  const timestamp = "drawtext=text='%{pts\\:hms}':x=8:y=8:fontsize=16:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=4";
  const tile = 'tile=4x4:padding=4:color=#0f172a';
  const render = (filters) =>
    execFileSync('ffmpeg', ['-y', '-i', videoPath, '-vf', filters.join(','), path.join(sheetsDir, '%03d.png')], { stdio: 'pipe' });

  try {
    render([frames, timestamp, tile]);
  } catch {
    render([frames, tile]);
  }

  const { dir, name } = path.parse(destPath);
  return fs.readdirSync(sheetsDir).sort().map((sheet, index) => {
    const sheetPath = path.join(dir, `${name}-${index + 1}.png`);
    fs.copyFileSync(path.join(sheetsDir, sheet), sheetPath);
    return sheetPath;
  });
}

function resolveCameraData(inputPath, cameraFlag, noZoomFlag) {
  if (noZoomFlag) return null;

  let cameraPath = null;
  if (cameraFlag) {
    cameraPath = path.resolve(cameraFlag);
    if (!fs.existsSync(cameraPath)) {
      throw new Error(`No existe el archivo de cámara indicado: ${cameraPath}`);
    }
  } else {
    const ext = path.extname(inputPath);
    const candidate = `${ext ? inputPath.slice(0, -ext.length) : inputPath}.camera.json`;
    if (fs.existsSync(candidate)) {
      cameraPath = candidate;
    }
  }

  if (!cameraPath) return null;
  const parsed = JSON.parse(fs.readFileSync(cameraPath, 'utf8'));
  return parsed?.keyframes?.length ? parsed : null;
}

function main() {
  const { values } = parseArgs({
    options: {
      input: { type: 'string' },
      output: { type: 'string' },
      format: { type: 'string', default: 'both' },
      fps: { type: 'string', default: '30' },
      'max-width': { type: 'string' },
      'gif-fps': { type: 'string', default: '15' },
      'gif-width': { type: 'string', default: '960' },
      'trim-start': { type: 'string' },
      'trim-end': { type: 'string' },
      speed: { type: 'string' },
      frame: { type: 'boolean', default: false },
      camera: { type: 'string' },
      'no-zoom': { type: 'boolean', default: false },
      'contact-sheet': { type: 'string' },
    },
  });

  if (!values.input || !values.output) {
    console.error('Uso: node postprocess.mjs --input <video> --output <ruta> [--format mp4|gif|both] [--fps 30] [--max-width px] [--gif-fps 15] [--gif-width 960] [--trim-start seg] [--trim-end seg] [--speed factor] [--frame] [--camera archivo.camera.json] [--no-zoom] [--contact-sheet ruta.png]');
    process.exit(1);
  }

  const inputPath = path.resolve(values.input);
  if (!fs.existsSync(inputPath)) {
    console.error(`No existe el archivo de entrada: ${inputPath}`);
    process.exit(1);
  }

  const format = values.format.toLowerCase();
  if (!['mp4', 'gif', 'both'].includes(format)) {
    console.error(`Formato inválido "${values.format}". Usá mp4, gif o both.`);
    process.exit(1);
  }

  if (!hasBinary('ffmpeg')) {
    const ext = path.extname(inputPath) || '.webm';
    const fallbackOut = path.resolve(values.output).replace(/\.(mp4|gif|webm)$/i, '') + ext;
    fs.mkdirSync(path.dirname(fallbackOut), { recursive: true });
    fs.copyFileSync(inputPath, fallbackOut);
    console.log(
      JSON.stringify(
        {
          status: 'fallback_raw',
          ffmpegAvailable: false,
          warning: 'ffmpeg no está instalado en PATH; se entregó la captura original sin recodificar.',
          outputs: [{ format: ext.slice(1), path: fallbackOut, bytes: fs.statSync(fallbackOut).size }],
        },
        null,
        2
      )
    );
    return;
  }

  const sourceProbe = probeVideo(inputPath);
  const paths = resolveOutputPaths(path.resolve(values.output), format);
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'video-demo-ff-'));
  const cameraData = resolveCameraData(inputPath, values.camera, Boolean(values['no-zoom']));

  const opts = {
    fps: Number(values.fps) || 30,
    maxWidth: values['max-width'] !== undefined ? Number(values['max-width']) : undefined,
    gifFps: Number(values['gif-fps']) || 15,
    gifWidth: Number(values['gif-width']) || 960,
    trimStart: values['trim-start'] !== undefined ? Number(values['trim-start']) : undefined,
    trimEnd: values['trim-end'] !== undefined ? Number(values['trim-end']) : undefined,
    speed: values.speed !== undefined ? Number(values.speed) : 1,
    frame: Boolean(values.frame),
    cameraData,
    tempDir,
  };

  const outputs = [];
  try {
    if (paths.mp4) {
      fs.mkdirSync(path.dirname(paths.mp4), { recursive: true });
      renderMp4(inputPath, paths.mp4, opts, sourceProbe);
      outputs.push({ format: 'mp4', path: paths.mp4, ...(probeVideo(paths.mp4) || { bytes: fs.statSync(paths.mp4).size }) });
    }

    if (paths.gif) {
      fs.mkdirSync(path.dirname(paths.gif), { recursive: true });
      let gifSource = inputPath;
      let gifOpts = opts;

      if (paths.mp4) {
        gifSource = paths.mp4;
        gifOpts = { ...opts, trimStart: undefined, trimEnd: undefined, speed: 1 };
      } else if (opts.frame || opts.cameraData) {
        const tempMp4 = path.join(tempDir, 'intermediate.mp4');
        renderMp4(inputPath, tempMp4, { ...opts, preset: 'ultrafast', crf: 14 }, sourceProbe);
        gifSource = tempMp4;
        gifOpts = { ...opts, trimStart: undefined, trimEnd: undefined, speed: 1 };
      }

      renderGif(gifSource, paths.gif, gifOpts);
      outputs.push({ format: 'gif', path: paths.gif, ...(probeVideo(paths.gif) || { bytes: fs.statSync(paths.gif).size }) });
    }

    let contactSheets = [];
    if (values['contact-sheet']) {
      const contactSheetPath = path.resolve(values['contact-sheet']);
      fs.mkdirSync(path.dirname(contactSheetPath), { recursive: true });
      contactSheets = renderContactSheets(paths.mp4 || paths.gif || inputPath, contactSheetPath, tempDir);
    }

    console.log(
      JSON.stringify(
        {
          status: 'ok',
          ffmpegAvailable: true,
          zoomApplied: Boolean(cameraData?.keyframes?.length),
          source: sourceProbe,
          outputs,
          contactSheets,
        },
        null,
        2
      )
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main();
