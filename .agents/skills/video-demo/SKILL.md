---
name: video-demo
description: Graba videos demo pulidos de aplicaciones web (nuevas features, flujos completos, formularios o animaciones) con cursor suave, efecto de clic, tipeo humano, scroll fluido y exportación a MP4 (por defecto) o GIF, verificados visualmente antes de entregar. Requiere Node.js, playwright-core y Chrome/Edge; ffmpeg para MP4/GIF. Usala cuando el usuario pida grabar una demo, mostrar un cambio visual para un PR o documentar en video cómo funciona una pantalla o flujo web.
---

# Video Demo de Aplicaciones Web

Objetivo: producir un video demo corto, fluido y verificado cuadro por cuadro que muestre el valor real de una pantalla o funcionalidad web (nueva o existente), sin ruido ni pasos mecánicos.

## Reglas de ejecución

- **Sin tocar dependencias del proyecto objetivo**: usá la instalación existente de `playwright`/`playwright-core` del repo si ya la tiene; si no, pedí confirmación antes de instalar `playwright-core` en el caché global (`~/.cache/video-demo`). Nunca agregues paquetes al `package.json` del proyecto para grabar una demo.
- **Usar el navegador del sistema**: el runner (`scripts/demo-lib.mjs`) busca Chrome o Edge ya instalados en la máquina antes de intentar bajar Chromium. En redes restringidas no descarga binarios si hay Chrome/Edge local.
- **Privacidad primero**: nunca grabes secretos, tokens, `.env`, datos reales de personas ni pantallas de login/credenciales. Hacé la autenticación antes de iniciar la grabación o enmascará los datos sensibles con `demo.mask()`.
- **Verificación visual obligatoria**: antes de dar por terminada la demo, generá la hoja de contacto (`--contact-sheet`) e inspeccionala visualmente (usando la herramienta de lectura de imágenes/archivos que tenga tu entorno) para confirmar que no hay pantallas en blanco, errores, cortes ni datos expuestos.
- **Limpieza al terminar**: cerrá cualquier servidor de desarrollo temporal que hayas levantado y borrá los archivos intermedios (`.webm`, `.tmp-video-demo/`, `contact-sheet.png`), salvo el script de grabación si el usuario pidió conservarlo para regenerar la demo.

## Paso 0: Contexto y prerequisitos

1. **Entendé qué mostrar**:
   - Si es un cambio reciente, mirá `git status`, `git diff` o los archivos modificados para identificar rutas, componentes, estados nuevos y animaciones.
   - Si es una feature existente, leé las rutas y componentes involucrados para conocer el flujo feliz y los selectores accesibles (`getByRole`, `getByLabel`, `getByPlaceholder`).
2. **Identificá la URL de prueba**:
   - Si el usuario ya dio una URL activa, usala.
   - Si no, fijate en `package.json` (o equivalente) cómo levantar el servidor local (`dev` o `preview`). Confirmá que responda antes de grabar.
3. **Diagnosticá el entorno en un solo comando**:
   - Corré `node <ruta-skill>/scripts/check-env.mjs` (reemplazá `<ruta-skill>` por la carpeta donde está instalada esta skill, p. ej. `.agents/skills/video-demo` o `.claude/skills/video-demo`).
   - El JSON informa si Node (`>= 20`), `playwright-core`/`playwright`, Chrome/Edge y `ffmpeg` están listos.
   - Si `playwright.found` es `false`, pedí confirmación y ejecutá el `installCommand` que devuelve el propio script (instala solo `playwright-core` en `~/.cache/video-demo` con `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`).
   - Si falta `ffmpeg`, avisá que la entrega quedará en el `.webm` crudo generado por Playwright.

## Paso 1: Diseñar el guion (storyboard)

Antes de escribir código de grabación, definí un guion breve de **15 a 45 segundos** (leé [guion-y-ritmo.md](./references/guion-y-ritmo.md) para tiempos y criterio visual):

- **Arrancá en la acción**: si hace falta login, seeds o estado previo, hacelo con `autoStart: false` antes de `demo.startRecording()`.
- **Una idea por escena**: estado inicial limpio (600–800 ms) → interacción principal (filtros, formulario, animación) → resultado visible (900–1300 ms para leerlo).
- **Elementos discretos (opcionales)**:
  - Usá `demo.caption("...")` solo en cambios de escena clave (frases de 3–6 palabras, máximo 2–4 por demo). En móvil con barra inferior o pantallas con toasts abajo, usá `position: 'top'`.
  - Usá `demo.highlight(locator)` solo si un cambio de resultado es sutil (por ejemplo, un contador o badge que se actualiza lejos del cursor).
  - Usá zoom dinámico (`demo.withZoom()` / `demo.zoomTo()`) **solo cuando realmente ayude a leer un detalle chico** (máximo 1–2 momentos por demo, nunca automático en cada clic); mantené `scale` moderado (`1.3–1.5`) o usá `viewport: 'desktop-lg'` (`1440×900`) si querés más píxeles de margen.
  - Usá `--frame` en el postprocesado solo cuando el video se vaya a incrustar como pieza de presentación; por defecto conservá el viewport 1:1 nítido.
