import { randomUUID } from 'node:crypto';
import {
  breakMinutesForRun,
  cycleLength,
  defaultFocusMinutes,
  isValidCyclePosition,
  isValidFocusDurationMinutes,
  nextCyclePosition,
  type CyclePosition,
  type FocusDurationMinutes,
} from './focus';

export type TimerPhase = 'Ready' | 'Running' | 'Paused';
export type SessionKind = 'Focus' | 'ShortBreak' | 'LongBreak';

export interface ActiveTaskRef {
  readonly id: string;
  readonly title: string;
}

export interface CompletedFocusEvent {
  readonly runId: string;
  readonly taskId: string | null;
  readonly taskTitle: string | null;
  readonly durationMinutes: FocusDurationMinutes;
  readonly completedPosition: CyclePosition;
  readonly nextCyclePosition: CyclePosition;
}

export interface CompletedBreakEvent {
  readonly kind: 'ShortBreak' | 'LongBreak';
  readonly breakMinutes: number;
  readonly completedPosition: CyclePosition;
  readonly nextCyclePosition: CyclePosition;
}

type TimerState =
  | {
      phase: 'Ready';
      kind: 'Focus';
      cyclePosition: CyclePosition;
    }
  | {
      phase: 'Running';
      kind: 'Focus';
      runId: string;
      runFocusMinutes: FocusDurationMinutes;
      cyclePosition: CyclePosition;
      activeTask: ActiveTaskRef | null;
      deadlineMs: number;
    }
  | {
      phase: 'Paused';
      kind: 'Focus';
      runId: string;
      runFocusMinutes: FocusDurationMinutes;
      cyclePosition: CyclePosition;
      activeTask: ActiveTaskRef | null;
      remainingMs: number;
    }
  | {
      phase: 'Running';
      kind: 'ShortBreak' | 'LongBreak';
      breakMinutes: number;
      completedPosition: CyclePosition;
      nextCyclePosition: CyclePosition;
      deadlineMs: number;
    }
  | {
      phase: 'Paused';
      kind: 'ShortBreak' | 'LongBreak';
      breakMinutes: number;
      completedPosition: CyclePosition;
      nextCyclePosition: CyclePosition;
      remainingMs: number;
    };

export type TimerCommand = 'start' | 'pause' | 'resume' | 'reset' | 'skip-break' | 'refresh';

export interface TimerCommandOptions {
  readonly task?: ActiveTaskRef | null;
}

export interface TimerSnapshot {
  readonly phase: TimerPhase;
  readonly kind: SessionKind;
  readonly focusMinutes: FocusDurationMinutes;
  readonly configuredSeconds: number;
  readonly remainingMs: number;
  readonly displayText: string;
  readonly cyclePosition: CyclePosition;
  readonly nextCyclePosition: CyclePosition;
  readonly activeTask: ActiveTaskRef | null;
  readonly runId: string | null;
  readonly lastCompletedRunId: string | null;
}

export interface TimerAdvanceResult {
  readonly snapshot: TimerSnapshot;
  readonly completed: boolean;
  readonly completedFocus: CompletedFocusEvent | null;
  readonly breakCompleted: boolean;
  readonly completedBreak: CompletedBreakEvent | null;
}

export interface FocusTimerOptions {
  readonly initialCyclePosition?: CyclePosition;
  readonly initialFocusMinutes?: FocusDurationMinutes;
  readonly generateRunId?: () => string;
}

export class FocusTimer {
  private state: TimerState;
  private focusMinutes: FocusDurationMinutes;
  private lastCompletedRunId: string | null = null;
  private readonly generateRunId: () => string;

  constructor(options: FocusTimerOptions = {}) {
    const initialCycle = options.initialCyclePosition ?? 1;
    const initialDuration = options.initialFocusMinutes ?? defaultFocusMinutes;
    if (!isValidCyclePosition(initialCycle)) {
      throw new RangeError(`Invalid initial cycle position: ${String(initialCycle)}`);
    }
    if (!isValidFocusDurationMinutes(initialDuration)) {
      throw new RangeError(`Invalid initial focus duration: ${String(initialDuration)}`);
    }
    this.focusMinutes = initialDuration;
    this.generateRunId = options.generateRunId ?? randomUUID;
    this.state = {
      phase: 'Ready',
      kind: 'Focus',
      cyclePosition: initialCycle,
    };
  }

