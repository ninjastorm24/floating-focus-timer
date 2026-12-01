import { uptime } from 'node:os';

// On Windows, libuv implements os.uptime() with the sleep-inclusive GetTickCount64.
export function elapsedMs(): number {
  return Math.round(uptime() * 1000);
}
