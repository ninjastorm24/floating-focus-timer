import type { TimerSnapshot } from '../core/timer';
import type { ClosePromptState } from '../shared/timer-api';
import type { TimerSession } from './session';

export interface CloseGuardHooks {
  canPromptInFullWindow(): boolean;
  sendFullPrompt(prompt: ClosePromptState | null): void;
  showNativeConfirm(prompt: ClosePromptState): Promise<boolean>;
  performClose(): void;
}

export function needsCloseConfirmation(snapshot: TimerSnapshot): boolean {
  return snapshot.phase !== 'Ready';
}

export function buildClosePromptState(snapshot: TimerSnapshot): ClosePromptState {
  const paused = snapshot.phase === 'Paused';
  const timeSuffix = paused ? `${snapshot.displayText} paused` : `${snapshot.displayText} left`;

  if (snapshot.kind === 'Focus') {
    const target = snapshot.activeTask?.title ?? 'Standalone focus';
    if (paused) {
      return {
        title: 'Close paused focus session?',
        subtitle: `${target} · ${timeSuffix}`,
        message: 'Closing the app now will discard this paused focus session.',
        detail: 'Previously completed sessions and Daily Tasks are saved.',
        cancelLabel: 'Keep session',
        confirmLabel: 'Close app',
        kind: snapshot.kind,
        phase: snapshot.phase,
      };
    }
    return {
      title: 'Close during focus session?',
      subtitle: `${target} · ${timeSuffix}`,
      message: 'Closing the app now will discard this unfinished focus session.',
      detail: 'Previously completed sessions and Daily Tasks are saved.',
      cancelLabel: 'Keep focusing',
      confirmLabel: 'Close app',
      kind: snapshot.kind,
      phase: snapshot.phase,
    };
  }

  const isLongBreak = snapshot.kind === 'LongBreak';
  const breakLabel = isLongBreak ? 'Long break' : 'Short break';
  if (paused) {
    return {
      title: isLongBreak ? 'Close paused long break?' : 'Close paused short break?',
      subtitle: `${breakLabel} · ${timeSuffix}`,
      message: 'Closing the app now will cancel your paused break timer.',
      detail: 'Your completed focus session and cycle progress are already saved.',
      cancelLabel: 'Keep break',
      confirmLabel: 'Close app',
      kind: snapshot.kind,
      phase: snapshot.phase,
    };
  }

  return {
    title: isLongBreak ? 'Close during long break?' : 'Close during short break?',
    subtitle: `${breakLabel} · ${timeSuffix}`,
    message: 'Closing the app now will cancel your active break timer.',
    detail: 'Your completed focus session and cycle progress are already saved.',
    cancelLabel: 'Keep break running',
    confirmLabel: 'Close app',
    kind: snapshot.kind,
    phase: snapshot.phase,
  };
}

export class CloseGuard {
  private readonly unsubSnapshot: () => void;
  private allowClose = false;
  private pendingMode: 'full' | 'native' | null = null;
  private disposed = false;

  constructor(
    private readonly session: TimerSession,
    private readonly hooks: CloseGuardHooks,
  ) {
    this.unsubSnapshot = session.onSnapshot((snapshot) => this.handleSnapshot(snapshot));
  }

  isPromptPending(): boolean {
    return this.pendingMode !== null;
  }

  handleCloseAttempt(preventDefault: () => void): boolean {
    if (this.disposed || this.allowClose) {
      return true;
    }

    if (this.pendingMode !== null) {
      preventDefault();
      if (this.pendingMode === 'full') {
        const snapshot = this.session.dispatch('refresh');
        if (!needsCloseConfirmation(snapshot)) {
          this.pendingMode = null;
          this.allowClose = true;
          this.hooks.sendFullPrompt(null);
          this.hooks.performClose();
          return false;
        }
        this.hooks.sendFullPrompt(buildClosePromptState(snapshot));
      }
      return false;
    }

    const snapshot = this.session.dispatch('refresh');
    if (!needsCloseConfirmation(snapshot)) {
      this.allowClose = true;
      return true;
    }

    preventDefault();
    const prompt = buildClosePromptState(snapshot);
    if (this.hooks.canPromptInFullWindow()) {
      this.pendingMode = 'full';
      this.hooks.sendFullPrompt(prompt);
    } else {
      this.pendingMode = 'native';
      void this.runNativePrompt(prompt);
    }
    return false;
  }

  respondFromFullWindow(confirm: boolean): void {
    if (this.disposed || this.pendingMode !== 'full') {
      return;
    }
    this.pendingMode = null;
    this.hooks.sendFullPrompt(null);
    if (confirm) {
      this.allowClose = true;
      this.hooks.performClose();
    }
  }

  cancelPendingFullPrompt(): void {
    if (this.pendingMode === 'full') {
      this.pendingMode = null;
    }
  }

  bypassForSystemShutdown(): void {
    if (this.disposed) return;
    this.allowClose = true;
    if (this.pendingMode === 'full') {
      this.pendingMode = null;
      this.hooks.sendFullPrompt(null);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pendingMode = null;
    this.unsubSnapshot();
  }

  private handleSnapshot(snapshot: TimerSnapshot): void {
    if (this.disposed || this.pendingMode !== 'full') {
      return;
    }
    if (!needsCloseConfirmation(snapshot)) {
      this.pendingMode = null;
      this.hooks.sendFullPrompt(null);
      return;
    }
    this.hooks.sendFullPrompt(buildClosePromptState(snapshot));
  }

  private async runNativePrompt(prompt: ClosePromptState): Promise<void> {
    let confirmed = false;
    try {
      confirmed = await this.hooks.showNativeConfirm(prompt);
    } catch {
      confirmed = false;
    }
    if (this.disposed || this.pendingMode !== 'native') {
      return;
    }
    this.pendingMode = null;
    if (confirmed) {
      this.allowClose = true;
      this.hooks.performClose();
    }
  }
}
