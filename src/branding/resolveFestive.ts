import type { FestiveThemeId } from './types';
import { holidayOnDate, isHolidayId, type HolidayId } from './holidayCalendar';

export function isManualFestiveTheme(id: FestiveThemeId): id is HolidayId {
  return isHolidayId(id);
}

/**
 * Which festive look the timer should draw.
 *
 * Preview wins so a tester can force a holiday. A manual holiday keeps that
 * look on any day. Auto, and Off while Holiday animations is on, follow the
 * local date and leave the gym colors alone. Holiday animations off hides the
 * date-based overlay. A holiday picked by hand still shows.
 */
export function resolveFestiveTheme(input: {
  selected: FestiveThemeId;
  holidayAnimations: boolean;
  date: Date;
  preview?: HolidayId | null;
}): FestiveThemeId {
  if (input.preview && isHolidayId(input.preview)) return input.preview;
  if (isManualFestiveTheme(input.selected)) return input.selected;
  const auto = input.selected === 'auto' || (input.selected === 'off' && input.holidayAnimations);
  if (!auto || !input.holidayAnimations) return 'off';
  return holidayOnDate(input.date) ?? 'off';
}

/** Auto is the date-based look. Off with the toggle on is the same until someone picks Off. */
export function festivePickerSelection(selected: FestiveThemeId, holidayAnimations: boolean): FestiveThemeId {
  if (selected === 'auto' || (selected === 'off' && holidayAnimations)) return 'auto';
  if (selected === 'off') return 'off';
  return selected;
}
