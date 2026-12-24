---
name: video-demo
description: Graba videos demo pulidos de aplicaciones web (nuevas features, flujos completos, formularios o animaciones) con cursor suave, efecto de clic, tipeo humano, scroll fluido y exportación a MP4 y GIF. Requiere Node.js, playwright-core y Chrome, Edge o Chromium; ffmpeg para MP4/GIF. Usala cuando el usuario pida grabar una demo, mostrar un cambio visual para un PR o documentar en video cómo funciona una pantalla o flujo web.
---

# Video Demo de Aplicaciones Web

Objetivo: producir un video demo fluido que muestre una funcionalidad web (nueva o existente) de forma que alguien que no la conoce entienda cómo se llega a cada pantalla y qué pasa en cada paso.

El usuario no tiene por qué conocer las opciones de esta skill: elegilas vos según el caso y contale en la entrega lo que haya quedado afuera.

## Reglas de ejecución

- **Sin tocar dependencias del proyecto objetivo**: usá la instalación existente de `playwright`/`playwright-core` del repo si ya la tiene; si no, pedí confirmación antes de instalar `playwright-core` en el caché global (`~/.cache/video-demo`). Nunca agregues paquetes al `package.json` del proyecto para grabar una demo.
- **Usar el navegador del sistema**: el runner (`scripts/demo-lib.mjs`) usa Chrome o Edge ya instalados (en Linux, también Chromium) y nunca descarga navegadores.
- **Datos de prueba**: grabá con usuarios y datos ficticios; nunca con secretos ni datos reales de personas.
- **Las acciones son reales**: cada clic y formulario de la demo se ejecuta contra el backend de esa URL. Grabá solo contra un entorno local o con respuestas simuladas (`demo.page.route()`); si la URL apunta a un entorno compartido o a producción, no ejecutes acciones que escriban, borren o envíen algo sin confirmación explícita del usuario.
- **Recorrido completo, sin saltos**: mostrá en pantalla todo lo que un usuario de producción haría para llegar a cada paso (ver Paso 1).
- **Limpieza al terminar**: cerrá cualquier servidor de desarrollo temporal que hayas levantado y borrá los archivos intermedios (`.webm`, `.tmp-video-demo/`), salvo el script de grabación si el usuario pidió conservarlo para regenerar la demo.

## Paso 0: Contexto y prerequisitos

1. **Entendé qué mostrar**:
   - Si es un cambio reciente, mirá `git status`, `git diff` o los archivos modificados para identificar rutas, componentes, estados nuevos y animaciones.
   - Si es una feature existente, leé las rutas y componentes involucrados para conocer el flujo feliz y los selectores accesibles (`getByRole`, `getByLabel`, `getByPlaceholder`).
2. **Identificá la URL de prueba**:
   - Si el usuario ya dio una URL activa, usala, respetando la regla de acciones reales.
   - Si no, fijate en `package.json` (o equivalente) cómo levantar el servidor local (`dev` o `preview`). Confirmá que responda antes de grabar.
3. **Diagnosticá el entorno en un solo comando**:
   - Corré `node <ruta-skill>/scripts/check-env.mjs` (reemplazá `<ruta-skill>` por la carpeta donde está instalada esta skill, p. ej. `.agents/skills/video-demo` o `.claude/skills/video-demo`).
   - El JSON informa si Node (`>= 20`), `playwright-core`/`playwright`, el navegador y `ffmpeg` están listos.
   - Si `playwright.found` es `false`, pedí confirmación y ejecutá el `installCommand` que devuelve el propio script (instala solo `playwright-core` en `~/.cache/video-demo` con `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`).
   - Si falta `ffmpeg`, avisá que la entrega quedará en el `.webm` crudo generado por Playwright.

## Paso 1: Diseñar el guion (storyboard)

Antes de escribir código de grabación, definí un guion (leé [guion-y-ritmo.md](./references/guion-y-ritmo.md) para tiempos y criterio visual):

