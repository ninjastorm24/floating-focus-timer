type ViewSnapshot = import('../shared/timer-api').PublishedTimerSnapshot;
type TimerBridge = import('../shared/timer-api').TimerApi;

interface Window {
  timer: TimerBridge;
}

function mountTimerView(timer: TimerBridge): void {
  const view = document.querySelector<HTMLElement>('#session-view')!;
  const phaseLabel = document.querySelector<HTMLElement>('#phase')!;
  const remaining = document.querySelector<HTMLElement>('#remaining')!;
  const primary = document.querySelector<HTMLButtonElement>('#primary')!;
  const reset = document.querySelector<HTMLButtonElement>('#reset')!;
  const status = document.querySelector<HTMLElement>('#status')!;
  const error = document.querySelector<HTMLElement>('#timer-error')!;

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
      phaseLabel.textContent = phase.label;
      primary.textContent = phase.button;
      if (current) status.textContent = phase.message;
    }
    if (snapshot.displayText !== current?.displayText) {
      remaining.textContent = snapshot.displayText;
    }
    current = snapshot;
  }

  function reportError(message: string): void {
    error.textContent = message;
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

  const unsubscribe = timer.onSnapshot(render);
  window.addEventListener('pagehide', unsubscribe, { once: true });
  void timer.getSnapshot().then((snapshot) => {
    render(snapshot);
    view.hidden = false;
    primary.focus();
  }).catch(() => { reportError('Could not load the timer. Reopen the window to try again.'); });
}

mountTimerView(window.timer);
