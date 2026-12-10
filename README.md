# Demos

Workspace de desarrollo de la skill `video-demo` (compatible con Antigravity y Claude Code) y aplicación web de prueba (`demo-app`) para validarla de punta a punta.

## Requisitos

- Node.js >= 20
- Google Chrome o Microsoft Edge instalado en el sistema (el runner evita descargar navegadores extra)
- `ffmpeg` en `PATH` para exportar a `.mp4` y `.gif` (sin `ffmpeg`, el runner conserva el `.webm` crudo)

## Instalación y scripts

```bash
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install
```

- `npm run demo-app`: levanta la app web de prueba en `http://127.0.0.1:4173` (puerto configurable vía `PORT`).
- `npm run skills:sync`: copia `skills/video-demo/` a `.agents/skills/video-demo/` y `.claude/skills/video-demo/`.

## Estructura

- `skills/video-demo/`: fuente de la skill (estándar Agent Skills: `SKILL.md`, `scripts/`, `references/`).
- `.agents/skills/video-demo/` y `.claude/skills/video-demo/`: copias sincronizadas para Antigravity y Claude Code.
- `demo-app/`: tablero de tareas sin dependencias externas (`node:http`) usado para validar grabaciones.
- `samples/`: videos de muestra generados durante la validación (`demo-tablero.mp4`, `demo-tablero.gif`, `demo-tablero-framed.mp4`, `demo-tablero-mobile.mp4`, `demo-tablero-zoom.mp4`).

## Uso en otros proyectos

Copiá `skills/video-demo/` dentro de `.agents/skills/video-demo/` (Antigravity / Codex) y/o `.claude/skills/video-demo/` (Claude Code) del repositorio destino. Si el proyecto no declara `playwright` ni `playwright-core`, la skill utiliza un caché global en `~/.cache/video-demo`.
