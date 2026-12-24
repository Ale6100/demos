# Demos

Workspace de desarrollo de la skill `video-demo` (compatible con Antigravity y Claude Code) y aplicación web de prueba (`demo-app`) para validarla de punta a punta.

## Requisitos

- Node.js >= 20
- Google Chrome o Microsoft Edge instalado en el sistema, o Chromium en Linux (el runner evita descargar navegadores extra)
- `ffmpeg` en `PATH` para exportar a `.mp4` y `.gif` (sin `ffmpeg`, el runner conserva el `.webm` crudo)

## Instalación y scripts

```bash
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install
```

- `npm run demo-app`: levanta la app web de prueba en `http://127.0.0.1:4173` (puerto configurable vía `PORT`).
- `npm test`: corre los tests de la skill.
- `npm run skills:sync`: copia `skills/video-demo/` a `.agents/skills/video-demo/` y `.claude/skills/video-demo/`.

## Estructura

- `skills/video-demo/`: fuente de la skill (estándar Agent Skills: `SKILL.md`, `scripts/`, `references/`).
- `.agents/skills/video-demo/` y `.claude/skills/video-demo/`: copias sincronizadas para Antigravity y Claude Code.
- `demo-app/`: tablero de tareas sin dependencias externas (`node:http`) usado para validar grabaciones.
- `samples/`: videos de muestra generados durante la validación.

## Tests

Usan `node:test`, sin dependencias extra, y viven en `tests/`, fuera de la skill, para que no se copien a otros proyectos. Corren contra el navegador del sistema y un servidor local propio; los que codifican video se omiten si falta `ffmpeg`. Cubren lo que puede fallar sin que se note en el resultado: la duración del video, el comienzo de la grabación, los saltos entre pantallas, las barras de scroll, los archivos descargados y los recuadros de resaltado.

## Uso en otros proyectos

Copiá `skills/video-demo/` dentro de `.agents/skills/video-demo/` (Antigravity / Codex) y/o `.claude/skills/video-demo/` (Claude Code) del repositorio destino. Si el proyecto no declara `playwright` ni `playwright-core`, la skill utiliza un caché global en `~/.cache/video-demo`.
