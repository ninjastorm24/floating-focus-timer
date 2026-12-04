import type { FocusDurationMinutes } from '../core/focus';
import type { Anchor } from '../core/placement';
import type { TimerSnapshot } from '../core/timer';
import type { AppAppearance, ResolvedAppearance } from './v2-types';

export type Presentation = 'Full' | 'Compact';
export type PlacementResult = { ok: true } | { ok: false; code: 'UNAVAILABLE' | 'INVALID_INPUT' | 'PLACEMENT_FAILED' };

export interface AppearanceState {
  readonly appearance: AppAppearance;
  readonly resolved: ResolvedAppearance;
}

export interface PublishedTimerSnapshot extends TimerSnapshot {
  readonly presentation: Presentation;
  readonly selectedAnchor: Anchor;
  readonly placementFailed: boolean;
  readonly revision: number;
}

export interface TimerApi {
  getSnapshot(): Promise<PublishedTimerSnapshot>;
  setDuration(minutes: FocusDurationMinutes): Promise<PublishedTimerSnapshot>;
  start(taskId?: string | null): Promise<PublishedTimerSnapshot>;
  pause(): Promise<PublishedTimerSnapshot>;
  resume(): Promise<PublishedTimerSnapshot>;
  reset(): Promise<PublishedTimerSnapshot>;
  skipBreak(): Promise<PublishedTimerSnapshot>;
  float(anchor: Anchor): Promise<PlacementResult>;
  expand(): Promise<PlacementResult>;
  onSnapshot(listener: (snapshot: PublishedTimerSnapshot) => void): () => void;
  onPlayChime(listener: (eventId: string) => void): () => void;
  getAppearance(): Promise<AppearanceState>;
  onAppearance(listener: (state: AppearanceState) => void): () => void;
}