- **Empezá donde empieza el usuario**: si la app tiene un login real, el video arranca ahí y se ve completo, con un usuario de prueba. Si no, en la primera pantalla a la que se entra en producción, no directamente en la que cambió.
- **Llegá a cada pantalla con clics**, como lo haría un usuario. No cambies de pantalla, de usuario o de datos por detrás (URL directa, respuestas simuladas distintas, recarga): quien mira no entiende qué pasó.
- **Lo que no existe en producción queda afuera**: herramientas de desarrollo, selectores de rol o puesto de prueba, seeds. Hacelo antes de grabar, con `autoStart: false` y `demo.startRecording()` cuando la app ya esté en el punto de partida.
- **Si un salto es inevitable** (pasa el tiempo, sigue otra persona, hay que preparar datos), hacelo dentro de `demo.transition('Un año después, en una nueva declaración', async () => { ... })`: muestra una placa que lo explica y deja la preparación fuera del video. Un subtítulo no alcanza. Después de la placa, volvé a empezar desde una pantalla reconocible y seguí con clics.
- **La duración la define el recorrido**: no recortes pasos para acortar. Acelerá lo repetitivo (menos pausas, `--speed`).
- **Una idea por escena**: estado inicial limpio (600–800 ms) → interacción principal (filtros, formulario, animación) → resultado visible (900–1300 ms para leerlo).
- **Elementos discretos (opcionales)**:
  - Usá `demo.caption("...")` solo en cambios de escena clave (frases de 3–6 palabras, máximo 2–4 por demo). En móvil con barra inferior o pantallas con toasts abajo, usá `position: 'top'`.
  - Usá `demo.highlight(locator)` solo si un cambio de resultado es sutil (por ejemplo, un contador o badge que se actualiza lejos del cursor).
  - Si el flujo descarga un archivo (PDF, imagen), usá `demo.showDownload(locator)` en vez de `demo.click()`: la descarga ocurre fuera de la página y, si no, no se ve en el video. Si es un archivo simulado, avisale al usuario.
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
});

let result;
try {
  await demo.goto('http://localhost:4173');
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

La grabación empieza sola en el primer `demo.goto()`, con la página ya cargada. Después de cada acción importante esperá su resultado (`await demo.page.getByText('...').waitFor()`): si el flujo no llegó a donde debía, el script falla en vez de grabar algo equivocado.

Corré el script con `node .tmp-video-demo/record.mjs` y mirá `result.warnings`: corregí lo que se pueda y contale el resto al usuario.

## Paso 4: Postprocesar a MP4 y GIF

Ejecutá [postprocess.mjs](./scripts/postprocess.mjs) sobre la ruta devuelta por `demo.finish()` (`result.videoPath`):

```bash
node <ruta-skill>/scripts/postprocess.mjs \
  --input .tmp-video-demo/raw.mp4 \
  --output ./demo-feature
```

Genera `demo-feature.mp4` y `demo-feature.gif`: entregá los dos.

Opciones frecuentes:
- `--format mp4` o `--format gif` solo si el usuario pide uno de los dos.
- `--gif-width` / `--gif-fps` si el GIF queda muy pesado para donde se va a compartir.
- `--max-width 1280` para reducir limpiamente si grabaste con `viewport: 'desktop-hd'` (`deviceScaleFactor: 2`).
- `--frame` para agregar un marco oscuro muy discreto con bordes redondeados (opt-in; funciona en MP4 y GIF).
- Si usaste `zoomTo`/`withZoom`, `postprocess.mjs` detecta automáticamente el archivo `.camera.json` adjunto; pasá `--no-zoom` si querés renderizar la misma toma en `1.0x` sin re-grabar.
- `--trim-start` / `--trim-end` / `--speed` para ajustar el ritmo sin re-grabar.

El script imprime JSON por stdout con duración, resolución y tamaño final.

## Paso 5: Revisión visual, solo si hay dudas

Si el script terminó sin errores ni avisos y cada paso esperó su resultado, entregá sin revisar los cuadros. Revisalos si queda una duda notable: hubo avisos en `result.warnings`, tuviste que corregir el script por algo que se veía mal, o hay algo en pantalla que no pudiste confirmar desde el script.

1. Sumá `--contact-sheet .tmp-video-demo/contact-sheet.png` al postprocesado: genera un cuadro por segundo, en una o más imágenes (`contactSheets` en el JSON). Abrilas todas.
2. Buscá pantallas en blanco, loaders eternos, errores, texto cortado, elementos tapados o corridos, y saltos que no se entienden.
3. Si hay un problema, ajustá el script y volvé a grabar.

## Paso 6: Entrega y limpieza

1. Ubicá el video final en la ruta solicitada por el usuario (o en la raíz/carpeta `demos/` según convenga en el proyecto, evitando ensuciar el repo si no quiere versionar binarios: avisale si conviene ignorarlo en `.gitignore`).
2. Cerrá el servidor temporal que levantaste y borrá `.tmp-video-demo/` junto con cualquier archivo intermedio (`.mp4`/`.webm` crudo, `.camera.json`).
3. Informá al usuario:
   - Ruta final de cada archivo (`.mp4` y `.gif`), resolución, duración y peso.
   - Un resumen corto escena por escena (listo para pegar en un PR o mensaje).
   - Qué servidor levantaste y cerraste (si aplica), qué datos o archivos son simulados y lo que haya quedado afuera o avisado `result.warnings`.
