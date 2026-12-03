type ViewSnapshot = import('../shared/timer-api').PublishedTimerSnapshot;
type TimerBridge = import('../shared/timer-api').TimerApi;
type FocusDuration = import('../core/focus').FocusDurationMinutes;
type PlannerBridge = import('../shared/v2-types').PlannerApi;
type PlannerTask = import('../shared/v2-types').TaskRecord;
type WeeklyHistory = import('../shared/v2-types').WeeklyHistorySummary;
type DashboardData = import('../shared/v2-types').DashboardMetrics;
type AiPlannerBridge = import('../shared/ai-planner-types').AiPlannerApi;

interface Window {
  timer: TimerBridge;
  planner: PlannerBridge;
  aiPlanner: AiPlannerBridge;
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

function formatTriggerDay(dateText: string): string {
  const parsed = new Date(`${dateText}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateText;
  return parsed.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function formatMonthYear(year: number, monthIndex: number): string {
  return new Date(year, monthIndex, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function formatUtcDateParts(year: number, monthIndex: number, day: number): string {
  const d = new Date(Date.UTC(year, monthIndex, day));
  const y = String(d.getUTCFullYear()).padStart(4, '0');
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

interface CalendarControl {
  setSelected(dateText: string, syncMonth?: boolean): void;
  focusSelected(): void;
}

function createCalendarControl(options: {
  monthLabel: HTMLElement;
  prevBtn: HTMLButtonElement;
  nextBtn: HTMLButtonElement;
  grid: HTMLElement;
  preview: HTMLElement;
  todayBtn: HTMLButtonElement;
  onSelect: (dateText: string) => void;
  onEscape?: () => void;
}): CalendarControl {
  let selected = formatTodayLocal();
  let viewYear = Number(selected.slice(0, 4));
  let viewMonth = Number(selected.slice(5, 7)) - 1;

  function render(focusDate: string | null = null): void {
    const today = formatTodayLocal();
    options.monthLabel.textContent = formatMonthYear(viewYear, viewMonth);
    options.preview.textContent = formatTriggerDay(selected);

    const firstWeekday = (new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const totalCells = firstWeekday + daysInMonth > 35 ? 42 : 35;

    options.grid.replaceChildren();
    let buttonToFocus: HTMLButtonElement | null = null;

    for (let i = 0; i < totalCells; i++) {
      const dayOffset = i - firstWeekday + 1;
      const cellDate = formatUtcDateParts(viewYear, viewMonth, dayOffset);
      const isOutside = dayOffset < 1 || dayOffset > daysInMonth;
      const isToday = cellDate === today;
      const isSelected = cellDate === selected;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cal-day${isOutside ? ' is-outside' : ''}${isToday ? ' is-today' : ''}`;
      btn.dataset.date = cellDate;
      btn.setAttribute('aria-selected', String(isSelected));
      btn.setAttribute('aria-label', formatReadableDay(cellDate));
      btn.textContent = String(Number(cellDate.slice(8, 10)));
      btn.addEventListener('click', () => {
        selected = cellDate;
        viewYear = Number(cellDate.slice(0, 4));
        viewMonth = Number(cellDate.slice(5, 7)) - 1;
        render();
        options.onSelect(cellDate);
      });
      if (focusDate && cellDate === focusDate) {
        buttonToFocus = btn;
      }
      options.grid.append(btn);
    }

    if (buttonToFocus) {
      buttonToFocus.focus();
    }
  }

  function shiftMonth(delta: number, focusDayOfMonth: number | null = null): void {
    const target = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    viewYear = target.getUTCFullYear();
    viewMonth = target.getUTCMonth();
    let focusDate: string | null = null;
    if (focusDayOfMonth !== null) {
      const maxDay = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
      focusDate = formatUtcDateParts(viewYear, viewMonth, Math.min(focusDayOfMonth, maxDay));
    }
    render(focusDate);
  }

  options.prevBtn.addEventListener('click', () => shiftMonth(-1));
  options.nextBtn.addEventListener('click', () => shiftMonth(1));
  options.todayBtn.addEventListener('click', () => {
    const today = formatTodayLocal();
    selected = today;
    viewYear = Number(today.slice(0, 4));
    viewMonth = Number(today.slice(5, 7)) - 1;
    render();
    options.onSelect(today);
  });

  options.grid.addEventListener('keydown', (event) => {
    const active = document.activeElement as HTMLButtonElement | null;
    const currentDate = active?.dataset.date;
    if (!currentDate) return;
    const deltas: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    if (event.key in deltas) {
      event.preventDefault();
      const nextDate = shiftLocalDate(currentDate, deltas[event.key]);
      viewYear = Number(nextDate.slice(0, 4));
      viewMonth = Number(nextDate.slice(5, 7)) - 1;
      render(nextDate);
    } else if (event.key === 'PageUp') {
      event.preventDefault();
      shiftMonth(-1, Number(currentDate.slice(8, 10)));
    } else if (event.key === 'PageDown') {
      event.preventDefault();
      shiftMonth(1, Number(currentDate.slice(8, 10)));
    } else if (event.key === 'Escape' && options.onEscape) {
      event.preventDefault();
      options.onEscape();
    }
  });

  return {
    setSelected(dateText: string, syncMonth = true) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) return;
      selected = dateText;
      if (syncMonth) {
        viewYear = Number(dateText.slice(0, 4));
        viewMonth = Number(dateText.slice(5, 7)) - 1;
      }
      render();
    },
    focusSelected() {
      const target = options.grid.querySelector<HTMLButtonElement>(`button[data-date="${selected}"]`)
        ?? options.grid.querySelector<HTMLButtonElement>('button');
      target?.focus();
    },
  };
}

function formatShortMonthDay(dateText: string, includeYear = false): string {
  const parsed = new Date(`${dateText}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateText;
  return parsed.toLocaleDateString(
    undefined,
    includeYear ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' },
  );
}

function formatWeekdayShort(dateText: string): string {
  const parsed = new Date(`${dateText}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateText;
  return parsed.toLocaleDateString(undefined, { weekday: 'short' });
}

function formatFocusMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem ? `${hours}h ${rem}m` : `${hours}h`;
}

function formatGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'GOOD MORNING';
  if (hour < 18) return 'GOOD AFTERNOON';
  return 'GOOD EVENING';
}

function createCheckmarkSvg(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 14 14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'm3 7.3 2.5 2.5L11 4.2');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

interface TimerController {
  ready: Promise<void>;
  setSelectedTask(task: PlannerTask | null, resetStandalone?: boolean): void;
  startForTask(task: PlannerTask): Promise<void>;
  onFocusCompleted(listener: (runId: string) => void): void;
  onPhaseChange(listener: (isReady: boolean) => void): void;
  onSnapshotUpdate(listener: (snapshot: ViewSnapshot) => void): void;
}

