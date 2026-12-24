# Referencia Técnica del Runner y Postprocesado

## 0. Diagnóstico — `scripts/check-env.mjs`

```bash
node <ruta-skill>/scripts/check-env.mjs
```

Devuelve JSON con el estado de `node` (`>= 20`), `playwright` (buscando en el repo actual y en `~/.cache/video-demo`), `browser` (Chrome/Edge instalado, Chromium del sistema en Linux o Chromium de Playwright), `ffmpeg`, `ffprobe`, `ready` y `installCommand` cuando falta `playwright-core`.

---

## 1. `createDemo(options)` — `scripts/demo-lib.mjs`

Crea una sesión de Playwright preparada para grabar video con cursor SVG animado (flecha, mano `pointer`, I-beam `text`) o indicador táctil en móvil, trayectorias en curva Bézier, efecto de clic, subtítulos discretos en Shadow DOM + Top Layer y soporte para `<dialog>` nativos.

### Opciones de `createDemo(options)`

| Opción | Tipo | Default | Descripción |
| --- | --- | --- | --- |
| `outputPath` | `string` | temporal | Ruta del video intermedio (`.mp4` si hay `ffmpeg` del sistema, `.webm` si no). |
| `viewport` | `'desktop' \| 'desktop-lg' \| 'desktop-hd' \| 'mobile' \| { width, height, isMobile?, deviceScaleFactor? }` | `'desktop'` | `desktop`: 1280×720, `desktop-lg`: 1440×900, `desktop-hd`: 1280×720 con `deviceScaleFactor: 2` (renderizado HiDPI de fuentes/canvas), `mobile`: 390×844. |
| `pointerMode` | `'auto' \| 'cursor' \| 'touch'` | `'auto'` | En `'auto'`, usa indicador táctil discreto si `viewport` es móvil y cursor SVG en escritorio. |
| `captionPosition` | `'bottom' \| 'top'` | `'bottom'` | Posición por defecto de los subtítulos discretos. |
| `fps` | `number` | `30` | Cuadros por segundo de captura. Chromium soporta hasta 60. |
| `quality` | `number` | `90` | Calidad interna (0–100) cuando usa `page.screencast`. |
| `autoStart` | `boolean` | `true` | Si `false`, no graba hasta llamar a `demo.startRecording()` (salvo en modo `context`, que graba desde que se abre la página): para preparar lo que no existe en producción. Con `true`, empieza en el primer `demo.goto()`, con la página ya cargada. |
| `recordMode` | `'screencast' \| 'context'` | auto | Usa `page.screencast` en Playwright >= 1.59; cae a `recordVideo` de contexto en versiones anteriores. |
| `channel` | `'chrome' \| 'msedge'` | auto | Fuerza un canal específico del navegador del sistema. |
| `executablePath` | `string` | `VIDEO_DEMO_BROWSER` | Ruta explícita a un ejecutable Chromium/Chrome/Edge. |
| `headless` | `boolean` | `true` | Ponelo en `false` solo para depuración local interactiva. |
| `storageState` | `string \| object` | `undefined` | Estado de sesión Playwright para arrancar autenticado. |
| `deviceScaleFactor` | `number` | del preset (`1` o `2`) | Factor de escala; en `desktop-hd` es `2` (captura hasta 1920 px de ancho). |

### Métodos del objeto `demo`

