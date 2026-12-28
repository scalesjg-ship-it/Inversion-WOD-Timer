import { describe, expect, it } from 'vitest';

import { modeTitle } from '../timer/labels';
import type { TimerMode } from '../timer/types';

import { HELP_MODE_LINES, helpNeighbors, helpPlatform, helpSections, helpVersionLine } from './copy';

const MODES: TimerMode[] = ['forTime', 'amrap', 'emom', 'intervals', 'countdown'];

describe('help copy', () => {
  it('picks a platform from the runtime', () => {
    expect(helpPlatform({ os: 'ios', tv: true })).toBe('appletv');
    expect(helpPlatform({ os: 'android', tv: true })).toBe('androidtv');
    expect(helpPlatform({ os: 'kepler', tv: true })).toBe('androidtv');
    expect(helpPlatform({ os: 'ios', tv: false })).toBe('phone');
    expect(helpPlatform({ os: 'android', tv: false })).toBe('phone');
  });

  it('tells every TV and the phone that Apple Watch pairing uses a code off Apple TV 4K', () => {
    const apple = helpSections('appletv').find((section) => section.id === 'help-watch');
    const phone = helpSections('phone').find((section) => section.id === 'help-watch');
    const android = helpSections('androidtv').find((section) => section.id === 'help-watch');
    expect(apple?.body).toContain('Apple TV 4K');
    expect(apple?.body).toContain('Apple TV HD');
    expect(apple?.body).toContain('tvOS 16');
    expect(apple?.body).toContain('same Wi-Fi');
    expect(apple?.body).toContain('iCloud');
    expect(apple?.body).toContain('Settings');
    expect(apple?.body).toContain('choose Remote, then Pair Apple Watch');
    expect(apple?.body).not.toContain('press Watch');
    expect(apple?.body).toContain('6-digit code');
    expect(apple?.body).toContain('internet');
    expect(apple?.body).toContain('Unpair watch');
    expect(apple?.body).not.toContain('cannot pair');
    expect(apple?.body).not.toContain('needs an Apple TV 4K');
    expect(apple?.body).toContain('start, pause, resume, and reset');
    expect(apple?.body).toContain('taps your wrist');
    expect(phone?.body).toContain('Fire TV');
    expect(phone?.body).toContain('Android TV');
    expect(phone?.body).toContain('Vega OS 2.0');
    expect(phone?.body).toContain('Apple TV 4K');
    expect(phone?.body).toContain('Apple TV HD');
    expect(phone?.body).toContain('internet');
    expect(android?.body).toContain('6-digit code');
    expect(android?.body).toContain('choose Remote, then Pair Apple Watch');
    expect(android?.body).toContain('internet');
    expect(android?.body).not.toContain('not with this TV');
    expect(android?.body).not.toContain('press Watch');
  });

  it('matches Back on a running timer and the phone clock tap', () => {
    const remote = helpSections('appletv').find((section) => section.id === 'help-remote');
    expect(remote?.body).toContain('Select pauses or resumes');
    expect(remote?.body).toContain('Back on a running timer pauses it and stays');
    expect(remote?.body).toContain('Back again leaves');
    expect(remote?.body).toContain('If Select already paused the timer, the first Back stays');
    expect(helpSections('androidtv').find((section) => section.id === 'help-remote')?.body).toBe(remote?.body);
    const phone = helpSections('phone').find((section) => section.id === 'help-remote');
    expect(phone?.body).toContain('Tap the clock to pause or resume');
    expect(phone?.body).toContain('Finish ends a For Time workout');
    expect(phone?.body).toContain('Are you sure?');
    expect(phone?.body).toContain('Back leaves the timer');
    expect(remote?.body).toContain('Finish ends a For Time workout');
    expect(remote?.body).toContain('Are you sure?');
  });

  it('describes the QR logo on TV and the photo picker on the phone', () => {
    const tv = helpSections('appletv').find((section) => section.id === 'help-logo');
    expect(tv?.body).toContain('Settings tab');
    expect(tv?.body).toContain('QR code');
    expect(tv?.body).toContain('same Wi-Fi');
    expect(tv?.body).toContain('not sent to a server');
    expect(tv?.body).toContain('gym name');
    expect(tv?.body).toContain('templates');
    expect(tv?.body).toContain('Festive theme');
    expect(tv?.body).toContain('Christmas');
    expect(tv?.body).toContain('Holiday animations');
    expect(tv?.body).toContain('flyover');
    expect(helpSections('phone').find((section) => section.id === 'help-logo')?.body).toContain('flyover');
    expect(tv?.body).toContain('Auto (by date)');
    const androidLogo = helpSections('androidtv').find((section) => section.id === 'help-logo');
    expect(androidLogo?.body).toContain('gym name');
    expect(androidLogo?.body).toContain('Vega OS');
    expect(androidLogo?.body).toContain('hosted logo page');
    expect(androidLogo?.body).toContain('Festive theme');
    const phone = helpSections('phone').find((section) => section.id === 'help-logo');
    expect(phone?.body).toContain('Photo library');
    expect(phone?.body).toContain('Files');
    expect(phone?.body).toContain('Brand tab');
    expect(phone?.body).toContain('gym name');
    expect(phone?.body).toContain('templates');
    expect(phone?.body).toContain('Festive theme');
  });

  it('tells the phone and the TV where to turn on the spoken countdown', () => {
    const phone = helpSections('phone').find((section) => section.id === 'help-sound');
    const tv = helpSections('appletv').find((section) => section.id === 'help-sound');
    expect(phone?.body).toContain('Brand tab');
    expect(phone?.body).toContain('Voice countdown');
    expect(phone?.body).toContain('stays off');
    expect(tv?.body).toContain('Settings tab');
    expect(tv?.body).toContain('Sound');
    expect(tv?.body).toContain('Apple Watch');
    expect(helpSections('androidtv').find((section) => section.id === 'help-sound')?.body).toBe(tv?.body);
  });

  it('tells the phone and the TV where the beat ring lives', () => {
    const phone = helpSections('phone').find((section) => section.id === 'help-beat');
    const apple = helpSections('appletv').find((section) => section.id === 'help-beat');
    const android = helpSections('androidtv').find((section) => section.id === 'help-beat');
    expect(phone?.body).toContain('Brand tab');
    expect(phone?.body).toContain('stays off');
    expect(phone?.body).toContain('not recorded');
    expect(apple?.body).toContain('Display');
    expect(apple?.body).toContain('Continuity Microphone');
    expect(android?.body).toContain('Fire TV');
    expect(android?.body).toContain('Tap tempo');
  });

  it('tells the phone and the TVs that one phone can run several screens', () => {
    const phone = helpSections('phone').find((section) => section.id === 'help-phone-remote');
    const tv = helpSections('appletv').find((section) => section.id === 'help-phone-remote');
    expect(phone?.body).toContain('up to 6 TVs');
    expect(phone?.body).toContain('Add another TV');
    expect(phone?.body).toContain('catches up');
    expect(phone?.body).toContain('Several phones can still pair with one TV');
    expect(phone?.body).toContain('gym name and logo');
    expect(phone?.body).toContain('Vega OS 2.0');
    expect(tv?.body).toContain('up to 6 TVs');
    expect(helpSections('androidtv').find((section) => section.id === 'help-phone-remote')?.body).toBe(tv?.body);
  });

  it('describes save, load, update, rename, and delete', () => {
    const presets = helpSections('appletv').find((section) => section.id === 'help-presets');
    expect(presets?.body).toContain('Save preset');
    expect(presets?.body).toContain('load');
    expect(presets?.body).toContain('Update');
    expect(presets?.body).toContain('Rename');
    expect(presets?.body).toContain('Delete');
    expect(presets?.body).toContain('cannot share a name');
  });

  it('has one line for every timer mode', () => {
    for (const mode of MODES) {
      expect(HELP_MODE_LINES[mode].length).toBeGreaterThan(10);
      const section = helpSections('phone').find((item) => item.id === `help-mode-${mode}`);
      expect(section?.title).toBe(modeTitle(mode));
      expect(section?.body).toBe(HELP_MODE_LINES[mode]);
    }
    expect(HELP_MODE_LINES.intervals).toContain('Tabata');
    expect(HELP_MODE_LINES.intervals).toContain('BJJ');
    expect(helpSections('appletv').some((section) => section.id === 'help-mode-tabata')).toBe(false);
    expect(helpSections('appletv').some((section) => section.id === 'help-mode-rounds')).toBe(false);
    const ids = helpSections('appletv').map((section) => section.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('chains focus from the tab bar through every section', () => {
    const ids = [...helpSections('appletv').map((section) => section.id), 'help-version'];
    const links = helpNeighbors(ids);
    expect(links[0]).toEqual({ id: 'help-watch', up: null, down: 'help-remote' });
    expect(links[links.length - 1]).toEqual({ id: 'help-version', up: 'help-mode-multi', down: 'help-version' });
    let cursor = links[0]?.id;
    const seen: string[] = [];
    while (cursor && !seen.includes(cursor)) {
      seen.push(cursor);
      const next = links.find((link) => link.id === cursor);
      const down = next?.down;
      if (!down || down === cursor) break;
      cursor = down;
    }
    expect(seen).toEqual(ids);
  });

  it('prints the installed version and build', () => {
    expect(helpVersionLine('1.0.1', '25')).toBe('Version 1.0.1 (25)');
    expect(helpVersionLine('1.0.0', '')).toBe('Version 1.0.0');
    expect(helpVersionLine(null, null)).toBe('Version 1.0.0');
  });
});
