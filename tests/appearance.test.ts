import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  AppearanceController,
  resolveAppearance,
  type AppearanceState,
} from '../src/main/appearance';
import { APP_PREFERENCES_FILENAME, AppPreferencesStore } from '../src/main/preferences';
import type { AppAppearance } from '../src/shared/v2-types';

function createFakeNativeTheme(initialOsDark = false) {
  let osDark = initialOsDark;
  let themeSource: AppAppearance = 'system';
  const listeners = new Set<() => void>();

  return {
    get themeSource() {
      return themeSource;
    },
    adapter: {
      get shouldUseDarkColors() {
        if (themeSource === 'dark') return true;
        if (themeSource === 'light') return false;
        return osDark;
      },
      setThemeSource(source: AppAppearance) {
        themeSource = source;
      },
      onUpdated(listener: () => void) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },
    setOsDark(next: boolean) {
      osDark = next;
      for (const listener of listeners) listener();
    },
  };
}

test('resolveAppearance maps explicit light/dark and system OS preference', () => {
  assert.equal(resolveAppearance('light', false), 'light');
  assert.equal(resolveAppearance('light', true), 'light');
  assert.equal(resolveAppearance('dark', false), 'dark');
  assert.equal(resolveAppearance('dark', true), 'dark');
  assert.equal(resolveAppearance('system', false), 'light');
  assert.equal(resolveAppearance('system', true), 'dark');
});

test('AppearanceController responds to explicit switches and live OS updates only when System is active', () => {
  const native = createFakeNativeTheme(false);
  const controller = new AppearanceController('light', native.adapter);
  const changes: AppearanceState[] = [];
  controller.onChange((state) => changes.push(state));

  try {
    assert.deepEqual(controller.getState(), { appearance: 'light', resolved: 'light' });
    assert.equal(native.themeSource, 'light');

    // OS switches to dark while explicit Light is chosen -> stays light, no change emitted
    native.setOsDark(true);
    assert.deepEqual(controller.getState(), { appearance: 'light', resolved: 'light' });
    assert.equal(changes.length, 0);

    // Switch to System -> immediately resolves to dark since OS is dark
    const sysState = controller.setPreference('system');
    assert.deepEqual(sysState, { appearance: 'system', resolved: 'dark' });
    assert.equal(native.themeSource, 'system');
    assert.deepEqual(changes.at(-1), { appearance: 'system', resolved: 'dark' });

    // OS flips back to light -> emits live change
    native.setOsDark(false);
    assert.deepEqual(controller.getState(), { appearance: 'system', resolved: 'light' });
    assert.deepEqual(changes.at(-1), { appearance: 'system', resolved: 'light' });

    // Switch to explicit Dark -> stays dark even when OS flips
    const darkState = controller.setPreference('dark');
    assert.deepEqual(darkState, { appearance: 'dark', resolved: 'dark' });
    native.setOsDark(false);
    assert.deepEqual(controller.getState(), { appearance: 'dark', resolved: 'dark' });
    assert.equal(changes.length, 3);
  } finally {
    controller.dispose();
  }
});

test('AppPreferencesStore reads legacy theme-only files, persists appearance alongside theme and alerts, and resets to Light/Violet', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fp-appearance-prefs-'));
  const prefsPath = join(dir, APP_PREFERENCES_FILENAME);
  try {
    // Legacy 1.0.3 file with only version + theme
    writeFileSync(prefsPath, JSON.stringify({ version: 1, theme: 'blue' }), 'utf8');

    const store = new AppPreferencesStore(prefsPath);
    assert.deepEqual(store.getPreferences(), {
      theme: 'blue',
      appearance: 'light',
      chimeEnabled: false,
      notificationEnabled: false,
    });

    store.setAlertSettings({ chimeEnabled: true });
    assert.equal(store.setAppearance('dark'), 'dark');
    assert.deepEqual(store.getPreferences(), {
      theme: 'blue',
      appearance: 'dark',
      chimeEnabled: true,
      notificationEnabled: false,
    });

    assert.equal(store.setAppearance('system'), 'system');
    assert.throws(() => store.setAppearance('midnight'), RangeError);
    assert.equal(store.getAppearance(), 'system');

    // Reload keeps accent, appearance, and alert preferences intact
    const reloaded = new AppPreferencesStore(prefsPath);
    assert.deepEqual(reloaded.getPreferences(), {
      theme: 'blue',
      appearance: 'system',
      chimeEnabled: true,
      notificationEnabled: false,
    });

    // Reset restores Light + Violet + alerts off
    assert.equal(reloaded.reset(), 'violet');
    assert.deepEqual(reloaded.getPreferences(), {
      theme: 'violet',
      appearance: 'light',
      chimeEnabled: false,
      notificationEnabled: false,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
