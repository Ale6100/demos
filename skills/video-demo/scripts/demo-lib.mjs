import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const VIEWPORT_PRESETS = {
  desktop: { width: 1280, height: 720, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
  'desktop-lg': { width: 1440, height: 900, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
  'desktop-hd': { width: 1280, height: 720, isMobile: false, hasTouch: false, deviceScaleFactor: 2 },
  mobile: { width: 390, height: 844, isMobile: true, hasTouch: false, deviceScaleFactor: 1 },
};

const OVERLAY_INIT_SCRIPT = (initConfig) => {
  if (window.__videoDemoOverlayInstalled) return;
  window.__videoDemoOverlayInstalled = true;

  const STATE_KEY = '__videoDemoState';
  const state = (window[STATE_KEY] = window[STATE_KEY] || {
    x: initConfig?.x ?? 640,
    y: initConfig?.y ?? 360,
    kind: 'default',
    pointerMode: initConfig?.pointerMode || 'cursor',
    caption: '',
    captionPosition: initConfig?.captionPosition || 'bottom',
    captionSuppressed: false,
    visible: false,
    pressed: false,
  });

  let host = null;
  let shadow = null;
  let cursorEl = null;
  let captionEl = null;
  let keyHudEl = null;
  let layerEl = null;
  let touchIdleTimer = null;
  let fileEl = null;
  let transitionEl = null;
  let keyHudTimer = null;

  const CURSOR_SVGS = {
    default: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M5.5 3.2L18.8 11.4L12.1 13.1L9.2 19.6L5.5 3.2Z" fill="#0F172A" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
    pointer: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M9.5 4.5C9.5 3.67 10.17 3 11 3C11.83 3 12.5 3.67 12.5 4.5V10.2C12.88 9.95 13.34 9.8 13.85 9.8C14.8 9.8 15.6 10.42 15.88 11.27C16.24 11.08 16.65 10.97 17.1 10.97C18.43 10.97 19.5 12.04 19.5 13.37V15.5C19.5 18.81 16.81 21.5 13.5 21.5H11.8C9.85 21.5 8.15 20.42 7.28 18.7L5.2 14.6C4.83 13.86 5.13 12.96 5.87 12.59C6.53 12.26 7.33 12.46 7.77 13.05L9.5 15.3V4.5Z" fill="#0F172A" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
    text: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M9 5H15M9 19H15M12 5V19" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round"/><path d="M9 5H15M9 19H15M12 5V19" stroke="#0F172A" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  };

  const CURSOR_OFFSETS = {
    default: { x: 5, y: 3 },
    pointer: { x: 10, y: 3 },
    text: { x: 12, y: 12 },
  };

  function promoteTopLayer() {
    if (!host || !host.isConnected) return;
    if (typeof host.showPopover === 'function') {
      try {
        if (host.matches(':popover-open')) {
          host.hidePopover();
        }
        host.showPopover();
      } catch {}
    }
  }

  function ensureOverlay() {
    const root = document.documentElement || document.body;
    if (!root) return false;

    if (host && host.isConnected) {
      return true;
    }

    host = document.createElement('div');
    host.setAttribute('data-video-demo-overlay', 'true');
    host.setAttribute('popover', 'manual');
    host.style.cssText = [
      'position: fixed',
      'inset: 0',
      'width: 100vw',
      'height: 100vh',
      'margin: 0',
      'padding: 0',
      'border: 0',
      'background: transparent',
      'overflow: visible',
      'pointer-events: none',
      'z-index: 2147483647',
    ].join(';');

    shadow = host.attachShadow({ mode: 'open' });
    // Una CSP con style-src restringido bloquea los <style> inyectados, pero no las hojas construidas.
    const overlaySheet = new CSSStyleSheet();
    overlaySheet.replaceSync(`
        :host {
          all: initial;
          position: fixed;
          inset: 0;
          pointer-events: none;
          z-index: 2147483647;
        }
        .vd-layer {
          position: fixed;
          inset: 0;
          pointer-events: none;
          overflow: hidden;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
        }
        .vd-cursor {
          position: fixed;
          top: 0;
          left: 0;
          width: 24px;
          height: 24px;
          pointer-events: none;
          will-change: transform, opacity;
          filter: drop-shadow(0 2px 4px rgba(15, 23, 42, 0.35));
          transition: opacity 150ms ease;
          opacity: 0;
        }
        .vd-cursor.is-visible {
          opacity: 1;
        }
        .vd-cursor.is-touch {
          width: 32px;
          height: 32px;
          filter: none;
        }
        .vd-cursor-inner {
          width: 100%;
          height: 100%;
          transition: transform 90ms cubic-bezier(0.22, 1, 0.36, 1);
          transform-origin: center center;
        }
        .vd-cursor.is-touch .vd-cursor-inner {
          border-radius: 9999px;
          background: rgba(15, 23, 42, 0.28);
          border: 2px solid rgba(255, 255, 255, 0.92);
          box-shadow: 0 3px 10px rgba(15, 23, 42, 0.28);
        }
        .vd-cursor.is-pressed .vd-cursor-inner {
          transform: scale(0.84);
        }
        .vd-ripple {
          position: fixed;
          width: 30px;
          height: 30px;
          border-radius: 9999px;
          border: 2px solid rgba(59, 130, 246, 0.72);
          background: rgba(59, 130, 246, 0.14);
          transform: translate(-50%, -50%) scale(0.25);
          opacity: 0.95;
          pointer-events: none;
          animation: vd-ripple 420ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        @keyframes vd-ripple {
          to {
            transform: translate(-50%, -50%) scale(1.75);
            opacity: 0;
          }
        }
        .vd-highlight {
          position: fixed;
          border-radius: 10px;
          border: 2px solid rgba(59, 130, 246, 0.85);
          background: rgba(59, 130, 246, 0.08);
          box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.14);
          pointer-events: none;
          opacity: 0;
          transition: opacity 180ms ease;
        }
        .vd-highlight.is-visible {
          opacity: 1;
        }
        .vd-caption {
          position: fixed;
          left: 50%;
          bottom: 20px;
          transform: translate(-50%, 6px);
          width: max-content;
          max-width: min(86vw, 800px);
          padding: 0.5em 1.1em;
          border-radius: 1.2em;
          background: rgba(15, 23, 42, 0.86);
          border: 1px solid rgba(255, 255, 255, 0.14);
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
          color: #F8FAFC;
          font-size: clamp(16px, 1.7vw, 26px);
          font-weight: 500;
          line-height: 1.35;
          letter-spacing: 0.01em;
          text-align: center;
          box-shadow: 0 8px 24px rgba(15, 23, 42, 0.25);
          opacity: 0;
          transition: opacity 180ms ease, transform 180ms ease;
          pointer-events: none;
          text-wrap: balance;
        }
        .vd-caption.is-top {
          top: 20px;
          bottom: auto;
          transform: translate(-50%, -6px);
        }
        .vd-caption.is-visible {
          opacity: 1;
          transform: translate(-50%, 0);
        }
        .vd-transition {
          position: fixed;
          top: 0;
          left: 0;
          box-sizing: border-box;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 10vmin;
          background: #0F172A;
          color: #F8FAFC;
          font-size: clamp(24px, 5.7vmin, 46px);
          font-weight: 600;
          line-height: 1.35;
          text-align: center;
          text-wrap: balance;
          opacity: 0;
          transition: opacity 280ms ease;
        }
        .vd-transition.is-visible {
          opacity: 1;
        }
        .vd-file {
          position: fixed;
          top: 50%;
          left: 50%;
          display: flex;
          flex-direction: column;
          width: min(88vw, 820px);
          max-height: 88vh;
          border-radius: 12px;
          overflow: hidden;
          background: #FFFFFF;
          box-shadow: 0 0 0 100vmax rgba(15, 23, 42, 0.45), 0 20px 60px rgba(15, 23, 42, 0.4);
          opacity: 0;
          transform: translate(-50%, -48%);
          transition: opacity 220ms ease, transform 220ms ease;
        }
        .vd-file.is-visible {
          opacity: 1;
          transform: translate(-50%, -50%);
        }
        .vd-file-title {
          flex: none;
          padding: 0.7em 1.1em;
          background: #0F172A;
          color: #F8FAFC;
          font-size: clamp(14px, 1.35vw, 20px);
          font-weight: 600;
          overflow-wrap: anywhere;
        }
        .vd-file-body {
          min-height: 0;
          overflow: hidden;
          background: #CBD5E1;
        }
        .vd-file-page {
          display: block;
          width: 100%;
        }
        .vd-file-page + .vd-file-page {
          margin-top: 10px;
        }
        .vd-file-info {
          padding: 2em;
          background: #FFFFFF;
          color: #0F172A;
          font-size: clamp(16px, 1.7vw, 26px);
          text-align: center;
        }
        .vd-keyhud {
          position: fixed;
          right: 20px;
          bottom: 20px;
          padding: 6px 12px;
          border-radius: 8px;
          background: rgba(15, 23, 42, 0.82);
          border: 1px solid rgba(255, 255, 255, 0.18);
          backdrop-filter: blur(8px);
          -webkit-backdrop-filter: blur(8px);
          color: #F8FAFC;
          font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.03em;
          box-shadow: 0 6px 18px rgba(15, 23, 42, 0.24);
          opacity: 0;
          transform: translateY(4px);
          transition: opacity 140ms ease, transform 140ms ease;
          pointer-events: none;
        }
        .vd-keyhud.is-visible {
          opacity: 1;
          transform: translateY(0);
        }
    `);
    shadow.adoptedStyleSheets = [overlaySheet];
    shadow.innerHTML = `
      <div class="vd-layer">
        <div class="vd-cursor">
          <div class="vd-cursor-inner">${CURSOR_SVGS.default}</div>
        </div>
        <div class="vd-caption"></div>
        <div class="vd-keyhud"></div>
      </div>
    `;

    layerEl = shadow.querySelector('.vd-layer');
    cursorEl = shadow.querySelector('.vd-cursor');
    captionEl = shadow.querySelector('.vd-caption');
    keyHudEl = shadow.querySelector('.vd-keyhud');

    root.appendChild(host);
    promoteTopLayer();
    renderCursor();
    renderCaption();
    return true;
  }

  function detectCursorKind(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el) return 'default';
    if (el.closest('input, textarea, [contenteditable="true"], [contenteditable=""]')) {
      const input = el.closest('input');
      if (input && ['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'color', 'file'].includes(input.type)) {
        return 'pointer';
      }
      return 'text';
    }
    if (el.closest('a, button, select, summary, [role="button"], [role="link"], [role="tab"], label[for]')) {
      return 'pointer';
    }
    const cursorStyle = window.getComputedStyle(el).cursor;
    if (cursorStyle === 'pointer') return 'pointer';
    if (cursorStyle === 'text') return 'text';
    return 'default';
  }

  function renderCursor() {
    if (!cursorEl) return;
    const isTouch = state.pointerMode === 'touch';
    cursorEl.classList.toggle('is-touch', isTouch);
    cursorEl.classList.toggle('is-pressed', Boolean(state.pressed));
    cursorEl.classList.toggle('is-visible', Boolean(state.visible));

    const inner = cursorEl.firstElementChild;
    if (isTouch) {
      if (inner && cursorEl.dataset.kind !== 'touch') {
        inner.innerHTML = '';
        cursorEl.dataset.kind = 'touch';
      }
      cursorEl.style.transform = `translate3d(${state.x - 16}px, ${state.y - 16}px, 0)`;
      return;
    }

    const kind = state.kind || 'default';
    const offset = CURSOR_OFFSETS[kind] || CURSOR_OFFSETS.default;
    if (inner && cursorEl.dataset.kind !== kind) {
      inner.innerHTML = CURSOR_SVGS[kind] || CURSOR_SVGS.default;
      cursorEl.dataset.kind = kind;
    }
    cursorEl.style.transform = `translate3d(${state.x - offset.x}px, ${state.y - offset.y}px, 0)`;
  }

  function scheduleTouchFade() {
    if (state.pointerMode !== 'touch') return;
    clearTimeout(touchIdleTimer);
    touchIdleTimer = setTimeout(() => {
      if (!state.pressed) {
        state.visible = false;
        renderCursor();
      }
    }, 550);
  }

  function renderCaption() {
    if (!captionEl) return;
    captionEl.classList.toggle('is-top', state.captionPosition === 'top');
    if (state.caption && !state.captionSuppressed) {
      captionEl.textContent = state.caption;
      captionEl.classList.add('is-visible');
    } else {
      captionEl.classList.remove('is-visible');
    }
  }

  function getVisibleRect(target) {
    let { left, top, right, bottom } = target.getBoundingClientRect();
    let el = target;
    while (el && getComputedStyle(el).position !== 'fixed') {
      el = el.parentElement ?? el.getRootNode().host;
      if (!el || el === document.body || el === document.documentElement) break;
      if (getComputedStyle(el).overflow === 'visible') continue;
      const clip = el.getBoundingClientRect();
      left = Math.max(left, clip.left);
      top = Math.max(top, clip.top);
      right = Math.min(right, clip.right);
      bottom = Math.min(bottom, clip.bottom);
    }
    return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
  }

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.type === 'attributes' && m.attributeName === 'open' && m.target?.tagName === 'DIALOG') {
        promoteTopLayer();
      }
      if (m.type === 'childList' && (!host || !host.isConnected)) {
        ensureOverlay();
      }
    }
  });

  function startObserver() {
    if (!document.documentElement) return;
    ensureOverlay();
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open'],
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver, { once: true });
  } else {
    startObserver();
  }

  window.__videoDemoOverlay = {
    move(x, y) {
      ensureOverlay();
      state.x = x;
      state.y = y;
      state.visible = true;
      state.kind = detectCursorKind(x, y);
      renderCursor();
      scheduleTouchFade();
    },
    setPressed(pressed) {
      ensureOverlay();
      state.pressed = Boolean(pressed);
      if (pressed) {
        state.visible = true;
        clearTimeout(touchIdleTimer);
      } else {
        scheduleTouchFade();
      }
      renderCursor();
    },
    pulseClick(x, y) {
      ensureOverlay();
      promoteTopLayer();
      state.x = x;
      state.y = y;
      state.visible = true;
      state.pressed = true;
      renderCursor();
      setTimeout(() => {
        state.pressed = false;
        renderCursor();
        scheduleTouchFade();
      }, 130);

      const ripple = document.createElement('div');
      ripple.className = 'vd-ripple';
      ripple.style.left = `${x}px`;
      ripple.style.top = `${y}px`;
      layerEl.appendChild(ripple);
      setTimeout(() => ripple.remove(), 450);
    },
    setCaption(text, position) {
      ensureOverlay();
      promoteTopLayer();
      state.caption = text || '';
      if (position === 'top' || position === 'bottom') {
        state.captionPosition = position;
      }
      renderCaption();
    },
    setCaptionSuppressed(suppressed) {
      ensureOverlay();
      state.captionSuppressed = Boolean(suppressed);
      renderCaption();
    },
    showKey(label, durationMs = 850) {
      ensureOverlay();
      promoteTopLayer();
      if (!keyHudEl || !label) return;
      keyHudEl.textContent = label;
      keyHudEl.classList.add('is-visible');
      clearTimeout(keyHudTimer);
      keyHudTimer = setTimeout(() => keyHudEl?.classList.remove('is-visible'), durationMs);
    },
    showHighlight(target, durationMs = 1100, padding = 6) {
      ensureOverlay();
      promoteTopLayer();
      const el = document.createElement('div');
      el.className = 'vd-highlight';
      layerEl.appendChild(el);

      const followTarget = () => {
        if (!el.isConnected) return;
        const rect = getVisibleRect(target);
        el.style.display = rect ? '' : 'none';
        if (rect) {
          el.style.left = `${rect.left - padding}px`;
          el.style.top = `${rect.top - padding}px`;
          el.style.width = `${rect.width + padding * 2}px`;
          el.style.height = `${rect.height + padding * 2}px`;
        }
        requestAnimationFrame(followTarget);
      };
      followTarget();

      requestAnimationFrame(() => el.classList.add('is-visible'));
      setTimeout(() => {
        el.classList.remove('is-visible');
        setTimeout(() => el.remove(), 220);
      }, durationMs);
    },
    setTransition(text, { instant = false } = {}) {
      ensureOverlay();
      promoteTopLayer();
      if (!text) {
        const closingEl = transitionEl;
        transitionEl = null;
        closingEl?.classList.remove('is-visible');
        setTimeout(() => closingEl?.remove(), 300);
        return;
      }
      transitionEl?.remove();
      transitionEl = document.createElement('div');
      transitionEl.className = instant ? 'vd-transition is-visible' : 'vd-transition';
      // innerWidth incluye la barra de scroll: así el texto no se reacomoda si la página nueva no la tiene.
      transitionEl.style.width = `${window.innerWidth}px`;
      transitionEl.style.height = `${window.innerHeight}px`;
      transitionEl.textContent = text;
      layerEl.appendChild(transitionEl);
      const shownEl = transitionEl;
      requestAnimationFrame(() => shownEl.classList.add('is-visible'));
    },
    async showFile({ title, info, images }) {
      ensureOverlay();
      promoteTopLayer();
      fileEl?.remove();
      fileEl = document.createElement('div');
      fileEl.className = 'vd-file';
      const titleEl = document.createElement('div');
      titleEl.className = 'vd-file-title';
      titleEl.textContent = title;
      const bodyEl = document.createElement('div');
      bodyEl.className = 'vd-file-body';
      const trackEl = document.createElement('div');
      trackEl.className = 'vd-file-track';
      bodyEl.appendChild(trackEl);
      fileEl.append(titleEl, bodyEl);

      for (const base64 of images) {
        // Se dibuja en un canvas porque una CSP con img-src restringido bloquea las imágenes data: y blob:.
        const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes]));
        const canvas = document.createElement('canvas');
        canvas.className = 'vd-file-page';
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext('2d').drawImage(bitmap, 0, 0);
        trackEl.appendChild(canvas);
      }
      if (images.length === 0) {
        const infoEl = document.createElement('div');
        infoEl.className = 'vd-file-info';
        infoEl.textContent = info;
        trackEl.appendChild(infoEl);
      }

      layerEl.prepend(fileEl);
      const scrollPx = Math.max(0, trackEl.offsetHeight - bodyEl.clientHeight);
      requestAnimationFrame(() => fileEl?.classList.add('is-visible'));
      return scrollPx;
    },
    scrollFile(scrollPx, durationMs) {
      fileEl?.querySelector('.vd-file-track').animate(
        [{ transform: 'translateY(0)' }, { transform: `translateY(-${scrollPx}px)` }],
        { duration: durationMs, easing: 'ease-in-out', fill: 'forwards' }
      );
    },
    hideFile() {
      const closingEl = fileEl;
      fileEl = null;
      closingEl?.classList.remove('is-visible');
      setTimeout(() => closingEl?.remove(), 240);
    },
    setVisible(visible) {
      ensureOverlay();
      state.visible = Boolean(visible);
      renderCursor();
    },
  };
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clamp(min, max, value) {
  return Math.max(min, Math.min(max, value));
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function formatKeyLabel(key) {
  return key
    .split('+')
    .map((part) => {
      if (part === 'Control' || part === 'ControlOrMeta') return 'Ctrl';
      if (part === 'Meta') return 'Cmd';
      if (part === 'Escape') return 'Esc';
      if (part === 'ArrowUp') return '↑';
      if (part === 'ArrowDown') return '↓';
      if (part === 'ArrowLeft') return '←';
      if (part === 'ArrowRight') return '→';
      if (part.startsWith('Key') && part.length === 4) return part.slice(3);
      if (part.startsWith('Digit') && part.length === 6) return part.slice(5);
      return part;
    })
    .join(' + ');
}

function resolvePlaywrightPackage() {
  const cwdPkg = path.join(process.cwd(), 'package.json');
  const cacheDir = process.env.VIDEO_DEMO_CACHE_DIR || path.join(os.homedir(), '.cache', 'video-demo');
  const candidates = [
    () => createRequire(cwdPkg)('playwright-core'),
    () => createRequire(cwdPkg)('playwright'),
    () => createRequire(path.join(cacheDir, 'package.json'))('playwright-core'),
    () => createRequire(path.join(cacheDir, 'package.json'))('playwright'),
  ];

  for (const loader of candidates) {
    try {
      return loader();
    } catch {}
  }

  return null;
}

async function loadPlaywright() {
  const resolved = resolvePlaywrightPackage();
  if (resolved) return resolved;

  for (const pkgName of ['playwright-core', 'playwright']) {
    try {
      return await import(pkgName);
    } catch {}
  }

  const cacheDir = process.env.VIDEO_DEMO_CACHE_DIR || path.join(os.homedir(), '.cache', 'video-demo');
  const cacheModule = path.join(cacheDir, 'node_modules', 'playwright-core', 'index.mjs');
  if (fs.existsSync(cacheModule)) {
    return import(pathToFileURL(cacheModule).href);
  }

  throw new Error(
    `No se encontró playwright-core ni playwright. Instalalo en el caché global con:\n` +
      `mkdir -p "${cacheDir}" && npm install --prefix "${cacheDir}" playwright-core`
  );
}

function resolveViewport(viewportOption) {
  if (typeof viewportOption === 'string') {
    const preset = VIEWPORT_PRESETS[viewportOption];
    if (!preset) {
      throw new Error(`Preset de viewport desconocido: "${viewportOption}". Opciones: ${Object.keys(VIEWPORT_PRESETS).join(', ')}`);
    }
    return { ...preset };
  }
  if (viewportOption && typeof viewportOption.width === 'number' && typeof viewportOption.height === 'number') {
    return {
      width: viewportOption.width,
      height: viewportOption.height,
      isMobile: Boolean(viewportOption.isMobile),
      hasTouch: Boolean(viewportOption.hasTouch),
      deviceScaleFactor: viewportOption.deviceScaleFactor ?? 1,
    };
  }
  return { ...VIEWPORT_PRESETS.desktop };
}

function resolveCaptureSize(viewport, dpr) {
  const rawW = Math.round(viewport.width * dpr);
  const rawH = Math.round(viewport.height * dpr);
  if (rawW <= 1920) {
    return { width: Math.floor(rawW / 2) * 2, height: Math.floor(rawH / 2) * 2 };
  }
  const scale = 1920 / rawW;
  return {
    width: 1920,
    height: Math.floor((rawH * scale) / 2) * 2,
  };
}

function findLinuxChromium() {
  if (process.platform !== 'linux') return [];
  return ['chromium', 'chromium-browser'].flatMap((bin) => {
    try {
      const executablePath = execFileSync('which', [bin], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      return executablePath ? [{ executablePath }] : [];
    } catch {
      return [];
    }
  });
}

async function launchBrowser(chromium, options) {
  const explicitPath = options.executablePath || process.env.VIDEO_DEMO_BROWSER;
  const baseLaunch = {
    headless: options.headless ?? true,
    args: options.args || [],
    // Playwright oculta las barras de scroll en modo headless; sin ellas el desplazamiento no se entiende en el video.
    ignoreDefaultArgs: ['--hide-scrollbars'],
  };

  if (explicitPath) {
    return chromium.launch({ ...baseLaunch, executablePath: explicitPath });
  }
  if (options.channel) {
    return chromium.launch({ ...baseLaunch, channel: options.channel });
  }

  const attempts = [{ channel: 'chrome' }, { channel: 'msedge' }, {}, ...findLinuxChromium()];
  let lastError;
  for (const attempt of attempts) {
    try {
      return await chromium.launch({ ...baseLaunch, ...attempt });
    } catch (error) {
      lastError = error;
    }
  }

  throw new Error(
    `No se pudo lanzar Chrome, Edge ni Chromium de Playwright. Definí VIDEO_DEMO_BROWSER o executablePath. Detalle: ${lastError?.message}`
  );
}

function hasSystemFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function encodeFramesWithSystemFfmpeg(frames, lastFrameWallMs, stopWallMs, outputPath, fps) {
  if (!frames.length) {
    throw new Error('No se capturaron cuadros durante la grabación.');
  }
  const concatLines = [];
  for (let i = 0; i < frames.length; i++) {
    let durSec;
    if (i + 1 < frames.length) {
      durSec = Math.max(0.001, (frames[i + 1].timestamp - frames[i].timestamp) / 1000);
    } else {
      durSec = Math.max(1 / fps, (stopWallMs - lastFrameWallMs) / 1000);
    }
    const escaped = frames[i].filePath.replace(/\\/g, '/').replace(/'/g, "'\\''");
    concatLines.push(`file '${escaped}'`);
    concatLines.push(`duration ${durSec.toFixed(4)}`);
  }
  const lastEscaped = frames[frames.length - 1].filePath.replace(/\\/g, '/').replace(/'/g, "'\\''");
  concatLines.push(`file '${lastEscaped}'`);

  const concatPath = path.join(path.dirname(frames[0].filePath), 'frames-concat.txt');
  fs.writeFileSync(concatPath, concatLines.join('\n'));

  const ext = path.extname(outputPath).toLowerCase();
  const codecArgs =
    ext === '.webm'
      ? ['-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-crf', '10', '-b:v', '4M']
      : ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '14', '-pix_fmt', 'yuv420p'];

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatPath,
      '-fps_mode',
      'cfr',
      '-r',
      String(fps),
      '-vf',
      'scale=trunc(iw/2)*2:trunc(ih/2)*2',
      ...codecArgs,
      '-an',
      outputPath,
    ],
    { stdio: 'pipe' }
  );
}

async function cropToSheet(helperPage, screenshot) {
  return helperPage.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const isBackdrop = (x, y) => {
      const i = (y * width + x) * 4;
      return Math.max(Math.abs(data[i] - data[0]), Math.abs(data[i + 1] - data[1]), Math.abs(data[i + 2] - data[2])) < 16;
    };
    const MIN_SHEET_RATIO = 0.02;
    const findRuns = (length, crossStart, crossEnd, isBackdropAt) => {
      const runs = [];
      let start = -1;
      for (let i = 0; i <= length; i++) {
        let sheetPixels = 0;
        if (i < length) for (let c = crossStart; c <= crossEnd; c++) if (!isBackdropAt(i, c)) sheetPixels++;
        const hasSheet = sheetPixels > (crossEnd - crossStart + 1) * MIN_SHEET_RATIO;
        if (hasSheet && start === -1) start = i;
        if (!hasSheet && start !== -1) {
          runs.push({ start, end: i - 1, isWhole: start > 0 && i < length });
          start = -1;
        }
      }
      return runs;
    };
    const wholeRows = findRuns(height, 0, width - 1, (y, x) => isBackdrop(x, y)).filter((run) => run.isWhole);
    if (wholeRows.length !== 1) return null;
    const { start: top, end: bottom } = wholeRows[0];
    const columns = findRuns(width, top, bottom, (x, y) => isBackdrop(x, y)).sort(
      (a, b) => b.end - b.start - (a.end - a.start)
    )[0];
    if (!columns?.isWhole) return null;
    const { start: left, end: right } = columns;

    const sheet = document.createElement('canvas');
    sheet.width = right - left + 1;
    sheet.height = bottom - top + 1;
    sheet.getContext('2d').drawImage(canvas, left, top, sheet.width, sheet.height, 0, 0, sheet.width, sheet.height);
    return sheet.toDataURL('image/png').split(',')[1];
  }, screenshot.toString('base64'));
}

