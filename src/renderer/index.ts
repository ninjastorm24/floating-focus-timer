type ViewSnapshot = import('../shared/timer-api').PublishedTimerSnapshot;
type TimerBridge = import('../shared/timer-api').TimerApi;

interface Window {
  timer: TimerBridge;
}

const compactMode = location.pathname === '/compact.html';
document.documentElement.classList.toggle('compact', compactMode);

function measureCompact() {
  if (document.querySelector<HTMLElement>('#session-view')!.hidden) throw new Error('Timer is not ready');
  const bounds = document.querySelector<HTMLElement>('.shell')!.getBoundingClientRect();
  return { width: Math.ceil(bounds.width), height: Math.ceil(bounds.height) };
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

const timerViewReady = mountTimerView(window.timer);