  setDuration(minutes: FocusDurationMinutes, nowMs: number): TimerSnapshot {
    if (!isValidFocusDurationMinutes(minutes)) {
      throw new RangeError(`Invalid focus duration minutes: ${String(minutes)}`);
    }
    if (this.state.phase === 'Ready') {
      this.focusMinutes = minutes;
    }
    return this.snapshot(nowMs);
  }

  syncTaskTitle(taskId: string, title: string, nowMs: number): TimerSnapshot | null {
    if (
      this.state.kind === 'Focus' &&
      this.state.phase !== 'Ready' &&
      this.state.activeTask &&
      this.state.activeTask.id === taskId
    ) {
      this.state = {
        ...this.state,
        activeTask: { id: taskId, title },
      };
      return this.snapshot(nowMs);
    }
    return null;
  }

  detachTask(taskId: string, nowMs: number): TimerSnapshot | null {
    if (
      this.state.kind === 'Focus' &&
      this.state.phase !== 'Ready' &&
      this.state.activeTask &&
      this.state.activeTask.id === taskId
    ) {
      this.state = {
        ...this.state,
        activeTask: null,
      };
      return this.snapshot(nowMs);
    }
    return null;
  }

  advance(command: TimerCommand, nowMs: number, options: TimerCommandOptions = {}): TimerAdvanceResult {
    let completedFocus: CompletedFocusEvent | null = null;
    let completedBreak: CompletedBreakEvent | null = null;

    if (this.state.phase === 'Running' && nowMs >= this.state.deadlineMs) {
      if (this.state.kind === 'Focus') {
        const completedPosition = this.state.cyclePosition;
        const nextPos = nextCyclePosition(completedPosition);
        const breakMinutes = breakMinutesForRun(this.state.runFocusMinutes, completedPosition);
        const breakKind = completedPosition === cycleLength ? 'LongBreak' : 'ShortBreak';

        completedFocus = {
          runId: this.state.runId,
          taskId: this.state.activeTask?.id ?? null,
          taskTitle: this.state.activeTask?.title ?? null,
          durationMinutes: this.state.runFocusMinutes,
          completedPosition,
          nextCyclePosition: nextPos,
        };
        this.lastCompletedRunId = this.state.runId;
        this.state = {
          phase: 'Running',
          kind: breakKind,
          breakMinutes,
          completedPosition,
          nextCyclePosition: nextPos,
          deadlineMs: nowMs + breakMinutes * 60_000,
        };
      } else {
        completedBreak = {
          kind: this.state.kind,
          breakMinutes: this.state.breakMinutes,
          completedPosition: this.state.completedPosition,
          nextCyclePosition: this.state.nextCyclePosition,
        };
        this.state = {
          phase: 'Ready',
          kind: 'Focus',
          cyclePosition: this.state.nextCyclePosition,
        };
      }
    }

    const breakCompleted = completedBreak !== null;

    // If a countdown just settled at expiry on this call, do not apply a stale command to the new phase.
    if (!completedFocus && !breakCompleted) {
      switch (command) {
        case 'start':
          if (this.state.phase === 'Ready') {
            this.state = {
              phase: 'Running',
              kind: 'Focus',
              runId: this.generateRunId(),
              runFocusMinutes: this.focusMinutes,
              cyclePosition: this.state.cyclePosition,
              activeTask: options.task ? { id: options.task.id, title: options.task.title } : null,
              deadlineMs: nowMs + this.focusMinutes * 60_000,
            };
          }
          break;
        case 'pause':
          if (this.state.phase === 'Running') {
            const remainingMs = this.state.deadlineMs - nowMs;
            if (this.state.kind === 'Focus') {
              this.state = {
                phase: 'Paused',
                kind: 'Focus',
                runId: this.state.runId,
                runFocusMinutes: this.state.runFocusMinutes,
                cyclePosition: this.state.cyclePosition,
                activeTask: this.state.activeTask,
                remainingMs,
              };
            } else {
              this.state = {
                phase: 'Paused',
                kind: this.state.kind,
                breakMinutes: this.state.breakMinutes,
                completedPosition: this.state.completedPosition,
                nextCyclePosition: this.state.nextCyclePosition,
                remainingMs,
              };
            }
          }
          break;
        case 'resume':
          if (this.state.phase === 'Paused') {
            const deadlineMs = nowMs + this.state.remainingMs;
            if (this.state.kind === 'Focus') {
              this.state = {
                phase: 'Running',
                kind: 'Focus',
                runId: this.state.runId,
                runFocusMinutes: this.state.runFocusMinutes,
                cyclePosition: this.state.cyclePosition,
                activeTask: this.state.activeTask,
                deadlineMs,
              };
            } else {
              this.state = {
                phase: 'Running',
                kind: this.state.kind,
                breakMinutes: this.state.breakMinutes,
                completedPosition: this.state.completedPosition,
                nextCyclePosition: this.state.nextCyclePosition,
                deadlineMs,
              };
            }
          }
          break;
        case 'reset':
          if (this.state.kind === 'Focus') {
            this.state = {
              phase: 'Ready',
              kind: 'Focus',
              cyclePosition: this.state.cyclePosition,
            };
          } else {
            this.state = {
              phase: 'Ready',
              kind: 'Focus',
              cyclePosition: this.state.nextCyclePosition,
            };
          }
          break;
        case 'skip-break':
          if (this.state.kind !== 'Focus') {
            this.state = {
              phase: 'Ready',
              kind: 'Focus',
              cyclePosition: this.state.nextCyclePosition,
            };
          }
          break;
        case 'refresh':
          break;
      }
    }

    return {
      snapshot: this.snapshot(nowMs),
      completed: completedFocus !== null,
      completedFocus,
      breakCompleted,
      completedBreak,
    };
  }

