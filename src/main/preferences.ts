import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  DEFAULT_APP_APPEARANCE,
  DEFAULT_APP_THEME,
  isValidAppAppearance,
  isValidAppTheme,
  type AppAppearance,
  type AppPreferences,
  type AppTheme,
} from '../shared/v2-types';

export const APP_PREFERENCES_FILENAME = 'app-preferences.json';
const PREFS_VERSION = 1;

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  theme: DEFAULT_APP_THEME,
  appearance: DEFAULT_APP_APPEARANCE,
  chimeEnabled: false,
  notificationEnabled: false,
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export class AppPreferencesStore {
  private prefs: AppPreferences;

  constructor(private readonly filePath: string) {
    this.prefs = this.loadPersistedPreferences();
  }

  getPreferences(): AppPreferences {
    return { ...this.prefs };
  }

  getTheme(): AppTheme {
    return this.prefs.theme;
  }

  setTheme(rawTheme: unknown): AppTheme {
    if (!isValidAppTheme(rawTheme)) {
      throw new RangeError('Invalid app theme');
    }
    const next: AppPreferences = {
      ...this.prefs,
      theme: rawTheme,
    };
    this.writeAtomically(next);
    this.prefs = next;
    return this.prefs.theme;
  }

  getAppearance(): AppAppearance {
    return this.prefs.appearance;
  }

  setAppearance(rawAppearance: unknown): AppAppearance {
    if (!isValidAppAppearance(rawAppearance)) {
      throw new RangeError('Invalid app appearance');
    }
    const next: AppPreferences = {
      ...this.prefs,
      appearance: rawAppearance,
    };
    this.writeAtomically(next);
    this.prefs = next;
    return this.prefs.appearance;
  }

  setAlertSettings(rawInput: unknown): AppPreferences {
    if (!isPlainRecord(rawInput)) {
      throw new RangeError('Invalid alert settings payload');
    }
    const keys = Object.keys(rawInput);
    if (
      keys.length === 0 ||
      !keys.every((key) => key === 'chimeEnabled' || key === 'notificationEnabled')
    ) {
      throw new RangeError('Invalid alert settings fields');
    }
    if (rawInput.chimeEnabled !== undefined && typeof rawInput.chimeEnabled !== 'boolean') {
      throw new RangeError('chimeEnabled must be a boolean');
    }
    if (rawInput.notificationEnabled !== undefined && typeof rawInput.notificationEnabled !== 'boolean') {
      throw new RangeError('notificationEnabled must be a boolean');
    }
    const next: AppPreferences = {
      ...this.prefs,
      ...(rawInput.chimeEnabled !== undefined ? { chimeEnabled: rawInput.chimeEnabled } : {}),
      ...(rawInput.notificationEnabled !== undefined
        ? { notificationEnabled: rawInput.notificationEnabled }
        : {}),
    };
    this.writeAtomically(next);
    this.prefs = next;
    return this.getPreferences();
  }

  reset(): AppTheme {
    this.prefs = { ...DEFAULT_APP_PREFERENCES };
    if (existsSync(this.filePath)) {
      rmSync(this.filePath, { force: true });
    }
    return this.prefs.theme;
  }

  private loadPersistedPreferences(): AppPreferences {
    if (!existsSync(this.filePath)) return { ...DEFAULT_APP_PREFERENCES };
    try {
      const raw = readFileSync(this.filePath, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (isPlainRecord(parsed) && parsed.version === PREFS_VERSION) {
        const theme = isValidAppTheme(parsed.theme) ? parsed.theme : DEFAULT_APP_THEME;
        const appearance = isValidAppAppearance(parsed.appearance)
          ? parsed.appearance
          : DEFAULT_APP_APPEARANCE;
        const chimeEnabled = typeof parsed.chimeEnabled === 'boolean' ? parsed.chimeEnabled : false;
        const notificationEnabled =
          typeof parsed.notificationEnabled === 'boolean' ? parsed.notificationEnabled : false;
        return {
          theme,
          appearance,
          chimeEnabled,
          notificationEnabled,
        };
      }
    } catch {
      // Fall back cleanly to defaults
    }
    return { ...DEFAULT_APP_PREFERENCES };
  }

  private writeAtomically(prefs: AppPreferences): void {
    const dir = dirname(this.filePath);
    mkdirSync(dir, { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
    try {
      writeFileSync(
        tempPath,
        JSON.stringify({
          version: PREFS_VERSION,
          theme: prefs.theme,
          appearance: prefs.appearance,
          chimeEnabled: prefs.chimeEnabled,
          notificationEnabled: prefs.notificationEnabled,
        }),
        {
          encoding: 'utf8',
          mode: 0o600,
        },
      );
      renameSync(tempPath, this.filePath);
    } catch (error) {
      try {
        rmSync(tempPath, { force: true });
      } catch {
        // Best-effort cleanup
      }
      throw error;
    }
  }
}
