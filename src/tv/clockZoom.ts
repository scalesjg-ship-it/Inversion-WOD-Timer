import { CLOCK_LINE_HEIGHT_RATIO, clockAdvanceRatio } from './layout';

/** Smallest clock zoom. Digits stay readable from the floor. */
export const CLOCK_ZOOM_MIN = 0.6;
/** Largest requested zoom. The fitted size is still clamped so glyphs cannot clip. */
export const CLOCK_ZOOM_MAX = 1.2;
export const CLOCK_ZOOM_STEP = 0.1;
export const CLOCK_ZOOM_DEFAULT = 1;

export function clampClockZoom(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return CLOCK_ZOOM_DEFAULT;
  const stepped = Math.round(value * 10) / 10;
  return Math.min(CLOCK_ZOOM_MAX, Math.max(CLOCK_ZOOM_MIN, stepped));
}

export function stepClockZoom(current: unknown, direction: -1 | 1): number {
  return clampClockZoom(clampClockZoom(current) + direction * CLOCK_ZOOM_STEP);
}

export function showsClockZoom(tv: boolean, phase: string, running: boolean, paused: boolean): boolean {
  return tv && phase !== 'idle' && phase !== 'finished' && (running || paused);
}

/**
 * Apply a saved zoom to a fitted clock, then clamp again so the glyph run
 * stays inside the same width and height budget `fitClock` used.
 */
export function applyClockZoom(
  fitted: { fontSize: number; lineHeight: number; width: number },
  zoom: unknown,
  text: string,
  heightBudget: number,
): { fontSize: number; lineHeight: number; width: number } {
  const requested = Math.max(1, Math.floor(fitted.fontSize * clampClockZoom(zoom)));
  const byWidth = fitted.width / clockAdvanceRatio(text);
  const byHeight = Math.max(1, heightBudget) / CLOCK_LINE_HEIGHT_RATIO;
  const fontSize = Math.max(1, Math.floor(Math.min(requested, byWidth, byHeight)));
  return {
    fontSize,
    lineHeight: Math.ceil(fontSize * CLOCK_LINE_HEIGHT_RATIO),
    width: fitted.width,
  };
}

/**
 * Zoom the running clock draws. A + or - tap sets `live` right away, so the
 * digits resize on that render even if the saved preference reaches the screen
 * later (for example only after leaving and reopening the timer). Until a tap,
 * `live` is null and the saved preference is used.
 */
export function displayedClockZoom(live: number | null, stored: unknown): number {
  return clampClockZoom(live ?? stored);
}
