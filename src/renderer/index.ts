type ViewSnapshot = import('../shared/timer-api').PublishedTimerSnapshot;
type TimerBridge = import('../shared/timer-api').TimerApi;
type ClosePromptView = import('../shared/timer-api').ClosePromptState;
type FocusDuration = import('../core/focus').FocusDurationMinutes;
type PlannerBridge = import('../shared/v2-types').PlannerApi;
type PlannerTask = import('../shared/v2-types').TaskRecord;
type WeeklyHistory = import('../shared/v2-types').WeeklyHistorySummary;
type DashboardData = import('../shared/v2-types').DashboardMetrics;
type AppThemeName = import('../shared/v2-types').AppTheme;
type AppAppearanceName = import('../shared/v2-types').AppAppearance;
type ResolvedAppearanceName = import('../shared/v2-types').ResolvedAppearance;
type RestoreBackupPreviewView = import('../shared/v2-types').RestoreBackupPreview;
type AiPlannerBridge = import('../shared/ai-planner-types').AiPlannerApi;
type AiSessionView = import('../shared/ai-planner-types').AiPlannerSessionSnapshot;
type AiKeyStatusView = import('../shared/ai-planner-types').AiKeyStatus;
type AiModelOptionView = import('../shared/ai-planner-types').AiModelOption;
type AiDraftRowEditView = import('../shared/ai-planner-types').AiDraftRowEdit;
type ImportDraftRowView = import('../shared/ai-planner-types').ImportDraftRowInput;

interface Window {
  timer: TimerBridge;
  planner: PlannerBridge;
  aiPlanner: AiPlannerBridge;
}

const compactMode = location.pathname === '/compact.html';
const isMacPlatform = /Mac/i.test(navigator.userAgent);
const VALID_THEMES: ReadonlySet<string> = new Set(['violet', 'blue', 'green', 'teal', 'rose']);
const VALID_APPEARANCES: ReadonlySet<string> = new Set(['light', 'dark', 'system']);
const THEME_STORAGE_KEY = 'fp-theme';
const APPEARANCE_STORAGE_KEY = 'fp-appearance';

function normalizeTheme(value: unknown): AppThemeName {
  return typeof value === 'string' && VALID_THEMES.has(value) ? (value as AppThemeName) : 'teal';
}

function normalizeAppearance(value: unknown): AppAppearanceName {
  return typeof value === 'string' && VALID_APPEARANCES.has(value) ? (value as AppAppearanceName) : 'light';
}

function normalizeResolvedAppearance(value: unknown): ResolvedAppearanceName {
  return value === 'dark' ? 'dark' : 'light';
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (callback: () => void) => {
    finished: Promise<void>;
    skipTransition: () => void;
  };
};

let activeVisualTransition: { skipTransition: () => void; flush: () => void } | null = null;
let fallbackTransitionTimer: number | null = null;

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function cancelActiveVisualTransition(): void {
  if (!activeVisualTransition) return;
  const prev = activeVisualTransition;
  activeVisualTransition = null;
  prev.flush();
  try {
    prev.skipTransition();
  } catch {
    // Ignore transition cancellation errors
  }
}

function runVisualTransition(mutate: () => void, animate: boolean): void {
  if (!animate || document.visibilityState === 'hidden' || prefersReducedMotion()) {
    cancelActiveVisualTransition();
    mutate();
    return;
  }

  const doc = document as DocumentWithViewTransition;
  if (typeof doc.startViewTransition === 'function') {
    cancelActiveVisualTransition();
    let ran = false;
    const runOnce = () => {
      if (ran) return;
      ran = true;
      mutate();
    };
    try {
      const transition = doc.startViewTransition(runOnce);
      const entry = {
        skipTransition: () => transition.skipTransition(),
        flush: runOnce,
      };
      activeVisualTransition = entry;
      void transition.finished.catch(() => {}).finally(() => {
        if (activeVisualTransition === entry) {
          activeVisualTransition = null;
        }
      });
      return;
    } catch {
      runOnce();
      return;
    }
  }

  if (fallbackTransitionTimer !== null) {
    window.clearTimeout(fallbackTransitionTimer);
  }
  document.documentElement.classList.add('is-appearance-transitioning');
  mutate();
  fallbackTransitionTimer = window.setTimeout(() => {
    document.documentElement.classList.remove('is-appearance-transitioning');
    fallbackTransitionTimer = null;
  }, 260);
}

function applyThemeToDocument(theme: AppThemeName, syncStorage = false, animate = false): void {
  const current = normalizeTheme(document.documentElement.dataset.theme);
  const changed = theme !== current;
  const apply = () => {
    if (theme === 'violet') {
      delete document.documentElement.dataset.theme;
    } else {
      document.documentElement.dataset.theme = theme;
    }
  };
  if (changed) {
    runVisualTransition(apply, animate);
  } else {
    apply();
  }
  if (syncStorage) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors if unavailable
    }
  }
}

function applyAppearanceToDocument(resolved: ResolvedAppearanceName, syncStorage = false, animate = false): void {
  const current: ResolvedAppearanceName =
    document.documentElement.dataset.appearance === 'dark' ? 'dark' : 'light';
  const changed = resolved !== current;
  const apply = () => {
    if (resolved === 'dark') {
      document.documentElement.dataset.appearance = 'dark';
    } else {
      delete document.documentElement.dataset.appearance;
    }
  };
  if (changed) {
    runVisualTransition(apply, animate);
  } else {
    apply();
  }
  if (syncStorage) {
    try {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, resolved);
    } catch {
      // Ignore storage errors if unavailable
    }
  }
}

try {
  applyThemeToDocument(normalizeTheme(localStorage.getItem(THEME_STORAGE_KEY)), false, false);
  applyAppearanceToDocument(normalizeResolvedAppearance(localStorage.getItem(APPEARANCE_STORAGE_KEY)), false, false);
} catch {
  // Ignore storage errors if unavailable
}
window.addEventListener('storage', (event) => {
  if (event.key === THEME_STORAGE_KEY) {
    applyThemeToDocument(normalizeTheme(event.newValue), false, true);
  } else if (event.key === APPEARANCE_STORAGE_KEY) {
    applyAppearanceToDocument(normalizeResolvedAppearance(event.newValue), false, true);
  }
});

document.documentElement.classList.toggle('compact', compactMode);
document.documentElement.dataset.platform = isMacPlatform ? 'darwin' : 'win32';
const aiKeyEncryptionHint = document.querySelector<HTMLElement>('#ai-key-encryption-hint');
if (aiKeyEncryptionHint && isMacPlatform) {
  aiKeyEncryptionHint.textContent = 'Encrypted locally via macOS Keychain';
}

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

function createSvgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) {
    el.setAttribute(key, value);
  }
  return el;
}

function createCheckmarkSvg(): SVGSVGElement {
  const svg = createSvgEl('svg', { viewBox: '0 0 14 14', fill: 'none', 'aria-hidden': 'true' });
  svg.append(createSvgEl('path', {
    d: 'm3 7.3 2.5 2.5L11 4.2',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  }));
  return svg;
}