async function renderPdfSheet(context, helperPage, filePath, pageNumber) {
  const viewer = await context.newPage();
  try {
    await viewer.goto(`${pathToFileURL(filePath).href}#toolbar=0&navpanes=0&view=Fit&page=${pageNumber}`);
    const deadline = Date.now() + 8000;
    let previous = null;
    while (Date.now() < deadline) {
      const screenshot = await viewer.screenshot();
      if (previous?.equals(screenshot)) {
        const sheet = await cropToSheet(helperPage, screenshot);
        if (sheet) return sheet;
      }
      previous = screenshot;
      await sleep(120);
    }
    return null;
  } catch {
    // El Chromium de Playwright no trae visor de PDF: en vez de abrir el archivo, lo descarga.
    return null;
  } finally {
    await viewer.close();
  }
}

async function renderPdf(viewerContext, filePath, maxPages) {
  const helperPage = await viewerContext.newPage();
  const pageNumbers = Array.from({ length: maxPages }, (_, index) => index + 1);
  const sheets = await Promise.all(
    pageNumbers.map((pageNumber) => renderPdfSheet(viewerContext, helperPage, filePath, pageNumber))
  );
  // Si se pide una hoja que no existe, el visor muestra la última: las repetidas consecutivas marcan el final.
  const end = sheets.findIndex((sheet, index) => !sheet || (index > 0 && sheet === sheets[index - 1]));
  return end === -1 ? sheets : sheets.slice(0, end);
}