- **`demo.page` / `demo.context` / `demo.browser`**: instancias reales de Playwright para locators avanzados, `page.route()`, `expect` o aserciones.
- **`await demo.goto(url, opts)`**: navega esperando `domcontentloaded`, `networkidle` tolerante (2.5 s) y `document.fonts.ready` (1.5 s), reaplicando la posición del cursor. Durante la grabación, avisa en `warnings` si salta de pantalla fuera de `demo.transition()`.
- **`await demo.startRecording()` / `await demo.stopRecording()`**: inicia o detiene la captura manualmente (cuando `autoStart: false`).
- **`await demo.moveTo(target, { durationMs })`**: mueve el cursor por una curva Bézier suave hacia un selector, `Locator` o `{ x, y }`. Scrollea automáticamente si el elemento está fuera de la vista.
- **`await demo.hover(target, { durationMs, holdMs })`**: mueve al elemento y permanece encima (`holdMs` default `650`) para mostrar tooltips o estados `:hover`.
- **`await demo.drag(from, to, { durationMs, holdStartMs, holdEndMs })`**: mueve a `from`, mantiene presionado, arrastra por curva Bézier hasta `to` y suelta (útil para mapas, sliders, kanbans o paneles).
- **`await demo.click(target, { durationMs, preClickDelayMs, holdMs, postClickDelayMs })`**: mueve el cursor, muestra ripple discreto y hace clic real con `page.mouse`.
- **`await demo.type(target, text, { clear, minDelay, maxDelay, postTypeDelayMs })`**: hace clic en `target` (si se pasa; si es `null`, tipea en el foco actual), limpia el campo si `clear: true`, y escribe con cadencia humana (32–68 ms por carácter).
- **`await demo.select(target, value)`**: mueve al `<select>`, hace clic visual y selecciona la opción.
- **`await demo.press(key, { delayAfterMs, showKey, hudDurationMs } | delayAfterMs)`**: presiona una tecla o atajo. Con `showKey: true` (o un string explícito como `'Ctrl + K'`), muestra brevemente un indicador discreto de tecla abajo a la derecha.
- **`await demo.scrollTo(target, { durationMs })`**: anima suavemente el `scrollTop` del contenedor scrolleable más cercano (o de la página) sin usar rueda del mouse sobre mapas o widgets interactivos.
- **`await demo.scrollBy(deltaY, { durationMs, container })`**: desplaza suavemente la página o un contenedor específico (`container`).
- **`await demo.caption(text, { position })` / `await demo.clearCaption()`**: muestra u oculta una píldora discreta centrada (`position: 'bottom' | 'top'`).
- **`await demo.highlight(target, { durationMs, padding })`**: dibuja un contorno suave temporal alrededor de un elemento (default 1100 ms) y lo sigue si la página se mueve.
- **`await demo.showDownload(target, { pages, holdMs, scrollMs, title, saveAs, timeoutMs })`**: hace clic en `target`, captura el archivo que descarga la app y lo muestra en una ventana sobre la página, titulada `Archivo descargado: <nombre>`. Muestra PDF (`pages`: cantidad máxima de hojas, default `3`, tope `10`) e imágenes, recorriéndolos con scroll; de otros formatos muestra solo tipo y tamaño. Devuelve `{ fileName, bytes, rendered, pagesShown, truncated }` (`truncated`: quedaron hojas sin mostrar): si `rendered` es `false` en un PDF, el navegador no pudo mostrarlo (el visor de Edge falla con hojas apaisadas y el Chromium de Playwright no tiene): usá Chrome. Lanza un error si no hay descarga (por ejemplo, si la app abre el archivo en otra pestaña), si está vacía o si un `.pdf` no es un PDF válido. `saveAs` guarda además una copia.
- **`await demo.transition(text, prepare, { holdMs })`**: tapa la pantalla con una placa que explica un salto (`holdMs` default `2200`), ejecuta `prepare` fuera del video (navegar, cambiar datos simulados o de usuario) y descubre la pantalla nueva. Sin `ffmpeg`, la preparación se graba.
- **`await demo.zoomTo(target, { scale, transitionMs, wait })`**: acerca suavemente la cámara hacia un elemento (`scale` acotado a `1.15–1.85`, default `1.4`; `transitionMs` acotado a `180–1200`, default `450`). Durante el zoom oculta temporalmente los subtítulos para evitar cortes.
- **`await demo.zoomReset({ transitionMs, wait })`**: vuelve suavemente a `1.0x` centrado y restaura los subtítulos si estaban activos.
- **`await demo.withZoom(target, fn, opts)`**: envuelve un bloque en `zoomTo` → `fn()` → `zoomReset` dentro de `try/finally` para no quedar nunca trabado en zoom.
- **`await demo.pause(ms)`**: pausa explícita para lectura o esperar animaciones.
- **`await demo.finish()`**: detiene la grabación, cierra contexto/navegador con seguridad, guarda `<video>.camera.json` si se usó zoom y devuelve `{ videoPath, cameraPath, width, height, durationMs, warnings, engine }`. `warnings` lista lo que puede no entenderse o faltar en el video; `videoPath` es `null` si no se grabó nada.

---

## 2. Recetas útiles

### Preparación que no existe en producción y salto explicado

```javascript
const demo = await createDemo({ outputPath: '.tmp-video-demo/raw.mp4', autoStart: false });
try {
  await demo.goto('http://localhost:3000/elegir-rol-de-prueba');
  await demo.page.getByRole('button', { name: 'Usuario común' }).click();
  await demo.page.waitForURL('**/inicio');

  await demo.startRecording();
  // ...recorrido con clics...

  await demo.transition('Un año después, el mismo usuario inicia otra declaración', async () => {
    await usarDatosDelAnioSiguiente(demo.page);
    await demo.goto('http://localhost:3000/inicio');
  });
  // ...sigue con clics desde el inicio...
} finally {
  await demo.finish();
}
```

### Demo móvil con subtítulos arriba e indicador táctil

```javascript
const demo = await createDemo({
  outputPath: '.tmp-video-demo/mobile.mp4',
  viewport: 'mobile',
  captionPosition: 'top',
});
```