function mountTimerView(timer: TimerBridge): TimerController {
  const view = document.querySelector<HTMLElement>('#session-view')!;
  const phaseLabel = document.querySelector<HTMLElement>('#phase')!;
  const remaining = document.querySelector<HTMLElement>('#remaining')!;
  const duration = document.querySelector<HTMLElement>('#duration')!;
  const reserve = document.querySelector<HTMLProgressElement>('#reserve')!;
  const primary = document.querySelector<HTMLButtonElement>('#primary')!;
  const skipBreak = document.querySelector<HTMLButtonElement>('#skip-break')!;
  const reset = document.querySelector<HTMLButtonElement>('#reset')!;
  const status = document.querySelector<HTMLElement>('#status')!;
  const error = document.querySelector<HTMLElement>('#timer-error')!;

  const targetLabel = document.querySelector<HTMLElement>('#focus-target-label')!;
  const focusModeToggle = document.querySelector<HTMLButtonElement>('#focus-mode-toggle')!;
  const durationSelect = document.querySelector<HTMLSelectElement>('#focus-duration')!;
  const durationTrigger = document.querySelector<HTMLButtonElement>('#duration-trigger')!;
  const durationTriggerText = document.querySelector<HTMLElement>('#duration-trigger-text')!;
  const durationMenu = document.querySelector<HTMLElement>('#duration-menu')!;
  const durationChoices = Array.from(durationMenu.querySelectorAll<HTMLButtonElement>('button'));
  const cycleStrip = document.querySelector<HTMLElement>('#cycle-strip')!;

  const floatButton = document.querySelector<HTMLButtonElement>('#float')!;
  const expand = document.querySelector<HTMLButtonElement>('#expand')!;
  const menu = document.querySelector<HTMLElement>('#positions')!;
  const choices = Array.from(menu.querySelectorAll<HTMLButtonElement>('button'));
  floatButton.hidden = compactMode;
  expand.hidden = !compactMode;
  const mode = compactMode ? 'Compact' : 'Full';

  let current: ViewSnapshot | undefined;
  let pending = false;
  let selectedTaskRef: PlannerTask | null = null;
  let useStandalone = false;
  const completionListeners: Array<(runId: string) => void> = [];
  const phaseListeners: Array<(isReady: boolean) => void> = [];
  const snapshotListeners: Array<(snapshot: ViewSnapshot) => void> = [];

  function primaryActionFor(snapshot: ViewSnapshot): { action: 'start' | 'pause' | 'resume'; button: string } {
    if (snapshot.phase === 'Ready') return { action: 'start', button: 'Start' };
    if (snapshot.phase === 'Running') return { action: 'pause', button: 'Pause' };
    return { action: 'resume', button: 'Resume' };
  }

  function formatPhaseLabel(snapshot: ViewSnapshot): string {
    const slotText = compactMode ? `${snapshot.cyclePosition}/4` : `${snapshot.cyclePosition} of 4`;
    if (snapshot.kind === 'ShortBreak') {
      if (snapshot.phase === 'Paused') return compactMode ? `Paused · ${slotText}` : `Break paused · ${slotText}`;
      return compactMode ? `Break · ${slotText}` : `Short break · ${slotText}`;
    }
    if (snapshot.kind === 'LongBreak') {
      if (snapshot.phase === 'Paused') return compactMode ? `Paused · ${slotText}` : `Break paused · ${slotText}`;
      return `Long break · ${slotText}`;
    }
    if (snapshot.phase === 'Paused') return `Paused · ${slotText}`;
    return `Focus · ${slotText}`;
  }

  function formatDurationLabel(snapshot: ViewSnapshot): string {
    const mins = Math.round(snapshot.configuredSeconds / 60);
    if (snapshot.kind === 'ShortBreak') return `${mins} min short break`;
    if (snapshot.kind === 'LongBreak') return `${mins} min long break`;
    return `${mins} min focus`;
  }

  function announcementFor(prev: ViewSnapshot, next: ViewSnapshot): string | null {
    if (prev.kind === 'Focus' && next.kind === 'ShortBreak') {
      return 'Focus session complete. Short break started.';
    }
    if (prev.kind === 'Focus' && next.kind === 'LongBreak') {
      return 'Focus session complete. Long break started.';
    }
    if (prev.kind !== 'Focus' && next.phase === 'Ready') {
      return 'Break ended. Ready for next focus session.';
    }
    if (prev.phase !== next.phase) {
      if (next.phase === 'Running') return 'Timer running.';
      if (next.phase === 'Paused') return 'Timer paused.';
      return 'Timer reset.';
    }
    return null;
  }

  function renderFocusTarget(snapshot: ViewSnapshot): void {
    if (compactMode) return;
    if (snapshot.kind !== 'Focus') {
      targetLabel.textContent = snapshot.kind === 'LongBreak' ? 'Long break in progress' : 'Short break in progress';
      focusModeToggle.hidden = true;
      return;
    }
    if (snapshot.phase !== 'Ready') {
      targetLabel.textContent = snapshot.activeTask
        ? `Focusing on: ${snapshot.activeTask.title}`
        : 'Standalone focus';
      focusModeToggle.hidden = true;
      return;
    }

    const candidate = selectedTaskRef;
    if (candidate && !useStandalone) {
      targetLabel.textContent = `Ready for task: ${candidate.title}`;
      focusModeToggle.textContent = 'Use standalone';
      focusModeToggle.hidden = false;
    } else {
      targetLabel.textContent = 'Standalone focus';
      if (candidate) {
        focusModeToggle.textContent = 'Focus on selected task';
        focusModeToggle.hidden = false;
      } else {
        focusModeToggle.hidden = true;
      }
    }
  }

  function renderCycleStrip(snapshot: ViewSnapshot): void {
    if (compactMode) return;
    cycleStrip.replaceChildren();
    const isBreak = snapshot.kind !== 'Focus';
    for (let slot = 1; slot <= 4; slot++) {
      const step = document.createElement('div');
      const isCurrent = slot === snapshot.cyclePosition;
      const isPast = slot < snapshot.cyclePosition;
      step.className = `cycle-step${isPast ? ' is-past' : ''}${isCurrent ? (isBreak ? ' is-break' : ' is-current') : ''}`;
      const title = document.createElement('strong');
      title.textContent = `Focus ${slot}`;
      const breakMinutes = (snapshot.focusMinutes / 5) * (slot === 4 ? 3 : 1);
      const caption = document.createElement('span');
      caption.textContent = `${breakMinutes}m ${slot === 4 ? 'long break' : 'break'}`;
      step.append(title, caption);
      cycleStrip.append(step);
    }
  }

  function render(snapshot: ViewSnapshot): void {
    if (current && snapshot.revision <= current.revision) return;

    const prev = current;
    const isBreak = snapshot.kind !== 'Focus';
    const primaryMeta = primaryActionFor(snapshot);

    view.dataset.phase = snapshot.phase;
    view.dataset.kind = snapshot.kind;
    phaseLabel.textContent = formatPhaseLabel(snapshot);

    primary.textContent = compactMode ? '' : primaryMeta.button;
    if (compactMode) {
      primary.setAttribute('aria-label', `${primaryMeta.button} timer`);
      primary.title = `${primaryMeta.button} timer`;
    }

    skipBreak.hidden = !isBreak;
    skipBreak.textContent = compactMode ? '' : 'Skip break';
    if (compactMode) {
      skipBreak.setAttribute('aria-label', 'Skip break');
      skipBreak.title = 'Skip break';
    }
    reset.hidden = compactMode || isBreak;

    if (!compactMode) {
      const locked = snapshot.phase !== 'Ready';
      durationSelect.value = String(snapshot.focusMinutes);
      durationSelect.disabled = locked;
      durationTrigger.disabled = locked;
      durationTriggerText.textContent = `${snapshot.focusMinutes} min`;
      if (locked && durationMenu.matches(':popover-open')) {
        durationMenu.hidePopover();
      }
      for (const option of durationChoices) {
        option.setAttribute('aria-checked', String(Number(option.dataset.minutes) === snapshot.focusMinutes));
      }
      renderFocusTarget(snapshot);
      renderCycleStrip(snapshot);
    }

    if (prev && snapshot.presentation === mode && !document.hidden) {
      const msg = announcementFor(prev, snapshot);
      if (msg) status.textContent = msg;
    }

    remaining.textContent = snapshot.displayText;
    reserve.value = snapshot.configuredSeconds > 0
      ? snapshot.remainingMs / (snapshot.configuredSeconds * 1000)
      : 0;
    duration.textContent = formatDurationLabel(snapshot);

    if (prev?.selectedAnchor !== snapshot.selectedAnchor) {
      for (const choice of choices) {
        choice.setAttribute('aria-checked', String(choice.dataset.anchor === snapshot.selectedAnchor));
      }
    }
    if (!compactMode && snapshot.placementFailed && !prev?.placementFailed) {
      reportError('The floating timer no longer fits this display. Choose Float to try again.');
    }
    if (prev && prev.presentation !== snapshot.presentation && snapshot.presentation === mode) {
      (compactMode ? primary : floatButton).focus();
    }

    current = snapshot;

    for (const listener of snapshotListeners) {
      listener(snapshot);
    }

    if (!prev || (prev.phase === 'Ready') !== (snapshot.phase === 'Ready')) {
      const isReady = snapshot.phase === 'Ready';
      for (const listener of phaseListeners) {
        listener(isReady);
      }
    }

    if (snapshot.lastCompletedRunId && snapshot.lastCompletedRunId !== prev?.lastCompletedRunId) {
      for (const listener of completionListeners) {
        listener(snapshot.lastCompletedRunId);
      }
    }
  }

  function reportError(message: string, compactMessage = 'Try again'): void {
    error.textContent = compactMode ? compactMessage : message;
    error.title = message;
    error.hidden = false;
  }

  async function runAction(exec: () => Promise<ViewSnapshot>): Promise<void> {
    if (pending) return;
    pending = true;
    error.hidden = true;
    try {
      render(await exec());
    } catch {
      reportError('The timer could not complete that action. Try again.');
    } finally {
      pending = false;
    }
  }

  primary.addEventListener('click', () => {
    if (!current) return;
    const action = primaryActionFor(current).action;
    if (action === 'start') {
      const taskId = !compactMode && !useStandalone && selectedTaskRef
        ? selectedTaskRef.id
        : null;
      void runAction(() => timer.start(taskId));
    } else {
      void runAction(() => timer[action]());
    }
  });

  reset.addEventListener('click', () => {
    void runAction(() => timer.reset());
  });

  skipBreak.addEventListener('click', () => {
    void runAction(() => timer.skipBreak());
  });

  durationSelect.addEventListener('change', () => {
    const minutes = Number(durationSelect.value) as FocusDuration;
    void runAction(() => timer.setDuration(minutes));
  });

  durationMenu.addEventListener('toggle', () => {
    const opened = durationMenu.matches(':popover-open');
    durationTrigger.setAttribute('aria-expanded', String(opened));
    if (opened) {
      durationChoices.find((choice) => choice.getAttribute('aria-checked') === 'true')?.focus();
    }
  });
  durationMenu.addEventListener('keydown', (event) => {
    const index = durationChoices.indexOf(document.activeElement as HTMLButtonElement);
    const offsets: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 2, ArrowUp: -2 };
    if (event.key in offsets) {
      event.preventDefault();
      durationChoices[(index + offsets[event.key] + durationChoices.length) % durationChoices.length].focus();
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      durationMenu.hidePopover();
      durationTrigger.focus();
    }
  });
  for (const option of durationChoices) {
    option.addEventListener('click', () => {
      durationMenu.hidePopover();
      const minutes = Number(option.dataset.minutes) as FocusDuration;
      durationSelect.value = String(minutes);
      void runAction(() => timer.setDuration(minutes));
      durationTrigger.focus();
    });
  }

  focusModeToggle.addEventListener('click', () => {
    useStandalone = !useStandalone;
    if (current) renderFocusTarget(current);
  });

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
  const ready = timer.getSnapshot().then((snapshot) => {
    render(snapshot);
    view.hidden = false;
    primary.focus();
  }).catch(() => { reportError('Could not load the timer. Reopen the window to try again.'); });

  return {
    ready,
    setSelectedTask(task, resetStandalone = false) {
      selectedTaskRef = task;
      if (resetStandalone) useStandalone = false;
      if (current) renderFocusTarget(current);
    },
    async startForTask(task) {
      selectedTaskRef = task;
      useStandalone = false;
      if (current) renderFocusTarget(current);
      if (current && current.phase === 'Ready') {
        await runAction(() => timer.start(task.id));
      }
    },
    onFocusCompleted(listener) {
      completionListeners.push(listener);
    },
    onPhaseChange(listener) {
      phaseListeners.push(listener);
      if (current) listener(current.phase === 'Ready');
    },
    onSnapshotUpdate(listener) {
      snapshotListeners.push(listener);
      if (current) listener(current);
    },
  };
}

