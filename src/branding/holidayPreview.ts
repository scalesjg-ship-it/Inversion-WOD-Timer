import { isHolidayId, type HolidayId } from './holidayCalendar';

/**
 * In-memory preview so a tester can show a holiday without changing the device
 * date. Not persisted. Cleared when the JS runtime reloads.
 *
 * How to use:
 * - Dev builds: Brand / Settings → Festive theme → Preview holiday chips.
 * - Web: add `?holidayPreview=halloween` (or any holiday id) to the URL.
 * - Tests: `setHolidayPreview('newYear')`.
 */

type Listener = () => void;

let preview: HolidayId | null = null;
const listeners = new Set<Listener>();

function readLaunchPreview(): HolidayId | null {
  const fromGlobal = (globalThis as { __HOLIDAY_PREVIEW__?: unknown }).__HOLIDAY_PREVIEW__;
  if (isHolidayId(fromGlobal)) return fromGlobal;
  if (typeof window !== 'undefined' && typeof window.location?.search === 'string') {
    const value = new URLSearchParams(window.location.search).get('holidayPreview');
    if (isHolidayId(value)) return value;
  }
  return null;
}

export function getHolidayPreview(): HolidayId | null {
  return preview ?? readLaunchPreview();
}

export function setHolidayPreview(next: HolidayId | null): void {
  preview = next;
  for (const listener of listeners) listener();
}

export function subscribeHolidayPreview(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Preview chips stay in development. Production uses Auto or a manual theme. */
export function holidayPreviewEnabled(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ === true;
}
