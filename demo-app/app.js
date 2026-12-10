const initialTasks = [
  {
    id: 1,
    title: 'Optimizar caché de consultas de reportes',
    description: 'Reducir latencia del tablero ejecutivo mediante índices compuestos y revalidación.',
    priority: 'Alta',
    owner: 'Lucía R.',
    status: 'in_progress',
  },
  {
    id: 2,
    title: 'Validar accesibilidad en selector de fechas',
    description: 'Asegurar navegación completa con teclado y etiquetas ARIA en el calendario.',
    priority: 'Media',
    owner: 'Martín G.',
    status: 'review',
  },
  {
    id: 3,
    title: 'Configurar alertas de latencia en API',
    description: 'Umbral p95 en 400 ms con notificación al canal operativo.',
    priority: 'Media',
    owner: 'Camila P.',
    status: 'done',
  },
  {
    id: 4,
    title: 'Rediseñar tarjetas de resumen semanal',
    description: 'Ajustar jerarquía visual y contraste en modo claro y oscuro.',
    priority: 'Baja',
    owner: 'Mateo V.',
    status: 'in_progress',
  },
  {
    id: 5,
    title: 'Auditar permisos de exportación CSV',
    description: 'Restringir descarga masiva únicamente a perfiles auditores.',
    priority: 'Alta',
    owner: 'Lucía R.',
    status: 'review',
  },
];

const STATUS_LABELS = {
  in_progress: 'En curso',
  review: 'Revisión',
  done: 'Completada',
};

const PRIORITY_CLASSES = {
  Alta: 'badge-high',
  Media: 'badge-medium',
  Baja: 'badge-low',
};

const state = {
  tasks: [...initialTasks],
  filter: 'all',
  query: '',
  nextId: 6,
  newestId: null,
};

const gridEl = document.getElementById('task-grid');
const searchEl = document.getElementById('search-input');
const progressTextEl = document.getElementById('progress-text');
const progressFillEl = document.getElementById('progress-fill');
const progressBarEl = document.getElementById('progress-bar');
const dialogEl = document.getElementById('task-dialog');
const formEl = document.getElementById('task-form');
const titleInput = document.getElementById('task-title');
const ownerInput = document.getElementById('task-owner');
const prioritySelect = document.getElementById('task-priority');
const descInput = document.getElementById('task-desc');
const titleErrorEl = document.getElementById('title-error');
const toastEl = document.getElementById('toast');
const themeBtn = document.getElementById('theme-toggle');
const themeIcon = document.getElementById('theme-icon');
const themeLabel = document.getElementById('theme-label');

let toastTimer = null;

function showToast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2800);
}

function updateProgress() {
  const total = state.tasks.length;
  const doneCount = state.tasks.filter((t) => t.status === 'done').length;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;
  progressTextEl.textContent = `${doneCount} / ${total}`;
  progressFillEl.style.width = `${pct}%`;
  progressBarEl.setAttribute('aria-valuenow', String(pct));
}

function getFilteredTasks() {
  const q = state.query.trim().toLowerCase();
  return state.tasks.filter((task) => {
    const matchesFilter = state.filter === 'all' || task.status === state.filter;
    const matchesQuery =
      !q ||
      task.title.toLowerCase().includes(q) ||
      task.owner.toLowerCase().includes(q);
    return matchesFilter && matchesQuery;
  });
}

function renderBoard() {
  updateProgress();
  const visibleTasks = getFilteredTasks();
  gridEl.innerHTML = '';

  if (visibleTasks.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No hay tareas que coincidan con el filtro actual.';
    gridEl.appendChild(empty);
    return;
  }

  for (const task of visibleTasks) {
    const card = document.createElement('article');
    const isDone = task.status === 'done';
    card.className = `task-card${isDone ? ' is-done' : ''}${task.id === state.newestId ? ' is-entering' : ''}`;
    card.dataset.taskId = String(task.id);

    card.innerHTML = `
      <div>
        <div class="card-meta">
          <span class="badge ${PRIORITY_CLASSES[task.priority] || 'badge-medium'}">${task.priority}</span>
          <span class="status-label">${STATUS_LABELS[task.status]}</span>
        </div>
        <h3></h3>
        <p></p>
      </div>
      <div class="card-footer">
        <span class="owner-pill"></span>
        <button type="button" class="btn-complete${isDone ? ' is-done' : ''}">
          ${isDone ? '✓ Completada' : 'Marcar lista'}
        </button>
      </div>
    `;

    card.querySelector('h3').textContent = task.title;
    card.querySelector('p').textContent = task.description || 'Sin descripción adicional.';
    card.querySelector('.owner-pill').textContent = task.owner;

    const toggleBtn = card.querySelector('.btn-complete');
    toggleBtn.setAttribute('aria-label', `${isDone ? 'Reabrir' : 'Completar'} ${task.title}`);
    toggleBtn.addEventListener('click', () => {
      task.status = isDone ? 'in_progress' : 'done';
      state.newestId = null;
      renderBoard();
      showToast(task.status === 'done' ? `Completada: ${task.title}` : `Reabierta: ${task.title}`);
    });

    gridEl.appendChild(card);
  }
}

document.querySelectorAll('.filter-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    state.filter = chip.dataset.filter;
    state.newestId = null;
    document.querySelectorAll('.filter-chip').forEach((c) => {
      const active = c === chip;
      c.classList.toggle('is-active', active);
      c.setAttribute('aria-pressed', String(active));
    });
    renderBoard();
  });
});

searchEl.addEventListener('input', (event) => {
  state.query = event.target.value;
  state.newestId = null;
  renderBoard();
});

document.getElementById('new-task-btn').addEventListener('click', () => {
  formEl.reset();
  titleErrorEl.hidden = true;
  dialogEl.showModal();
  titleInput.focus();
});

function closeDialog() {
  dialogEl.close();
}

document.getElementById('dialog-close').addEventListener('click', closeDialog);
document.getElementById('dialog-cancel').addEventListener('click', closeDialog);

formEl.addEventListener('submit', (event) => {
  event.preventDefault();
  const title = titleInput.value.trim();
  const owner = ownerInput.value.trim() || 'Equipo';

  if (!title) {
    titleErrorEl.hidden = false;
    titleInput.focus();
    return;
  }

  const newTask = {
    id: state.nextId++,
    title,
    description: descInput.value.trim(),
    priority: prioritySelect.value,
    owner,
    status: 'in_progress',
  };

  state.tasks.unshift(newTask);
  state.newestId = newTask.id;
  state.filter = 'all';
  state.query = '';
  searchEl.value = '';

  document.querySelectorAll('.filter-chip').forEach((c) => {
    const active = c.dataset.filter === 'all';
    c.classList.toggle('is-active', active);
    c.setAttribute('aria-pressed', String(active));
  });

  dialogEl.close();
  renderBoard();
  showToast(`Tarea creada: ${newTask.title}`);
});

themeBtn.addEventListener('click', () => {
  const isDark = document.documentElement.dataset.theme === 'dark';
  const nextDark = !isDark;
  if (nextDark) {
    document.documentElement.dataset.theme = 'dark';
    themeIcon.textContent = '☀';
    themeLabel.textContent = 'Tema claro';
  } else {
    delete document.documentElement.dataset.theme;
    themeIcon.textContent = '☾';
    themeLabel.textContent = 'Tema oscuro';
  }
  themeBtn.setAttribute('aria-pressed', String(nextDark));
});

renderBoard();
