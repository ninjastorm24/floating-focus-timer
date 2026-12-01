import { defaultFocusSeconds } from './focus';

type TimerState =
  | { phase: 'Ready' | 'Complete' }
  | { phase: 'Running'; deadlineMs: number }
  | { phase: 'Paused'; remainingMs: number };

export type TimerCommand = 'start' | 'pause' | 'resume' | 'reset' | 'refresh';

export interface TimerSnapshot {
  readonly phase: TimerState['phase'];
  readonly configuredSeconds: number;
  readonly remainingMs: number;
  readonly displayText: string;
}

export class FocusTimer {
  private state: TimerState = { phase: 'Ready' };
  private readonly durationMs = defaultFocusSeconds * 1000;

  advance(command: TimerCommand, nowMs: number): {
    snapshot: TimerSnapshot;
    completed: boolean;
  } {
    const completed = this.state.phase === 'Running' && nowMs >= this.state.deadlineMs;
    if (completed) {
      this.state = { phase: 'Complete' };
    }

    // A duplicate Start observed at expiry settles the old run without starting another.
    switch (command) {
      case 'start':
        if (!completed && (this.state.phase === 'Ready' || this.state.phase === 'Complete')) {
          this.state = { phase: 'Running', deadlineMs: nowMs + this.durationMs };
        }
        break;
      case 'pause':
        if (this.state.phase === 'Running') {
          this.state = { phase: 'Paused', remainingMs: this.state.deadlineMs - nowMs };
        }
        break;
      case 'resume':
        if (this.state.phase === 'Paused') {
          this.state = { phase: 'Running', deadlineMs: nowMs + this.state.remainingMs };
        }
        break;
      case 'reset':
        this.state = { phase: 'Ready' };
        break;
      case 'refresh':
        break;
    }

    return { snapshot: this.snapshot(nowMs), completed };
  }

  private snapshot(nowMs: number): TimerSnapshot {
    let remainingMs: number;
    switch (this.state.phase) {
      case 'Ready':
        remainingMs = this.durationMs;
        break;
      case 'Running':
        remainingMs = this.state.deadlineMs - nowMs;
        break;
      case 'Paused':
        remainingMs = this.state.remainingMs;
        break;
      case 'Complete':
        remainingMs = 0;
        break;
    }

    const seconds = Math.ceil(remainingMs / 1000);
    const minutesText = String(Math.floor(seconds / 60)).padStart(2, '0');
    const secondsText = String(seconds % 60).padStart(2, '0');
    return {
      phase: this.state.phase,
      configuredSeconds: defaultFocusSeconds,
      remainingMs,
      displayText: `${minutesText}:${secondsText}`,
    };
  }
}