- **Confirmación cuando hay ambigüedad**: si el pedido es amplio ("grabá una demo de la app") y admite recorridos muy distintos, proponé primero un guion corto de 4–6 pasos y pedí el visto bueno antes de grabar. Si ya pidió una pantalla o feature concreta, avanzá directo.

## Paso 2: Validar la app y los selectores

Hacé una corrida rápida sin grabar (o inspeccioná los componentes) para confirmar:

- Que la página carga sin errores de consola ni requests 4xx/5xx inesperados.
- Si falta backend o querés datos determinísticos y limpios, interceptá requests con `demo.page.route(...)` usando datos ficticios realistas.
- Que cada selector elegido es único y estable (preferí `getByRole`, `getByLabel`, `getByText` o `data-testid` antes que clases CSS frágiles).

## Paso 3: Escribir y ejecutar el script de grabación

Creá un script temporal (por ejemplo en `.tmp-video-demo/record.mjs`) importando `createDemo` desde [demo-lib.mjs](./scripts/demo-lib.mjs). Si el usuario quiere regenerar la demo a futuro, preguntale si prefiere guardar el script en una ruta estable (ej. `demos/scripts/<nombre>.mjs`). Leé la referencia completa en [api-runner.md](./references/api-runner.md).

Ejemplo mínimo:

```javascript
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Ajustá <ruta-skill> según dónde esté instalada la skill en el proyecto.
const libUrl = pathToFileURL(path.resolve('<ruta-skill>/scripts/demo-lib.mjs')).href;
const { createDemo } = await import(libUrl);

const demo = await createDemo({
  outputPath: '.tmp-video-demo/raw.mp4',
  viewport: 'desktop',
  autoStart: false,
});

let result;
try {
  await demo.goto('http://localhost:4173');
  await demo.startRecording();
  await demo.pause(700);

  await demo.caption('Filtrar y crear nueva tarea');
  await demo.click(demo.page.getByRole('button', { name: 'Nueva tarea' }));
  await demo.type(demo.page.getByLabel('Título'), 'Revisar flujo de cobros');
  await demo.click(demo.page.getByRole('button', { name: 'Guardar' }));
  await demo.pause(1100);
} finally {
  result = await demo.finish();
}
console.log(JSON.stringify(result));
```

Corré el script con `node .tmp-video-demo/record.mjs`.

## Paso 4: Postprocesar a MP4 (o GIF) y hoja de contacto

Ejecutá [postprocess.mjs](./scripts/postprocess.mjs) sobre la ruta devuelta por `demo.finish()` (`result.videoPath`):

```bash
node <ruta-skill>/scripts/postprocess.mjs \
  --input .tmp-video-demo/raw.mp4 \
  --output ./demo-feature \
  --format mp4 \
  --contact-sheet .tmp-video-demo/contact-sheet.png
```

Opciones frecuentes:
- `--format gif` (o `--format both` si el usuario quiere MP4 y GIF).
- `--gif-width 960` / `--gif-fps 15` para GIFs nítidos y livianos.
- `--max-width 1280` para reducir limpiamente si grabaste con `viewport: 'desktop-hd'` (`deviceScaleFactor: 2`).
- `--frame` para agregar un marco oscuro muy discreto con bordes redondeados (opt-in; funciona en MP4 y GIF).
- Si usaste `zoomTo`/`withZoom`, `postprocess.mjs` detecta automáticamente el archivo `.camera.json` adjunto; pasá `--no-zoom` si querés renderizar la misma toma en `1.0x` sin re-grabar.
- `--trim-start` / `--trim-end` / `--speed` para ajustar el ritmo sin re-grabar.

El script imprime JSON por stdout con duración, resolución y tamaño final.

## Paso 5: Verificación visual obligatoria

1. Abrí `.tmp-video-demo/contact-sheet.png` para revisar 9 momentos distribuidos de todo el video.
2. Verificá que:
   - No haya pantallas en blanco, loaders eternos, fuentes sin cargar, banners de error ni texto cortado.
   - El cursor (o indicador táctil en móvil), el efecto de clic y los subtítulos (si usaste) se vean nítidos y no tapen elementos clave ni queden debajo de modales.
   - No aparezca ningún token, email real ni dato sensible.
3. Si detectás un problema de ritmo, selector o visual, ajustá el script, re-grabá y volvé a verificar.

## Paso 6: Entrega y limpieza

1. Ubicá el video final en la ruta solicitada por el usuario (o en la raíz/carpeta `demos/` según convenga en el proyecto, evitando ensuciar el repo si no quiere versionar binarios: avisale si conviene ignorarlo en `.gitignore`).
2. Cerrá el servidor temporal que levantaste y borrá `.tmp-video-demo/` junto con cualquier archivo intermedio (`.mp4`/`.webm` crudo, `.camera.json`, `contact-sheet.png`).
3. Informá al usuario:
   - Ruta final del archivo (`.mp4` y/o `.gif`), resolución, duración y peso.
   - Un resumen corto escena por escena (listo para pegar en un PR o mensaje).
   - Qué servidor levantaste y cerraste (si aplica) y si enmascaraste o simulaste algún dato.