### Zoom dinámico controlado (`withZoom`)

```javascript
const demo = await createDemo({
  outputPath: '.tmp-video-demo/raw.mp4',
  viewport: 'desktop',
});
try {
  await demo.goto('http://localhost:4173');
  await demo.pause(700);

  await demo.withZoom(
    demo.page.locator('#task-dialog'),
    async () => {
      await demo.type(demo.page.getByLabel('Título'), 'Integrar exportación');
      await demo.click(demo.page.getByRole('button', { name: 'Guardar' }));
      await demo.pause(500);
    },
    { scale: 1.4 }
  );
  await demo.pause(900);
} finally {
  await demo.finish();
}
```

Luego postprocesá normalmente (con o sin `--frame`): `postprocess.mjs` detecta `.tmp-video-demo/raw.camera.json` automáticamente y aplica el zoom suave manteniendo el marco externo fijo. Para más resolución de entrada al recortar, usá `viewport: 'desktop-lg'` (`1440×900`) con `--max-width 1280`.

### Mostrar un archivo descargado

```javascript
await demo.showDownload(demo.page.getByRole('button', { name: 'Descargar acta' }));
```

Si la API está simulada, el archivo también: respondé con un PDF de ejemplo real (`route.fulfill({ path: 'ejemplo.pdf', contentType: 'application/pdf' })`), no con uno inventado que dé una idea falsa de su diseño.

### Simular respuestas de API con `page.route()`

```javascript
await demo.page.route('**/api/reportes', async (route) => {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify([{ id: 1, nombre: 'Reporte trimestral', estado: 'Listo' }]),
  });
});
```

---

## 3. `postprocess.mjs` — Conversión y verificación

```bash
node <ruta-skill>/scripts/postprocess.mjs \
  --input .tmp-video-demo/raw.mp4 \
  --output ./demo
```

| Flag | Default | Descripción |
| --- | --- | --- |
| `--input <ruta>` | obligatorio | Video intermedio de entrada (`.mp4` o `.webm`). |
| `--output <ruta>` | obligatorio | Ruta base o archivo destino (la extensión se ajusta al formato). |
| `--format <mp4\|gif\|both>` | `both` | Formato de salida. `both` genera los dos. |
| `--fps <num>` | `30` | FPS del MP4 resultante. |
| `--max-width <num>` | — | Escala hacia abajo con `lanczos` si el video supera este ancho (ej. `1280` tras grabar en `desktop-hd`). |
| `--gif-fps <num>` | `15` | FPS del GIF resultante. |
| `--gif-width <num>` | `960` | Ancho del GIF (altura proporcional). |
| `--trim-start <seg>` | — | Recorta segundos al inicio (ej. `0.5`). |
| `--trim-end <seg>` | — | Corta en el segundo indicado (ej. `24`). |
| `--speed <factor>` | `1` | Factor de velocidad (ej. `1.2` acelera 20%). |
| `--frame` | `false` | Agrega padding oscuro discreto (`#0f172a`) y esquinas redondeadas (compatible con MP4 y GIF; queda fijo durante el zoom). |
| `--camera <ruta>` | auto | Archivo `.camera.json` generado por `demo-lib.mjs` (se detecta junto a `--input` si se omite). |
| `--no-zoom` | `false` | Ignora el `.camera.json` adjunto y renderiza la toma completa en `1.0x`. |
| `--contact-sheet <ruta>` | — | Genera un cuadro por segundo, con su tiempo, en grillas de 4×4 (`<ruta>-1.png`, `<ruta>-2.png`...). |

---

## 4. Resolución de problemas

- **No encuentra `playwright-core`**: instalalo en el caché global (`~/.cache/video-demo`) o definí `VIDEO_DEMO_CACHE_DIR` apuntando a una carpeta que contenga `node_modules/playwright-core`.
- **No encuentra navegador**: definí `VIDEO_DEMO_BROWSER` con la ruta completa al ejecutable (`chrome.exe`, `msedge.exe`, `google-chrome`, etc.).
- **Playwright sin su binario privado de `ffmpeg`** (por ejemplo si se instaló con `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`): `demo-lib.mjs` usa automáticamente `page.screencast.start({ onFrame })` y ensambla los cuadros directamente con el `ffmpeg` del sistema (`PATH`), evitando doble compresión cuando el archivo intermedio es `.mp4`.
- **Playwright < 1.59**: `createDemo` detecta que `page.screencast` no existe y usa automáticamente `recordVideo` del contexto. En ese modo la grabación empieza al abrir la página (incluso si `autoStart: false`); usá `--trim-start` en `postprocess.mjs` para quitar la preparación.
- **Sin `ffmpeg`**: `postprocess.mjs` devuelve `status: "fallback_raw"` y copia la captura original para no bloquear la entrega.
