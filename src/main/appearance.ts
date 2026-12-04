import {
  DEFAULT_APP_APPEARANCE,
  isValidAppAppearance,
  type AppAppearance,
  type ResolvedAppearance,
} from '../shared/v2-types';

export interface AppearanceState {
  readonly appearance: AppAppearance;
  readonly resolved: ResolvedAppearance;
}

export interface NativeThemeAdapter {
  readonly shouldUseDarkColors: boolean;
  setThemeSource(source: AppAppearance): void;
  onUpdated(listener: () => void): () => void;
}

export function resolveAppearance(
  preference: AppAppearance,
  osPrefersDark: boolean,
): ResolvedAppearance {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return osPrefersDark ? 'dark' : 'light';
}

export class AppearanceController {
  private preference: AppAppearance;
  private resolved: ResolvedAppearance;
  private readonly listeners = new Set<(state: AppearanceState) => void>();
  private readonly unsubscribeNative: () => void;
  private disposed = false;

  constructor(
    initialPreference: AppAppearance,
    private readonly nativeTheme: NativeThemeAdapter,
  ) {
    this.preference = isValidAppAppearance(initialPreference)
      ? initialPreference
      : DEFAULT_APP_APPEARANCE;
    this.nativeTheme.setThemeSource(this.preference);
    this.resolved = resolveAppearance(this.preference, this.nativeTheme.shouldUseDarkColors);
    this.unsubscribeNative = this.nativeTheme.onUpdated(() => {
      this.handleNativeThemeUpdated();
    });
  }

  getState(): AppearanceState {
    return {
      appearance: this.preference,
      resolved: this.resolved,
    };
  }

  setPreference(nextPreference: AppAppearance): AppearanceState {
    if (!isValidAppAppearance(nextPreference)) {
      throw new RangeError('Invalid app appearance');
    }
    const prevPreference = this.preference;
    const prevResolved = this.resolved;
    this.preference = nextPreference;
    this.nativeTheme.setThemeSource(nextPreference);
    this.resolved = resolveAppearance(this.preference, this.nativeTheme.shouldUseDarkColors);
    const state = this.getState();
    if (this.preference !== prevPreference || this.resolved !== prevResolved) {
      this.emit(state);
    }
    return state;
  }

  onChange(listener: (state: AppearanceState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribeNative();
    this.listeners.clear();
  }

  private handleNativeThemeUpdated(): void {
    if (this.disposed) return;
    const nextResolved = resolveAppearance(this.preference, this.nativeTheme.shouldUseDarkColors);
    if (nextResolved !== this.resolved) {
      this.resolved = nextResolved;
      this.emit(this.getState());
    }
  }

  private emit(state: AppearanceState): void {
    for (const listener of this.listeners) {
      listener(state);
    }
  }
}
