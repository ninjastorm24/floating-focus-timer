type ViewSnapshot = import('../shared/timer-api').PublishedTimerSnapshot;
type TimerBridge = import('../shared/timer-api').TimerApi;
type PlannerBridge = import('../shared/v2-types').PlannerApi;
type PlannerTask = import('../shared/v2-types').TaskRecord;

interface Window {
  timer: TimerBridge;
  planner: PlannerBridge;
}

const compactMode = location.pathname === '/compact.html';
document.documentElement.classList.toggle('compact', compactMode);

function measureCompact() {
  if (document.querySelector<HTMLElement>('#session-view')!.hidden) throw new Error('Timer is not ready');
  const bounds = document.querySelector<HTMLElement>('.shell')!.getBoundingClientRect();
  return { width: Math.ceil(bounds.width), height: Math.ceil(bounds.height) };
}

function formatTodayLocal(): string {
  const now = new Date();
  const y = String(now.getFullYear()).padStart(4, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftLocalDate(dateText: string, deltaDays: number): string {
  const [year, month, day] = dateText.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = String(shifted.getUTCFullYear()).padStart(4, '0');
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatReadableDay(dateText: string): string {
  const parsed = new Date(`${dateText}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateText;
  return parsed.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
}

function mountTimerView(timer: TimerBridge): Promise<void> {
  const view = document.querySelector<HTMLElement>('#session-view')!;
  const phaseLabel = document.querySelector<HTMLElement>('#phase')!;
  const remaining = document.querySelector<HTMLElement>('#remaining')!;
  const duration = document.querySelector<HTMLElement>('#duration')!;
  const reserve = document.querySelector<HTMLProgressElement>('#reserve')!;
  const primary = document.querySelector<HTMLButtonElement>('#primary')!;
  const reset = document.querySelector<HTMLButtonElement>('#reset')!;
  const status = document.querySelector<HTMLElement>('#status')!;
  const error = document.querySelector<HTMLElement>('#timer-error')!;

  const floatButton = document.querySelector<HTMLButtonElement>('#float')!;
  const expand = document.querySelector<HTMLButtonElement>('#expand')!;
  const menu = document.querySelector<HTMLElement>('#positions')!;
  const choices = Array.from(menu.querySelectorAll<HTMLButtonElement>('button'));
  floatButton.hidden = reset.hidden = compactMode;
  expand.hidden = !compactMode;
  const mode = compactMode ? 'Compact' : 'Full';

  const phases = {
    Ready: { label: 'Focus', action: 'start', button: 'Start', message: 'Timer reset.' },
    Running: { label: 'Focus', action: 'pause', button: 'Pause', message: 'Timer running.' },
    Paused: { label: 'Paused', action: 'resume', button: 'Resume', message: 'Timer paused.' },
    Complete: { label: 'Complete', action: 'start', button: 'Start', message: 'Focus session complete.' },
  } as const;
  let current: ViewSnapshot | undefined;
  let pending = false;

  function render(snapshot: ViewSnapshot): void {
    if (current && snapshot.revision <= current.revision) return;

    const phase = phases[snapshot.phase];
    if (snapshot.phase !== current?.phase) {
      view.dataset.phase = snapshot.phase;
      phaseLabel.textContent = phase.label;
      primary.textContent = compactMode ? '' : phase.button;
      if (compactMode) {
        primary.setAttribute('aria-label', phase.button + ' timer');
        primary.title = phase.button + ' timer';
      }
      if (current && snapshot.presentation === mode && !document.hidden) status.textContent = phase.message;
    }
    if (snapshot.displayText !== current?.displayText) {
      remaining.textContent = snapshot.displayText;
      reserve.value = snapshot.remainingMs / (snapshot.configuredSeconds * 1000);
    }
    if (snapshot.configuredSeconds !== current?.configuredSeconds) duration.textContent = snapshot.configuredSeconds / 60 + ' min session';
    if (current?.selectedAnchor !== snapshot.selectedAnchor) {
      for (const choice of choices) {
        choice.setAttribute('aria-checked', String(choice.dataset.anchor === snapshot.selectedAnchor));
      }
    }
    if (!compactMode && snapshot.placementFailed && !current?.placementFailed) {
      reportError('The floating timer no longer fits this display. Choose Float to try again.');
    }
    if (current && current.presentation !== snapshot.presentation && snapshot.presentation === mode) {
      (compactMode ? primary : floatButton).focus();
    }
    current = snapshot;
  }

  function reportError(message: string, compactMessage = 'Try again'): void {
    error.textContent = compactMode ? compactMessage : message;
    error.title = message;
    error.hidden = false;
  }

  async function run(action: 'start' | 'pause' | 'resume' | 'reset'): Promise<void> {
    if (pending) return;
    pending = true;
    error.hidden = true;
    try {
      render(await timer[action]());
    } catch {
      reportError('The timer could not complete that action. Try again.');
    } finally {
      pending = false;
    }
  }

  primary.addEventListener('click', () => {
    if (current) void run(phases[current.phase].action);
  });
  reset.addEventListener('click', () => { void run('reset'); });

  menu.addEventListener('toggle', () => {
    const opened = menu.matches(':popover-open');
    floatButton.setAttribute('aria-expanded', String(opened));
    if (opened) choices.find((choice) => choice.getAttribute('aria-checked') === 'true')?.focus();
  });
  menu.addEventListener('keydown', (event) => {
    const index = choices.indexOf(document.activeElement as HTMLButtonElement);
    const offsets: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 3, ArrowUp: -3 };
    if (event.key in offsets) {
      event.preventDefault();
      choices[(index + offsets[event.key] + choices.length) % choices.length].focus();
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      menu.hidePopover();
      floatButton.focus();
    }
  });
  for (const choice of choices) {
    choice.addEventListener('click', async () => {
      menu.hidePopover();
      error.hidden = true;
      try {
        const anchor = choice.dataset.anchor as ViewSnapshot['selectedAnchor'];
        if ((await timer.float(anchor)).ok) return;
      } catch { /* The full window stays available for retry. */ }
      reportError('Couldn’t place the timer on this display. Choose a position to try again.');
      floatButton.focus();
    });
  }
  expand.addEventListener('click', async () => {
    error.hidden = true;
    try {
      if ((await timer.expand()).ok) return;
    } catch { /* Display the same retry action for a failed invoke. */ }
    reportError('Couldn’t expand the timer. Try again.', 'Retry expand');
  });

  const unsubscribe = timer.onSnapshot(render);
  window.addEventListener('pagehide', unsubscribe, { once: true });
  return timer.getSnapshot().then((snapshot) => {
    render(snapshot);
    view.hidden = false;
    primary.focus();
  }).catch(() => { reportError('Could not load the timer. Reopen the window to try again.'); });
}

function mountPlannerView(planner: PlannerBridge): Promise<void> {
  const header = document.querySelector<HTMLElement>('#planner-header')!;
  const listCard = document.querySelector<HTMLElement>('#planner-list-card')!;
  const detailCard = document.querySelector<HTMLElement>('#task-detail-card')!;
  const feedback = document.querySelector<HTMLElement>('#planner-feedback')!;

  const prevDay = document.querySelector<HTMLButtonElement>('#prev-day')!;
  const nextDay = document.querySelector<HTMLButtonElement>('#next-day')!;
  const todayDay = document.querySelector<HTMLButtonElement>('#today-day')!;
  const dayInput = document.querySelector<HTMLInputElement>('#planner-day')!;
  const dayLabel = document.querySelector<HTMLElement>('#planner-day-label')!;
  const addButton = document.querySelector<HTMLButtonElement>('#add-task')!;
  const taskList = document.querySelector<HTMLElement>('#task-list')!;

  const detailEmpty = document.querySelector<HTMLElement>('#detail-empty')!;
  const detailContent = document.querySelector<HTMLElement>('#detail-content')!;
  const detailStatus = document.querySelector<HTMLElement>('#detail-status')!;
  const detailDay = document.querySelector<HTMLElement>('#detail-day')!;
  const detailTitle = document.querySelector<HTMLElement>('#detail-title')!;
  const detailProgress = document.querySelector<HTMLElement>('#detail-progress')!;
  const detailBar = document.querySelector<HTMLProgressElement>('#detail-bar')!;
  const toggleStatusButton = document.querySelector<HTMLButtonElement>('#toggle-task-status')!;
  const editButton = document.querySelector<HTMLButtonElement>('#edit-task')!;
  const moveButton = document.querySelector<HTMLButtonElement>('#move-task')!;

  const plannerStatus = document.querySelector<HTMLElement>('#planner-status')!;
  const plannerError = document.querySelector<HTMLElement>('#planner-error')!;

  const dialog = document.querySelector<HTMLDialogElement>('#task-dialog')!;
  const form = document.querySelector<HTMLFormElement>('#task-form')!;
  const dialogHeading = document.querySelector<HTMLElement>('#dialog-heading')!;
  const fieldTitle = document.querySelector<HTMLElement>('#field-title')!;
  const fieldEstimate = document.querySelector<HTMLElement>('#field-estimate')!;
  const fieldDate = document.querySelector<HTMLElement>('#field-date')!;
  const inputTitle = document.querySelector<HTMLInputElement>('#input-title')!;
  const inputEstimate = document.querySelector<HTMLInputElement>('#input-estimate')!;
  const inputDate = document.querySelector<HTMLInputElement>('#input-date')!;
  const dialogError = document.querySelector<HTMLElement>('#dialog-error')!;
  const dialogCancel = document.querySelector<HTMLButtonElement>('#dialog-cancel')!;

  let selectedDay = formatTodayLocal();
  let tasks: PlannerTask[] = [];
  let selectedTaskId: string | null = null;
  let dialogMode: 'add' | 'edit' | 'move' = 'add';
  let loadSequence = 0;

  function selectedTask(): PlannerTask | undefined {
    return tasks.find((task) => task.id === selectedTaskId);
  }

  function showPlannerError(message: string): void {
    plannerError.textContent = message;
    plannerError.hidden = false;
  }

  function clearPlannerError(): void {
    plannerError.hidden = true;
    plannerError.textContent = '';
  }

  function announce(message: string): void {
    plannerStatus.textContent = message;
  }

  function renderPlanner(): void {
    dayInput.value = selectedDay;
    dayLabel.textContent = formatReadableDay(selectedDay);

    taskList.replaceChildren();
    if (tasks.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = 'No tasks planned for this day.';
      taskList.append(empty);
    } else {
      for (const task of tasks) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `task-row${task.completed ? ' is-done' : ''}`;
        button.setAttribute('role', 'listitem');
        button.setAttribute('aria-pressed', String(task.id === selectedTaskId));

        const title = document.createElement('span');
        title.className = 'task-row-title';
        title.textContent = task.title;

        const meta = document.createElement('span');
        meta.className = 'task-row-meta';
        meta.textContent = `${task.completed ? 'Finished' : 'Unfinished'} · ${task.completedSessions} of ${task.estimatedPomodoros} Pomodoro${task.estimatedPomodoros === 1 ? '' : 's'}`;

        button.append(title, meta);
        button.addEventListener('click', () => {
          selectedTaskId = task.id;
          clearPlannerError();
          renderPlanner();
        });
        taskList.append(button);
      }
    }

    const active = selectedTask();
    if (!active) {
      detailEmpty.hidden = false;
      detailContent.hidden = true;
      return;
    }

    detailEmpty.hidden = true;
    detailContent.hidden = false;
    detailStatus.textContent = active.completed ? 'Finished' : 'Unfinished';
    detailStatus.classList.toggle('is-done', active.completed);
    detailDay.textContent = active.plannedDate;
    detailTitle.textContent = active.title;
    detailProgress.textContent = `${active.completedSessions} of ${active.estimatedPomodoros} Pomodoro${active.estimatedPomodoros === 1 ? '' : 's'} completed`;
    detailBar.value = Math.min(1, active.completedSessions / active.estimatedPomodoros);
    detailBar.classList.toggle('is-done', active.completed);
    toggleStatusButton.textContent = active.completed ? 'Mark unfinished' : 'Mark finished';
  }

  async function loadDay(date: string, preferredTaskId: string | null = null): Promise<void> {
    if (!date) return;
    const sequence = ++loadSequence;
    clearPlannerError();
    try {
      const loaded = await planner.listTasksByDate(date);
      if (sequence !== loadSequence) return;
      selectedDay = date;
      tasks = loaded;
      if (preferredTaskId && tasks.some((task) => task.id === preferredTaskId)) {
        selectedTaskId = preferredTaskId;
      } else if (selectedTaskId && tasks.some((task) => task.id === selectedTaskId)) {
        // Keep current selection when reloading the same day.
      } else {
        selectedTaskId = tasks[0]?.id ?? null;
      }
      renderPlanner();
    } catch {
      if (sequence === loadSequence) {
        showPlannerError('Could not load tasks for that day. Try again.');
      }
    }
  }

  function openDialog(mode: 'add' | 'edit' | 'move'): void {
    const active = selectedTask();
    if (mode !== 'add' && !active) return;
    dialogMode = mode;
    dialogError.hidden = true;
    dialogError.textContent = '';

    const isMove = mode === 'move';
    dialogHeading.textContent = mode === 'add' ? 'Add task' : mode === 'edit' ? 'Edit task' : 'Move task';
    fieldTitle.hidden = isMove;
    fieldEstimate.hidden = isMove;
    fieldDate.hidden = !isMove;

    if (mode === 'add') {
      inputTitle.value = '';
      inputEstimate.value = '1';
    } else if (mode === 'edit' && active) {
      inputTitle.value = active.title;
      inputEstimate.value = String(active.estimatedPomodoros);
    } else if (mode === 'move' && active) {
      inputDate.value = active.plannedDate;
    }

    dialog.showModal();
    (isMove ? inputDate : inputTitle).focus();
  }

  prevDay.addEventListener('click', () => { void loadDay(shiftLocalDate(selectedDay, -1)); });
  nextDay.addEventListener('click', () => { void loadDay(shiftLocalDate(selectedDay, 1)); });
  todayDay.addEventListener('click', () => { void loadDay(formatTodayLocal()); });
  dayInput.addEventListener('change', () => {
    if (dayInput.value) void loadDay(dayInput.value);
  });

  addButton.addEventListener('click', () => openDialog('add'));
  editButton.addEventListener('click', () => openDialog('edit'));
  moveButton.addEventListener('click', () => openDialog('move'));
  dialogCancel.addEventListener('click', () => dialog.close());

  toggleStatusButton.addEventListener('click', async () => {
    const active = selectedTask();
    if (!active) return;
    clearPlannerError();
    try {
      const updated = await planner.setTaskCompleted(active.id, !active.completed);
      tasks = tasks.map((task) => (task.id === updated.id ? updated : task));
      renderPlanner();
      announce(updated.completed ? `Marked "${updated.title}" finished.` : `Marked "${updated.title}" unfinished.`);
    } catch {
      showPlannerError('Could not update task status. Try again.');
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    dialogError.hidden = true;
    dialogError.textContent = '';

    try {
      if (dialogMode === 'move') {
        const active = selectedTask();
        if (!active) return;
        const destination = inputDate.value;
        if (!destination) {
          dialogError.textContent = 'Choose a valid destination day.';
          dialogError.hidden = false;
          return;
        }
        const moved = await planner.moveTask(active.id, destination);
        dialog.close();
        await loadDay(moved.plannedDate, moved.id);
        announce(`Moved "${moved.title}" to ${moved.plannedDate} with all completed sessions.`);
        return;
      }

      const title = inputTitle.value.trim();
      const estimate = Number(inputEstimate.value);
      if (!title) {
        dialogError.textContent = 'Enter a task name.';
        dialogError.hidden = false;
        inputTitle.focus();
        return;
      }
      if (!Number.isInteger(estimate) || estimate < 1 || estimate > 999) {
        dialogError.textContent = 'Estimate must be a whole number between 1 and 999.';
        dialogError.hidden = false;
        inputEstimate.focus();
        return;
      }

      if (dialogMode === 'add') {
        const created = await planner.createTask({
          title,
          plannedDate: selectedDay,
          estimatedPomodoros: estimate,
        });
        dialog.close();
        await loadDay(selectedDay, created.id);
        announce(`Added "${created.title}".`);
      } else {
        const active = selectedTask();
        if (!active) return;
        const updated = await planner.updateTask({
          id: active.id,
          title,
          estimatedPomodoros: estimate,
        });
        dialog.close();
        tasks = tasks.map((task) => (task.id === updated.id ? updated : task));
        renderPlanner();
        announce(`Updated "${updated.title}".`);
      }
    } catch {
      dialogError.textContent = 'Could not save task changes. Check your input and try again.';
      dialogError.hidden = false;
    }
  });

  header.hidden = false;
  listCard.hidden = false;
  detailCard.hidden = false;
  feedback.hidden = false;
  return loadDay(selectedDay);
}

const timerViewReady = mountTimerView(window.timer);
if (!compactMode && window.planner) {
  void mountPlannerView(window.planner);
}
