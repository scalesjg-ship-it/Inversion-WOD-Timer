import { describe, expect, it } from 'vitest';

import { holidayOnDate, thanksgivingDay } from './holidayCalendar';
import { festivePickerSelection, resolveFestiveTheme } from './resolveFestive';

function local(year: number, month: number, day: number): Date {
  return new Date(year, month - 1, day, 15, 0, 0, 0);
}

describe('holiday calendar', () => {
  it('treats Dec 31 and Jan 1 as New Year\'s across the year boundary', () => {
    expect(holidayOnDate(local(2026, 12, 31))).toBe('newYear');
    expect(holidayOnDate(local(2027, 1, 1))).toBe('newYear');
    expect(holidayOnDate(local(2026, 12, 30))).toBeNull();
    expect(holidayOnDate(local(2027, 1, 2))).toBeNull();
  });

  it('finds the fourth Thursday of November for Thanksgiving', () => {
    expect(thanksgivingDay(2024)).toBe(28);
    expect(thanksgivingDay(2025)).toBe(27);
    expect(thanksgivingDay(2026)).toBe(26);
    expect(holidayOnDate(local(2026, 11, 26))).toBe('thanksgiving');
    expect(holidayOnDate(local(2026, 11, 27))).toBe('thanksgiving');
    expect(holidayOnDate(local(2026, 11, 25))).toBeNull();
    expect(holidayOnDate(local(2025, 11, 27))).toBe('thanksgiving');
  });

  it('covers the other holiday windows on the local calendar', () => {
    expect(holidayOnDate(local(2026, 2, 14))).toBe('valentine');
    expect(holidayOnDate(local(2026, 3, 17))).toBe('stPatrick');
    expect(holidayOnDate(local(2026, 5, 5))).toBe('cinco');
    expect(holidayOnDate(local(2026, 7, 4))).toBe('july4');
    expect(holidayOnDate(local(2026, 10, 28))).toBe('halloween');
    expect(holidayOnDate(local(2026, 10, 31))).toBe('halloween');
    expect(holidayOnDate(local(2026, 10, 27))).toBeNull();
    expect(holidayOnDate(local(2026, 12, 20))).toBe('christmas');
    expect(holidayOnDate(local(2026, 12, 25))).toBe('christmas');
    expect(holidayOnDate(local(2026, 12, 27))).toBeNull();
  });
});

describe('resolved festive theme', () => {
  it('lets a preview override the date and a manual holiday win over Auto', () => {
    const halloween = local(2026, 10, 31);
    expect(
      resolveFestiveTheme({
        selected: 'off',
        holidayAnimations: true,
        date: local(2026, 6, 1),
        preview: 'halloween',
      }),
    ).toBe('halloween');
    expect(
      resolveFestiveTheme({
        selected: 'christmas',
        holidayAnimations: true,
        date: halloween,
      }),
    ).toBe('christmas');
  });

  it('follows the date for Auto and for Off while holiday animations stay on', () => {
    const newYear = local(2027, 1, 1);
    expect(resolveFestiveTheme({ selected: 'auto', holidayAnimations: true, date: newYear })).toBe('newYear');
    expect(resolveFestiveTheme({ selected: 'off', holidayAnimations: true, date: newYear })).toBe('newYear');
    expect(resolveFestiveTheme({ selected: 'auto', holidayAnimations: false, date: newYear })).toBe('off');
    expect(resolveFestiveTheme({ selected: 'off', holidayAnimations: false, date: newYear })).toBe('off');
    expect(resolveFestiveTheme({ selected: 'auto', holidayAnimations: true, date: local(2026, 6, 1) })).toBe('off');
  });

  it('highlights Auto in the picker when the date animation is on', () => {
    expect(festivePickerSelection('off', true)).toBe('auto');
    expect(festivePickerSelection('auto', true)).toBe('auto');
    expect(festivePickerSelection('off', false)).toBe('off');
    expect(festivePickerSelection('halloween', true)).toBe('halloween');
  });
});