function formatFileSize(bytes) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

function toLocator(page, target) {
  if (typeof target === 'string') return page.locator(target).first();
  if (target && typeof target.boundingBox === 'function') return target;
  return null;
}

/**
 * Crea una sesión de navegador configurada para grabar demos con cursor animado
 * (o indicador táctil en móvil), tipeo humano, scroll suave y subtítulos discretos.
 *
 * @param {object} [options]
 * @param {string} [options.outputPath] Ruta destino del video intermedio (default `.mp4` con `ffmpeg` del sistema o `.webm`).
 * @param {'desktop'|'desktop-lg'|'desktop-hd'|'mobile'|{width:number,height:number,isMobile?:boolean,deviceScaleFactor?:number}} [options.viewport='desktop']
 * @param {'auto'|'cursor'|'touch'} [options.pointerMode='auto'] En `'auto'`, usa indicador táctil para viewports móviles.
 * @param {'bottom'|'top'} [options.captionPosition='bottom'] Posición por defecto de los subtítulos discretos.
 * @param {number} [options.fps=30] Cuadros por segundo de captura.
 * @param {number} [options.quality=90] Calidad JPEG interna de `page.screencast` (0-100).
 * @param {boolean} [options.autoStart=true] Si empieza a grabar en el primer `demo.goto()`, con la página ya cargada.
 * @param {'screencast'|'context'} [options.recordMode] Fuerza `page.screencast` (default si existe) o `recordVideo` de contexto.
 * @param {string} [options.channel] Canal del navegador (`'chrome'`, `'msedge'`).
 * @param {string} [options.executablePath] Ruta al ejecutable del navegador.
 * @param {boolean} [options.headless=true]
 * @param {string|object} [options.storageState] Ruta o estado de sesión Playwright precargado.
 */
