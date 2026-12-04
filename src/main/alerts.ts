import { randomUUID } from 'node:crypto';
import { cycleLength } from '../core/focus';
import type { CompletedBreakEvent, CompletedFocusEvent } from '../core/timer';
import type { AlertSettings } from '../shared/v2-types';
import type { TimerSession } from './session';

export type CompletionAlertKind = 'focus' | 'short-break' | 'long-break';

export interface NotificationPayload {
  readonly id: string;
  readonly kind: CompletionAlertKind;
  readonly title: string;
  readonly body: string;
  readonly silent: true;
}

export interface ChimePayload {
  readonly id: string;
  readonly kind: CompletionAlertKind;
}

export interface AlertSink {
  playChime(payload: ChimePayload): void;
  showNotification(payload: NotificationPayload): void;
}

export function buildNotificationCopy(
  kind: CompletionAlertKind,
  nextIsLongBreak = false,
): { readonly title: string; readonly body: string } {
  if (kind === 'focus') {
    return {
      title: 'Focus session complete',
      body: nextIsLongBreak ? 'Time for a long break.' : 'Time for a short break.',
    };
  }
  if (kind === 'long-break') {
    return {
      title: 'Long break complete',
      body: 'Ready to start a new focus cycle.',
    };
  }
  return {
    title: 'Short break complete',
    body: 'Ready for your next focus session.',
  };
}

export class CompletionAlertDispatcher {
  private readonly unsubComplete: () => void;
  private readonly unsubBreakComplete: () => void;
  private disposed = false;

  constructor(
    session: TimerSession,
    private readonly getAlertSettings: () => AlertSettings,
    private readonly sink: AlertSink,
    private readonly makeEventId: () => string = () => randomUUID(),
  ) {
    this.unsubComplete = session.onComplete((event) => this.handleFocusComplete(event));
    this.unsubBreakComplete = session.onBreakComplete((event) => this.handleBreakComplete(event));
  }

  private handleFocusComplete(event: CompletedFocusEvent): void {
    this.dispatch('focus', event.completedPosition === cycleLength);
  }

  private handleBreakComplete(event: CompletedBreakEvent): void {
    this.dispatch(event.kind === 'LongBreak' ? 'long-break' : 'short-break', false);
  }

  private dispatch(kind: CompletionAlertKind, nextIsLongBreak: boolean): void {
    if (this.disposed) return;
    const settings = this.getAlertSettings();
    if (!settings.chimeEnabled && !settings.notificationEnabled) {
      return;
    }

    const id = this.makeEventId();
    if (settings.chimeEnabled) {
      try {
        this.sink.playChime({ id, kind });
      } catch {
        // Keep timer usable even if audio dispatch fails
      }
    }

    if (settings.notificationEnabled) {
      const copy = buildNotificationCopy(kind, nextIsLongBreak);
      try {
        this.sink.showNotification({
          id,
          kind,
          title: copy.title,
          body: copy.body,
          silent: true,
        });
      } catch {
        // Keep timer usable if OS notifications are unavailable or suppressed
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubComplete();
    this.unsubBreakComplete();
  }
}