function createPlusIconSvg(): SVGSVGElement {
  const svg = createSvgEl('svg', { class: 'btn-icon', viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' });
  svg.append(createSvgEl('path', {
    d: 'M8 3.25v9.5M3.25 8h9.5',
    stroke: 'currentColor',
    'stroke-width': '1.9',
    'stroke-linecap': 'round',
  }));
  return svg;
}

function createSparkleIconSvg(): SVGSVGElement {
  const svg = createSvgEl('svg', { class: 'btn-icon', viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' });
  svg.append(createSvgEl('path', {
    d: 'M8 1.75c.42 3.15 1.85 4.58 5 5-3.15.42-4.58 1.85-5 5-.42-3.15-1.85-4.58-5-5 3.15-.42 4.58-1.85 5-5Z',
    fill: 'currentColor',
  }));
  svg.append(createSvgEl('path', {
    d: 'M12.75 10.6c.18 1.05.6 1.47 1.65 1.65-1.05.18-1.47.6-1.65 1.65-.18-1.05-.6-1.47-1.65-1.65 1.05-.18 1.47-.6 1.65-1.65Z',
    fill: 'currentColor',
    opacity: '0.72',
  }));
  return svg;
}

function createEmptyTasksIllustrationSvg(): SVGSVGElement {
  const svg = createSvgEl('svg', {
    class: 'tasks-empty-svg',
    viewBox: '0 0 120 96',
    fill: 'none',
    'aria-hidden': 'true',
  });

  const defs = createSvgEl('defs', {});
  const haloGrad = createSvgEl('radialGradient', { id: 'emptyHaloGrad', cx: '50%', cy: '50%', r: '50%' });
  haloGrad.append(
    createSvgEl('stop', { offset: '0%', 'stop-color': 'var(--wave-back-2)', 'stop-opacity': '0.26' }),
    createSvgEl('stop', { offset: '65%', 'stop-color': 'var(--wave-back-1)', 'stop-opacity': '0.10' }),
    createSvgEl('stop', { offset: '100%', 'stop-color': '#ffffff', 'stop-opacity': '0' }),
  );
  const badgeGrad = createSvgEl('linearGradient', { id: 'emptyBadgeGrad', x1: '0', y1: '0', x2: '1', y2: '1' });
  badgeGrad.append(
    createSvgEl('stop', { offset: '0%', 'stop-color': 'var(--accent-bright)' }),
    createSvgEl('stop', { offset: '100%', 'stop-color': 'var(--violet)' }),
  );
  defs.append(haloGrad, badgeGrad);
  svg.append(defs);

  // Ambient halo & ground shadow
  svg.append(createSvgEl('ellipse', {
    class: 'empty-illu-halo',
    cx: '60', cy: '48', rx: '48', ry: '36',
    fill: 'url(#emptyHaloGrad)',
  }));
  svg.append(createSvgEl('ellipse', {
    class: 'empty-illu-shadow',
    cx: '60', cy: '86', rx: '27', ry: '4.2',
    fill: 'var(--violet)',
    opacity: '0.13',
  }));

  // Soft tilted back card
  const backGroup = createSvgEl('g', { class: 'empty-illu-back' });
  backGroup.append(createSvgEl('rect', {
    x: '27', y: '20', width: '60', height: '54', rx: '12',
    transform: 'rotate(-7 57 47)',
    fill: 'var(--violet-soft)',
    stroke: 'var(--violet-border)',
    'stroke-width': '1.2',
  }));
  svg.append(backGroup);

  // Levitating front checklist card
  const cardGroup = createSvgEl('g', { class: 'empty-illu-card' });
  cardGroup.append(
    createSvgEl('rect', {
      x: '31', y: '18', width: '60', height: '56', rx: '13',
      fill: 'var(--surface)',
      stroke: 'var(--violet-border)',
      'stroke-width': '1.4',
    }),
    // Subtle header accent bar
    createSvgEl('rect', {
      x: '49', y: '24', width: '24', height: '3.5', rx: '1.75',
      fill: 'var(--bar-empty)',
    }),
    // Row 1
    createSvgEl('rect', {
      x: '39', y: '34', width: '8', height: '8', rx: '2.5',
      fill: 'var(--violet-soft)',
      stroke: 'var(--accent-border-strong)',
      'stroke-width': '1.2',
    }),
    createSvgEl('rect', {
      class: 'empty-illu-bar empty-illu-bar-1',
      x: '51', y: '36', width: '31', height: '4', rx: '2',
      fill: 'var(--bar-work)',
    }),
    // Row 2
    createSvgEl('rect', {
      x: '39', y: '47', width: '8', height: '8', rx: '2.5',
      fill: 'var(--surface-soft)',
      stroke: 'var(--violet-border)',
      'stroke-width': '1.2',
    }),
    createSvgEl('rect', {
      class: 'empty-illu-bar empty-illu-bar-2',
      x: '51', y: '49', width: '23', height: '4', rx: '2',
      fill: 'var(--bar-empty)',
    }),
    // Row 3 (open dashed slot)
    createSvgEl('rect', {
      x: '39', y: '60', width: '43', height: '6.5', rx: '3.25',
      fill: 'var(--surface-soft)',
      stroke: 'var(--violet-border)',
      'stroke-width': '1.1',
      'stroke-dasharray': '3 2.5',
    }),
  );
  svg.append(cardGroup);

  // Floating check badge
  const badgeGroup = createSvgEl('g', { class: 'empty-illu-badge' });
  badgeGroup.append(
    createSvgEl('circle', {
      cx: '89', cy: '23', r: '11',
      fill: 'url(#emptyBadgeGrad)',
      stroke: 'var(--surface)',
      'stroke-width': '2.2',
    }),
    createSvgEl('path', {
      d: 'm84.8 23.2 2.7 2.7 5.3-5.6',
      stroke: 'var(--on-accent)',
      'stroke-width': '2',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );
  svg.append(badgeGroup);

  // Twinkling sparkles
  svg.append(createSvgEl('path', {
    class: 'empty-illu-sparkle empty-illu-sparkle-a',
    d: 'M20 28c.45 2.7 1.65 3.9 4.35 4.35-2.7.45-3.9 1.65-4.35 4.35-.45-2.7-1.65-3.9-4.35-4.35 2.7-.45 3.9-1.65 4.35-4.35Z',
    fill: 'var(--accent-bright)',
  }));
  svg.append(createSvgEl('path', {
    class: 'empty-illu-sparkle empty-illu-sparkle-b',
    d: 'M102 54c.32 1.9 1.15 2.75 3.05 3.05-1.9.32-2.75 1.15-3.05 3.05-.32-1.9-1.15-2.75-3.05-3.05 1.9-.32 2.75-1.15 3.05-3.05Z',
    fill: 'var(--wave-back-2)',
  }));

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
  const reservePills = document.querySelector<HTMLElement>('#reserve-pills')!;
  const primary = document.querySelector<HTMLButtonElement>('#primary')!;
  const primaryLabel = primary.querySelector<HTMLSpanElement>('.primary-label')!;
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

  let renderedPillCount = 0;
  let reservePillEls: Array<{ pill: HTMLSpanElement; fill: HTMLSpanElement }> = [];

  function renderReservePills(snapshot: ViewSnapshot, fraction: number): void {
    if (compactMode) return;
    const totalPills = Math.max(1, Math.round(snapshot.configuredSeconds / 60));
    if (totalPills !== renderedPillCount) {
      renderedPillCount = totalPills;
      reservePills.classList.toggle('is-cozy', totalPills <= 10);
      reservePills.classList.toggle('is-medium', totalPills > 10 && totalPills <= 25);
      reservePills.classList.toggle('is-dense', totalPills > 25);
      reservePills.dataset.count = String(totalPills);
      reservePills.replaceChildren();
      reservePillEls = [];
      for (let i = 0; i < totalPills; i++) {
        const pill = document.createElement('span');
        pill.className = 'reserve-pill';
        const fill = document.createElement('span');
        fill.className = 'reserve-pill-fill';
        pill.append(fill);
        reservePills.append(pill);
        reservePillEls.push({ pill, fill });
      }
    }

    const clamped = Math.max(0, Math.min(1, fraction));
    const units = clamped * totalPills;
    const fullCount = Math.floor(units);
    const activeFrac = units - fullCount;

    for (let i = 0; i < reservePillEls.length; i++) {
      const { pill, fill } = reservePillEls[i]!;
      if (i < fullCount) {
        fill.style.width = '100%';
        pill.classList.add('is-full');
        pill.classList.remove('is-active');
      } else if (i === fullCount && activeFrac > 0.001) {
        fill.style.width = `${(activeFrac * 100).toFixed(1)}%`;
        pill.classList.remove('is-full');
        pill.classList.add('is-active');
      } else {
        fill.style.width = '0%';
        pill.classList.remove('is-full', 'is-active');
      }
    }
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

  let lastPrimaryText = primaryLabel.textContent ?? '';
  let lastPrimaryAriaLabel = '';
  let lastCycleStripKey = '';

  function renderCycleStrip(snapshot: ViewSnapshot): void {
    if (compactMode) return;
    const stripKey = `${snapshot.cyclePosition}:${snapshot.focusMinutes}:${snapshot.kind}`;
    if (stripKey === lastCycleStripKey) return;
    lastCycleStripKey = stripKey;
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

    const nextPrimaryText = compactMode ? '' : primaryMeta.button;
    if (nextPrimaryText !== lastPrimaryText) {
      primaryLabel.textContent = nextPrimaryText;
      lastPrimaryText = nextPrimaryText;
    }
    if (compactMode) {
      const nextAria = `${primaryMeta.button} timer`;
      if (nextAria !== lastPrimaryAriaLabel) {
        primary.setAttribute('aria-label', nextAria);
        primary.title = nextAria;
        lastPrimaryAriaLabel = nextAria;
      }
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
    const reserveFraction = snapshot.configuredSeconds > 0
      ? snapshot.remainingMs / (snapshot.configuredSeconds * 1000)
      : 0;
    reserve.value = reserveFraction;
    renderReservePills(snapshot, reserveFraction);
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
  const playedChimeIds = new Set<string>();
  let chimeAudio: HTMLAudioElement | null = null;
  const unsubscribeChime = timer.onPlayChime((eventId) => {
    if (!eventId || playedChimeIds.has(eventId)) return;
    playedChimeIds.add(eventId);
    if (playedChimeIds.size > 32) {
      const oldest = playedChimeIds.values().next().value;
      if (oldest) playedChimeIds.delete(oldest);
    }
    try {
      if (!chimeAudio) {
        chimeAudio = new Audio('app://timer/chime.wav');
        chimeAudio.preload = 'auto';
      }
      chimeAudio.currentTime = 0;
      void chimeAudio.play().catch(() => {
        // Keep timer usable if audio output is unavailable
      });
    } catch {
      // Keep timer usable if audio cannot initialize
    }
  });
  const unsubscribeAppearance = timer.onAppearance((state) => {
    applyAppearanceToDocument(state.resolved, true, true);
  });

  const closeConfirmDialog = !compactMode
    ? document.querySelector<HTMLDialogElement>('#close-confirm-dialog')
    : null;
  const closeConfirmForm = !compactMode
    ? document.querySelector<HTMLFormElement>('#close-confirm-form')
    : null;
  const closeConfirmHeading = !compactMode
    ? document.querySelector<HTMLElement>('#close-confirm-heading')
    : null;
  const closeConfirmSubtitle = !compactMode
    ? document.querySelector<HTMLElement>('#close-confirm-subtitle')
    : null;
  const closeConfirmMessage = !compactMode
    ? document.querySelector<HTMLElement>('#close-confirm-message')
    : null;
  const closeConfirmNote = !compactMode
    ? document.querySelector<HTMLElement>('#close-confirm-note')
    : null;
  const closeConfirmCancel = !compactMode
    ? document.querySelector<HTMLButtonElement>('#close-confirm-cancel')
    : null;
  const closeConfirmClose = !compactMode
    ? document.querySelector<HTMLButtonElement>('#close-confirm-close')
    : null;
  const closeConfirmSubmit = !compactMode
    ? document.querySelector<HTMLButtonElement>('#close-confirm-submit')
    : null;
  let closePromptReturnFocus: HTMLElement | null = null;
  let closePromptResponding = false;

  const restoreClosePromptFocus = () => {
    const target = closePromptReturnFocus;
    closePromptReturnFocus = null;
    if (target && target.isConnected && target.offsetParent !== null) {
      target.focus();
    }
  };

  const dismissClosePrompt = (notifyMain: boolean) => {
    if (!closeConfirmDialog) return;
    if (closeConfirmDialog.open) {
      closeConfirmDialog.close();
    }
    closePromptResponding = false;
    if (closeConfirmSubmit) closeConfirmSubmit.disabled = false;
    restoreClosePromptFocus();
    if (notifyMain) {
      void timer.respondToClosePrompt(false).catch(() => {});
    }
  };

  const applyClosePrompt = (prompt: ClosePromptView | null) => {
    if (!closeConfirmDialog) return;
    if (!prompt) {
      dismissClosePrompt(false);
      return;
    }
    if (closeConfirmHeading) closeConfirmHeading.textContent = prompt.title;
    if (closeConfirmSubtitle) closeConfirmSubtitle.textContent = prompt.subtitle;
    if (closeConfirmMessage) closeConfirmMessage.textContent = prompt.message;
    if (closeConfirmNote) closeConfirmNote.textContent = prompt.detail;
    if (closeConfirmCancel) closeConfirmCancel.textContent = prompt.cancelLabel;
    if (closeConfirmSubmit) {
      closeConfirmSubmit.textContent = prompt.confirmLabel;
      closeConfirmSubmit.disabled = false;
    }
    closeConfirmDialog.dataset.kind = prompt.kind;
    closeConfirmDialog.dataset.phase = prompt.phase;
    closePromptResponding = false;
    if (!closeConfirmDialog.open) {
      closePromptReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      closeConfirmDialog.showModal();
      closeConfirmCancel?.focus();
    }
  };

  if (closeConfirmDialog && closeConfirmForm && closeConfirmCancel && closeConfirmClose && closeConfirmSubmit) {
    closeConfirmCancel.addEventListener('click', () => {
      if (!closePromptResponding) dismissClosePrompt(true);
    });
    closeConfirmClose.addEventListener('click', () => {
      if (!closePromptResponding) dismissClosePrompt(true);
    });
    closeConfirmDialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      if (!closePromptResponding) dismissClosePrompt(true);
    });
    closeConfirmDialog.addEventListener('click', (event) => {
      if (event.target === closeConfirmDialog && !closePromptResponding) {
        dismissClosePrompt(true);
      }
    });
    closeConfirmForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (closePromptResponding) return;
      closePromptResponding = true;
      closeConfirmSubmit.disabled = true;
      void timer.respondToClosePrompt(true).catch(() => {
        closePromptResponding = false;
        closeConfirmSubmit.disabled = false;
      });
    });
  }

  const unsubscribeClosePrompt = !compactMode
    ? timer.onClosePrompt(applyClosePrompt)
    : () => {};
  window.addEventListener('pagehide', () => {
    unsubscribe();
    unsubscribeChime();
    unsubscribeAppearance();
    unsubscribeClosePrompt();
  }, { once: true });
  const ready = Promise.all([
    timer.getSnapshot(),
    timer.getAppearance().catch(() => null),
  ]).then(([snapshot, appearanceState]) => {
    if (appearanceState) {
      applyAppearanceToDocument(appearanceState.resolved, true);
    }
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
  const tabAiPlanner = document.querySelector<HTMLButtonElement>('#tab-ai-planner')!;
  const tabHistory = document.querySelector<HTMLButtonElement>('#tab-history')!;
  const activeTimerPill = document.querySelector<HTMLButtonElement>('#active-timer-pill')!;
  const aiSettingsBtn = document.querySelector<HTMLButtonElement>('#ai-settings-btn')!;
  const aiSettingsDot = document.querySelector<HTMLElement>('#ai-settings-dot')!;
  const aiSettingsLabel = document.querySelector<HTMLElement>('#ai-settings-label')!;

  const aiPlannerView = document.querySelector<HTMLElement>('#ai-planner-view')!;
  const aiThreadMeta = document.querySelector<HTMLElement>('#ai-thread-meta')!;
  const aiNewThreadBtn = document.querySelector<HTMLButtonElement>('#ai-new-thread')!;
  const aiSetupBanner = document.querySelector<HTMLElement>('#ai-setup-banner')!;
  const aiSetupOpenSettings = document.querySelector<HTMLButtonElement>('#ai-setup-open-settings')!;
  const aiThread = document.querySelector<HTMLElement>('#ai-thread')!;
  const aiErrorBanner = document.querySelector<HTMLElement>('#ai-error-banner')!;
  const aiErrorText = document.querySelector<HTMLElement>('#ai-error-text')!;
  const aiErrorSettingsBtn = document.querySelector<HTMLButtonElement>('#ai-error-settings')!;
  const aiErrorRetryBtn = document.querySelector<HTMLButtonElement>('#ai-error-retry')!;
  const aiJumpWrap = document.querySelector<HTMLElement>('#ai-jump-wrap')!;
  const aiJumpDraftBtn = document.querySelector<HTMLButtonElement>('#ai-jump-draft')!;
  const aiComposerForm = document.querySelector<HTMLFormElement>('#ai-composer-form')!;
  const aiComposer = document.querySelector<HTMLTextAreaElement>('#ai-composer')!;
  const aiCancelBtn = document.querySelector<HTMLButtonElement>('#ai-cancel-btn')!;
  const aiSendBtn = document.querySelector<HTMLButtonElement>('#ai-send-btn')!;
  const aiDraftCard = document.querySelector<HTMLElement>('#ai-draft-card')!;
  const aiDraftMeta = document.querySelector<HTMLElement>('#ai-draft-meta')!;
  const aiDraftFeedback = document.querySelector<HTMLElement>('#ai-draft-feedback')!;
  const aiPendingRevision = document.querySelector<HTMLElement>('#ai-pending-revision')!;
  const aiDiscardRevisionBtn = document.querySelector<HTMLButtonElement>('#ai-discard-revision')!;
  const aiAcceptRevisionBtn = document.querySelector<HTMLButtonElement>('#ai-accept-revision')!;
  const aiDraftList = document.querySelector<HTMLElement>('#ai-draft-list')!;
  const aiDraftFooter = document.querySelector<HTMLElement>('#ai-draft-footer')!;
  const aiDraftDest = document.querySelector<HTMLElement>('#ai-draft-dest')!;
  const aiDraftSummary = document.querySelector<HTMLElement>('#ai-draft-summary')!;
  const aiImportBtn = document.querySelector<HTMLButtonElement>('#ai-import-btn')!;

  const aiSettingsDialog = document.querySelector<HTMLDialogElement>('#ai-settings-dialog')!;
  const aiSettingsForm = document.querySelector<HTMLFormElement>('#ai-settings-form')!;
  const aiSettingsClose = document.querySelector<HTMLButtonElement>('#ai-settings-close')!;
  const aiSettingsCancel = document.querySelector<HTMLButtonElement>('#ai-settings-cancel')!;
  const aiKeyStatusPill = document.querySelector<HTMLElement>('#ai-key-status-pill')!;
  const aiStoredKeyRow = document.querySelector<HTMLElement>('#ai-stored-key-row')!;
  const aiKeyEditBtn = document.querySelector<HTMLButtonElement>('#ai-key-edit-btn')!;
  const aiModelPicker = document.querySelector<HTMLElement>('#ai-model-picker')!;
  const aiModelTrigger = document.querySelector<HTMLButtonElement>('#ai-model-trigger')!;
  const aiModelTriggerName = document.querySelector<HTMLElement>('#ai-model-trigger-name')!;
  const aiModelTriggerId = document.querySelector<HTMLElement>('#ai-model-trigger-id')!;
  const aiModelMenu = document.querySelector<HTMLElement>('#ai-model-menu')!;
  const aiModelSelect = document.querySelector<HTMLSelectElement>('#ai-model-select')!;
  const aiModelsRefreshBtn = document.querySelector<HTMLButtonElement>('#ai-models-refresh')!;
  const aiModelsRefreshLabel = document.querySelector<HTMLElement>('#ai-models-refresh-label')!;
  const aiModelsHint = document.querySelector<HTMLElement>('#ai-models-hint')!;
  const aiKeyEditor = document.querySelector<HTMLElement>('#ai-key-editor')!;
  const aiKeyInputLabel = document.querySelector<HTMLLabelElement>('#ai-key-input-label')!;
  const aiKeyInput = document.querySelector<HTMLInputElement>('#ai-key-input')!;
  const aiKeyToggleVis = document.querySelector<HTMLButtonElement>('#ai-key-toggle-vis')!;
  const aiEyeOpen = aiKeyToggleVis.querySelector<SVGElement>('.ai-eye-open')!;
  const aiEyeClosed = aiKeyToggleVis.querySelector<SVGElement>('.ai-eye-closed')!;
  const aiSessionOnlyRow = document.querySelector<HTMLLabelElement>('#ai-session-only-row')!;
  const aiKeySessionOnly = document.querySelector<HTMLInputElement>('#ai-key-session-only')!;
  const aiSettingsError = document.querySelector<HTMLElement>('#ai-settings-error')!;
  const aiKeyForgetBtn = document.querySelector<HTMLButtonElement>('#ai-key-forget')!;
  const aiKeySaveBtn = document.querySelector<HTMLButtonElement>('#ai-key-save')!;

  const aiResetDialog = document.querySelector<HTMLDialogElement>('#ai-reset-dialog')!;
  const aiResetForm = document.querySelector<HTMLFormElement>('#ai-reset-form')!;
  const aiResetClose = document.querySelector<HTMLButtonElement>('#ai-reset-close')!;
  const aiResetCancel = document.querySelector<HTMLButtonElement>('#ai-reset-cancel')!;

  const appSettingsBtn = document.querySelector<HTMLButtonElement>('#app-settings-btn')!;
  const settingsView = document.querySelector<HTMLElement>('#settings-view')!;
  const settingsTabs = Array.from(settingsView.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
  const settingsData = document.querySelector<HTMLElement>('#settings-data')!;
  const resetAppDialog = document.querySelector<HTMLDialogElement>('#reset-app-dialog')!;
  const resetAppForm = document.querySelector<HTMLFormElement>('#reset-app-form')!;
  const openResetApp = document.querySelector<HTMLButtonElement>('#open-reset-app')!;
  const resetAppCancel = document.querySelector<HTMLButtonElement>('#reset-app-cancel')!;
  const resetAppError = document.querySelector<HTMLElement>('#reset-app-error')!;
  const appSettingsTaskCount = document.querySelector<HTMLElement>('#app-settings-task-count')!;
  const appSettingsSessionCount = document.querySelector<HTMLElement>('#app-settings-session-count')!;
  const settingsSummaryError = document.querySelector<HTMLElement>('#settings-summary-error')!;
  const appSettingsKeyStatus = document.querySelector<HTMLElement>('#app-settings-key-status')!;
  const appearancePicker = document.querySelector<HTMLElement>('#appearance-picker')!;
  const appearanceButtons = Array.from(appearancePicker.querySelectorAll<HTMLButtonElement>('[data-appearance-option]'));
  const themePicker = document.querySelector<HTMLElement>('#theme-picker')!;
  const themeButtons = Array.from(themePicker.querySelectorAll<HTMLButtonElement>('[data-theme-option]'));
  const alertChimeToggle = document.querySelector<HTMLInputElement>('#alert-chime-toggle')!;
  const alertNotificationToggle = document.querySelector<HTMLInputElement>('#alert-notification-toggle')!;
  const exportPrevWeekBtn = document.querySelector<HTMLButtonElement>('#export-prev-week')!;
  const exportNextWeekBtn = document.querySelector<HTMLButtonElement>('#export-next-week')!;
  const exportWeekRange = document.querySelector<HTMLElement>('#export-week-range')!;
  const exportCsvBtn = document.querySelector<HTMLButtonElement>('#export-csv-btn')!;
  const backupJsonBtn = document.querySelector<HTMLButtonElement>('#backup-json-btn')!;
  const restoreJsonBtn = document.querySelector<HTMLButtonElement>('#restore-json-btn')!;
  const csvFeedback = document.querySelector<HTMLElement>('#app-export-feedback')!;
  const backupFeedback = document.querySelector<HTMLElement>('#app-backup-feedback')!;
  const restoreBackupDialog = document.querySelector<HTMLDialogElement>('#restore-backup-dialog')!;
  const restoreBackupForm = document.querySelector<HTMLFormElement>('#restore-backup-form')!;
  const restoreBackupDate = document.querySelector<HTMLElement>('#restore-backup-date')!;
  const restoreIncomingCounts = document.querySelector<HTMLElement>('#restore-incoming-counts')!;
  const restoreIncomingCycle = document.querySelector<HTMLElement>('#restore-incoming-cycle')!;
  const restoreCurrentCounts = document.querySelector<HTMLElement>('#restore-current-counts')!;
  const restoreBackupError = document.querySelector<HTMLElement>('#restore-backup-error')!;
  const restoreBackupClose = document.querySelector<HTMLButtonElement>('#restore-backup-close')!;
  const restoreBackupCancel = document.querySelector<HTMLButtonElement>('#restore-backup-cancel')!;
  const restoreBackupConfirm = document.querySelector<HTMLButtonElement>('#restore-backup-confirm')!;
  const resetIncludeAiKey = document.querySelector<HTMLInputElement>('#reset-include-ai-key')!;
  const resetConfirmInput = document.querySelector<HTMLInputElement>('#reset-confirm-input')!;
  const appSettingsError = document.querySelector<HTMLElement>('#app-settings-error')!;
  const resetAppConfirmBtn = document.querySelector<HTMLButtonElement>('#reset-app-confirm-btn')!;

  const listCard = document.querySelector<HTMLElement>('#planner-list-card')!;
  const detailCard = document.querySelector<HTMLElement>('#task-detail-card')!;
  const feedback = document.querySelector<HTMLElement>('#planner-feedback')!;

  const historyView = document.querySelector<HTMLElement>('#history-view')!;
  const historyKpiGrid = document.querySelector<HTMLElement>('#history-kpi-grid')!;
  const historyUnitToggle = document.querySelector<HTMLElement>('#history-unit-toggle')!;
  const historyUnitMinutesBtn = document.querySelector<HTMLButtonElement>('#history-unit-minutes')!;
  const historyUnitSessionsBtn = document.querySelector<HTMLButtonElement>('#history-unit-sessions')!;
  const historyKpiTime = document.querySelector<HTMLElement>('#history-kpi-time')!;
  const historyKpiTimeSub = document.querySelector<HTMLElement>('#history-kpi-time-sub')!;
  const historyKpiSessions = document.querySelector<HTMLElement>('#history-kpi-sessions')!;
  const historyKpiSessionsSub = document.querySelector<HTMLElement>('#history-kpi-sessions-sub')!;
  const historyKpiDays = document.querySelector<HTMLElement>('#history-kpi-days')!;
  const historyConsistencyDots = document.querySelector<HTMLElement>('#history-consistency-dots')!;
  const historyKpiPeak = document.querySelector<HTMLElement>('#history-kpi-peak')!;
  const historyKpiPeakSub = document.querySelector<HTMLElement>('#history-kpi-peak-sub')!;
  const historyChartUnitLabel = document.querySelector<HTMLElement>('#history-chart-unit-label')!;
  const historyChartPeakLabel = document.querySelector<HTMLElement>('#history-chart-peak-label')!;
  const prevWeekButton = document.querySelector<HTMLButtonElement>('#prev-week')!;
  const nextWeekButton = document.querySelector<HTMLButtonElement>('#next-week')!;
  const weekRangeLabel = document.querySelector<HTMLElement>('#week-range')!;
  const weekTotalsLabel = document.querySelector<HTMLElement>('#week-totals')!;
  const historyBars = document.querySelector<HTMLElement>('#history-bars')!;
  const historyLowerGrid = document.querySelector<HTMLElement>('#history-lower-grid')!;
  const historyDayHeading = document.querySelector<HTMLElement>('#history-day-heading')!;
  const historyDayTotal = document.querySelector<HTMLElement>('#history-day-total')!;
  const historyDayShare = document.querySelector<HTMLElement>('#history-day-share')!;
  const historyRecords = document.querySelector<HTMLElement>('#history-records')!;
  const historyEmptyActions = document.querySelector<HTMLElement>('#history-empty-actions')!;
  const historyGoFocus = document.querySelector<HTMLButtonElement>('#history-go-focus')!;
  const historyDonutCard = document.querySelector<HTMLElement>('#history-donut-card')!;
  const historyDonutChart = document.querySelector<HTMLElement>('#history-donut-chart')!;
  const historyDonutCenterVal = document.querySelector<HTMLElement>('#history-donut-center-val')!;
  const historyDonutCenterSub = document.querySelector<HTMLElement>('#history-donut-center-sub')!;
  const historyDonutLegend = document.querySelector<HTMLElement>('#history-donut-legend')!;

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
  const detailNoteWrap = document.querySelector<HTMLElement>('#detail-note-wrap')!;
  const detailNote = document.querySelector<HTMLElement>('#detail-note')!;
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
  const fieldNote = document.querySelector<HTMLElement>('#field-note')!;
  const fieldEstimate = document.querySelector<HTMLElement>('#field-estimate')!;
  const fieldDate = document.querySelector<HTMLElement>('#field-date')!;
  const fieldDelete = document.querySelector<HTMLElement>('#field-delete')!;
  const deleteConfirmText = document.querySelector<HTMLElement>('#delete-confirm-text')!;
  const deleteConfirmNote = document.querySelector<HTMLElement>('#delete-confirm-note')!;
  const dialogKbdHints = document.querySelector<HTMLElement>('#dialog-kbd-hints')!;
  const inputTitle = document.querySelector<HTMLInputElement>('#input-title')!;
  const titleCharCount = document.querySelector<HTMLElement>('#title-char-count')!;
  const inputNote = document.querySelector<HTMLTextAreaElement>('#input-note')!;
  const noteCharCount = document.querySelector<HTMLElement>('#note-char-count')!;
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
  type AppTab = 'planner' | 'ai-planner' | 'history' | 'settings';
  let activeTab: AppTab = 'planner';
  let latestSnapshot: ViewSnapshot | null = null;
  let tasks: PlannerTask[] = [];
  let selectedTaskId: string | null = null;
  let dialogMode: 'add' | 'edit' | 'move' | 'delete' = 'add';
  let loadSequence = 0;
  let historySequence = 0;
  let dashboardSequence = 0;

  let aiSession: AiSessionView | null = null;
  let aiBusyLocal = false;
  let aiImporting = false;
  let aiSyncedDraftRevision: number | null = null;
  let aiRenderedFocusMinutes: FocusDuration | null = null;
  let aiPendingImportOpId: string | null = null;
  let aiSettingsOpener: HTMLElement | null = null;
  let aiSettingsEditing = false;
  let aiLoadingModels = false;
  let aiFetchedModels: readonly AiModelOptionView[] | null = null;
  let aiTestedModelsCount: number | null = null;
  let aiResetOpener: HTMLElement | null = null;
  const aiDefaultModels: readonly AiModelOptionView[] = [
    { id: 'gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash-Lite' },
    { id: 'gemini-3.8-flash', displayName: 'Gemini 3.8 Flash' },
    { id: 'gemini-2.5-flash-lite', displayName: 'Gemini 2.5 Flash-Lite' },
  ];
  const aiDraftEdits = new Map<string, { title: string; estimateText: string; selected: boolean }>();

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

  let toastHideTimer: number | null = null;

  function dismissToast(): void {
    if (toastHideTimer !== null) {
      window.clearTimeout(toastHideTimer);
      toastHideTimer = null;
    }
    plannerStatus.classList.remove('is-visible');
  }

  function announce(message: string): void {
    plannerStatus.textContent = message;
    if (toastHideTimer !== null) {
      window.clearTimeout(toastHideTimer);
      toastHideTimer = null;
    }
    if (!message.trim()) {
      plannerStatus.classList.remove('is-visible');
      return;
    }
    plannerStatus.classList.add('is-visible');
    toastHideTimer = window.setTimeout(() => {
      plannerStatus.classList.remove('is-visible');
      toastHideTimer = null;
    }, 3200);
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

  function activeRunningTaskId(): string | null {
    if (!latestSnapshot || latestSnapshot.kind !== 'Focus') return null;
    if (latestSnapshot.phase !== 'Running' && latestSnapshot.phase !== 'Paused') return null;
    return latestSnapshot.activeTask?.id ?? null;
  }

  let renderedRunningTaskId: string | null = null;

  function focusTaskById(taskId: string | null): void {
    if (taskId) {
      for (const row of Array.from(taskList.querySelectorAll<HTMLElement>('.task-row'))) {
        if (row.dataset.taskId === taskId) {
          const selectBtn = row.querySelector<HTMLButtonElement>('.task-select-btn');
          (selectBtn ?? row).focus();
          return;
        }
      }
    }
    const firstSelect = taskList.querySelector<HTMLButtonElement>('.task-select-btn');
    (firstSelect ?? addButton).focus();
  }

  function renderPlanner(resetStandalone = false): void {
    dayInput.value = selectedDay;
    dateTriggerText.textContent = formatTriggerDay(selectedDay);
    plannerCalendar.setSelected(selectedDay, true);
    dayLabel.textContent = formatReadableDay(selectedDay);

    const runningTaskId = activeRunningTaskId();
    renderedRunningTaskId = runningTaskId;

    // Preserve keyboard focus by task ID across task-list re-renders when focus is inside the list
    const focusedEl = document.activeElement as HTMLElement | null;
    const focusedRow = focusedEl?.closest<HTMLElement>('.task-row') ?? null;
    const restoreTaskId = focusedRow && taskList.contains(focusedRow) ? focusedRow.dataset.taskId ?? null : null;
    const restoreWasCheck = Boolean(focusedEl?.classList.contains('task-check'));

    taskList.replaceChildren();
    if (tasks.length === 0) {
      const emptyBox = document.createElement('div');
      emptyBox.className = 'tasks-empty-box';

      const visual = document.createElement('div');
      visual.className = 'tasks-empty-visual';
      visual.append(createEmptyTasksIllustrationSvg());

      const copy = document.createElement('div');
      copy.className = 'tasks-empty-copy';
      const title = document.createElement('p');
      title.className = 'tasks-empty-title';
      title.textContent = 'No tasks planned for this day';
      const subtitle = document.createElement('p');
      subtitle.className = 'tasks-empty-subtitle';
      subtitle.textContent = 'Add a focus task or let AI turn your goals into a Pomodoro plan.';
      copy.append(title, subtitle);

      const actions = document.createElement('div');
      actions.className = 'tasks-empty-actions';

      const addBtn = document.createElement('button');
      addBtn.id = 'empty-add-task';
      addBtn.type = 'button';
      addBtn.className = 'tasks-empty-btn-primary';
      const addLabel = document.createElement('span');
      addLabel.textContent = 'Add a task';
      addBtn.append(createPlusIconSvg(), addLabel);
      addBtn.addEventListener('click', () => openDialog('add', addBtn));

      const planAiBtn = document.createElement('button');
      planAiBtn.id = 'empty-plan-ai';
      planAiBtn.type = 'button';
      planAiBtn.className = 'tasks-empty-btn-ai';
      const planAiLabel = document.createElement('span');
      planAiLabel.textContent = 'Plan with AI';
      planAiBtn.append(createSparkleIconSvg(), planAiLabel);
      planAiBtn.addEventListener('click', () => switchTab('ai-planner'));

      actions.append(addBtn, planAiBtn);
      emptyBox.append(visual, copy, actions);
      taskList.append(emptyBox);
    } else {
      for (const task of tasks) {
        const isSelected = task.id === selectedTaskId;
        const isRunning = task.id === runningTaskId;
        const row = document.createElement('div');
        row.className = `task-row${task.completed ? ' is-done' : ''}${isSelected ? ' is-selected' : ''}${isRunning ? ' is-running' : ''}`;
        row.setAttribute('role', 'listitem');
        row.dataset.taskId = task.id;

        const checkBtn = document.createElement('button');
        checkBtn.type = 'button';
        checkBtn.className = 'task-check';
        checkBtn.setAttribute(
          'aria-label',
          task.completed ? `Mark "${task.title}" unfinished` : `Mark "${task.title}" finished`,
        );
        checkBtn.setAttribute('aria-pressed', String(task.completed));
        checkBtn.append(createCheckmarkSvg());
        checkBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          void toggleTaskCompleted(task);
        });

        const selectBtn = document.createElement('button');
        selectBtn.type = 'button';
        selectBtn.className = 'task-select-btn';
        selectBtn.setAttribute('aria-pressed', String(isSelected));
        selectBtn.setAttribute(
          'aria-label',
          `${task.title}, ${task.completedSessions} of ${task.estimatedPomodoros} Pomodoro${task.estimatedPomodoros === 1 ? '' : 's'}${isRunning ? ', currently in focus' : task.completed ? ', finished' : ''}`,
        );

        const body = document.createElement('span');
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
        badge.textContent = isRunning ? 'In focus' : task.completed ? '✓ Done' : 'Planned';

        selectBtn.append(body, badge);

        const selectThisTask = () => {
          selectedTaskId = task.id;
          clearPlannerError();
          renderPlanner(true);
        };

        selectBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          selectThisTask();
        });
        selectBtn.addEventListener('keydown', (event) => {
          if (event.key === 'Delete') {
            event.preventDefault();
            selectedTaskId = task.id;
            clearPlannerError();
            renderPlanner(false);
            openDialog('delete', selectBtn);
          }
        });
        row.addEventListener('click', selectThisTask);

        row.append(checkBtn, selectBtn);
        taskList.append(row);
      }
    }

    if (restoreTaskId) {
      for (const row of Array.from(taskList.querySelectorAll<HTMLElement>('.task-row'))) {
        if (row.dataset.taskId === restoreTaskId) {
          const target = row.querySelector<HTMLButtonElement>(restoreWasCheck ? '.task-check' : '.task-select-btn');
          target?.focus();
          break;
        }
      }
    }

    const active = selectedTask() ?? null;
    timerController.setSelectedTask(active, resetStandalone);

    if (!active) {
      detailCard.hidden = true;
      detailEmpty.hidden = false;
      detailContent.hidden = true;
      return;
    }

    detailCard.hidden = false;
    detailEmpty.hidden = true;
    detailContent.hidden = false;
    detailStatus.textContent = active.id === runningTaskId ? 'In focus' : active.completed ? 'Finished' : 'Unfinished';
    detailStatus.classList.toggle('is-done', active.completed && active.id !== runningTaskId);
    detailStatus.classList.toggle('is-running', active.id === runningTaskId);
    detailDay.textContent = active.plannedDate;
    detailTitle.textContent = active.title;
    detailTitle.title = active.title;
    detailProgress.textContent = `${active.completedSessions} of ${active.estimatedPomodoros} Pomodoro${active.estimatedPomodoros === 1 ? '' : 's'} completed`;
    detailBar.value = Math.min(1, active.completedSessions / active.estimatedPomodoros);
    detailBar.classList.toggle('is-done', active.completed);
    const hasNote = active.note.length > 0;
    detailNoteWrap.hidden = !hasNote;
    detailNote.textContent = hasNote ? active.note : '';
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
      if (activeTab === 'ai-planner') {
        aiPendingImportOpId = null;
        renderAiDraftMeta();
      }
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

  function syncNoteCharCount(): void {
    const len = inputNote.value.replace(/\r\n?/g, '\n').length;
    noteCharCount.textContent = `${len} / 2000`;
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
          ? 'Update task name, note, or Pomodoro target'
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
    primaryKbd.textContent = isDelete ? (isMacPlatform ? '⌘+Enter' : 'Ctrl+Enter') : 'Enter';
    primaryHint.append(primaryKbd, isDelete ? ' Delete' : ' Save');
    const escHint = document.createElement('span');
    const escKbd = document.createElement('kbd');
    escKbd.textContent = 'Esc';
    escHint.append(escKbd, ' Cancel');
    dialogKbdHints.append(primaryHint, escHint);

    fieldTitle.hidden = isMove || isDelete;
    fieldNote.hidden = isMove || isDelete;
    fieldEstimate.hidden = isMove || isDelete;
    fieldDate.hidden = !isMove;
    fieldDelete.hidden = !isDelete;

    if (mode === 'add') {
      inputTitle.value = '';
      inputNote.value = '';
      inputEstimate.value = '1';
      syncTitleCharCount();
      syncNoteCharCount();
      syncEstimateUi();
    } else if (mode === 'edit' && active) {
      inputTitle.value = active.title;
      inputNote.value = active.note;
      inputEstimate.value = String(active.estimatedPomodoros);
      syncTitleCharCount();
      syncNoteCharCount();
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
  inputNote.addEventListener('input', syncNoteCharCount);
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
          'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"])',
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
    const closeConfirmDialog = document.querySelector<HTMLDialogElement>('#close-confirm-dialog');
    if (
      dialog.open ||
      aiSettingsDialog.open ||
      aiResetDialog.open ||
      restoreBackupDialog.open ||
      resetAppDialog.open ||
      Boolean(closeConfirmDialog?.open) ||
      activeTab !== 'planner'
    ) {
      return;
    }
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
      const rawNote = inputNote.value.replace(/\r\n?/g, '\n');
      const note = rawNote.trim().length === 0 ? '' : rawNote.trim();
      const estimate = Number(inputEstimate.value);
      if (!title) {
        dialogError.textContent = 'Enter a task name.';
        dialogError.hidden = false;
        inputTitle.focus();
        return;
      }
      if (rawNote.length > 2000) {
        dialogError.textContent = 'Note must be 2,000 characters or fewer.';
        dialogError.hidden = false;
        inputNote.focus();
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
          note,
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
          note,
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
    const showPill =
      activeTab !== 'planner' &&
      latestSnapshot !== null &&
      latestSnapshot.phase !== 'Ready';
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

  function currentFocusMinutes(): FocusDuration {
    return latestSnapshot?.focusMinutes ?? 25;
  }

  function setAiKeyInputVisible(visible: boolean): void {
    aiKeyInput.type = visible ? 'text' : 'password';
    aiKeyToggleVis.setAttribute('aria-pressed', String(visible));
    aiKeyToggleVis.setAttribute('aria-label', visible ? 'Hide API key' : 'Show API key while typing');
    aiEyeOpen.toggleAttribute('hidden', visible);
    aiEyeClosed.toggleAttribute('hidden', !visible);
  }

  function formatKeyStatusLabel(status: AiKeyStatusView): string {
    if (!status.configured) return 'Not configured';
    if (status.storageMode === 'session') return 'Session only';
    return 'Saved securely';
  }

  function closeAiModelMenu(restoreFocus = false): void {
    aiModelMenu.hidden = true;
    aiModelTrigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) aiModelTrigger.focus();
  }

  function openAiModelMenu(): void {
    aiModelMenu.hidden = false;
    aiModelTrigger.setAttribute('aria-expanded', 'true');
    const activeOpt =
      aiModelMenu.querySelector<HTMLButtonElement>('.ai-model-option[aria-selected="true"]') ??
      aiModelMenu.querySelector<HTMLButtonElement>('.ai-model-option');
    activeOpt?.focus();
  }

  async function selectAiModel(modelId: string): Promise<void> {
    closeAiModelMenu(true);
    if (!window.aiPlanner) return;
    if (aiSession && aiSession.keyStatus.model === modelId) return;
    aiSettingsError.hidden = true;
    aiSettingsError.textContent = '';
    try {
      const result = await window.aiPlanner.setModel(modelId);
      if (!result.ok) {
        aiSettingsError.textContent = result.error.message;
        aiSettingsError.hidden = false;
        if (aiSession) renderAiModelSelect(aiSession.keyStatus.model, aiSession.keyStatus.configured);
        return;
      }
      await refreshAiSession();
      announce(`Switched Gemini model to ${result.status.model}.`);
    } catch {
      aiSettingsError.textContent = 'Could not save the selected model. Try again.';
      aiSettingsError.hidden = false;
    }
  }

  function renderAiModelSelect(selectedModel: string, configured: boolean): void {
    const baseList = aiFetchedModels ?? aiDefaultModels;
    const options: AiModelOptionView[] = baseList.some((m) => m.id === selectedModel)
      ? [...baseList]
      : [{ id: selectedModel, displayName: selectedModel }, ...baseList];

    const activeItem = options.find((m) => m.id === selectedModel) ?? options[0];
    aiModelTriggerName.textContent = activeItem.displayName;
    aiModelTriggerId.textContent = activeItem.id;

    aiModelSelect.replaceChildren();
    aiModelMenu.replaceChildren();
    for (const item of options) {
      const opt = document.createElement('option');
      opt.value = item.id;
      opt.textContent = item.displayName !== item.id ? `${item.displayName} (${item.id})` : item.id;
      aiModelSelect.append(opt);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ai-model-option';
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(item.id === selectedModel));
      btn.dataset.modelId = item.id;

      const copy = document.createElement('span');
      copy.className = 'ai-model-option-copy';
      const name = document.createElement('span');
      name.className = 'ai-model-option-name';
      name.textContent = item.displayName;
      const idEl = document.createElement('code');
      idEl.className = 'ai-model-option-id';
      idEl.textContent = item.id;
      copy.append(name, idEl);

      const check = createCheckmarkSvg();
      check.classList.add('ai-model-option-check');

      btn.append(copy, check);
      btn.addEventListener('click', () => {
        void selectAiModel(item.id);
      });
      aiModelMenu.append(btn);
    }
    aiModelSelect.value = selectedModel;
    aiModelsRefreshBtn.disabled = !configured || aiLoadingModels;
    aiModelsRefreshBtn.classList.toggle('is-loading', aiLoadingModels);
    aiModelTrigger.classList.toggle('is-loading', aiLoadingModels);
    aiModelTrigger.disabled = aiLoadingModels;
    aiModelsHint.classList.toggle('is-loading', aiLoadingModels);
    aiModelsRefreshLabel.textContent = aiLoadingModels
      ? 'Testing models…'
      : aiFetchedModels
        ? 'Re-test models'
        : 'Find working models';
    if (!configured) {
      aiModelsHint.textContent = 'Save your API key, then click Find working models to check your account.';
    } else if (aiLoadingModels) {
      aiModelsHint.textContent = 'Testing Gemini models with your API key…';
    } else if (aiFetchedModels) {
      const testedNote = aiTestedModelsCount ? ` (tested ${aiTestedModelsCount})` : '';
      aiModelsHint.textContent = `${aiFetchedModels.length} working model${aiFetchedModels.length === 1 ? '' : 's'} verified on your API key${testedNote}.`;
    } else {
      aiModelsHint.textContent = 'Click Find working models to show only models that work with your API key.';
    }
  }

  function syncAiKeyStatusUi(status: AiKeyStatusView): void {
    aiSettingsDot.classList.toggle('needs-setup', !status.configured);
    aiSettingsBtn.classList.toggle('is-ready', status.configured);
    aiSettingsBtn.classList.toggle('is-quiet', !status.configured);
    aiSettingsLabel.textContent = !status.configured
      ? 'API Key'
      : status.storageMode === 'session'
        ? 'Session Key'
        : 'API Key Saved';
    aiSettingsBtn.setAttribute(
      'aria-label',
      status.configured ? 'Gemini API settings (key saved)' : 'Gemini API settings (no key saved)',
    );
    aiSetupBanner.hidden = status.configured;

    aiKeyStatusPill.textContent = formatKeyStatusLabel(status);
    aiKeyStatusPill.classList.toggle('is-done', status.configured);
    if (!status.configured) {
      aiFetchedModels = null;
      aiTestedModelsCount = null;
    }
    renderAiModelSelect(status.model, status.configured);

    const showEditor = !status.configured || aiSettingsEditing;
    aiStoredKeyRow.hidden = !status.configured;
    aiKeyEditor.hidden = !showEditor;
    aiKeySaveBtn.hidden = !showEditor;
    aiKeyInputLabel.textContent = status.configured ? 'New Gemini API key' : 'Add Gemini API key';
    aiKeySaveBtn.textContent = status.configured ? 'Update API key' : 'Save API key';
    aiSettingsCancel.textContent = status.configured && aiSettingsEditing ? 'Cancel edit' : 'Close';

    aiSessionOnlyRow.hidden = !showEditor || status.encryptionAvailable;
    if (!status.encryptionAvailable) {
      aiKeySessionOnly.checked = true;
    } else if (!aiSettingsDialog.open) {
      aiKeySessionOnly.checked = false;
    }
  }

  function renderAiDraftMeta(): void {
    const unit = currentFocusMinutes();
    const dayText = formatTriggerDay(selectedDay);
    aiDraftMeta.textContent = `For ${dayText} · ${unit} min per Pomodoro`;
    aiDraftDest.textContent = `Adding to ${dayText}`;
  }

  function setAiDraftFeedback(message: string | null): void {
    if (!message) {
      aiDraftFeedback.hidden = true;
      aiDraftFeedback.textContent = '';
      return;
    }
    aiDraftFeedback.textContent = message;
    aiDraftFeedback.hidden = false;
  }

  function syncDraftLocalStateFromSession(session: AiSessionView): void {
    const draft = session.draft;
    if (!draft) {
      aiSyncedDraftRevision = null;
      aiDraftEdits.clear();
      aiPendingImportOpId = null;
      return;
    }
    if (aiSyncedDraftRevision !== draft.revision) {
      aiSyncedDraftRevision = draft.revision;
      aiDraftEdits.clear();
      aiPendingImportOpId = null;
      for (const row of draft.rows) {
        aiDraftEdits.set(row.rowId, {
          title: row.title,
          estimateText: String(row.estimatedPomodoros),
          selected: row.selected && !row.imported,
        });
      }
      return;
    }
    for (const row of draft.rows) {
      const existing = aiDraftEdits.get(row.rowId);
      if (!existing || row.imported) {
        aiDraftEdits.set(row.rowId, {
          title: row.title,
          estimateText: String(row.estimatedPomodoros),
          selected: row.imported ? false : existing?.selected ?? row.selected,
        });
      }
    }
  }

  function updateAiDraftSummary(): void {
    const draft = aiSession?.draft ?? null;
    if (!draft || draft.rows.length === 0) {
      aiDraftFooter.hidden = true;
      aiDraftSummary.textContent = '0 selected · 0 min of focus';
      aiDraftSummary.classList.remove('is-invalid');
      aiImportBtn.disabled = true;
      return;
    }

    aiDraftFooter.hidden = false;
    const unit = currentFocusMinutes();
    let selectedCount = 0;
    let totalPomodoros = 0;
    let hasInvalid = false;

    for (const row of draft.rows) {
      if (row.imported) continue;
      const local = aiDraftEdits.get(row.rowId);
      if (!local || !local.selected) continue;
      selectedCount++;
      const trimmedTitle = local.title.trim();
      const parsedEst = Number(local.estimateText);
      const validEst = Number.isInteger(parsedEst) && parsedEst >= 1 && parsedEst <= 999;
      if (trimmedTitle.length === 0 || trimmedTitle.length > 100 || !validEst) {
        hasInvalid = true;
      } else {
        totalPomodoros += parsedEst;
      }
    }

    if (hasInvalid) {
      aiDraftSummary.textContent = 'Enter a valid title (1–100 chars) and whole Pomodoro estimate (1–999).';
      aiDraftSummary.classList.add('is-invalid');
      aiImportBtn.disabled = true;
      return;
    }

    const totalMinutes = totalPomodoros * unit;
    aiDraftSummary.textContent = `${selectedCount} selected · ${totalMinutes} min of focus`;
    aiDraftSummary.classList.remove('is-invalid');
    aiImportBtn.disabled = selectedCount === 0 || aiImporting;
  }

  function renderAiDraftList(): void {
    renderAiDraftMeta();
    aiRenderedFocusMinutes = currentFocusMinutes();
    const draft = aiSession?.draft ?? null;
    aiPendingRevision.hidden = !aiSession?.pendingDraft;

    aiDraftList.replaceChildren();
    if (!draft || draft.rows.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-state ai-draft-empty-copy';
      empty.textContent = `Suggestions for ${formatTriggerDay(selectedDay)} (${currentFocusMinutes()} min per Pomodoro) will appear here for review before anything is added to Daily Tasks.`;
      aiDraftList.append(empty);
      updateAiDraftSummary();
      return;
    }

    const unit = currentFocusMinutes();
    for (const row of draft.rows) {
      const local = aiDraftEdits.get(row.rowId) ?? {
        title: row.title,
        estimateText: String(row.estimatedPomodoros),
        selected: row.selected && !row.imported,
      };
      aiDraftEdits.set(row.rowId, local);

      const item = document.createElement('div');
      item.className = `ai-draft-row${row.imported ? ' is-imported' : ''}`;
      item.setAttribute('role', 'listitem');
      item.dataset.rowId = row.rowId;

      const checkWrap = document.createElement('label');
      checkWrap.className = 'ai-draft-check-wrap';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'ai-draft-check';
      checkbox.checked = row.imported ? false : local.selected;
      checkbox.disabled = row.imported;
      checkbox.setAttribute('aria-label', `Select ${local.title || row.title}`);

      const checkBox = document.createElement('span');
      checkBox.className = 'ai-draft-check-box';
      checkBox.setAttribute('aria-hidden', 'true');
      checkBox.append(createCheckmarkSvg());
      checkWrap.append(checkbox, checkBox);

      const body = document.createElement('div');
      body.className = 'ai-draft-row-body';

      const titleInput = document.createElement('input');
      titleInput.type = 'text';
      titleInput.className = 'ai-draft-title-input';
      titleInput.maxLength = 100;
      titleInput.value = local.title;
      titleInput.disabled = row.imported;
      titleInput.setAttribute('aria-label', `Task title for ${row.title}`);

      const step = document.createElement('p');
      step.className = 'ai-draft-step';
      step.textContent = row.imported ? '✓ Added to Daily Tasks' : row.learningStep;

      const controls = document.createElement('div');
      controls.className = 'ai-draft-controls';

      const stepper = document.createElement('div');
      stepper.className = 'ai-draft-stepper';

      const decBtn = document.createElement('button');
      decBtn.type = 'button';
      decBtn.className = 'ai-draft-step-btn';
      decBtn.setAttribute('aria-label', `Decrease Pomodoros for ${local.title || row.title}`);
      decBtn.title = 'Decrease';
      decBtn.innerHTML =
        '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 8h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

      const estInput = document.createElement('input');
      estInput.type = 'number';
      estInput.className = 'ai-draft-estimate-input';
      estInput.min = '1';
      estInput.max = '999';
      estInput.step = '1';
      estInput.inputMode = 'numeric';
      estInput.value = local.estimateText;
      estInput.disabled = row.imported;
      estInput.setAttribute('aria-label', `Estimated Pomodoros for ${local.title || row.title}`);

      const incBtn = document.createElement('button');
      incBtn.type = 'button';
      incBtn.className = 'ai-draft-step-btn';
      incBtn.setAttribute('aria-label', `Increase Pomodoros for ${local.title || row.title}`);
      incBtn.title = 'Increase';
      incBtn.innerHTML =
        '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 4v8M4 8h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

      stepper.append(decBtn, estInput, incBtn);

      const estUnit = document.createElement('span');
      estUnit.className = 'ai-draft-unit';

      const rowMins = document.createElement('span');
      rowMins.className = 'ai-draft-row-mins';

      const syncRowEstimateUi = () => {
        const parsed = Number(estInput.value);
        const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= 999;
        decBtn.disabled = row.imported || !valid || parsed <= 1;
        incBtn.disabled = row.imported || (valid && parsed >= 999);
        estUnit.textContent = valid && parsed === 1 ? 'Pomodoro' : 'Pomodoros';
        rowMins.textContent = valid ? `${parsed * unit} min` : 'Invalid';
        rowMins.classList.toggle('is-invalid', !valid);
      };
      syncRowEstimateUi();

      const stepRowEstimate = (delta: number) => {
        if (row.imported) return;
        const parsed = Number(estInput.value);
        const base = Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
        const next = Math.max(1, Math.min(999, base + delta));
        estInput.value = String(next);
        local.estimateText = estInput.value;
        syncRowEstimateUi();
        aiPendingImportOpId = null;
        updateAiDraftSummary();
      };

      decBtn.addEventListener('click', () => stepRowEstimate(-1));
      incBtn.addEventListener('click', () => stepRowEstimate(1));

      checkbox.addEventListener('change', () => {
        local.selected = checkbox.checked;
        aiPendingImportOpId = null;
        updateAiDraftSummary();
      });
      titleInput.addEventListener('input', () => {
        local.title = titleInput.value;
        const labelTitle = local.title || row.title;
        checkbox.setAttribute('aria-label', `Select ${labelTitle}`);
        estInput.setAttribute('aria-label', `Estimated Pomodoros for ${labelTitle}`);
        decBtn.setAttribute('aria-label', `Decrease Pomodoros for ${labelTitle}`);
        incBtn.setAttribute('aria-label', `Increase Pomodoros for ${labelTitle}`);
        aiPendingImportOpId = null;
        updateAiDraftSummary();
      });
      estInput.addEventListener('input', () => {
        local.estimateText = estInput.value;
        syncRowEstimateUi();
        aiPendingImportOpId = null;
        updateAiDraftSummary();
      });

      controls.append(stepper, estUnit, rowMins);
      body.append(titleInput, step, controls);
      item.append(checkWrap, body);
      aiDraftList.append(item);
    }

    updateAiDraftSummary();
  }

  function createGeminiAvatar(): HTMLSpanElement {
    const avatar = document.createElement('span');
    avatar.className = 'ai-msg-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none"><path d="M12 2C12.35 7.45 16.55 11.65 22 12C16.55 12.35 12.35 16.55 12 22C11.65 16.55 7.45 12.35 2 12C7.45 11.65 11.65 7.45 12 2Z" fill="url(#geminiPillGrad)"/></svg>';
    return avatar;
  }

  function autoSizeAiComposer(): void {
    aiComposer.style.height = 'auto';
    aiComposer.style.height = `${Math.min(132, Math.max(36, aiComposer.scrollHeight))}px`;
  }

  function renderAiThread(session: AiSessionView, showThinking: boolean): void {
    aiThread.replaceChildren();

    if (session.messages.length === 0 && !showThinking) {
      const empty = document.createElement('div');
      empty.className = 'ai-empty-state';
      const intro = document.createElement('p');
      intro.textContent = 'Describe what you want to work on today. Gemini will suggest concrete Daily Tasks with Pomodoro estimates that you can revise before importing.';
      const chips = document.createElement('div');
      chips.className = 'ai-prompt-chips';
      const examples = [
        'Today I want to learn SMC order blocks and mitigation blocks.',
        'I only have 50 minutes to study and review notes.',
        'Break my project report into focused writing and review tasks.',
      ];
      for (const sample of examples) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'ai-prompt-chip';
        chip.textContent = sample;
        chip.addEventListener('click', () => {
          aiComposer.value = sample;
          autoSizeAiComposer();
          aiComposer.focus();
        });
        chips.append(chip);
      }
      empty.append(intro, chips);
      aiThread.append(empty);
      return;
    }

    for (const msg of session.messages) {
      const row = document.createElement('div');
      row.className = `ai-msg-row${msg.role === 'user' ? ' is-user' : ''}`;

      const bubble = document.createElement('article');
      bubble.className = `ai-bubble${msg.role === 'user' ? ' is-user' : ''}`;
      if (msg.role === 'assistant') {
        const author = document.createElement('span');
        author.className = 'ai-bubble-author';
        author.textContent = 'Gemini';
        bubble.append(author);
      }
      const body = document.createElement('p');
      body.className = 'ai-bubble-text';
      body.textContent = msg.text;
      bubble.append(body);

      if (msg.role === 'assistant') {
        row.append(createGeminiAvatar(), bubble);
      } else {
        row.append(bubble);
      }
      aiThread.append(row);
    }

    if (showThinking) {
      const row = document.createElement('div');
      row.className = 'ai-msg-row';
      const thinking = document.createElement('article');
      thinking.className = 'ai-bubble is-thinking';
      const author = document.createElement('span');
      author.className = 'ai-bubble-author';
      author.textContent = 'Gemini';
      const body = document.createElement('p');
      body.className = 'ai-bubble-text';
      body.textContent = 'Planning your tasks…';
      thinking.append(author, body);
      row.append(createGeminiAvatar(), thinking);
      aiThread.append(row);
    }

    aiThread.scrollTop = aiThread.scrollHeight;
  }

  function renderAiSession(session: AiSessionView): void {
    aiSession = session;
    const isBusy = aiBusyLocal || session.busy;
    syncAiKeyStatusUi(session.keyStatus);
    syncDraftLocalStateFromSession(session);

    aiThreadMeta.textContent = session.atTurnLimit
      ? 'Conversation limit reached · Review draft or start a new thread'
      : `${session.remainingTurns} turn${session.remainingTurns === 1 ? '' : 's'} remaining in this thread`;

    renderAiThread(session, isBusy);
    renderAiDraftList();

    aiCancelBtn.hidden = !isBusy;
    aiSendBtn.disabled = isBusy || session.atTurnLimit;
    aiComposer.disabled = isBusy;
    aiJumpWrap.hidden = !(session.draft && session.draft.rows.length > 0);

    if (session.lastError && !isBusy) {
      aiErrorText.textContent = session.lastError.message;
      const needsKey = session.lastError.code === 'MISSING_KEY' || session.lastError.code === 'INVALID_KEY';
      const canRetry = !needsKey && Boolean(session.pendingMessage);
      aiErrorSettingsBtn.hidden = !needsKey;
      aiErrorRetryBtn.hidden = !canRetry;
      aiErrorBanner.hidden = false;
    } else {
      aiErrorBanner.hidden = true;
      aiErrorText.textContent = '';
      aiErrorSettingsBtn.hidden = true;
      aiErrorRetryBtn.hidden = true;
    }
  }

  async function refreshAiSession(): Promise<void> {
    if (!window.aiPlanner) return;
    try {
      const session = await window.aiPlanner.getSession();
      renderAiSession(session);
    } catch {
      showPlannerError('Could not load AI Planner state.');
    }
  }

  function collectDraftEditsForSend(): AiDraftRowEditView[] | undefined {
    const draft = aiSession?.draft;
    if (!draft || draft.rows.length === 0) return undefined;
    const edits: AiDraftRowEditView[] = [];
    for (const row of draft.rows) {
      if (row.imported) continue;
      const local = aiDraftEdits.get(row.rowId);
      if (!local) continue;
      const trimmed = local.title.trim();
      const est = Number(local.estimateText);
      if (trimmed.length >= 1 && trimmed.length <= 100 && Number.isInteger(est) && est >= 1 && est <= 999) {
        edits.push({
          rowId: row.rowId,
          title: trimmed,
          estimatedPomodoros: est,
          selected: local.selected,
        });
      }
    }
    return edits.length > 0 ? edits : undefined;
  }

  function openAiSettingsDialog(opener?: HTMLElement | null, startEditing = false): void {
    aiSettingsOpener = opener ?? (document.activeElement as HTMLElement | null);
    aiSettingsEditing = startEditing;
    aiSettingsError.hidden = true;
    aiSettingsError.textContent = '';
    aiKeyInput.value = '';
    setAiKeyInputVisible(false);
    if (aiSession) {
      syncAiKeyStatusUi(aiSession.keyStatus);
    }
    aiSettingsDialog.showModal();
    if (!aiKeyEditor.hidden) {
      aiKeyInput.focus();
    } else {
      aiKeyEditBtn.focus();
    }
  }

  function closeAiSettingsDialog(restoreFocus = true): void {
    closeAiModelMenu(false);
    aiSettingsEditing = false;
    aiKeyInput.value = '';
    setAiKeyInputVisible(false);
    if (aiSettingsDialog.open) aiSettingsDialog.close();
    if (restoreFocus) aiSettingsOpener?.focus();
  }

  async function submitAiTurn(textToSend: string, retry = false): Promise<void> {
    if (!window.aiPlanner || aiBusyLocal) return;
    const trimmed = textToSend.trim();
    if (!trimmed) {
      aiComposer.focus();
      return;
    }
    if (!aiSession) {
      await refreshAiSession();
    }
    if (!aiSession) return;
    if (!aiSession.keyStatus.configured) {
      openAiSettingsDialog(aiSendBtn);
      return;
    }

    aiBusyLocal = true;
    dismissToast();
    const draftEdits = collectDraftEditsForSend();
    renderAiSession({
      ...aiSession,
      busy: true,
      lastError: null,
    });

    try {
      const result = await window.aiPlanner.sendTurn({
        text: trimmed,
        destinationDate: selectedDay,
        focusDurationMinutes: currentFocusMinutes(),
        draftRevision: aiSession.draft?.revision ?? null,
        ...(draftEdits ? { draftEdits } : {}),
        ...(retry ? { retry: true } : {}),
      });
      aiBusyLocal = false;
      renderAiSession(result.session);
      if (result.ok) {
        aiComposer.value = '';
        autoSizeAiComposer();
        const unimportedCount = result.session.draft?.rows.filter((r) => !r.imported).length ?? 0;
        setAiDraftFeedback(
          result.session.pendingDraft
            ? 'Updated draft ready'
            : unimportedCount > 0
              ? `${unimportedCount} task${unimportedCount === 1 ? '' : 's'} ready`
              : 'Reply received',
        );
      } else {
        setAiDraftFeedback(null);
      }
    } catch {
      aiBusyLocal = false;
      await refreshAiSession();
      setAiDraftFeedback(null);
      announce('Could not complete the AI planning request.');
    } finally {
      aiComposer.focus();
    }
  }

  function hasUnimportedDraftWork(): boolean {
    if (!aiSession) return false;
    if (aiSession.pendingDraft) return true;
    return Boolean(aiSession.draft?.rows.some((row) => !row.imported));
  }

  async function performResetAiThread(): Promise<void> {
    if (!window.aiPlanner) return;
    aiBusyLocal = false;
    aiPendingImportOpId = null;
    const reset = await window.aiPlanner.resetSession();
    aiComposer.value = '';
    autoSizeAiComposer();
    setAiDraftFeedback(null);
    renderAiSession(reset);
    announce('Started a new AI planning conversation.');
    aiComposer.focus();
  }

  function closeAiResetDialog(restoreFocus = true): void {
    if (aiResetDialog.open) aiResetDialog.close();
    if (restoreFocus) aiResetOpener?.focus();
  }

  async function performImportDraft(): Promise<void> {
    if (!window.aiPlanner || !aiSession?.draft || aiImporting) return;
    const rowsToImport: ImportDraftRowView[] = [];
    for (const row of aiSession.draft.rows) {
      if (row.imported) continue;
      const local = aiDraftEdits.get(row.rowId);
      if (!local || !local.selected) continue;
      const title = local.title.trim();
      const est = Number(local.estimateText);
      if (title.length === 0 || title.length > 100 || !Number.isInteger(est) || est < 1 || est > 999) {
        updateAiDraftSummary();
        return;
      }
      rowsToImport.push({
        rowId: row.rowId,
        title,
        estimatedPomodoros: est,
      });
    }
    if (rowsToImport.length === 0) return;

    aiPendingImportOpId ??= crypto.randomUUID();
    aiImporting = true;
    updateAiDraftSummary();
    clearPlannerError();

    try {
      const result = await window.aiPlanner.importDraft({
        operationId: aiPendingImportOpId,
        draftRevision: aiSession.draft.revision,
        plannedDate: selectedDay,
        rows: rowsToImport,
      });
      renderAiSession(result.session);
      if (!result.ok) {
        showPlannerError(result.error.message);
        return;
      }
      aiPendingImportOpId = null;
      const importedCount = result.outcome.createdTaskIds.length;
      const firstImportedId = result.outcome.createdTaskIds[0] ?? null;
      const targetDate = result.outcome.plannedDate;
      setAiDraftFeedback(null);
      await loadDay(targetDate, firstImportedId, true);
      switchTab('planner');
      announce(
        `Added ${importedCount} task${importedCount === 1 ? '' : 's'} to Daily Tasks for ${formatTriggerDay(targetDate)}.`,
      );
      focusTaskById(firstImportedId);
    } catch {
      showPlannerError('Could not import the selected tasks. Try again.');
    } finally {
      aiImporting = false;
      updateAiDraftSummary();
    }
  }

  aiSettingsBtn.addEventListener('click', () => openAiSettingsDialog(aiSettingsBtn, false));
  aiSetupOpenSettings.addEventListener('click', () => openAiSettingsDialog(aiSetupOpenSettings, true));
  aiErrorSettingsBtn.addEventListener('click', () => openAiSettingsDialog(aiErrorSettingsBtn, true));
  aiSettingsClose.addEventListener('click', () => closeAiSettingsDialog(true));
  aiSettingsCancel.addEventListener('click', () => {
    if (aiSession?.keyStatus.configured && aiSettingsEditing) {
      aiSettingsEditing = false;
      aiKeyInput.value = '';
      setAiKeyInputVisible(false);
      aiSettingsError.hidden = true;
      syncAiKeyStatusUi(aiSession.keyStatus);
      aiKeyEditBtn.focus();
      return;
    }
    closeAiSettingsDialog(true);
  });
  aiKeyEditBtn.addEventListener('click', () => {
    aiSettingsEditing = true;
    aiSettingsError.hidden = true;
    aiKeyInput.value = '';
    setAiKeyInputVisible(false);
    if (aiSession) syncAiKeyStatusUi(aiSession.keyStatus);
    aiKeyInput.focus();
  });
  aiKeyToggleVis.addEventListener('mousedown', (event) => {
    event.preventDefault();
  });
  aiKeyToggleVis.addEventListener('click', () => {
    setAiKeyInputVisible(aiKeyInput.type === 'password');
    aiKeyInput.focus();
  });
  aiSettingsDialog.addEventListener('cancel', () => {
    aiSettingsEditing = false;
    aiKeyInput.value = '';
    setAiKeyInputVisible(false);
    setTimeout(() => aiSettingsOpener?.focus(), 0);
  });
  aiSettingsDialog.addEventListener('click', (event) => {
    if (event.target === aiSettingsDialog) {
      closeAiSettingsDialog(true);
      return;
    }
    if (!aiModelMenu.hidden && !aiModelPicker.contains(event.target as Node)) {
      closeAiModelMenu(false);
    }
  });

  aiSettingsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!window.aiPlanner || aiKeyEditor.hidden) return;
    aiSettingsError.hidden = true;
    aiSettingsError.textContent = '';

    const wasConfigured = Boolean(aiSession?.keyStatus.configured);
    const rawKey = aiKeyInput.value;
    const sessionOnly = !aiSessionOnlyRow.hidden && aiKeySessionOnly.checked;
    try {
      const result = await window.aiPlanner.setApiKey({
        apiKey: rawKey,
        ...(sessionOnly ? { sessionOnly: true } : {}),
      });
      aiKeyInput.value = '';
      setAiKeyInputVisible(false);
      if (!result.ok) {
        if (result.error.code === 'ENCRYPTION_UNAVAILABLE') {
          aiSessionOnlyRow.hidden = false;
          aiKeySessionOnly.checked = true;
        }
        aiSettingsError.textContent = result.error.message;
        aiSettingsError.hidden = false;
        aiKeyInput.focus();
        return;
      }
      aiSettingsEditing = false;
      await refreshAiSession();
      closeAiSettingsDialog(true);
      announce(
        result.status.storageMode === 'session'
          ? 'Gemini API key saved for this session only.'
          : wasConfigured
            ? 'Gemini API key updated securely.'
            : 'Gemini API key saved securely.',
      );
    } catch {
      aiKeyInput.value = '';
      setAiKeyInputVisible(false);
      aiSettingsError.textContent = 'Could not save the Gemini API key. Try again.';
      aiSettingsError.hidden = false;
    }
  });

  aiKeyForgetBtn.addEventListener('click', async () => {
    if (!window.aiPlanner) return;
    aiSettingsError.hidden = true;
    aiSettingsError.textContent = '';
    aiKeyInput.value = '';
    setAiKeyInputVisible(false);
    try {
      const result = await window.aiPlanner.forgetApiKey();
      if (!result.ok) {
        aiSettingsError.textContent = result.error.message;
        aiSettingsError.hidden = false;
        return;
      }
      aiBusyLocal = false;
      aiSettingsEditing = false;
      aiFetchedModels = null;
      aiTestedModelsCount = null;
      await refreshAiSession();
      announce('Gemini API key deleted.');
      aiKeyInput.focus();
    } catch {
      aiSettingsError.textContent = 'Could not delete the Gemini API key. Try again.';
      aiSettingsError.hidden = false;
    }
  });

  aiModelTrigger.addEventListener('click', () => {
    if (aiModelMenu.hidden) openAiModelMenu();
    else closeAiModelMenu(true);
  });
  aiModelMenu.addEventListener('keydown', (event) => {
    const options = Array.from(aiModelMenu.querySelectorAll<HTMLButtonElement>('.ai-model-option'));
    const index = options.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeAiModelMenu(true);
    } else if (event.key === 'ArrowDown' && options.length > 0) {
      event.preventDefault();
      options[(index + 1) % options.length].focus();
    } else if (event.key === 'ArrowUp' && options.length > 0) {
      event.preventDefault();
      options[(index - 1 + options.length) % options.length].focus();
    }
  });
  aiModelSelect.addEventListener('change', () => {
    void selectAiModel(aiModelSelect.value);
  });

  aiModelsRefreshBtn.addEventListener('click', async () => {
    if (!window.aiPlanner || aiLoadingModels) return;
    aiSettingsError.hidden = true;
    aiSettingsError.textContent = '';
    aiLoadingModels = true;
    if (aiSession) renderAiModelSelect(aiSession.keyStatus.model, aiSession.keyStatus.configured);
    try {
      const result = await window.aiPlanner.listModels();
      aiLoadingModels = false;
      if (!result.ok) {
        aiSettingsError.textContent = result.error.message;
        aiSettingsError.hidden = false;
        if (aiSession) renderAiModelSelect(aiSession.keyStatus.model, aiSession.keyStatus.configured);
        return;
      }
      if (result.models.length === 0) {
        aiSettingsError.textContent = result.testedCount
          ? `Tested ${result.testedCount} Gemini models, but none accepted a request on this API key right now.`
          : 'No compatible Gemini models were found for this API key.';
        aiSettingsError.hidden = false;
        if (aiSession) renderAiModelSelect(aiSession.keyStatus.model, aiSession.keyStatus.configured);
        return;
      }
      aiFetchedModels = result.models;
      aiTestedModelsCount = result.testedCount ?? result.models.length;
      const currentModel = aiSession?.keyStatus.model;
      if (currentModel && !result.models.some((m) => m.id === currentModel)) {
        const switched = await window.aiPlanner.setModel(result.models[0].id);
        if (switched.ok) {
          await refreshAiSession();
        }
      } else if (aiSession) {
        renderAiModelSelect(aiSession.keyStatus.model, aiSession.keyStatus.configured);
      }
      announce(`Found ${result.models.length} working Gemini model${result.models.length === 1 ? '' : 's'}.`);
    } catch {
      aiLoadingModels = false;
      aiSettingsError.textContent = 'Could not test available Gemini models. Try again.';
      aiSettingsError.hidden = false;
      if (aiSession) renderAiModelSelect(aiSession.keyStatus.model, aiSession.keyStatus.configured);
    }
  });

  aiComposerForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void submitAiTurn(aiComposer.value, false);
  });
  aiComposer.addEventListener('input', autoSizeAiComposer);
  aiComposer.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      aiComposerForm.requestSubmit();
    }
  });
  aiCancelBtn.addEventListener('click', async () => {
    if (!window.aiPlanner) return;
    aiBusyLocal = false;
    const session = await window.aiPlanner.cancelTurn();
    renderAiSession(session);
    announce('Request cancelled.');
    aiComposer.focus();
  });
  aiErrorRetryBtn.addEventListener('click', () => {
    const pendingText = aiSession?.pendingMessage ?? aiComposer.value;
    void submitAiTurn(pendingText, true);
  });
  aiJumpDraftBtn.addEventListener('click', () => {
    aiDraftCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    aiDraftCard.focus();
  });
  aiAcceptRevisionBtn.addEventListener('click', async () => {
    if (!window.aiPlanner) return;
    const res = await window.aiPlanner.resolvePendingRevision(true);
    renderAiSession(res.session);
    announce('Applied the revised task draft.');
  });
  aiDiscardRevisionBtn.addEventListener('click', async () => {
    if (!window.aiPlanner) return;
    const res = await window.aiPlanner.resolvePendingRevision(false);
    renderAiSession(res.session);
    announce('Kept your edited task draft.');
  });
  aiNewThreadBtn.addEventListener('click', () => {
    if (hasUnimportedDraftWork()) {
      aiResetOpener = aiNewThreadBtn;
      aiResetDialog.showModal();
      aiResetCancel.focus();
      return;
    }
    void performResetAiThread();
  });
  aiResetClose.addEventListener('click', () => closeAiResetDialog(true));
  aiResetCancel.addEventListener('click', () => closeAiResetDialog(true));
  aiResetDialog.addEventListener('cancel', () => {
    setTimeout(() => aiResetOpener?.focus(), 0);
  });
  aiResetDialog.addEventListener('click', (event) => {
    if (event.target === aiResetDialog) closeAiResetDialog(true);
  });
  aiResetForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    closeAiResetDialog(false);
    await performResetAiThread();
  });
  aiImportBtn.addEventListener('click', () => {
    void performImportDraft();
  });

  const HISTORY_SERIES_COLORS = [
    'var(--violet)',
    '#1f8a70',
    '#d96b43',
    '#3b82f6',
    '#e08e26',
    '#c259b5',
  ] as const;

  let historyUnit: 'minutes' | 'sessions' = 'minutes';
  let latestHistorySummary: WeeklyHistory | null = null;

  function renderHistoryDonutChart(selected: WeeklyHistory['selectedDay']): void {
    const ns = 'http://www.w3.org/2000/svg';
    const size = 136;
    const stroke = 16;
    const radius = (size - stroke) / 2;
    const circumference = 2 * Math.PI * radius;

    historyDonutCenterVal.textContent = formatFocusMinutes(selected.focusMinutes);
    historyDonutCenterSub.textContent = `${selected.sessionCount} session${selected.sessionCount === 1 ? '' : 's'}`;

    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);

    const track = document.createElementNS(ns, 'circle');
    track.setAttribute('cx', String(size / 2));
    track.setAttribute('cy', String(size / 2));
    track.setAttribute('r', String(radius));
    track.setAttribute('fill', 'none');
    track.setAttribute('stroke', 'var(--bar-empty)');
    track.setAttribute('stroke-width', String(stroke));
    svg.append(track);

    historyDonutLegend.replaceChildren();
    if (selected.focusMinutes <= 0 || selected.tasks.length === 0) {
      historyDonutChart.replaceChildren(svg);
      return;
    }

    let offset = 0;
    selected.tasks.forEach((entry, idx) => {
      const share = entry.focusMinutes / selected.focusMinutes;
      const color = HISTORY_SERIES_COLORS[idx % HISTORY_SERIES_COLORS.length]!;
      const segLen = Math.max(0, share * circumference - (selected.tasks.length > 1 ? 3 : 0));

      const slice = document.createElementNS(ns, 'circle');
      slice.setAttribute('cx', String(size / 2));
      slice.setAttribute('cy', String(size / 2));
      slice.setAttribute('r', String(radius));
      slice.setAttribute('fill', 'none');
      slice.setAttribute('stroke', color);
      slice.setAttribute('stroke-width', String(stroke));
      slice.setAttribute('stroke-linecap', selected.tasks.length === 1 ? 'round' : 'butt');
      slice.setAttribute('stroke-dasharray', `${segLen.toFixed(2)} ${(circumference - segLen).toFixed(2)}`);
      slice.setAttribute('stroke-dashoffset', (-offset).toFixed(2));
      slice.setAttribute('transform', `rotate(-90 ${size / 2} ${size / 2})`);
      svg.append(slice);

      offset += share * circumference;

      const row = document.createElement('div');
      row.className = 'history-legend-row';
      const left = document.createElement('span');
      left.className = 'history-legend-left';
      const dot = document.createElement('span');
      dot.className = 'history-legend-dot';
      dot.style.background = color;
      const label = document.createElement('span');
      label.className = 'history-legend-label';
      label.textContent = entry.taskTitle ?? 'Standalone focus';
      left.append(dot, label);

      const pct = document.createElement('span');
      pct.className = 'history-legend-pct';
      pct.textContent = `${Math.round(share * 100)}%`;

      row.append(left, pct);
      historyDonutLegend.append(row);
    });

    historyDonutChart.replaceChildren(svg);
  }

  function syncHistoryUnitUi(): void {
    historyUnitMinutesBtn.setAttribute('aria-pressed', String(historyUnit === 'minutes'));
    historyUnitSessionsBtn.setAttribute('aria-pressed', String(historyUnit === 'sessions'));
  }

  function renderHistory(summary: WeeklyHistory, focusDayIndex: number | null = null): void {
    latestHistorySummary = summary;
    syncHistoryUnitUi();
    const today = formatTodayLocal();
    weekRangeLabel.textContent = `${formatShortMonthDay(summary.weekStart)} – ${formatShortMonthDay(summary.weekEnd, true)}`;
    nextWeekButton.disabled = summary.weekEnd >= today;

    let weekSessions = 0;
    let weekMinutes = 0;
    let activeDays = 0;
    let peakDay: WeeklyHistory['days'][number] | null = null;
    for (const day of summary.days) {
      weekSessions += day.sessionCount;
      weekMinutes += day.focusMinutes;
      if (day.sessionCount > 0) {
        activeDays += 1;
        if (!peakDay || day.focusMinutes > peakDay.focusMinutes) {
          peakDay = day;
        }
      }
    }
    const hasWeekWork = weekSessions > 0;
    weekTotalsLabel.textContent = `${weekSessions} Pomodoro${weekSessions === 1 ? '' : 's'} · ${formatFocusMinutes(weekMinutes)} focus time this week`;

    // Show weekly KPI strip and unit toggle only when the week has recorded work
    historyKpiGrid.hidden = !hasWeekWork;
    historyUnitToggle.hidden = !hasWeekWork;
    if (hasWeekWork) {
      historyKpiTime.textContent = formatFocusMinutes(weekMinutes);
      historyKpiTimeSub.textContent = `Avg ${formatFocusMinutes(Math.round(weekMinutes / activeDays))} / active day`;
      historyKpiSessions.textContent = String(weekSessions);
      historyKpiSessionsSub.textContent = `${Math.round(weekMinutes / weekSessions)} min avg session`;
      historyKpiDays.textContent = `${activeDays} / 7`;
      historyConsistencyDots.replaceChildren();
      for (const day of summary.days) {
        const dot = document.createElement('span');
        dot.className = `history-consistency-dot${day.sessionCount > 0 ? ' is-active' : ''}${day.date === summary.selectedDay.date ? ' is-selected' : ''}`;
        dot.title = `${formatWeekdayShort(day.date)}: ${formatFocusMinutes(day.focusMinutes)}`;
        historyConsistencyDots.append(dot);
      }
      if (peakDay) {
        historyKpiPeak.textContent = formatFocusMinutes(peakDay.focusMinutes);
        historyKpiPeakSub.textContent = `${formatWeekdayShort(peakDay.date)} · ${peakDay.sessionCount} Pomodoro${peakDay.sessionCount === 1 ? '' : 's'}`;
      }
    }

    // Main 7-Day Interactive Bar Chart (Minutes default, Sessions toggleable)
    const maxMinutes = Math.max(...summary.days.map((d) => d.focusMinutes), 1);
    const maxSessions = Math.max(...summary.days.map((d) => d.sessionCount), 1);
    const showingMinutes = historyUnit === 'minutes';
    historyChartUnitLabel.textContent = showingMinutes ? 'Focus minutes by day' : 'Completed sessions by day';
    historyChartPeakLabel.textContent = !hasWeekWork
      ? ''
      : showingMinutes
        ? `Peak ${formatFocusMinutes(maxMinutes)}`
        : `Peak ${maxSessions} session${maxSessions === 1 ? '' : 's'}`;
    historyBars.dataset.unit = historyUnit;
    historyBars.setAttribute(
      'aria-label',
      showingMinutes ? 'Focus minutes by day' : 'Completed sessions by day',
    );

    historyBars.replaceChildren();
    summary.days.forEach((day, index) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `history-bar-btn${day.sessionCount > 0 ? ' has-work' : ''}`;
      btn.dataset.date = day.date;
      btn.dataset.minutes = String(day.focusMinutes);
      btn.dataset.sessions = String(day.sessionCount);
      btn.setAttribute('aria-pressed', String(day.date === summary.selectedDay.date));
      btn.setAttribute(
        'aria-label',
        `${formatReadableDay(day.date)}, ${formatFocusMinutes(day.focusMinutes)}, ${day.sessionCount} completed Pomodoro${day.sessionCount === 1 ? '' : 's'}`,
      );

      const primaryVal = document.createElement('span');
      primaryVal.className = 'history-bar-count';
      primaryVal.textContent = showingMinutes
        ? day.focusMinutes > 0
          ? formatFocusMinutes(day.focusMinutes)
          : '0m'
        : String(day.sessionCount);

      const track = document.createElement('span');
      track.className = 'history-bar-track';
      track.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('span');
      fill.className = 'history-bar-fill';
      const metricValue = showingMinutes ? day.focusMinutes : day.sessionCount;
      const metricMax = showingMinutes ? maxMinutes : maxSessions;
      fill.style.height = metricValue === 0 ? '5px' : `${Math.max(12, Math.round((metricValue / metricMax) * 68))}px`;
      track.append(fill);

      const weekday = document.createElement('span');
      weekday.className = 'history-bar-day';
      weekday.textContent = formatWeekdayShort(day.date);

      const dateNum = document.createElement('span');
      dateNum.className = 'history-bar-date';
      dateNum.textContent = String(Number(day.date.slice(8, 10)));

      btn.append(primaryVal, track, weekday, dateNum);
      btn.addEventListener('click', () => {
        historyDay = day.date;
        void loadHistory(day.date, index);
      });
      historyBars.append(btn);
    });

    // Selected Day Breakdown & conditional Focus Mix Donut (only when 2+ contributors exist)
    const selected = summary.selectedDay;
    historyDayHeading.textContent = formatReadableDay(selected.date);
    historyDayTotal.textContent = `${selected.sessionCount} Pomodoro${selected.sessionCount === 1 ? '' : 's'} · ${formatFocusMinutes(selected.focusMinutes)} focus time`;
    historyDayTotal.dataset.minutes = String(selected.focusMinutes);
    if (weekMinutes > 0 && selected.focusMinutes > 0) {
      historyDayShare.textContent = `${Math.round((selected.focusMinutes / weekMinutes) * 100)}% of week`;
      historyDayShare.hidden = false;
    } else {
      historyDayShare.hidden = true;
    }

    historyRecords.replaceChildren();
    if (selected.tasks.length === 0) {
      const box = document.createElement('div');
      box.className = 'history-empty-box';
      const icon = document.createElement('span');
      icon.className = 'history-empty-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML =
        '<svg viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="6.5" stroke="currentColor" stroke-width="1.55"/><path d="M10 6.75v3.5l2.3 1.3" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      const empty = document.createElement('p');
      empty.className = 'empty-state';
      empty.textContent = 'No completed sessions on this day.';
      box.append(icon, empty);
      historyRecords.append(box);
      historyEmptyActions.hidden = false;
    } else {
      historyEmptyActions.hidden = true;
      selected.tasks.forEach((entry, idx) => {
        const color = HISTORY_SERIES_COLORS[idx % HISTORY_SERIES_COLORS.length]!;
        const pct = selected.focusMinutes > 0 ? Math.max(4, Math.round((entry.focusMinutes / selected.focusMinutes) * 100)) : 0;

        const row = document.createElement('div');
        row.className = 'history-record';

        const topRow = document.createElement('div');
        topRow.className = 'history-record-top';

        const titleWrap = document.createElement('span');
        titleWrap.className = 'history-record-title-wrap';
        const dot = document.createElement('span');
        dot.className = 'history-record-dot';
        dot.style.background = color;
        dot.setAttribute('aria-hidden', 'true');
        const title = document.createElement('span');
        title.className = 'history-record-title';
        title.textContent = entry.taskTitle ?? 'Standalone focus';
        titleWrap.append(dot, title);

        const stats = document.createElement('span');
        stats.className = 'history-record-stats';
        stats.dataset.minutes = String(entry.focusMinutes);
        stats.textContent = `${entry.sessionCount} session${entry.sessionCount === 1 ? '' : 's'} · ${formatFocusMinutes(entry.focusMinutes)}`;
        topRow.append(titleWrap, stats);

        const bar = document.createElement('div');
        bar.className = 'history-record-bar';
        bar.setAttribute('aria-hidden', 'true');
        const barFill = document.createElement('span');
        barFill.className = 'history-record-bar-fill';
        barFill.style.width = `${pct}%`;
        barFill.style.background = color;
        bar.append(barFill);

        row.append(topRow, bar);
        historyRecords.append(row);
      });
    }

    const showDonut = selected.tasks.length > 1 && selected.focusMinutes > 0;
    historyDonutCard.hidden = !showDonut;
    historyLowerGrid.classList.toggle('has-donut', showDonut);
    if (showDonut) {
      renderHistoryDonutChart(selected);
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

  function switchTab(nextTab: AppTab): void {
    const showingSettings = nextTab === 'settings';
    if (showingSettings && activeTab !== 'settings') {
      exportWeekAnchorDay = activeTab === 'history' ? historyDay : selectedDay;
      syncExportWeekUi();
      if (!exportingCsv) setFileFeedback(csvFeedback, '');
      if (!backupBusy) setFileFeedback(backupFeedback, '');
    }
    if (showingSettings || activeTab === 'settings') {
      settingsView.closest('main')!.scrollTop = 0;
    }
    activeTab = nextTab;
    try {
      sessionStorage.setItem('fp-active-tab', nextTab);
    } catch {
      // Ignore storage errors if unavailable
    }
    const showingDashboard = nextTab === 'planner';
    const showingAi = nextTab === 'ai-planner';
    const showingHistory = nextTab === 'history';
    tabPlanner.setAttribute('aria-pressed', String(showingDashboard));
    tabAiPlanner.setAttribute('aria-pressed', String(showingAi));
    tabHistory.setAttribute('aria-pressed', String(showingHistory));
    kpiGrid.hidden = !showingDashboard;
    plannerWorkspace.hidden = !showingDashboard;
    weeklyInsightCard.hidden = !showingDashboard;
    aiPlannerView.hidden = !showingAi;
    aiSettingsBtn.hidden = !showingAi;
    dayNav.hidden = showingHistory || showingSettings;
    appSettingsBtn.setAttribute('aria-pressed', String(showingSettings));
    settingsView.hidden = !showingSettings;
    heroGreeting.hidden = showingSettings;
    const headings: Record<AppTab, [string, string]> = {
      planner: ['Daily Focus', 'Stay focused, complete your tasks, and make steady progress.'],
      'ai-planner': ['AI Planner', 'Talk through your day and choose what goes into Daily Tasks.'],
      history: ['Focus History', 'Review your weekly progress and per-task focus breakdown.'],
      settings: ['Settings', ''],
    };
    const [title, subtitle] = headings[nextTab];
    heroTitle.textContent = title;
    heroSubtitle.textContent = subtitle;
    heroSubtitle.hidden = !subtitle;
    historyView.hidden = !showingHistory;
    updateActiveTimerPill();
    if (showingSettings) {
      const selectedTab = settingsTabs.find(tab => tab.getAttribute('aria-selected') === 'true')!;
      selectSettingsTab(selectedTab);
    } else if (showingHistory) {
      void loadHistory(historyDay);
    } else if (showingAi) {
      void refreshAiSession();
    } else {
      void loadDashboard(selectedDay);
    }
  }

  let summarySequence = 0;
  let resettingAppData = false;
  let exportingCsv = false;
  let backupBusy = false;
  let activeRestorePreview: RestoreBackupPreviewView | null = null;
  let exportWeekAnchorDay = selectedDay;
  let currentTheme: AppThemeName = normalizeTheme(document.documentElement.dataset.theme);
  let currentAppearance: AppAppearanceName = 'light';

  function getMondayOfWeek(dateText: string): string {
    const [year, month, day] = dateText.split('-').map(Number);
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const daysSinceMonday = (weekday + 6) % 7;
    return shiftLocalDate(dateText, -daysSinceMonday);
  }

  function formatCompactWeekRange(weekStart: string, weekEnd: string): string {
    const startDate = new Date(`${weekStart}T12:00:00`);
    const endDate = new Date(`${weekEnd}T12:00:00`);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      return `${weekStart} – ${weekEnd}`;
    }
    const sameYear = startDate.getFullYear() === endDate.getFullYear();
    const startText = startDate.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      ...(sameYear ? {} : { year: 'numeric' }),
    });
    const endText = endDate.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    return `${startText} – ${endText}`;
  }

  function syncExportWeekUi(): void {
    const weekStart = getMondayOfWeek(exportWeekAnchorDay);
    const weekEnd = shiftLocalDate(weekStart, 6);
    exportWeekRange.textContent = formatCompactWeekRange(weekStart, weekEnd);
    exportWeekRange.dataset.weekStart = weekStart;
    exportWeekRange.dataset.weekEnd = weekEnd;
    const todayMonday = getMondayOfWeek(formatTodayLocal());
    const dataBusy = exportingCsv || backupBusy;
    exportNextWeekBtn.disabled = dataBusy || weekStart >= todayMonday;
    exportPrevWeekBtn.disabled = dataBusy;
    exportCsvBtn.disabled = dataBusy;
    backupJsonBtn.disabled = dataBusy;
    restoreJsonBtn.disabled = dataBusy;
    openResetApp.disabled = dataBusy;
  }

  function renderRestorePreviewDialog(preview: RestoreBackupPreviewView): void {
    const exportedDate = new Date(preview.exportedAt);
    const dateText = Number.isNaN(exportedDate.getTime())
      ? preview.exportedAt
      : exportedDate.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    restoreBackupDate.textContent = `Backup created ${dateText}`;
    restoreIncomingCounts.textContent = `${preview.incomingTaskCount} task${preview.incomingTaskCount === 1 ? '' : 's'} · ${preview.incomingSessionCount} Pomodoro${preview.incomingSessionCount === 1 ? '' : 's'}`;
    restoreIncomingCycle.textContent = `Next cycle slot: ${preview.incomingNextCyclePosition} of 4`;
    restoreCurrentCounts.textContent = `${preview.currentTaskCount} task${preview.currentTaskCount === 1 ? '' : 's'} · ${preview.currentSessionCount} Pomodoro${preview.currentSessionCount === 1 ? '' : 's'}`;
  }

  function closeRestorePreviewDialog(cancelServerPreview: boolean, restoreFocus = true): void {
    const previewId = activeRestorePreview?.previewId ?? null;
    activeRestorePreview = null;
    restoreBackupError.hidden = true;
    restoreBackupError.textContent = '';
    restoreBackupConfirm.disabled = false;
    restoreBackupConfirm.textContent = 'Replace local data';
    if (restoreBackupDialog.open) {
      restoreBackupDialog.close();
    }
    if (cancelServerPreview && previewId) {
      void planner.cancelRestoreBackup(previewId).catch(() => {
        // Best-effort cleanup
      });
    }
    if (restoreFocus && isSettingsDataVisible()) {
      restoreJsonBtn.focus();
    }
  }

  backupJsonBtn.addEventListener('click', async () => {
    if (exportingCsv || backupBusy) return;
    backupBusy = true;
    setFileFeedback(backupFeedback, 'Preparing backup…', false);
    syncExportWeekUi();
    try {
      const result = await planner.exportBackupJson();
      if (!result.ok) {
        setFileFeedback(backupFeedback, result.error, true);
      } else if (result.canceled) {
        setFileFeedback(backupFeedback, 'Backup canceled.', false);
      } else {
        setFileFeedback(backupFeedback,
          `Saved backup (${result.taskCount} task${result.taskCount === 1 ? '' : 's'}, ${result.sessionCount} Pomodoro${result.sessionCount === 1 ? '' : 's'}).`,
          false,
        );
      }
    } catch {
      setFileFeedback(backupFeedback, 'Could not save backup file. Try again.', true);
    } finally {
      backupBusy = false;
      syncExportWeekUi();
      if (isSettingsDataVisible()) {
        backupJsonBtn.focus();
      }
    }
  });

  restoreJsonBtn.addEventListener('click', async () => {
    if (exportingCsv || backupBusy) return;
    backupBusy = true;
    setFileFeedback(backupFeedback, 'Opening backup file…', false);
    syncExportWeekUi();
    try {
      const result = await planner.previewRestoreBackup();
      if (!result.ok) {
        setFileFeedback(backupFeedback, result.error, true);
      } else if (result.canceled) {
        setFileFeedback(backupFeedback, 'Restore canceled.', false);
      } else if (!isSettingsDataVisible()) {
        await planner.cancelRestoreBackup(result.preview.previewId);
      } else {
        setFileFeedback(backupFeedback, '');
        activeRestorePreview = result.preview;
        renderRestorePreviewDialog(result.preview);
        restoreBackupError.hidden = true;
        restoreBackupError.textContent = '';
        if (latestSnapshot && latestSnapshot.phase !== 'Ready') {
          restoreBackupError.textContent =
            'Your timer is currently active or paused. Finish or reset the timer to return to Ready before confirming restore.';
          restoreBackupError.hidden = false;
        }
        if (!restoreBackupDialog.open) {
          restoreBackupDialog.showModal();
        }
        restoreBackupCancel.focus();
      }
    } catch {
      setFileFeedback(backupFeedback, 'Could not open backup file. Try again.', true);
    } finally {
      backupBusy = false;
      syncExportWeekUi();
      if (isSettingsDataVisible() && !restoreBackupDialog.open) {
        restoreJsonBtn.focus();
      }
    }
  });

  function cancelRestorePreview(): void {
    if (backupBusy) return;
    closeRestorePreviewDialog(true);
    setFileFeedback(backupFeedback, 'Restore canceled.', false);
  }
  restoreBackupClose.addEventListener('click', cancelRestorePreview);
  restoreBackupCancel.addEventListener('click', cancelRestorePreview);
  restoreBackupDialog.addEventListener('cancel', event => {
    event.preventDefault();
    cancelRestorePreview();
  });
  restoreBackupDialog.addEventListener('click', event => {
    if (event.target === restoreBackupDialog) cancelRestorePreview();
  });

  restoreBackupForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!activeRestorePreview || backupBusy) return;
    backupBusy = true;
    restoreBackupConfirm.disabled = true;
    restoreBackupConfirm.textContent = 'Restoring…';
    restoreBackupError.hidden = true;
    restoreBackupError.textContent = '';

    try {
      const result = await planner.confirmRestoreBackup(activeRestorePreview.previewId);
      if (!result.ok) {
        if (result.preview) {
          activeRestorePreview = result.preview;
          renderRestorePreviewDialog(result.preview);
        }
        restoreBackupError.textContent = result.error;
        restoreBackupError.hidden = false;
        restoreBackupConfirm.disabled = false;
        restoreBackupConfirm.textContent = 'Replace local data';
        restoreBackupCancel.focus();
        return;
      }

      closeRestorePreviewDialog(false, false);
      selectedTaskId = null;
      latestHistorySummary = null;
      aiSession = null;
      aiDraftEdits.clear();
      aiSyncedDraftRevision = null;
      aiPendingImportOpId = null;
      timerController.setSelectedTask(null, true);
      ++summarySequence;
      appSettingsTaskCount.textContent = String(result.taskCount);
      appSettingsSessionCount.textContent = String(result.sessionCount);
      setFileFeedback(backupFeedback,
        `Restored ${result.taskCount} task${result.taskCount === 1 ? '' : 's'} and ${result.sessionCount} Pomodoro${result.sessionCount === 1 ? '' : 's'} (next cycle slot ${result.nextCyclePosition} of 4).`,
        false,
      );
      void loadDay(selectedDay, null, true);
      if (activeTab === 'history') {
        void loadHistory(historyDay);
      }
      void refreshAiSession();
      announce(
        `Restored ${result.taskCount} tasks and ${result.sessionCount} Pomodoros from backup.`,
      );
      if (isSettingsDataVisible()) {
        restoreJsonBtn.focus();
      }
    } catch {
      restoreBackupError.textContent = 'Could not restore the backup. Your existing local data was preserved.';
      restoreBackupError.hidden = false;
      restoreBackupConfirm.disabled = false;
      restoreBackupConfirm.textContent = 'Replace local data';
    } finally {
      backupBusy = false;
      syncExportWeekUi();
    }
  });

  function setFileFeedback(feedback: HTMLElement, message: string, isError = false): void {
    feedback.textContent = message;
    feedback.classList.toggle('is-error', isError);
    feedback.hidden = message.length === 0;
  }

  exportPrevWeekBtn.addEventListener('click', () => {
    exportWeekAnchorDay = shiftLocalDate(getMondayOfWeek(exportWeekAnchorDay), -7);
    setFileFeedback(csvFeedback, '');
    syncExportWeekUi();
  });
  exportNextWeekBtn.addEventListener('click', () => {
    const today = formatTodayLocal();
    const candidate = shiftLocalDate(getMondayOfWeek(exportWeekAnchorDay), 7);
    exportWeekAnchorDay = candidate > today ? today : candidate;
    setFileFeedback(csvFeedback, '');
    syncExportWeekUi();
  });
  exportCsvBtn.addEventListener('click', async () => {
    if (exportingCsv) return;
    exportingCsv = true;
    setFileFeedback(csvFeedback, 'Preparing CSV export…', false);
    syncExportWeekUi();
    try {
      const result = await planner.exportWeeklyHistoryCsv(exportWeekAnchorDay);
      if (!result.ok) {
        setFileFeedback(csvFeedback, result.error, true);
      } else if (result.canceled) {
        setFileFeedback(csvFeedback, 'Export canceled.', false);
      } else {
        const rangeLabel = formatCompactWeekRange(result.weekStart, result.weekEnd);
        const message =
          result.rowCount === 0
            ? `Exported header-only CSV (0 sessions) for ${rangeLabel}.`
            : `Exported ${result.rowCount} session${result.rowCount === 1 ? '' : 's'} (${formatFocusMinutes(result.totalFocusMinutes)}) for ${rangeLabel}.`;
        setFileFeedback(csvFeedback, message, false);
      }
    } catch {
      setFileFeedback(csvFeedback, 'Could not export history CSV. Try again.', true);
    } finally {
      exportingCsv = false;
      syncExportWeekUi();
      if (isSettingsDataVisible()) {
        exportCsvBtn.focus();
      }
    }
  });

  function syncAppearancePickerUi(appearance: AppAppearanceName): void {
    currentAppearance = appearance;
    for (const btn of appearanceButtons) {
      const selected = btn.dataset.appearanceOption === appearance;
      btn.setAttribute('aria-checked', String(selected));
      btn.tabIndex = selected ? 0 : -1;
    }
  }

  async function selectAppAppearance(nextAppearance: AppAppearanceName): Promise<void> {
    appSettingsError.hidden = true;
    try {
      const state = await planner.setAppearance(nextAppearance);
      applyAppearanceToDocument(state.resolved, true, true);
      syncAppearancePickerUi(state.appearance);
    } catch {
      appSettingsError.textContent = 'Could not save appearance preference.';
      appSettingsError.hidden = false;
    }
  }

  for (const btn of appearanceButtons) {
    btn.addEventListener('click', () => {
      const option = btn.dataset.appearanceOption;
      if (option) void selectAppAppearance(normalizeAppearance(option));
    });
  }
  appearancePicker.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return;
    }
    const idx = appearanceButtons.findIndex((b) => b === document.activeElement);
    if (idx < 0) return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const nextBtn = appearanceButtons[(idx + delta + appearanceButtons.length) % appearanceButtons.length]!;
    nextBtn.focus();
    const option = nextBtn.dataset.appearanceOption;
    if (option) void selectAppAppearance(normalizeAppearance(option));
  });

  function syncThemePickerUi(theme: AppThemeName): void {
    currentTheme = theme;
    for (const btn of themeButtons) {
      const selected = btn.dataset.themeOption === theme;
      btn.setAttribute('aria-checked', String(selected));
      btn.tabIndex = selected ? 0 : -1;
    }
  }

  async function selectAppTheme(nextTheme: AppThemeName): Promise<void> {
    appSettingsError.hidden = true;
    try {
      const persisted = await planner.setTheme(nextTheme);
      applyThemeToDocument(persisted, true, true);
      syncThemePickerUi(persisted);
    } catch {
      appSettingsError.textContent = 'Could not save theme preference.';
      appSettingsError.hidden = false;
    }
  }

  for (const btn of themeButtons) {
    btn.addEventListener('click', () => {
      const option = btn.dataset.themeOption;
      if (option) void selectAppTheme(normalizeTheme(option));
    });
  }
  themePicker.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return;
    }
    const idx = themeButtons.findIndex((b) => b === document.activeElement);
    if (idx < 0) return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const nextBtn = themeButtons[(idx + delta + themeButtons.length) % themeButtons.length]!;
    nextBtn.focus();
    const option = nextBtn.dataset.themeOption;
    if (option) void selectAppTheme(normalizeTheme(option));
  });

  function syncAlertTogglesUi(chimeEnabled: boolean, notificationEnabled: boolean): void {
    alertChimeToggle.checked = chimeEnabled;
    alertNotificationToggle.checked = notificationEnabled;
  }

  async function saveAlertToggle(patch: { chimeEnabled?: boolean; notificationEnabled?: boolean }): Promise<void> {
    appSettingsError.hidden = true;
    appSettingsError.textContent = '';
    try {
      const saved = await planner.setAlertSettings(patch);
      syncAlertTogglesUi(saved.chimeEnabled, saved.notificationEnabled);
    } catch {
      try {
        const current = await planner.getPreferences();
        syncAlertTogglesUi(current.chimeEnabled, current.notificationEnabled);
      } catch {
        // Ignore fallback reload error
      }
      appSettingsError.textContent = 'Could not save alert preference.';
      appSettingsError.hidden = false;
    }
  }

  alertChimeToggle.addEventListener('change', () => {
    void saveAlertToggle({ chimeEnabled: alertChimeToggle.checked });
  });
  alertNotificationToggle.addEventListener('change', () => {
    void saveAlertToggle({ notificationEnabled: alertNotificationToggle.checked });
  });

  function syncResetConfirmState(): void {
    const confirmed = resetConfirmInput.value.trim().toUpperCase() === 'RESET';
    resetAppConfirmBtn.disabled = resettingAppData || !confirmed;
  }

  function isSettingsDataVisible(): boolean {
    return activeTab === 'settings' && !settingsData.hidden;
  }

  function selectSettingsTab(selected: HTMLButtonElement): void {
    for (const tab of settingsTabs) {
      const active = tab === selected;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')!)!.hidden = !active;
    }
    selected.focus({ preventScroll: true });
    if (isSettingsDataVisible()) void loadSettingsSummary();
  }

  for (const [index, tab] of settingsTabs.entries()) {
    tab.addEventListener('click', () => selectSettingsTab(tab));
    tab.addEventListener('keydown', event => {
      const last = settingsTabs.length - 1;
      let next: number;
      switch (event.key) {
        case 'ArrowLeft': next = index === 0 ? last : index - 1; break;
        case 'ArrowRight': next = index === last ? 0 : index + 1; break;
        case 'Home': next = 0; break;
        case 'End': next = last; break;
        default: return;
      }
      event.preventDefault();
      selectSettingsTab(settingsTabs[next]!);
    });
  }

  async function loadSettingsSummary(): Promise<void> {
    const sequence = ++summarySequence;
    settingsSummaryError.hidden = true;
    appSettingsTaskCount.textContent = '…';
    appSettingsSessionCount.textContent = '…';
    appSettingsKeyStatus.textContent = '…';
    try {
      const summary = await planner.getAppDataSummary();
      if (sequence !== summarySequence) return;
      appSettingsTaskCount.textContent = String(summary.taskCount);
      appSettingsSessionCount.textContent = String(summary.completedSessionCount);
      appSettingsKeyStatus.textContent = summary.aiKeyConfigured ? 'Saved' : 'Not set';
    } catch {
      if (sequence !== summarySequence) return;
      appSettingsTaskCount.textContent = '—';
      appSettingsSessionCount.textContent = '—';
      appSettingsKeyStatus.textContent = '—';
      settingsSummaryError.hidden = false;
    }
  }

  appSettingsBtn.addEventListener('click', () => switchTab('settings'));
  openResetApp.addEventListener('click', () => {
    resetAppForm.reset();
    resetAppError.hidden = true;
    syncResetConfirmState();
    resetAppDialog.showModal();
    resetAppCancel.focus();
  });
  resetAppCancel.addEventListener('click', () => resetAppDialog.close());
  resetAppDialog.addEventListener('cancel', event => {
    if (resettingAppData) event.preventDefault();
  });
  resetAppDialog.addEventListener('click', event => {
    if (event.target === resetAppDialog && !resettingAppData) resetAppDialog.close();
  });
  resetConfirmInput.addEventListener('input', () => {
    resetAppError.hidden = true;
    resetAppError.textContent = '';
    syncResetConfirmState();
  });

  resetAppForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (resettingAppData || resetConfirmInput.value.trim().toUpperCase() !== 'RESET') {
      return;
    }
    resettingAppData = true;
    resetAppCancel.disabled = true;
    resetAppError.hidden = true;
    resetAppError.textContent = '';
    resetAppConfirmBtn.textContent = 'Resetting…';
    syncResetConfirmState();
    const includeAiSettings = resetIncludeAiKey.checked;

    try {
      await planner.resetAppData({ includeAiSettings });
      try {
        sessionStorage.removeItem('fp-active-tab');
      } catch {
        // Ignore storage errors if unavailable
      }
      selectedDay = formatTodayLocal();
      historyDay = selectedDay;
      selectedTaskId = null;
      latestHistorySummary = null;
      aiSession = null;
      aiDraftEdits.clear();
      aiSyncedDraftRevision = null;
      aiPendingImportOpId = null;
      if (includeAiSettings) {
        aiFetchedModels = null;
        aiTestedModelsCount = null;
      }
      applyThemeToDocument('teal', true, false);
      syncThemePickerUi('teal');
      applyAppearanceToDocument('light', true, false);
      syncAppearancePickerUi('light');
      syncAlertTogglesUi(false, false);
      timerController.setSelectedTask(null, true);
      resetAppDialog.close();
      selectSettingsTab(settingsTabs[0]!);
      switchTab('planner');
      tabPlanner.focus();
      void loadDay(selectedDay, null, true);
      void refreshAiSession();
      announce(
        includeAiSettings
          ? 'App data and AI settings reset. Starting from a clean slate.'
          : 'App data reset. Starting from a clean slate.',
      );
    } catch {
      resetAppError.textContent = 'Could not reset app data. Try again.';
      resetAppError.hidden = false;
    } finally {
      resettingAppData = false;
      resetAppCancel.disabled = false;
      resetAppConfirmBtn.textContent = 'Reset app data';
      syncResetConfirmState();
    }
  });

  tabPlanner.addEventListener('click', () => switchTab('planner'));
  tabAiPlanner.addEventListener('click', () => switchTab('ai-planner'));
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
  function setHistoryUnit(unit: 'minutes' | 'sessions'): void {
    if (historyUnit === unit) return;
    historyUnit = unit;
    if (latestHistorySummary) {
      renderHistory(latestHistorySummary);
    } else {
      syncHistoryUnitUi();
    }
  }
  historyUnitMinutesBtn.addEventListener('click', () => setHistoryUnit('minutes'));
  historyUnitSessionsBtn.addEventListener('click', () => setHistoryUnit('sessions'));
  historyGoFocus.addEventListener('click', () => {
    switchTab('planner');
  });

  timerController.onFocusCompleted(() => {
    void loadDay(selectedDay, selectedTaskId, true);
    if (isSettingsDataVisible()) void loadSettingsSummary();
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
    if (activeRunningTaskId() !== renderedRunningTaskId) {
      renderPlanner(false);
    }
    if (activeTab === 'ai-planner' && aiSession && snapshot.focusMinutes !== aiRenderedFocusMinutes) {
      renderAiDraftList();
    }
  });

  heroGreeting.textContent = formatGreeting();
  titlebar.hidden = false;
  sidebar.hidden = false;
  header.hidden = false;
  kpiGrid.hidden = false;
  listCard.hidden = false;
  detailCard.hidden = true;
  weeklyInsightCard.hidden = false;
  feedback.hidden = false;
  let savedTab: string | null = null;
  try {
    savedTab = sessionStorage.getItem('fp-active-tab');
  } catch {
    savedTab = null;
  }
  const initialLoad = loadDay(selectedDay);
  void planner.getPreferences().then((savedPrefs) => {
    applyThemeToDocument(savedPrefs.theme, true);
    syncThemePickerUi(savedPrefs.theme);
    syncAppearancePickerUi(savedPrefs.appearance);
    syncAlertTogglesUi(savedPrefs.chimeEnabled, savedPrefs.notificationEnabled);
  }).catch(() => {
    syncThemePickerUi(currentTheme);
    syncAppearancePickerUi(currentAppearance);
  });
  if (savedTab === 'ai-planner' || savedTab === 'history' || savedTab === 'settings') {
    switchTab(savedTab);
  }
  return initialLoad;
}

const timerController = mountTimerView(window.timer);
const timerViewReady = timerController.ready;
if (!compactMode && window.planner) {
  void mountPlannerView(window.planner, timerController);
}
