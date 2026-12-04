export const defaultFocusMinutes = 25;
export const defaultFocusSeconds = defaultFocusMinutes * 60;

export const focusDurationPresets = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50] as const;
export type FocusDurationMinutes = (typeof focusDurationPresets)[number];

export const cycleLength = 4 as const;
export type CyclePosition = 1 | 2 | 3 | 4;

export const MAX_TASK_TITLE_LENGTH = 100;
export const MAX_TASK_NOTE_LENGTH = 2_000;
export const MIN_TASK_ESTIMATE = 1;
export const MAX_TASK_ESTIMATE = 999;

const focusDurationSet = new Set<number>(focusDurationPresets);
const localDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidFocusDurationMinutes(value: unknown): value is FocusDurationMinutes {
  return typeof value === 'number' && Number.isInteger(value) && focusDurationSet.has(value);
}

export function isValidCyclePosition(value: unknown): value is CyclePosition {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

export function nextCyclePosition(position: CyclePosition): CyclePosition {
  return position === cycleLength ? 1 : ((position + 1) as CyclePosition);
}

export function breakMinutesForRun(
  focusMinutes: FocusDurationMinutes,
  completedPosition: CyclePosition,
): number {
  const unit = focusMinutes / 5;
  return completedPosition === cycleLength ? unit * 3 : unit;
}

export function isValidLocalDate(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  const match = localDatePattern.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

export function formatLocalDate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function offsetLocalDate(localDate: string, deltaDays: number): string {
  if (!isValidLocalDate(localDate)) {
    throw new RangeError(`Invalid local date: ${localDate}`);
  }
  const [year, month, day] = localDate.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = String(shifted.getUTCFullYear()).padStart(4, '0');
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeekDates(localDate: string): string[] {
  if (!isValidLocalDate(localDate)) {
    throw new RangeError(`Invalid local date: ${localDate}`);
  }
  const [year, month, day] = localDate.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const daysSinceMonday = (weekday + 6) % 7;
  const monday = offsetLocalDate(localDate, -daysSinceMonday);
  return Array.from({ length: 7 }, (_, index) => offsetLocalDate(monday, index));
}
