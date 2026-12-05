import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface NotificationIdentityOptions {
  readonly appId: string;
  readonly displayName: string;
  readonly iconPath: string;
}

export type RegRunner = (args: readonly string[]) => Promise<void>;

function runRegCommand(args: readonly string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('reg.exe', [...args], { windowsHide: true }, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

export function resolveDiskNotificationIconPath(
  appPath: string,
  isPackaged: boolean,
  resourcesPath?: string,
  fileExists: (path: string) => boolean = existsSync,
): string | null {
  const candidates = isPackaged && resourcesPath
    ? [
        join(resourcesPath, 'app.asar.unpacked', 'assets', 'icons', 'app-256.png'),
        join(appPath, 'assets', 'icons', 'app-256.png'),
      ]
    : [join(appPath, 'assets', 'icons', 'app-256.png')];

  for (const candidate of candidates) {
    if (!candidate.includes('.asar\\') && !candidate.includes('.asar/') && fileExists(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function buildWindowsAumidRegArgs(
  options: NotificationIdentityOptions,
): ReadonlyArray<readonly string[]> {
  const key = `HKCU\\Software\\Classes\\AppUserModelId\\${options.appId}`;
  return [
    ['add', key, '/v', 'DisplayName', '/t', 'REG_SZ', '/d', options.displayName, '/f'],
    ['add', key, '/v', 'IconUri', '/t', 'REG_SZ', '/d', options.iconPath, '/f'],
    ['add', key, '/v', 'IconBackgroundColor', '/t', 'REG_SZ', '/d', '0', '/f'],
  ];
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function buildSilentWindowsToastXml(
  title: string,
  body: string,
  iconPath?: string | null,
): string {
  const imageTag = iconPath
    ? `<image placement="appLogoOverride" src="${escapeXml(pathToFileURL(iconPath).href)}"/>`
    : '';
  return `<toast><visual><binding template="ToastGeneric">${imageTag}<text>${escapeXml(title)}</text><text>${escapeXml(body)}</text></binding></visual><audio silent="true"/></toast>`;
}

export async function ensureWindowsNotificationIdentity(
  options: NotificationIdentityOptions,
  runner: RegRunner = runRegCommand,
): Promise<boolean> {
  if (!options.appId.trim() || !options.displayName.trim() || !options.iconPath.trim()) {
    return false;
  }
  try {
    for (const args of buildWindowsAumidRegArgs(options)) {
      await runner(args);
    }
    return true;
  } catch {
    return false;
  }
}
