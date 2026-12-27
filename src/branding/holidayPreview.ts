import { isHolidayId, type HolidayId } from './holidayCalendar';

/**
 * Preview so a tester can show a holiday without changing the device date.
 * Kept for the current session. Cleared when the JS runtime reloads.
 *
 * How to use:
 * - Dev builds: Brand / Settings → Festive theme → Preview holiday chips.
 * - Web: add `?holidayPreview=halloween` (or any holiday id) to the URL.
 *   The choice is kept for the rest of the session so opening the timer still
 *   shows that holiday after the query string drops off.
 * - Tests: `setHolidayPreview('newYear')`.
 */

type Listener = () => void;

const PREVIEW_SESSION_KEY = 'americana.holidayPreview';

let preview: HolidayId | null = null;
const listeners = new Set<Listener>();

function readSessionPreview(): HolidayId | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const value = sessionStorage.getItem(PREVIEW_SESSION_KEY);
    return isHolidayId(value) ? value : null;
  } catch {
    return null;
  }
}

function writeSessionPreview(next: HolidayId | null): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (next) sessionStorage.setItem(PREVIEW_SESSION_KEY, next);
    else sessionStorage.removeItem(PREVIEW_SESSION_KEY);
  } catch {
    // Session storage can be missing in tests and some TV runtimes.
  }
}

function readLaunchPreview(): HolidayId | null {
  const fromGlobal = (globalThis as { __HOLIDAY_PREVIEW__?: unknown }).__HOLIDAY_PREVIEW__;
  if (isHolidayId(fromGlobal)) return fromGlobal;
  if (typeof window !== 'undefined' && typeof window.location?.search === 'string') {
    const value = new URLSearchParams(window.location.search).get('holidayPreview');
    if (isHolidayId(value)) {
      writeSessionPreview(value);
      return value;
    }
  }
  return readSessionPreview();
}

export function getHolidayPreview(): HolidayId | null {
  return preview ?? readLaunchPreview();
}

export function setHolidayPreview(next: HolidayId | null): void {
  preview = next;
  writeSessionPreview(next);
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

// Capture `?holidayPreview=` on first load, before a later route drops the query.
void getHolidayPreview();
