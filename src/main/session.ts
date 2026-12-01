import { EventEmitter } from 'node:events';
import { FocusTimer, type TimerCommand, type TimerSnapshot } from '../core/timer';
import { elapsedMs } from './clock';

type ScheduleRefresh = (refresh: () => void) => () => void;

function scheduleRefresh(refresh: () => void): () => void {
  const handle = setInterval(refresh, 250);
  return () => clearInterval(handle);
}

export class TimerSession {
  private readonly timer = new FocusTimer();
  private readonly events = new EventEmitter<{
    snapshot: [TimerSnapshot];
    complete: [];
  }>();
  private cancelRefresh?: () => void;
  private lastPublished?: TimerSnapshot;
  private disposed = false;

  constructor(
    private readonly now: () => number = elapsedMs,
    private readonly schedule: ScheduleRefresh = scheduleRefresh,
  ) {}

  dispatch(command: TimerCommand): TimerSnapshot {
    if (this.disposed) {
      throw new Error('Timer session has been disposed');
    }

    const { snapshot, completed } = this.timer.advance(command, this.now());
    this.syncRefresh(snapshot.phase === 'Running');

    if (snapshot.phase !== this.lastPublished?.phase ||
        snapshot.displayText !== this.lastPublished.displayText) {
      this.lastPublished = snapshot;
      this.events.emit('snapshot', snapshot);
    }
    if (completed) {
      this.events.emit('complete');
    }
    return snapshot;
  }

  onSnapshot(listener: (snapshot: TimerSnapshot) => void): () => void {
    this.events.on('snapshot', listener);
    return () => { this.events.off('snapshot', listener); };
  }

  onComplete(listener: () => void): () => void {
    this.events.on('complete', listener);
    return () => { this.events.off('complete', listener); };
  }

  dispose(): void {
    this.disposed = true;
    this.syncRefresh(false);
    this.events.removeAllListeners();
  }

  private syncRefresh(running: boolean): void {
    if (running && !this.cancelRefresh) {
      const cancel = this.schedule(() => {
        if (this.cancelRefresh === cancel) {
          this.dispatch('refresh');
        }
      });
      this.cancelRefresh = cancel;
    } else if (!running && this.cancelRefresh) {
      const cancel = this.cancelRefresh;
      this.cancelRefresh = undefined;
      cancel();
    }
  }
}