function mountPlannerView(planner: PlannerBridge, timerController: TimerController): Promise<void> {
  const titlebar = document.querySelector<HTMLElement>('#window-titlebar')!;
  const sidebar = document.querySelector<HTMLElement>('#app-sidebar')!;
  const header = document.querySelector<HTMLElement>('#planner-header')!;
  const heroGreeting = document.querySelector<HTMLElement>('#hero-greeting')!;
  const heroTitle = document.querySelector<HTMLElement>('#hero-title')!;
  const heroSubtitle = document.querySelector<HTMLElement>('#hero-subtitle')!;
  const kpiGrid = document.querySelector<HTMLElement>('#kpi-grid')!;
  const kpiFocusLabel = document.querySelector<HTMLElement>('#kpi-focus-label')!;
  const kpiFocusValue = document.querySelector<HTMLElement>('#kpi-focus-value')!;
  const kpiFocusBadge = document.querySelector<HTMLElement>('#kpi-focus-badge')!;
  const kpiFocusSub = document.querySelector<HTMLElement>('#kpi-focus-sub')!;
  const kpiTasksValue = document.querySelector<HTMLElement>('#kpi-tasks-value')!;
  const kpiTasksBadge = document.querySelector<HTMLElement>('#kpi-tasks-badge')!;
  const kpiTasksSub = document.querySelector<HTMLElement>('#kpi-tasks-sub')!;
  const kpiStreakValue = document.querySelector<HTMLElement>('#kpi-streak-value')!;
  const kpiStreakSub = document.querySelector<HTMLElement>('#kpi-streak-sub')!;
  const kpiPomsValue = document.querySelector<HTMLElement>('#kpi-poms-value')!;
  const kpiPomsBadge = document.querySelector<HTMLElement>('#kpi-poms-badge')!;
  const kpiPomsSub = document.querySelector<HTMLElement>('#kpi-poms-sub')!;

  const weeklyInsightCard = document.querySelector<HTMLElement>('#weekly-insight-card')!;
  const insightRange = document.querySelector<HTMLElement>('#insight-range')!;
  const insightTotalTime = document.querySelector<HTMLElement>('#insight-total-time')!;
  const insightCompletedTasks = document.querySelector<HTMLElement>('#insight-completed-tasks')!;
  const insightPomodoros = document.querySelector<HTMLElement>('#insight-pomodoros')!;
  const insightYAxis = document.querySelector<HTMLElement>('#insight-yaxis')!;
  const insightChart = document.querySelector<HTMLElement>('#insight-chart')!;
  const openFullHistory = document.querySelector<HTMLButtonElement>('#open-full-history')!;

  const plannerWorkspace = document.querySelector<HTMLElement>('#planner-workspace')!;
  const dayNav = document.querySelector<HTMLElement>('#day-nav')!;
  const tabPlanner = document.querySelector<HTMLButtonElement>('#tab-planner')!;
  const tabHistory = document.querySelector<HTMLButtonElement>('#tab-history')!;
  const activeTimerPill = document.querySelector<HTMLButtonElement>('#active-timer-pill')!;

  const listCard = document.querySelector<HTMLElement>('#planner-list-card')!;
  const detailCard = document.querySelector<HTMLElement>('#task-detail-card')!;
  const feedback = document.querySelector<HTMLElement>('#planner-feedback')!;

  const historyView = document.querySelector<HTMLElement>('#history-view')!;
  const prevWeekButton = document.querySelector<HTMLButtonElement>('#prev-week')!;
  const nextWeekButton = document.querySelector<HTMLButtonElement>('#next-week')!;
  const weekRangeLabel = document.querySelector<HTMLElement>('#week-range')!;
  const weekTotalsLabel = document.querySelector<HTMLElement>('#week-totals')!;
  const historyBars = document.querySelector<HTMLElement>('#history-bars')!;
  const historyDayHeading = document.querySelector<HTMLElement>('#history-day-heading')!;
  const historyDayTotal = document.querySelector<HTMLElement>('#history-day-total')!;
  const historyRecords = document.querySelector<HTMLElement>('#history-records')!;

  const prevDay = document.querySelector<HTMLButtonElement>('#prev-day')!;
  const nextDay = document.querySelector<HTMLButtonElement>('#next-day')!;
  const dayInput = document.querySelector<HTMLInputElement>('#planner-day')!;
  const dateTrigger = document.querySelector<HTMLButtonElement>('#date-trigger')!;
  const dateTriggerText = document.querySelector<HTMLElement>('#date-trigger-text')!;
  const calendarPopover = document.querySelector<HTMLElement>('#calendar-popover')!;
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
  const focusSelectedButton = document.querySelector<HTMLButtonElement>('#focus-selected-task')!;
  const toggleStatusButton = document.querySelector<HTMLButtonElement>('#toggle-task-status')!;
  const toggleStatusLabel = document.querySelector<HTMLElement>('#toggle-task-status-label')!;
  const toggleStatusIconDone = document.querySelector<SVGElement>('#toggle-status-icon-done')!;
  const toggleStatusIconReopen = document.querySelector<SVGElement>('#toggle-status-icon-reopen')!;
  const editButton = document.querySelector<HTMLButtonElement>('#edit-task')!;
  const moveButton = document.querySelector<HTMLButtonElement>('#move-task')!;
  const deleteButton = document.querySelector<HTMLButtonElement>('#delete-task')!;

  const plannerStatus = document.querySelector<HTMLElement>('#planner-status')!;
  const plannerError = document.querySelector<HTMLElement>('#planner-error')!;

  const dialog = document.querySelector<HTMLDialogElement>('#task-dialog')!;
  const form = document.querySelector<HTMLFormElement>('#task-form')!;
  const dialogIcon = document.querySelector<HTMLElement>('#dialog-icon')!;
  const dialogHeading = document.querySelector<HTMLElement>('#dialog-heading')!;
  const dialogSubtitle = document.querySelector<HTMLElement>('#dialog-subtitle')!;
  const dialogClose = document.querySelector<HTMLButtonElement>('#dialog-close')!;
  const fieldTitle = document.querySelector<HTMLElement>('#field-title')!;
  const fieldEstimate = document.querySelector<HTMLElement>('#field-estimate')!;
  const fieldDate = document.querySelector<HTMLElement>('#field-date')!;
  const fieldDelete = document.querySelector<HTMLElement>('#field-delete')!;
  const deleteConfirmText = document.querySelector<HTMLElement>('#delete-confirm-text')!;
  const deleteConfirmNote = document.querySelector<HTMLElement>('#delete-confirm-note')!;
  const dialogKbdHints = document.querySelector<HTMLElement>('#dialog-kbd-hints')!;
  const inputTitle = document.querySelector<HTMLInputElement>('#input-title')!;
  const titleCharCount = document.querySelector<HTMLElement>('#title-char-count')!;
  const inputEstimate = document.querySelector<HTMLInputElement>('#input-estimate')!;
  const estimateTimeHint = document.querySelector<HTMLElement>('#estimate-time-hint')!;
  const estimateDec = document.querySelector<HTMLButtonElement>('#estimate-dec')!;
  const estimateInc = document.querySelector<HTMLButtonElement>('#estimate-inc')!;
  const estimatePresetsWrap = document.querySelector<HTMLElement>('#estimate-presets')!;
  const estimatePresetBtns = Array.from(estimatePresetsWrap.querySelectorAll<HTMLButtonElement>('.preset-pill'));
  const inputDate = document.querySelector<HTMLInputElement>('#input-date')!;
  const dialogError = document.querySelector<HTMLElement>('#dialog-error')!;
  const dialogCancel = document.querySelector<HTMLButtonElement>('#dialog-cancel')!;
  const dialogSave = document.querySelector<HTMLButtonElement>('#dialog-save')!;
  const dialogSaveIcon = document.querySelector<HTMLElement>('#dialog-save-icon')!;
  const dialogSaveLabel = document.querySelector<HTMLElement>('#dialog-save-label')!;
  let dialogOpener: HTMLElement | null = null;

  let selectedDay = formatTodayLocal();
  let historyDay = selectedDay;
  let activeTab: 'planner' | 'history' = 'planner';
  let latestSnapshot: ViewSnapshot | null = null;
  let tasks: PlannerTask[] = [];
  let selectedTaskId: string | null = null;
  let dialogMode: 'add' | 'edit' | 'move' | 'delete' = 'add';
  let loadSequence = 0;
  let historySequence = 0;
  let dashboardSequence = 0;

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

  function setDeltaBadge(el: HTMLElement, text: string | null, positive: boolean): void {
    if (!text) {
      el.hidden = true;
      el.textContent = '';
      el.classList.remove('is-down');
      return;
    }
    el.hidden = false;
    el.textContent = text;
    el.classList.toggle('is-down', !positive);
  }

  function renderDashboard(metrics: DashboardData): void {
    const isToday = metrics.date === formatTodayLocal();
    const prevLabel = isToday ? 'yesterday' : 'previous day';

    kpiFocusLabel.textContent = isToday ? "Today's Focus Time" : 'Focus Time';
    kpiFocusValue.textContent = formatFocusMinutes(metrics.focusMinutes);
    kpiFocusSub.textContent = `vs. ${prevLabel} (${formatFocusMinutes(metrics.previousDayFocusMinutes)})`;
    if (metrics.previousDayFocusMinutes > 0) {
      const pct = Math.round(
        ((metrics.focusMinutes - metrics.previousDayFocusMinutes) / metrics.previousDayFocusMinutes) * 100,
      );
      setDeltaBadge(kpiFocusBadge, pct === 0 ? null : `${pct > 0 ? '+' : ''}${pct}%`, pct > 0);
    } else if (metrics.focusMinutes > 0) {
      setDeltaBadge(kpiFocusBadge, `+${formatFocusMinutes(metrics.focusMinutes)}`, true);
    } else {
      setDeltaBadge(kpiFocusBadge, null, true);
    }

    kpiTasksValue.textContent = `${metrics.completedTasks} / ${metrics.totalTasks}`;
    kpiTasksSub.textContent = `vs. ${prevLabel} (${metrics.previousDayCompletedTasks})`;
    const taskDelta = metrics.completedTasks - metrics.previousDayCompletedTasks;
    setDeltaBadge(kpiTasksBadge, taskDelta === 0 ? null : `${taskDelta > 0 ? '+' : ''}${taskDelta}`, taskDelta > 0);

    kpiStreakValue.textContent = `${metrics.currentStreakDays} day${metrics.currentStreakDays === 1 ? '' : 's'}`;
    kpiStreakSub.textContent =
      metrics.currentStreakDays >= 3
        ? 'Keep it up!'
        : metrics.currentStreakDays > 0
          ? 'Great momentum!'
          : 'Start a session today';

    kpiPomsValue.textContent = String(metrics.sessionCount);
    kpiPomsSub.textContent = `vs. ${prevLabel} (${metrics.previousDaySessionCount})`;
    const pomDelta = metrics.sessionCount - metrics.previousDaySessionCount;
    setDeltaBadge(kpiPomsBadge, pomDelta === 0 ? null : `${pomDelta > 0 ? '+' : ''}${pomDelta}`, pomDelta > 0);

    const week = metrics.weeklyHistory;
    insightRange.textContent = `Your focus this week (${formatShortMonthDay(week.weekStart)} – ${formatShortMonthDay(week.weekEnd)})`;
    let weekMinutes = 0;
    let weekSessions = 0;
    let maxDayMinutes = 0;
    for (const day of week.days) {
      weekMinutes += day.focusMinutes;
      weekSessions += day.sessionCount;
      if (day.focusMinutes > maxDayMinutes) maxDayMinutes = day.focusMinutes;
    }
    insightTotalTime.textContent = formatFocusMinutes(weekMinutes);
    insightCompletedTasks.textContent = String(metrics.weekCompletedTasks);
    insightPomodoros.textContent = String(weekSessions);

    const scaleHours = Math.max(3, Math.ceil(maxDayMinutes / 60));
    const scaleMaxMinutes = scaleHours * 60;
    insightYAxis.replaceChildren();
    const tickLabels = [`${scaleHours}h`, `${Math.round((scaleHours * 2) / 3)}h`, `${Math.round(scaleHours / 3)}h`, '0'];
    for (const label of tickLabels) {
      const span = document.createElement('span');
      span.textContent = label;
      insightYAxis.append(span);
    }

    insightChart.replaceChildren();
    for (const day of week.days) {
      const isActive = day.date === metrics.date;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `insight-bar-btn${day.focusMinutes > 0 ? ' has-work' : ''}${isActive ? ' is-active' : ''}`;
      btn.setAttribute(
        'aria-label',
        `${formatReadableDay(day.date)}, ${day.sessionCount} Pomodoro${day.sessionCount === 1 ? '' : 's'}, ${formatFocusMinutes(day.focusMinutes)}`,
      );

      if (isActive) {
        const callout = document.createElement('span');
        callout.className = 'insight-callout';
        callout.textContent = `${formatShortMonthDay(day.date)} · ${formatFocusMinutes(day.focusMinutes)}`;
        btn.append(callout);
      }

      const track = document.createElement('span');
      track.className = 'insight-bar-track';
      track.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('span');
      fill.className = 'insight-bar-fill';
      fill.style.height =
        day.focusMinutes === 0
          ? '5px'
          : `${Math.max(10, Math.min(46, Math.round((day.focusMinutes / scaleMaxMinutes) * 46)))}px`;
      track.append(fill);

      const dayLabelEl = document.createElement('span');
      dayLabelEl.className = 'insight-bar-day';
      dayLabelEl.textContent = formatWeekdayShort(day.date);

      btn.append(track, dayLabelEl);
      btn.addEventListener('click', () => {
        void loadDay(day.date);
      });
      insightChart.append(btn);
    }
  }

  async function loadDashboard(day: string): Promise<void> {
    if (!day) return;
    const sequence = ++dashboardSequence;
    try {
      const metrics = await planner.getDashboardMetrics(day);
      if (sequence !== dashboardSequence) return;
      renderDashboard(metrics);
    } catch {
      // Keep existing metrics if dashboard refresh fails transiently.
    }
  }

  async function toggleTaskCompleted(task: PlannerTask): Promise<void> {
    clearPlannerError();
    try {
      const updated = await planner.setTaskCompleted(task.id, !task.completed);
      tasks = tasks.map((item) => (item.id === updated.id ? updated : item));
      renderPlanner(false);
      void loadDashboard(selectedDay);
      announce(updated.completed ? `Marked "${updated.title}" finished.` : `Marked "${updated.title}" unfinished.`);
    } catch {
      showPlannerError('Could not update task status. Try again.');
    }
  }

  const plannerCalendar = createCalendarControl({
    monthLabel: document.querySelector<HTMLElement>('#cal-month-label')!,
    prevBtn: document.querySelector<HTMLButtonElement>('#cal-prev-month')!,
    nextBtn: document.querySelector<HTMLButtonElement>('#cal-next-month')!,
    grid: document.querySelector<HTMLElement>('#cal-grid')!,
    preview: document.querySelector<HTMLElement>('#cal-selected-preview')!,
    todayBtn: document.querySelector<HTMLButtonElement>('#today-day')!,
    onSelect: (pickedDate) => {
      if (calendarPopover.matches(':popover-open')) {
        calendarPopover.hidePopover();
        dateTrigger.focus();
      }
      void loadDay(pickedDate);
    },
    onEscape: () => {
      if (calendarPopover.matches(':popover-open')) {
        calendarPopover.hidePopover();
      }
      dateTrigger.focus();
    },
  });

  const moveCalendar = createCalendarControl({
    monthLabel: document.querySelector<HTMLElement>('#move-cal-month-label')!,
    prevBtn: document.querySelector<HTMLButtonElement>('#move-cal-prev-month')!,
    nextBtn: document.querySelector<HTMLButtonElement>('#move-cal-next-month')!,
    grid: document.querySelector<HTMLElement>('#move-cal-grid')!,
    preview: document.querySelector<HTMLElement>('#move-cal-selected-preview')!,
    todayBtn: document.querySelector<HTMLButtonElement>('#move-cal-today')!,
    onSelect: (pickedDate) => {
      inputDate.value = pickedDate;
    },
  });

  calendarPopover.addEventListener('toggle', () => {
    const opened = calendarPopover.matches(':popover-open');
    dateTrigger.setAttribute('aria-expanded', String(opened));
    if (opened) {
      plannerCalendar.setSelected(selectedDay, true);
      plannerCalendar.focusSelected();
    }
  });

  function renderPlanner(resetStandalone = false): void {
    dayInput.value = selectedDay;
    dateTriggerText.textContent = formatTriggerDay(selectedDay);
    plannerCalendar.setSelected(selectedDay, true);
    dayLabel.textContent = formatReadableDay(selectedDay);

    taskList.replaceChildren();
    if (tasks.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = 'No tasks planned for this day.';
      taskList.append(empty);
    } else {
      for (const task of tasks) {
        const isSelected = task.id === selectedTaskId;
        const row = document.createElement('div');
        row.className = `task-row${task.completed ? ' is-done' : ''}`;
        row.setAttribute('role', 'listitem');
        row.setAttribute('tabindex', '0');
        row.setAttribute('aria-pressed', String(isSelected));

        const checkBtn = document.createElement('button');
        checkBtn.type = 'button';
        checkBtn.className = 'task-check';
        checkBtn.setAttribute(
          'aria-label',
          task.completed ? `Mark "${task.title}" unfinished` : `Mark "${task.title}" finished`,
        );
        checkBtn.append(createCheckmarkSvg());
        checkBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          void toggleTaskCompleted(task);
        });

        const body = document.createElement('div');
        body.className = 'task-row-body';

        const title = document.createElement('span');
        title.className = 'task-row-title';
        title.textContent = task.title;

        const meta = document.createElement('span');
        meta.className = 'task-row-meta';
        meta.textContent = `${task.completedSessions} of ${task.estimatedPomodoros} Pomodoro${task.estimatedPomodoros === 1 ? '' : 's'}`;
        body.append(title, meta);

        const badge = document.createElement('span');
        badge.className = 'task-row-badge';
        badge.textContent = task.completed ? '✓ Completed' : isSelected ? 'Focus' : 'Planned';

        row.append(checkBtn, body, badge);
        row.addEventListener('click', () => {
          selectedTaskId = task.id;
          clearPlannerError();
          renderPlanner(true);
        });
        row.addEventListener('keydown', (event) => {
          if (event.target === row && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            selectedTaskId = task.id;
            clearPlannerError();
            renderPlanner(true);
          } else if (event.target === row && event.key === 'Delete') {
            event.preventDefault();
            selectedTaskId = task.id;
            clearPlannerError();
            renderPlanner(false);
            openDialog('delete', row);
          }
        });
        taskList.append(row);
      }
    }

    const active = selectedTask() ?? null;
    timerController.setSelectedTask(active, resetStandalone);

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
    toggleStatusLabel.textContent = active.completed ? 'Mark unfinished' : 'Mark finished';
    toggleStatusIconDone.toggleAttribute('hidden', active.completed);
    toggleStatusIconReopen.toggleAttribute('hidden', !active.completed);
  }

  async function loadDay(date: string, preferredTaskId: string | null = null, keepStandalone = false): Promise<void> {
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
      renderPlanner(!keepStandalone);
      void loadDashboard(selectedDay);
    } catch {
      if (sequence === loadSequence) {
        showPlannerError('Could not load tasks for that day. Try again.');
      }
    }
  }

  function setDialogModeIcon(mode: 'add' | 'edit' | 'move' | 'delete'): void {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('fill', 'none');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.7');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    dialogIcon.classList.toggle('icon-badge-coral', mode === 'delete');
    dialogIcon.classList.toggle('icon-badge-violet', mode !== 'delete');
    if (mode === 'add') {
      path.setAttribute('d', 'M10 4.5v11M4.5 10h11');
      svg.append(path);
    } else if (mode === 'edit') {
      path.setAttribute('d', 'M13.8 3.7a1.8 1.8 0 0 1 2.5 2.5L7.6 14.9l-3.6 1 1-3.6 8.8-8.6Z');
      svg.append(path);
    } else if (mode === 'delete') {
      path.setAttribute('d', 'M4.5 6h11M8 6V4.5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V6m-6 0 .7 9.2a1.5 1.5 0 0 0 1.5 1.3h3.6a1.5 1.5 0 0 0 1.5-1.3L14 6');
      svg.append(path);
    } else {
      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('x', '3.25');
      rect.setAttribute('y', '4.25');
      rect.setAttribute('width', '13.5');
      rect.setAttribute('height', '12');
      rect.setAttribute('rx', '2.5');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.6');
      path.setAttribute('d', 'M6.8 2.6v3M13.2 2.6v3M3.25 8.2h13.5');
      svg.append(rect, path);
    }
    dialogIcon.replaceChildren(svg);
  }

  function syncTitleCharCount(): void {
    titleCharCount.textContent = `${inputTitle.value.length} / 100`;
  }

  function syncEstimateUi(): void {
    const parsed = Number(inputEstimate.value);
    const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= 999;
    const unitMinutes = latestSnapshot?.focusMinutes ?? 25;
    estimateDec.disabled = !valid || parsed <= 1;
    estimateInc.disabled = valid && parsed >= 999;
    estimateTimeHint.textContent = valid
      ? `≈ ${formatFocusMinutes(parsed * unitMinutes)} (${unitMinutes}m each)`
      : '1–999 Pomodoros';
    for (const pill of estimatePresetBtns) {
      pill.setAttribute('aria-pressed', String(valid && Number(pill.dataset.estimate) === parsed));
    }
  }

  function stepEstimate(delta: number): void {
    const currentVal = Number(inputEstimate.value);
    const base = Number.isInteger(currentVal) && currentVal >= 1 ? currentVal : 1;
    const next = Math.max(1, Math.min(999, base + delta));
    inputEstimate.value = String(next);
    syncEstimateUi();
  }

  function closeTaskDialog(restoreFocus = true): void {
    if (dialog.open) dialog.close();
    if (restoreFocus) dialogOpener?.focus();
  }

  function openDialog(mode: 'add' | 'edit' | 'move' | 'delete', opener?: HTMLElement | null): void {
    const active = selectedTask();
    if (mode !== 'add' && !active) return;
    dialogMode = mode;
    dialogOpener = opener ?? (document.activeElement as HTMLElement | null);
    dialogError.hidden = true;
    dialogError.textContent = '';

    const isMove = mode === 'move';
    const isDelete = mode === 'delete';
    setDialogModeIcon(mode);
    dialogHeading.textContent =
      mode === 'add' ? 'Add task' : mode === 'edit' ? 'Edit task' : mode === 'move' ? 'Move task' : 'Delete task';
    dialogSubtitle.textContent =
      mode === 'add'
        ? `Planned for ${formatReadableDay(selectedDay)}`
        : mode === 'edit'
          ? 'Update task name or Pomodoro target'
          : mode === 'move'
            ? `Move "${active?.title ?? ''}" with all completed sessions`
            : 'Remove this task from your daily planner';
    dialogSaveLabel.textContent =
      mode === 'add' ? 'Add task' : mode === 'edit' ? 'Save changes' : mode === 'move' ? 'Move task' : 'Delete task';
    dialogSaveIcon.replaceChildren(dialogIcon.firstElementChild ? dialogIcon.firstElementChild.cloneNode(true) : '');
    dialogSave.classList.toggle('action-danger', isDelete);
    dialogSave.classList.toggle('action-primary', !isDelete);
    dialogKbdHints.replaceChildren();
    const primaryHint = document.createElement('span');
    const primaryKbd = document.createElement('kbd');
    primaryKbd.textContent = isDelete ? 'Ctrl+Enter' : 'Enter';
    primaryHint.append(primaryKbd, isDelete ? ' Delete' : ' Save');
    const escHint = document.createElement('span');
    const escKbd = document.createElement('kbd');
    escKbd.textContent = 'Esc';
    escHint.append(escKbd, ' Cancel');
    dialogKbdHints.append(primaryHint, escHint);

    fieldTitle.hidden = isMove || isDelete;
    fieldEstimate.hidden = isMove || isDelete;
    fieldDate.hidden = !isMove;
    fieldDelete.hidden = !isDelete;

    if (mode === 'add') {
      inputTitle.value = '';
      inputEstimate.value = '1';
      syncTitleCharCount();
      syncEstimateUi();
    } else if (mode === 'edit' && active) {
      inputTitle.value = active.title;
      inputEstimate.value = String(active.estimatedPomodoros);
      syncTitleCharCount();
      syncEstimateUi();
    } else if (mode === 'move' && active) {
      inputDate.value = active.plannedDate;
      moveCalendar.setSelected(active.plannedDate, true);
    } else if (mode === 'delete' && active) {
      deleteConfirmText.textContent = `Delete "${active.title}"? This removes the task from ${formatReadableDay(active.plannedDate)} and cannot be undone.`;
      const notes: string[] = [];
      if (active.completedSessions > 0) {
        notes.push(
          `${active.completedSessions} completed Pomodoro${active.completedSessions === 1 ? '' : 's'} will stay recorded in History.`,
        );
      }
      if (
        latestSnapshot &&
        latestSnapshot.kind === 'Focus' &&
        latestSnapshot.phase !== 'Ready' &&
        latestSnapshot.activeTask?.id === active.id
      ) {
        notes.push('The active focus countdown will continue as standalone focus.');
      }
      deleteConfirmNote.textContent = notes.join(' ');
      deleteConfirmNote.hidden = notes.length === 0;
    }

    dialog.showModal();
    if (isDelete) {
      dialogCancel.focus();
    } else if (isMove) {
      moveCalendar.focusSelected();
    } else {
      inputTitle.focus();
      if (mode === 'edit') inputTitle.select();
    }
  }

  prevDay.addEventListener('click', () => { void loadDay(shiftLocalDate(selectedDay, -1)); });
  nextDay.addEventListener('click', () => { void loadDay(shiftLocalDate(selectedDay, 1)); });
  dayInput.addEventListener('change', () => {
    if (dayInput.value) void loadDay(dayInput.value);
  });

  addButton.addEventListener('click', () => openDialog('add', addButton));
  editButton.addEventListener('click', () => openDialog('edit', editButton));
  moveButton.addEventListener('click', () => openDialog('move', moveButton));
  deleteButton.addEventListener('click', () => openDialog('delete', deleteButton));
  dialogCancel.addEventListener('click', () => closeTaskDialog(true));
  dialogClose.addEventListener('click', () => closeTaskDialog(true));
  dialog.addEventListener('cancel', () => {
    setTimeout(() => dialogOpener?.focus(), 0);
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeTaskDialog(true);
  });

  inputTitle.addEventListener('input', syncTitleCharCount);
  inputTitle.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' && !fieldEstimate.hidden) {
      event.preventDefault();
      inputEstimate.focus();
      inputEstimate.select();
    }
  });
  inputEstimate.addEventListener('input', syncEstimateUi);
  inputEstimate.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      stepEstimate(1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      stepEstimate(-1);
    }
  });
  estimateDec.addEventListener('click', () => {
    stepEstimate(-1);
    inputEstimate.focus();
  });
  estimateInc.addEventListener('click', () => {
    stepEstimate(1);
    inputEstimate.focus();
  });
  for (const pill of estimatePresetBtns) {
    pill.addEventListener('click', () => {
      inputEstimate.value = pill.dataset.estimate ?? '1';
      syncEstimateUi();
    });
  }
  estimatePresetsWrap.addEventListener('keydown', (event) => {
    const index = estimatePresetBtns.indexOf(document.activeElement as HTMLButtonElement);
    if (index === -1) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      estimatePresetBtns[(index + 1) % estimatePresetBtns.length].focus();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      estimatePresetBtns[(index - 1 + estimatePresetBtns.length) % estimatePresetBtns.length].focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      inputEstimate.focus();
      inputEstimate.select();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      dialogSave.focus();
    }
  });

  dialog.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      form.requestSubmit();
      return;
    }
    if (event.key === 'Tab') {
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null && !el.closest('[hidden]'));
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  document.addEventListener('keydown', (event) => {
    if (dialog.open || activeTab !== 'planner') return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'n') {
      event.preventDefault();
      openDialog('add', addButton);
    }
  });

  focusSelectedButton.addEventListener('click', () => {
    const active = selectedTask();
    if (active) void timerController.startForTask(active);
  });

  toggleStatusButton.addEventListener('click', () => {
    const active = selectedTask();
    if (!active) return;
    void toggleTaskCompleted(active);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    dialogError.hidden = true;
    dialogError.textContent = '';

    try {
      if (dialogMode === 'delete') {
        const active = selectedTask();
        if (!active) return;
        const currentIndex = tasks.findIndex((task) => task.id === active.id);
        const nextTaskId = tasks[currentIndex + 1]?.id ?? tasks[currentIndex - 1]?.id ?? null;
        await planner.deleteTask(active.id);
        dialog.close();
        await loadDay(selectedDay, nextTaskId);
        announce(`Deleted "${active.title}".`);
        if (tasks.length === 0) {
          addButton.focus();
        }
        return;
      }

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
        renderPlanner(false);
        announce(`Updated "${updated.title}".`);
      }
    } catch {
      dialogError.textContent =
        dialogMode === 'delete'
          ? 'Could not delete the task. Try again.'
          : 'Could not save task changes. Check your input and try again.';
      dialogError.hidden = false;
    }
  });

  function updateActiveTimerPill(): void {
    const showPill = activeTab === 'history' && latestSnapshot !== null && latestSnapshot.phase !== 'Ready';
    activeTimerPill.hidden = !showPill;
    if (!showPill || !latestSnapshot) return;
    const isBreak = latestSnapshot.kind !== 'Focus';
    activeTimerPill.classList.toggle('is-break', isBreak);
    const kindText = latestSnapshot.kind === 'LongBreak'
      ? 'Long break'
      : latestSnapshot.kind === 'ShortBreak'
        ? 'Short break'
        : latestSnapshot.phase === 'Paused'
          ? 'Paused'
          : 'Focus';
    activeTimerPill.textContent = `${kindText} · ${latestSnapshot.displayText}`;
    activeTimerPill.title = 'Return to timer';
  }

  function renderHistory(summary: WeeklyHistory, focusDayIndex: number | null = null): void {
    const today = formatTodayLocal();
    weekRangeLabel.textContent = `${formatShortMonthDay(summary.weekStart)} – ${formatShortMonthDay(summary.weekEnd, true)}`;
    nextWeekButton.disabled = summary.weekEnd >= today;

    let weekSessions = 0;
    let weekMinutes = 0;
    for (const day of summary.days) {
      weekSessions += day.sessionCount;
      weekMinutes += day.focusMinutes;
    }
    weekTotalsLabel.textContent = `${weekSessions} Pomodoro${weekSessions === 1 ? '' : 's'} · ${formatFocusMinutes(weekMinutes)} focus time this week`;

    const maxCount = Math.max(...summary.days.map((d) => d.sessionCount), 1);
    historyBars.replaceChildren();
    summary.days.forEach((day, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `history-bar-btn${day.sessionCount > 0 ? ' has-work' : ''}`;
      btn.dataset.date = day.date;
      btn.dataset.minutes = String(day.focusMinutes);
      btn.setAttribute('aria-pressed', String(day.date === summary.selectedDay.date));
      btn.setAttribute(
        'aria-label',
        `${formatReadableDay(day.date)}, ${day.sessionCount} completed Pomodoro${day.sessionCount === 1 ? '' : 's'}, ${day.focusMinutes} minutes`,
      );

      const count = document.createElement('span');
      count.className = 'history-bar-count';
      count.textContent = String(day.sessionCount);

      const track = document.createElement('span');
      track.className = 'history-bar-track';
      track.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('span');
      fill.className = 'history-bar-fill';
      fill.style.height = day.sessionCount === 0 ? '4px' : `${Math.max(10, Math.round((day.sessionCount / maxCount) * 66))}px`;
      track.append(fill);

      const weekday = document.createElement('span');
      weekday.className = 'history-bar-day';
      weekday.textContent = formatWeekdayShort(day.date);

      const dateNum = document.createElement('span');
      dateNum.className = 'history-bar-date';
      dateNum.textContent = String(Number(day.date.slice(8, 10)));

      btn.append(count, track, weekday, dateNum);
      btn.addEventListener('click', () => {
        historyDay = day.date;
        void loadHistory(day.date, index);
      });
      historyBars.append(btn);
    });

    const selected = summary.selectedDay;
    historyDayHeading.textContent = formatReadableDay(selected.date);
    historyDayTotal.textContent = `${selected.sessionCount} Pomodoro${selected.sessionCount === 1 ? '' : 's'} · ${formatFocusMinutes(selected.focusMinutes)} focus time`;
    historyDayTotal.dataset.minutes = String(selected.focusMinutes);

    historyRecords.replaceChildren();
    if (selected.tasks.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = 'No completed sessions on this day.';
      historyRecords.append(empty);
    } else {
      for (const entry of selected.tasks) {
        const row = document.createElement('div');
        row.className = 'history-record';
        const title = document.createElement('span');
        title.className = 'history-record-title';
        title.textContent = entry.taskTitle ?? 'Standalone focus';
        const stats = document.createElement('span');
        stats.className = 'history-record-stats';
        stats.dataset.minutes = String(entry.focusMinutes);
        stats.textContent = `${entry.sessionCount} session${entry.sessionCount === 1 ? '' : 's'} · ${formatFocusMinutes(entry.focusMinutes)}`;
        row.append(title, stats);
        historyRecords.append(row);
      }
    }

    if (focusDayIndex !== null) {
      const target = historyBars.children[focusDayIndex] as HTMLButtonElement | undefined;
      target?.focus();
    }
  }

  async function loadHistory(day: string, focusDayIndex: number | null = null): Promise<void> {
    const sequence = ++historySequence;
    clearPlannerError();
    try {
      const summary = await planner.getWeeklyHistory(day);
      if (sequence !== historySequence) return;
      historyDay = summary.selectedDay.date;
      renderHistory(summary, focusDayIndex);
    } catch {
      if (sequence === historySequence) {
        showPlannerError('Could not load focus history. Try again.');
      }
    }
  }

  function switchTab(nextTab: 'planner' | 'history'): void {
    activeTab = nextTab;
    const showingHistory = nextTab === 'history';
    tabPlanner.setAttribute('aria-pressed', String(!showingHistory));
    tabHistory.setAttribute('aria-pressed', String(showingHistory));
    kpiGrid.hidden = showingHistory;
    plannerWorkspace.hidden = showingHistory;
    weeklyInsightCard.hidden = showingHistory;
    dayNav.hidden = showingHistory;
    historyView.hidden = !showingHistory;
    heroTitle.textContent = showingHistory ? 'Focus History' : 'Daily Focus';
    heroSubtitle.textContent = showingHistory
      ? 'Review your weekly progress and per-task focus breakdown.'
      : 'Stay focused, complete your tasks, and make steady progress.';
    updateActiveTimerPill();
    if (showingHistory) {
      void loadHistory(historyDay);
    } else {
      void loadDashboard(selectedDay);
    }
  }

  tabPlanner.addEventListener('click', () => switchTab('planner'));
  tabHistory.addEventListener('click', () => switchTab('history'));
  openFullHistory.addEventListener('click', () => {
    historyDay = selectedDay;
    switchTab('history');
  });
  activeTimerPill.addEventListener('click', () => switchTab('planner'));
  prevWeekButton.addEventListener('click', () => {
    void loadHistory(shiftLocalDate(historyDay, -7));
  });
  nextWeekButton.addEventListener('click', () => {
    const today = formatTodayLocal();
    const candidate = shiftLocalDate(historyDay, 7);
    void loadHistory(candidate > today ? today : candidate);
  });

  timerController.onFocusCompleted(() => {
    void loadDay(selectedDay, selectedTaskId, true);
    if (activeTab === 'history') {
      void loadHistory(historyDay);
    }
  });
  timerController.onPhaseChange((isReady) => {
    focusSelectedButton.disabled = !isReady;
  });
  timerController.onSnapshotUpdate((snapshot) => {
    latestSnapshot = snapshot;
    updateActiveTimerPill();
  });

  heroGreeting.textContent = formatGreeting();
  titlebar.hidden = false;
  sidebar.hidden = false;
  header.hidden = false;
  kpiGrid.hidden = false;
  listCard.hidden = false;
  detailCard.hidden = false;
  weeklyInsightCard.hidden = false;
  feedback.hidden = false;
  return loadDay(selectedDay);
}

const timerController = mountTimerView(window.timer);
const timerViewReady = timerController.ready;
if (!compactMode && window.planner) {
  void mountPlannerView(window.planner, timerController);
}
