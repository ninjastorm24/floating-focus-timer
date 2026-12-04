import { EventEmitter } from 'node:events';
import { formatLocalDate, type CyclePosition, type FocusDurationMinutes } from '../core/focus';
import {
  FocusTimer,
  type CompletedBreakEvent,
  type CompletedFocusEvent,
  type TimerCommand,
  type TimerCommandOptions,
  type TimerSnapshot,
} from '../core/timer';
import { elapsedMs } from './clock';
import type { FocusStore } from './storage';

type ScheduleRefresh = (refresh: () => void) => () => void;

function scheduleRefresh(refresh: () => void): () => void {
  const handle = setInterval(refresh, 250);
  return () => clearInterval(handle);
}

export interface TimerSessionOptions {
  readonly store?: FocusStore;
  readonly initialCyclePosition?: CyclePosition;
  readonly wallNow?: () => number;
  readonly generateRunId?: () => string;
}

function snapshotsDiffer(a: TimerSnapshot | undefined, b: TimerSnapshot): boolean {
  if (!a) return true;
  return (
    a.phase !== b.phase ||
    a.kind !== b.kind ||
    a.focusMinutes !== b.focusMinutes ||
    a.configuredSeconds !== b.configuredSeconds ||
    a.displayText !== b.displayText ||
    a.cyclePosition !== b.cyclePosition ||
    a.nextCyclePosition !== b.nextCyclePosition ||
    a.activeTask?.id !== b.activeTask?.id ||
    a.activeTask?.title !== b.activeTask?.title ||
    a.lastCompletedRunId !== b.lastCompletedRunId
  );
}

export class TimerSession {
  private readonly timer: FocusTimer;
  private readonly store?: FocusStore;
  private readonly wallNow: () => number;
  private readonly events = new EventEmitter<{
    snapshot: [TimerSnapshot];
    complete: [CompletedFocusEvent];
    breakComplete: [CompletedBreakEvent];
  }>();
  private cancelRefresh?: () => void;
  private lastPublished?: TimerSnapshot;
  private disposed = false;

  constructor(
    private readonly now: () => number = elapsedMs,
    private readonly schedule: ScheduleRefresh = scheduleRefresh,
    options: TimerSessionOptions = {},
  ) {
    this.store = options.store;
    this.wallNow = options.wallNow ?? (() => Date.now());
    const initialCyclePosition = options.initialCyclePosition ?? options.store?.getCycleState().nextCyclePosition ?? 1;
    this.timer = new FocusTimer({
      initialCyclePosition,
      generateRunId: options.generateRunId,
    });
  }

  setDuration(minutes: FocusDurationMinutes): TimerSnapshot {
    this.assertNotDisposed();
    const snapshot = this.timer.setDuration(minutes, this.now());
    this.publishIfChanged(snapshot);
    return snapshot;
  }

  syncTaskTitle(taskId: string, title: string): void {
    if (this.disposed) return;
    const updated = this.timer.syncTaskTitle(taskId, title, this.now());
    if (updated) {
      this.publishIfChanged(updated);
    }
  }

  detachTask(taskId: string): void {
    if (this.disposed) return;
    const updated = this.timer.detachTask(taskId, this.now());
    if (updated) {
      this.publishIfChanged(updated);
    }
  }

  resetToCleanSlate(): TimerSnapshot {
    this.assertNotDisposed();
    this.syncRefresh(false);
    const snapshot = this.timer.resetToCleanSlate(this.now());
    this.publishIfChanged(snapshot);
    return snapshot;
  }

  isReady(): boolean {
    this.assertNotDisposed();
    return this.timer.isReady();
  }

  syncRestoredCyclePosition(position: CyclePosition): TimerSnapshot {
    this.assertNotDisposed();
    const snapshot = this.timer.setCyclePositionInReady(position, this.now());
    this.publishIfChanged(snapshot);
    return snapshot;
  }

  dispatch(command: TimerCommand, options?: TimerCommandOptions): TimerSnapshot {
    this.assertNotDisposed();

    const { snapshot, completedFocus, completedBreak } = this.timer.advance(command, this.now(), options);
    let focusRecorded = true;
    if (completedFocus && this.store) {
      const completedAt = this.wallNow();
      const commit = this.store.recordCompletedFocusRun({
        runId: completedFocus.runId,
        taskId: completedFocus.taskId,
        completedAt,
        completionDay: formatLocalDate(new Date(completedAt)),
        durationMinutes: completedFocus.durationMinutes,
      });
      focusRecorded = commit.recorded;
    }

    this.syncRefresh(snapshot.phase === 'Running');
    this.publishIfChanged(snapshot);

    if (completedFocus && focusRecorded) {
      this.events.emit('complete', completedFocus);
    }
    if (completedBreak) {
      this.events.emit('breakComplete', completedBreak);
    }
    return snapshot;
  }

  onSnapshot(listener: (snapshot: TimerSnapshot) => void): () => void {
    this.events.on('snapshot', listener);
    return () => { this.events.off('snapshot', listener); };
  }

  onComplete(listener: (event: CompletedFocusEvent) => void): () => void {
    this.events.on('complete', listener);
    return () => { this.events.off('complete', listener); };
  }

  onBreakComplete(listener: (event: CompletedBreakEvent) => void): () => void {
    this.events.on('breakComplete', listener);
    return () => { this.events.off('breakComplete', listener); };
  }

  dispose(): void {
    this.disposed = true;
    this.syncRefresh(false);
    this.events.removeAllListeners();
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('Timer session has been disposed');
    }
  }

  private publishIfChanged(snapshot: TimerSnapshot): void {
    if (snapshotsDiffer(this.lastPublished, snapshot)) {
      this.lastPublished = snapshot;
      this.events.emit('snapshot', snapshot);
    }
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
