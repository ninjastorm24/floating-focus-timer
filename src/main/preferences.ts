import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DEFAULT_APP_THEME, isValidAppTheme, type AppTheme } from '../shared/v2-types';

export const APP_PREFERENCES_FILENAME = 'app-preferences.json';
const PREFS_VERSION = 1;

export class AppPreferencesStore {
  private theme: AppTheme;

  constructor(private readonly filePath: string) {
    this.theme = this.loadPersistedTheme();
  }

  getTheme(): AppTheme {
    return this.theme;
  }

  setTheme(rawTheme: unknown): AppTheme {
    if (!isValidAppTheme(rawTheme)) {
      throw new RangeError('Invalid app theme');
    }
    this.writeThemeAtomically(rawTheme);
    this.theme = rawTheme;
    return this.theme;
  }

  reset(): AppTheme {
    this.theme = DEFAULT_APP_THEME;
    if (existsSync(this.filePath)) {
      rmSync(this.filePath, { force: true });
    }
    return this.theme;
  }

  private loadPersistedTheme(): AppTheme {
    if (!existsSync(this.filePath)) return DEFAULT_APP_THEME;
    try {
      const raw = readFileSync(this.filePath, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        !Array.isArray(parsed) &&
        (parsed as { version?: unknown }).version === PREFS_VERSION &&
        isValidAppTheme((parsed as { theme?: unknown }).theme)
      ) {
        return (parsed as { theme: AppTheme }).theme;
      }
    } catch {
      // Fall back cleanly to default theme
    }
    return DEFAULT_APP_THEME;
  }

  private writeThemeAtomically(theme: AppTheme): void {
    const dir = dirname(this.filePath);
    mkdirSync(dir, { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
    try {
      writeFileSync(tempPath, JSON.stringify({ version: PREFS_VERSION, theme }), {
        encoding: 'utf8',
        mode: 0o600,
      });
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