  resetToCleanSlate(nowMs: number): TimerSnapshot {
    this.focusMinutes = defaultFocusMinutes;
    this.lastCompletedRunId = null;
    this.state = {
      phase: 'Ready',
      kind: 'Focus',
      cyclePosition: 1,
    };
    return this.snapshot(nowMs);
  }

  isReady(): boolean {
    return this.state.phase === 'Ready';
  }

  setCyclePositionInReady(position: CyclePosition, nowMs: number): TimerSnapshot {
    if (!isValidCyclePosition(position)) {
      throw new RangeError(`Invalid cycle position: ${String(position)}`);
    }
    if (this.state.phase !== 'Ready') {
      throw new Error('Timer must be in Ready state to apply restored cycle position');
    }
    this.lastCompletedRunId = null;
    this.state = {
      phase: 'Ready',
      kind: 'Focus',
      cyclePosition: position,
    };
    return this.snapshot(nowMs);
  }

  private snapshot(nowMs: number): TimerSnapshot {
    let configuredSeconds: number;
    let remainingMs: number;
    let cyclePosition: CyclePosition;
    let nextPos: CyclePosition;
    let activeTask: ActiveTaskRef | null = null;
    let runId: string | null = null;

    if (this.state.phase === 'Ready') {
      configuredSeconds = this.focusMinutes * 60;
      remainingMs = configuredSeconds * 1000;
      cyclePosition = this.state.cyclePosition;
      nextPos = this.state.cyclePosition;
    } else if (this.state.kind === 'Focus') {
      configuredSeconds = this.state.runFocusMinutes * 60;
      remainingMs = this.state.phase === 'Running' ? this.state.deadlineMs - nowMs : this.state.remainingMs;
      cyclePosition = this.state.cyclePosition;
      nextPos = this.state.cyclePosition;
      activeTask = this.state.activeTask;
      runId = this.state.runId;
    } else {
      configuredSeconds = this.state.breakMinutes * 60;
      remainingMs = this.state.phase === 'Running' ? this.state.deadlineMs - nowMs : this.state.remainingMs;
      cyclePosition = this.state.completedPosition;
      nextPos = this.state.nextCyclePosition;
    }

    const safeRemainingMs = Math.max(0, remainingMs);
    const seconds = Math.ceil(safeRemainingMs / 1000);
    const minutesText = String(Math.floor(seconds / 60)).padStart(2, '0');
    const secondsText = String(seconds % 60).padStart(2, '0');

    return {
      phase: this.state.phase,
      kind: this.state.kind,
      focusMinutes: this.focusMinutes,
      configuredSeconds,
      remainingMs: safeRemainingMs,
      displayText: `${minutesText}:${secondsText}`,
      cyclePosition,
      nextCyclePosition: nextPos,
      activeTask,
      runId,
      lastCompletedRunId: this.lastCompletedRunId,
    };
  }
}
