# Guía de Guion y Ritmo

Un buen video demo muestra en pocos segundos **qué hace la pantalla y cómo se siente usarla**, sin aburrir ni marear.

## Duración recomendada

| Tipo de demo | Duración ideal | Escenas sugeridas |
| --- | --- | --- |
| Cambio puntual o bugfix visual | 10–18 s | Estado inicial → interacción → resultado |
| Nueva feature o formulario | 20–35 s | Contexto → completar flujo → validación/resultado |
| Recorrido multi-pantalla o responsive | 30–50 s | Vista principal → flujo clave → vista secundaria/móvil |

Si supera los 50 segundos, conviene dividir en dos clips cortos o acelerar las transiciones repetitivas (`--speed 1.15`).

## Tiempos y pausas (pacing)

El ojo humano necesita unos cientos de milisegundos para registrar qué cambió después de una acción:

| Momento | Pausa recomendada | Motivo |
| --- | --- | --- |
| Al comenzar la grabación | `600–800 ms` | Deja ver la pantalla en reposo antes de mover el cursor. |
| Antes de abrir un modal o cambiar de vista | `300–450 ms` | Evita que el cambio parezca brusco. |
| Después de tipear un buscador con debounce | `600–900 ms` | Da tiempo a que aparezcan y se lean los resultados filtrados. |
| Al finalizar una animación o mostrar un toast | `1000–1400 ms` | Deja apreciar el estado final antes de pasar o cortar. |
| Al cerrar el video | `900–1200 ms` | Evita un corte seco sobre el último clic. |

## Reglas de oro visuales

1. **Setup fuera de cámara**:
   - Usá `autoStart: false` en `createDemo()`, hacé login, cargá fixtures o navegá hasta la ruta previa, y recién ahí llamá `await demo.startRecording()`.
   - Alternativamente, pasá `storageState: 'auth.json'` para arrancar ya autenticado.
2. **Datos realistas y limpios**:
   - Evitá textos como `"test 123"`, `"asdf"` o `"foo bar"`. Usá nombres y montos verosímiles del dominio (por ejemplo `"Revisar flujo de facturación"`).
   - Si una tabla o perfil trae emails/teléfonos reales de un entorno de staging, usá `demo.mask(locator)` o interceptá la respuesta con `demo.page.route(...)`.
3. **Subtítulos (`caption`) con moderación**:
   - Úsalos solo para marcar hitos de 3–6 palabras (ej. `"Filtrar incidencias por prioridad"`, `"Crear tarea desde el modal"`).
   - No pongas un subtítulo por cada clic: si la UI ya se entiende sola, menos es más.
   - Si grabás en `mobile` (donde suele haber barra inferior) o la pantalla muestra toasts abajo, usá `caption('...', { position: 'top' })` para no tapar controles.
   - Limpiá el subtítulo con `demo.clearCaption()` antes de cerrar si ya no aporta.
4. **Resaltado (`highlight`) y atajos (`showKey`) puntuales**:
   - `highlight()` sirve cuando el efecto de una acción ocurre lejos del cursor (ej. un contador en el header que sube de 3 a 4 mientras el usuario hace clic abajo).
   - `press('Control+KeyK', { showKey: true })` es útil solo si estás demostrando un atajo de teclado o cierre con `Esc`.
5. **Marco estético (`--frame`) y vista móvil**:
   - Por defecto dejá el video en **viewport limpio 1:1** (es más nítido en PRs de GitHub/GitLab y mensajes).
   - Activá `--frame` cuando quieras un acabado tipo presentación (fondo oscuro neutro y bordes redondeados).
   - Para apps diseñadas *mobile-first*, usá `viewport: 'mobile'`: el runner cambia automáticamente la flecha de escritorio por un indicador táctil discreto.
6. **Animaciones y movimiento**:
   - Nunca desactives `prefers-reduced-motion: reduce` salvo que la demo muestre ese modo; por defecto dejá que las transiciones CSS y animaciones de la app se reproduzcan completas antes de seguir.
   - En pantallas largas, usá `demo.scrollTo(locator)` o `demo.scrollBy(320)` para desplazarte suavemente en lugar de saltar de golpe.

## Zoom dinámico (cuándo SÍ y cuándo NO)

El zoom dinámico acerca la cámara suavemente en postprocesado (`demo.withZoom()` / `demo.zoomTo()`) sin distorsionar el DOM ni los modales, pero **abusar de él marea al espectador y vuelve pesada la demo**.

- **Cuándo SÍ conviene:**
  - Al completar un formulario chico o un diálogo compacto dentro de una pantalla de escritorio amplia (`1280×720` o `1440×900`).
  - Para mostrar un cambio sutil en un área reducida (un badge, contador de progreso, tooltip, fila de tabla o mensaje de validación).
  - Regla práctica: **1 o máximo 2 momentos por demo**, con `scale` moderado (`1.3–1.5`), sostenido al menos **2–4 segundos** (si querés margen extra de píxeles al acercar, grabá con `viewport: 'desktop-lg'` y opcionalmente `--max-width 1280`).
- **Cuándo NO conviene:**
  - Cuando el control ya es grande y legible a `1.0x`.
  - En `viewport: 'mobile'` (la pantalla ya ocupa el encuadre útil).
  - Hacer zoom-in y zoom-out en cada clic o saltar en *ping-pong* entre extremos opuestos de la pantalla.

## Checklist de privacidad antes de entregar

- [ ] No hay claves API, tokens, headers `Authorization` ni cookies visibles en pantalla.
- [ ] No hay archivos `.env`, consola con secretos ni URLs internas confidenciales visibles si la demo se comparte afuera.
- [ ] Todos los datos personales o de clientes son ficticios o están enmascarados.
