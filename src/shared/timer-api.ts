import type { TimerSnapshot } from '../core/timer';

export interface PublishedTimerSnapshot extends TimerSnapshot {
  readonly revision: number;
}

export interface TimerApi {
  getSnapshot(): Promise<PublishedTimerSnapshot>;
  start(): Promise<PublishedTimerSnapshot>;
  pause(): Promise<PublishedTimerSnapshot>;
  resume(): Promise<PublishedTimerSnapshot>;
  reset(): Promise<PublishedTimerSnapshot>;
  onSnapshot(listener: (snapshot: PublishedTimerSnapshot) => void): () => void;
}