export async function createDemo(options = {}) {
  const pw = await loadPlaywright();
  const chromium = pw.chromium || pw.default?.chromium;
  const viewport = resolveViewport(options.viewport);
  const dpr = options.deviceScaleFactor ?? viewport.deviceScaleFactor ?? 1;
  const captureSize = resolveCaptureSize(viewport, dpr);
  const fps = options.fps ?? 30;
  const quality = options.quality ?? 90;
  const autoStart = options.autoStart ?? true;
  const pointerMode =
    options.pointerMode === 'cursor' || options.pointerMode === 'touch'
      ? options.pointerMode
      : viewport.isMobile
        ? 'touch'
        : 'cursor';
  const defaultCaptionPosition = options.captionPosition === 'top' ? 'top' : 'bottom';

  const browser = await launchBrowser(chromium, options);

  const probePage = await browser.newPage();
  const supportsScreencast = typeof probePage.screencast?.start === 'function';
  await probePage.close();

  const useScreencast = options.recordMode === 'context' ? false : supportsScreencast;
  const systemFfmpegAvailable = hasSystemFfmpeg();
  const useSystemOnFrame = useScreencast && systemFfmpegAvailable;

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'video-demo-'));
  const defaultExt = useSystemOnFrame ? 'mp4' : 'webm';
  const rawVideoPath = options.outputPath
    ? path.resolve(options.outputPath)
    : path.join(tempDir, `demo-${Date.now()}.${defaultExt}`);
  fs.mkdirSync(path.dirname(rawVideoPath), { recursive: true });

  const contextOptions = {
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: viewport.isMobile,
    hasTouch: viewport.hasTouch,
    deviceScaleFactor: dpr,
    ...(options.storageState ? { storageState: options.storageState } : {}),
    ...(!useScreencast
      ? {
          recordVideo: {
            dir: tempDir,
            size: captureSize,
            fps,
          },
        }
      : {}),
  };

  const context = await browser.newContext(contextOptions);
  const cursorState = { x: Math.round(viewport.width / 2), y: Math.round(viewport.height / 2) };

  await context.addInitScript(OVERLAY_INIT_SCRIPT, {
    x: cursorState.x,
    y: cursorState.y,
    pointerMode,
    captionPosition: defaultCaptionPosition,
  });

  const page = await context.newPage();
  let isRecording = !useScreencast;
  let recordingStartedAt = isRecording ? Date.now() : 0;
  let recordingStopped = false;
  let onFrameCapture = null;
  let currentCaption = '';
  let currentCaptionPosition = defaultCaptionPosition;
  const cameraState = { scale: 1, cx: 0.5, cy: 0.5 };
  const cameraKeyframes = [];
  const warnings = [];
  let hasShownPage = false;
  let inTransition = false;
  let pauseDepth = 0;
  let finished = false;

  page.on('load', async () => {
    try {
      await page.evaluate(
        ({ x, y, caption, position, suppressed, pointerMode: pm }) => {
          if (pm !== 'touch') window.__videoDemoOverlay?.move(x, y);
          window.__videoDemoOverlay?.setCaptionSuppressed(suppressed);
          if (caption) window.__videoDemoOverlay?.setCaption(caption, position);
        },
        {
          x: cursorState.x,
          y: cursorState.y,
          caption: currentCaption,
          position: currentCaptionPosition,
          suppressed: cameraState.scale > 1.01,
          pointerMode,
        }
      );
    } catch {}
  });

  async function syncOverlayPosition(x, y) {
    try {
      await page.evaluate(
        ([px, py]) => window.__videoDemoOverlay?.move(px, py),
        [x, y]
      );
    } catch {}
  }

  async function waitForFonts() {
    await page
      .evaluate(() =>
        Promise.race([
          document.fonts?.ready || Promise.resolve(),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ])
      )
      .catch(() => {});
  }

  async function startOnFrameCapture() {
    const framesDir = path.join(tempDir, 'frames');
    fs.mkdirSync(framesDir, { recursive: true });
    const frames = [];
    let index = 0;
    let firstFrameTs = null;
    let lastFrameTs = null;
    let lastFrameWallMs = Date.now();
    let pausedAt = null;
    let skippedMs = 0;

    onFrameCapture = {
      frames,
      getLastWallMs: () => lastFrameWallMs,
      pause: () => {
        pausedAt = Date.now();
      },
      resume: () => {
        if (pausedAt === null) return;
        const pausedMs = Date.now() - pausedAt;
        pausedAt = null;
        skippedMs += pausedMs;
        lastFrameWallMs += pausedMs;
        recordingStartedAt += pausedMs;
      },
      getElapsedSec: () => {
        if (!frames.length || firstFrameTs === null || lastFrameTs === null) return 0;
        return Math.max(0, (lastFrameTs - firstFrameTs) / 1000 + (Date.now() - lastFrameWallMs) / 1000);
      },
    };
    await page.screencast.start({
      size: captureSize,
      fps,
      quality,
      onFrame: ({ data, timestamp: capturedAt }) => {
        if (pausedAt !== null) return;
        const timestamp = capturedAt - skippedMs;
        if (firstFrameTs === null) firstFrameTs = timestamp;
        lastFrameTs = timestamp;
        lastFrameWallMs = Date.now();
        const filePath = path.join(framesDir, `frame-${String(++index).padStart(6, '0')}.jpg`);
        fs.writeFileSync(filePath, data);
        frames.push({ filePath, timestamp });
      },
    });
  }

  function pauseCapture() {
    pauseDepth += 1;
    if (pauseDepth === 1) onFrameCapture?.pause();
  }

  function resumeCapture() {
    pauseDepth -= 1;
    if (pauseDepth === 0) onFrameCapture?.resume();
  }

  function getRecordingElapsedSec() {
    if (!isRecording) return 0;
    if (onFrameCapture) return onFrameCapture.getElapsedSec();
    return recordingStartedAt ? Math.max(0, (Date.now() - recordingStartedAt) / 1000) : 0;
  }

  async function waitForFirstFrame() {
    const deadline = Date.now() + 5000;
    while (onFrameCapture?.frames.length === 0 && Date.now() < deadline) await sleep(20);
  }

  async function startRecording() {
    if (isRecording) return;
    await waitForFonts();

    if (useSystemOnFrame) {
      await startOnFrameCapture();
    } else {
      const targetPath = rawVideoPath.endsWith('.webm') ? rawVideoPath : `${rawVideoPath}.webm`;
      try {
        await page.screencast.start({
          path: targetPath,
          size: captureSize,
          fps,
          quality,
        });
      } catch (error) {
        const missingPlaywrightFfmpeg = String(error?.message || '').includes('ffmpeg');
        if (!missingPlaywrightFfmpeg || !systemFfmpegAvailable) {
          throw error;
        }
        // Screencast2 deja _started = true aunque falle antes de iniciar; limpiarlo permite reintentar con onFrame.
        await page.screencast.stop().catch(() => {});
        await startOnFrameCapture();
      }
    }

    isRecording = true;
    hasShownPage = page.url() !== 'about:blank';
    recordingStartedAt = Date.now();
    if (pointerMode !== 'touch') {
      await syncOverlayPosition(cursorState.x, cursorState.y);
    }
    await waitForFirstFrame();
  }

  async function stopRecording() {
    if (!isRecording || recordingStopped) return;
    if (useScreencast) {
      await page.screencast.stop();
      if (onFrameCapture) {
        encodeFramesWithSystemFfmpeg(
          onFrameCapture.frames,
          onFrameCapture.getLastWallMs(),
          Date.now(),
          rawVideoPath,
          fps
        );
      }
    }
    recordingStopped = true;
  }

  async function goto(url, gotoOpts = {}) {
    if (isRecording && hasShownPage && !inTransition) {
      warnings.push(`El video salta a ${url} sin que se vea cómo se llega: navegá con clics o usá demo.transition().`);
    }
    await page.goto(url, { waitUntil: 'domcontentloaded', ...gotoOpts });
    await page.waitForLoadState('networkidle', { timeout: 2500 }).catch(() => {});
    await waitForFonts();
    if (pointerMode !== 'touch') {
      await syncOverlayPosition(cursorState.x, cursorState.y);
    }
    if (autoStart && !recordingStopped) await startRecording();
    if (isRecording) hasShownPage = true;
  }

  async function resolvePoint(target) {
    if (target && typeof target.x === 'number' && typeof target.y === 'number') {
      return { x: target.x, y: target.y, box: null };
    }
    const locator = toLocator(page, target);
    if (!locator) {
      throw new Error('Target inválido: pasá un selector, un Locator de Playwright o { x, y }.');
    }
    await locator.waitFor({ state: 'visible', timeout: 10000 });
    await scrollTo(locator);
    const box = await locator.boundingBox();
    if (!box) {
      throw new Error('No se pudo obtener el boundingBox del elemento objetivo.');
    }
    return {
      x: Math.round(box.x + box.width / 2),
      y: Math.round(box.y + box.height / 2),
      box,
    };
  }

  async function moveBezier(fromX, fromY, toX, toY, durationMs) {
    const dx = toX - fromX;
    const dy = toY - fromY;
    const distance = Math.hypot(dx, dy);

    if (distance < 2) {
      cursorState.x = toX;
      cursorState.y = toY;
      await page.mouse.move(toX, toY);
      await syncOverlayPosition(toX, toY);
      return;
    }

    const totalMs = durationMs ?? clamp(220, 620, Math.round(distance * 0.65));
    const steps = Math.max(12, Math.round(totalMs / 16));
    const stepDelay = totalMs / steps;

    const nx = -dy / distance;
    const ny = dx / distance;
    const arc = clamp(-28, 28, Math.sin((fromX + toY) * 0.01) * Math.min(28, distance * 0.14));
    const cp1x = fromX + dx * 0.3 + nx * arc;
    const cp1y = fromY + dy * 0.3 + ny * arc;
    const cp2x = fromX + dx * 0.72 + nx * arc * 0.5;
    const cp2y = fromY + dy * 0.72 + ny * arc * 0.5;

    for (let i = 1; i <= steps; i++) {
      const t = easeInOutCubic(i / steps);
      const mt = 1 - t;
      const x =
        mt * mt * mt * fromX +
        3 * mt * mt * t * cp1x +
        3 * mt * t * t * cp2x +
        t * t * t * toX;
      const y =
        mt * mt * mt * fromY +
        3 * mt * mt * t * cp1y +
        3 * mt * t * t * cp2y +
        t * t * t * toY;

      await page.mouse.move(x, y);
      await syncOverlayPosition(x, y);
      await sleep(stepDelay);
    }

    cursorState.x = toX;
    cursorState.y = toY;
  }

  async function moveTo(target, moveOpts = {}) {
    const { x: toX, y: toY } = await resolvePoint(target);
    await moveBezier(cursorState.x, cursorState.y, toX, toY, moveOpts.durationMs);
    return { x: toX, y: toY };
  }

  async function hover(target, hoverOpts = {}) {
    const pos = await moveTo(target, hoverOpts);
    await sleep(hoverOpts.holdMs ?? 650);
    return pos;
  }

  async function drag(fromTarget, toTarget, dragOpts = {}) {
    const from = await resolvePoint(fromTarget);
    await moveBezier(cursorState.x, cursorState.y, from.x, from.y, dragOpts.durationMs);
    await sleep(dragOpts.holdStartMs ?? 100);

    await page.evaluate(() => window.__videoDemoOverlay?.setPressed(true));
    await page.mouse.down();

    const to = await resolvePoint(toTarget);
    await moveBezier(from.x, from.y, to.x, to.y, dragOpts.durationMs ?? 520);
    await sleep(dragOpts.holdEndMs ?? 120);

    await page.mouse.up();
    await page.evaluate(() => window.__videoDemoOverlay?.setPressed(false));
    await sleep(dragOpts.postDelayMs ?? 180);
  }

  async function click(target, clickOpts = {}) {
    const { x, y } = await moveTo(target, clickOpts);
    await sleep(clickOpts.preClickDelayMs ?? 70);
    await page.evaluate(([px, py]) => window.__videoDemoOverlay?.pulseClick(px, py), [x, y]);
    await page.mouse.down();
    await sleep(clickOpts.holdMs ?? 55);
    await page.mouse.up();
    await sleep(clickOpts.postClickDelayMs ?? 180);
  }

  async function type(target, text, typeOpts = {}) {
    if (target) {
      await click(target, typeOpts);
    }
    if (typeOpts.clear) {
      const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
      await page.keyboard.press(`${modifier}+KeyA`);
      await page.keyboard.press('Backspace');
      await sleep(90);
    }
    const minDelay = typeOpts.minDelay ?? 32;
    const maxDelay = typeOpts.maxDelay ?? 68;
    for (const char of text) {
      await page.keyboard.type(char);
      const jitter = minDelay + Math.random() * Math.max(0, maxDelay - minDelay);
      await sleep(jitter);
    }
    await sleep(typeOpts.postTypeDelayMs ?? 160);
  }

  async function select(target, value, selectOpts = {}) {
    await moveTo(target, selectOpts);
    await sleep(70);
    const locator = toLocator(page, target);
    await page.evaluate(([px, py]) => window.__videoDemoOverlay?.pulseClick(px, py), [cursorState.x, cursorState.y]);
    await locator.selectOption(value);
    await sleep(selectOpts.postDelayMs ?? 240);
  }

  async function press(key, optsOrDelay = 180) {
    const opts = typeof optsOrDelay === 'number' ? { delayAfterMs: optsOrDelay } : optsOrDelay || {};
    if (opts.showKey) {
      const label = typeof opts.showKey === 'string' ? opts.showKey : formatKeyLabel(key);
      await page.evaluate(
        ([text, dur]) => window.__videoDemoOverlay?.showKey(text, dur),
        [label, opts.hudDurationMs ?? 850]
      );
    }
    await page.keyboard.press(key);
    await sleep(opts.delayAfterMs ?? 180);
  }

  async function animateScrollElement(elHandle, deltaY, durationMs) {
    if (!deltaY || Math.abs(deltaY) < 2) return;
    const totalMs = durationMs ?? clamp(260, 750, Math.round(Math.abs(deltaY) * 0.7));
    const steps = Math.max(10, Math.round(totalMs / 16));
    const stepDelay = totalMs / steps;

    const startTop = elHandle
      ? await elHandle.evaluate((el) => el.scrollTop)
      : await page.evaluate(() => (document.scrollingElement || document.documentElement).scrollTop);

    for (let i = 1; i <= steps; i++) {
      const targetTop = startTop + deltaY * easeInOutCubic(i / steps);
      if (elHandle) {
        await elHandle.evaluate((el, top) => el.scrollTo({ top, behavior: 'instant' }), targetTop);
      } else {
        await page.evaluate((top) => (document.scrollingElement || document.documentElement).scrollTo({ top, behavior: 'instant' }), targetTop);
      }
      await sleep(stepDelay);
    }
    await sleep(160);
  }

  async function scrollTo(target, scrollOpts = {}) {
    const locator = toLocator(page, target);
    if (!locator) return;

    const scrollPlan = await locator.evaluate((el, margin) => {
      const rect = el.getBoundingClientRect();
      let parent = el.parentElement;
      while (parent && parent !== document.body && parent !== document.documentElement) {
        const style = window.getComputedStyle(parent);
        if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight) {
          const pRect = parent.getBoundingClientRect();
          if (rect.top < pRect.top + 40 || rect.bottom > pRect.bottom - 40) {
            return {
              hasContainer: true,
              delta: rect.top + rect.height / 2 - (pRect.top + pRect.height / 2),
            };
          }
          break;
        }
        parent = parent.parentElement;
      }

      if (rect.top >= margin && rect.bottom <= window.innerHeight - margin) {
        return { hasContainer: false, delta: 0 };
      }
      return {
        hasContainer: false,
        delta: rect.top + rect.height / 2 - window.innerHeight / 2,
      };
    }, 80);

    if (!scrollPlan || Math.abs(scrollPlan.delta) < 2) return;

    if (scrollPlan.hasContainer) {
      const containerHandle = await locator.evaluateHandle((el) => {
        let parent = el.parentElement;
        while (parent && parent !== document.body && parent !== document.documentElement) {
          const style = window.getComputedStyle(parent);
          if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight) {
            return parent;
          }
          parent = parent.parentElement;
        }
        return document.scrollingElement || document.documentElement;
      });
      await animateScrollElement(containerHandle, scrollPlan.delta, scrollOpts.durationMs);
      await containerHandle.dispose();
    } else {
      await animateScrollElement(null, scrollPlan.delta, scrollOpts.durationMs);
    }
  }

  async function scrollBy(deltaY, scrollOpts = {}) {
    if (scrollOpts.container) {
      const containerLocator = toLocator(page, scrollOpts.container);
      const handle = await containerLocator.elementHandle();
      await animateScrollElement(handle, deltaY, scrollOpts.durationMs);
      await handle?.dispose();
      return;
    }
    await animateScrollElement(null, deltaY, scrollOpts.durationMs);
  }

  async function caption(text, captionOpts = {}) {
    currentCaption = text || '';
    if (captionOpts.position === 'top' || captionOpts.position === 'bottom') {
      currentCaptionPosition = captionOpts.position;
    }
    await page.evaluate(
      ({ txt, pos }) => window.__videoDemoOverlay?.setCaption(txt, pos),
      { txt: currentCaption, pos: currentCaptionPosition }
    );
  }

  async function clearCaption() {
    await caption('');
  }

  async function highlight(target, highlightOpts = {}) {
    const locator = toLocator(page, target);
    if (!locator) throw new Error('Target inválido para demo.highlight(): pasá un selector o un Locator de Playwright.');
    await resolvePoint(locator);
    await locator.evaluate(
      (el, { durationMs, padding }) => window.__videoDemoOverlay?.showHighlight(el, durationMs, padding),
      { durationMs: highlightOpts.durationMs ?? 1100, padding: highlightOpts.padding ?? 6 }
    );
  }

  async function showDownload(target, downloadOpts = {}) {
    const maxPages = clamp(1, 10, downloadOpts.pages ?? 3);
    const holdMs = downloadOpts.holdMs ?? 1100;
    const downloadDir = path.join(tempDir, 'download');
    const viewerContext = await browser.newContext({ viewport: { width: 1500, height: 2100 } });

    try {
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: downloadOpts.timeoutMs ?? 15000 }),
        click(target, downloadOpts),
      ]);
      const fileName = download.suggestedFilename();
      const extension = path.extname(fileName).toLowerCase();
      const filePath = path.join(downloadDir, `archivo${extension}`);
      await download.saveAs(filePath);
      if (downloadOpts.saveAs) await download.saveAs(path.resolve(downloadOpts.saveAs));

      const content = fs.readFileSync(filePath);
      if (content.length === 0) throw new Error(`La descarga "${fileName}" está vacía.`);
      const isPdf = content.subarray(0, 1024).includes('%PDF-');
      if (extension === '.pdf' && !isPdf) throw new Error(`La descarga "${fileName}" no es un PDF válido.`);

      let images = [];
      let truncated = false;
      if (isPdf) {
        pauseCapture();
        try {
          const sheets = await renderPdf(viewerContext, filePath, maxPages + 1);
          truncated = sheets.length > maxPages;
          images = sheets.slice(0, maxPages);
        } finally {
          resumeCapture();
        }
        if (truncated) warnings.push(`"${fileName}" tiene más hojas que las ${maxPages} que se muestran.`);
        if (images.length === 0) warnings.push(`No se pudo mostrar el contenido de "${fileName}".`);
      }
      if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(extension)) images = [content.toString('base64')];

      await zoomReset();
      await page.evaluate(() => {
        window.__videoDemoOverlay?.setCaptionSuppressed(true);
        window.__videoDemoOverlay?.setVisible(false);
      });
      const scrollPx = await page.evaluate((file) => window.__videoDemoOverlay.showFile(file), {
        title: downloadOpts.title ?? `Archivo descargado: ${fileName}`,
        info: `${extension.slice(1).toUpperCase() || 'Archivo'} · ${formatFileSize(content.length)}`,
        images,
      });
      await sleep(holdMs);
      if (scrollPx > 0) {
        const scrollMs = downloadOpts.scrollMs ?? clamp(900, 9000, Math.round(scrollPx * 4));
        await page.evaluate(([px, ms]) => window.__videoDemoOverlay?.scrollFile(px, ms), [scrollPx, scrollMs]);
        await sleep(scrollMs + holdMs);
      }
      await page.evaluate((showCursor) => {
        window.__videoDemoOverlay?.hideFile();
        window.__videoDemoOverlay?.setCaptionSuppressed(false);
        window.__videoDemoOverlay?.setVisible(showCursor);
      }, pointerMode !== 'touch');
      await sleep(300);

      return { fileName, bytes: content.length, rendered: images.length > 0, pagesShown: images.length, truncated };
    } finally {
      await viewerContext.close();
      fs.rmSync(downloadDir, { recursive: true, force: true });
    }
  }

  async function setTransitionCard(text, opts) {
    await page.evaluate(([label, cardOpts]) => window.__videoDemoOverlay?.setTransition(label, cardOpts), [text, opts]);
  }

  async function transition(text, prepare, transitionOpts = {}) {
    await zoomReset();
    await clearCaption();
    await setTransitionCard(text);
    await sleep(transitionOpts.holdMs ?? 2200);
    if (prepare) {
      inTransition = true;
      pauseCapture();
      try {
        await prepare();
        await setTransitionCard(text, { instant: true });
        await sleep(100);
      } finally {
        resumeCapture();
        inTransition = false;
      }
    }
    await setTransitionCard('');
    await sleep(400);
  }

  async function zoomTo(target, zoomOpts = {}) {
    const scale = clamp(1.15, 1.85, zoomOpts.scale ?? 1.4);
    const transitionMs = clamp(180, 1200, zoomOpts.transitionMs ?? 450);
    const { x, y } = await resolvePoint(target);
    const cx = clamp(0, 1, x / viewport.width);
    const cy = clamp(0, 1, y / viewport.height);

    await page.evaluate(() => window.__videoDemoOverlay?.setCaptionSuppressed(true)).catch(() => {});
    cameraKeyframes.push({
      t: Number(getRecordingElapsedSec().toFixed(3)),
      scale: Number(scale.toFixed(3)),
      cx: Number(cx.toFixed(4)),
      cy: Number(cy.toFixed(4)),
      transitionMs,
    });
    cameraState.scale = scale;
    cameraState.cx = cx;
    cameraState.cy = cy;

    if (zoomOpts.wait !== false) {
      await sleep(Math.round(transitionMs * 0.75));
    }
  }

  async function zoomReset(zoomOpts = {}) {
    if (cameraState.scale <= 1.001) return;
    const transitionMs = clamp(180, 1200, zoomOpts.transitionMs ?? 450);

    cameraKeyframes.push({
      t: Number(getRecordingElapsedSec().toFixed(3)),
      scale: 1,
      cx: 0.5,
      cy: 0.5,
      transitionMs,
    });
    cameraState.scale = 1;
    cameraState.cx = 0.5;
    cameraState.cy = 0.5;

    if (zoomOpts.wait !== false) {
      await sleep(transitionMs);
    }
    await page.evaluate(() => window.__videoDemoOverlay?.setCaptionSuppressed(false)).catch(() => {});
  }

  async function withZoom(target, fn, zoomOpts = {}) {
    await zoomTo(target, zoomOpts);
    try {
      return await fn();
    } finally {
      await zoomReset({
        transitionMs: zoomOpts.resetTransitionMs ?? zoomOpts.transitionMs,
        wait: zoomOpts.wait,
      });
    }
  }

  async function pause(ms = 600) {
    await sleep(ms);
  }

  async function finish() {
    if (finished) return null;
    finished = true;

    const finalPath = !useSystemOnFrame && !rawVideoPath.endsWith('.webm') ? `${rawVideoPath}.webm` : rawVideoPath;
    const durationMs = recordingStartedAt ? Date.now() - recordingStartedAt : 0;

    try {
      if (useScreencast) {
        await stopRecording();
      }
      const videoHandle = !useScreencast ? page.video() : null;
      await context.close();
      if (videoHandle) {
        const recordedPath = await videoHandle.path();
        fs.copyFileSync(recordedPath, finalPath);
      }
    } finally {
      await browser.close().catch(() => {});
      fs.rmSync(path.join(tempDir, 'frames'), { recursive: true, force: true });
      if (options.outputPath && tempDir !== path.dirname(finalPath)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }

    if (!isRecording) {
      warnings.push('No se grabó nada: usá demo.goto() para abrir la app o llamá a demo.startRecording().');
    }

    let cameraPath = null;
    if (cameraKeyframes.length > 0) {
      const ext = path.extname(finalPath);
      const base = ext ? finalPath.slice(0, -ext.length) : finalPath;
      cameraPath = `${base}.camera.json`;
      fs.writeFileSync(
        cameraPath,
        JSON.stringify(
          {
            version: 1,
            viewport: { width: viewport.width, height: viewport.height },
            capture: captureSize,
            fps,
            keyframes: cameraKeyframes,
          },
          null,
          2
        )
      );
    }

    return {
      videoPath: isRecording ? finalPath : null,
      cameraPath,
      width: captureSize.width,
      height: captureSize.height,
      durationMs,
      warnings,
      engine: useSystemOnFrame ? 'screencast-onframe' : useScreencast ? 'screencast' : 'recordVideo',
    };
  }

  return {
    page,
    context,
    browser,
    viewport,
    startRecording,
    stopRecording,
    goto,
    moveTo,
    hover,
    drag,
    click,
    type,
    select,
    press,
    scrollTo,
    scrollBy,
    caption,
    clearCaption,
    highlight,
    showDownload,
    transition,
    zoomTo,
    zoomReset,
    withZoom,
    pause,
    finish,
  };
}
