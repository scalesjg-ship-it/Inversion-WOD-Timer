import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  FESTIVE_DIGIT_CONTRAST,
  FESTIVE_FLYOVER_OPACITY,
  FESTIVE_PARTICLE_COUNT,
  FESTIVE_PARTICLE_OPACITY,
  FESTIVE_THEMES,
  festiveDigitContrast,
  festiveHolidayThemes,
  festiveParticles,
  festiveSitsBehindLogoAndWash,
  festiveThemeHasCharacterAndFlyover,
  festiveThemePatch,
  gymLookPatch,
  isFestiveCharacterShape,
  TIMER_BACKDROP_LAYERS,
} from './festive';
import { loadBranding, saveBranding, sanitizeBranding } from './storage';
import { DEFAULT_BRANDING } from './types';

vi.mock('@react-native-async-storage/async-storage', () => {
  const memory = new Map<string, string>();
  return {
    default: {
      getItem: async (key: string) => memory.get(key) ?? null,
      setItem: async (key: string, value: string) => {
        memory.set(key, value);
      },
      removeItem: async (key: string) => {
        memory.delete(key);
      },
      clear: async () => {
        memory.clear();
      },
    },
  };
});

describe('festive themes', () => {
  it('lists Off, Auto, and the holiday looks', () => {
    expect(FESTIVE_THEMES.map((theme) => theme.name)).toEqual([
      'Off',
      'Auto (by date)',
      'Christmas',
      'Halloween',
      '4th of July',
      "New Year's",
      "St. Patrick's",
      "Valentine's Day",
      'Thanksgiving',
      'Cinco de Mayo',
    ]);
    expect(FESTIVE_THEMES[0]?.id).toBe('off');
    expect(FESTIVE_THEMES[0]?.motion).toBe('none');
    expect(FESTIVE_THEMES[1]?.id).toBe('auto');
    expect(FESTIVE_THEMES[1]?.motion).toBe('none');
    expect(DEFAULT_BRANDING.festiveTheme).toBe('off');
    expect(DEFAULT_BRANDING.festiveRestore).toBeNull();
  });

  it('gives every holiday a readable clock and its own particle motion', () => {
    for (const theme of FESTIVE_THEMES) {
      if (theme.id === 'off' || theme.id === 'auto') {
        expect(theme.colors).toBeNull();
        expect(festiveParticles(theme.id, 1280, 720)).toEqual([]);
        continue;
      }
      expect(theme.colors).not.toBeNull();
      expect(festiveDigitContrast(theme) ?? 0).toBeGreaterThanOrEqual(FESTIVE_DIGIT_CONTRAST);
      expect(theme.particleColors.length).toBeGreaterThan(0);
      const particles = festiveParticles(theme.id, 1280, 720);
      expect(particles).toHaveLength(FESTIVE_PARTICLE_COUNT);
      for (const particle of particles) {
        expect(particle.opacity).toBeLessThanOrEqual(FESTIVE_PARTICLE_OPACITY);
        expect(particle.opacity).toBeGreaterThan(0);
        expect(particle.x).toBeGreaterThanOrEqual(0);
        expect(particle.y).toBeGreaterThanOrEqual(0);
        expect(particle.x).toBeLessThan(1280);
        expect(particle.y).toBeLessThan(720);
      }
    }
    expect(festiveThemeByMotion('christmas')).toBe('fall');
    expect(festiveThemeByMotion('halloween')).toBe('fly');
    expect(festiveThemeByMotion('july4')).toBe('fireworks');
    expect(festiveThemeByMotion('newYear')).toBe('fireworks');
    expect(festiveThemeByMotion('stPatrick')).toBe('float');
    expect(festiveThemeByMotion('valentine')).toBe('float');
    expect(festiveThemeByMotion('thanksgiving')).toBe('fall');
    expect(festiveThemeByMotion('cinco')).toBe('fall');
  });

  it('gives every holiday a character mark and one flyover', () => {
    expect(FESTIVE_FLYOVER_OPACITY).toBeLessThanOrEqual(FESTIVE_PARTICLE_OPACITY);
    expect(FESTIVE_FLYOVER_OPACITY).toBeGreaterThan(0);
    for (const theme of FESTIVE_THEMES) {
      if (theme.id === 'off' || theme.id === 'auto') {
        expect(theme.flyover).toBeNull();
        expect(theme.shapes).toEqual([]);
        continue;
      }
      expect(festiveThemeHasCharacterAndFlyover(theme)).toBe(true);
      expect(theme.shapes.some((shape) => isFestiveCharacterShape(shape))).toBe(true);
      expect(theme.flyover).not.toBeNull();
    }
    expect(festiveHolidayThemes().map((theme) => theme.flyover)).toEqual([
      'santaSleigh',
      'witchBroom',
      'eagle',
      'yearSparkle',
      'rainbow',
      'cupid',
      'turkey',
      'sombrero',
    ]);
    expect(festiveHolidayThemes().find((theme) => theme.id === 'christmas')?.shapes).toEqual(
      expect.arrayContaining(['flake', 'tree', 'present']),
    );
    expect(festiveHolidayThemes().find((theme) => theme.id === 'halloween')?.shapes).toEqual(
      expect.arrayContaining(['ghost', 'bat', 'pumpkin']),
    );
  });

  it('saves the gym colors when a holiday turns on and restores them when Off is chosen', () => {
    const gym = sanitizeBranding({
      ...DEFAULT_BRANDING,
      workColor: '#112233',
      uiColor: '#445566',
      backgroundColor: '#010203',
    });
    const christmas = sanitizeBranding({ ...gym, ...festiveThemePatch(gym, 'christmas') });
    expect(christmas.festiveTheme).toBe('christmas');
    expect(christmas.workColor).toBe('#E23B3B');
    expect(christmas.festiveRestore?.workColor).toBe('#112233');
    expect(christmas.festiveRestore?.uiColor).toBe('#445566');

    const halloween = sanitizeBranding({ ...christmas, ...festiveThemePatch(christmas, 'halloween') });
    expect(halloween.festiveTheme).toBe('halloween');
    expect(halloween.uiColor).toBe('#FF8A2A');
    expect(halloween.festiveRestore?.workColor).toBe('#112233');

    const off = sanitizeBranding({ ...halloween, ...festiveThemePatch(halloween, 'off') });
    expect(off.festiveTheme).toBe('off');
    expect(off.festiveRestore).toBeNull();
    expect(off.workColor).toBe('#112233');
    expect(off.uiColor).toBe('#445566');
    expect(off.backgroundColor).toBe('#010203');
  });

  it('treats a palette as a gym look and leaves holiday mode', () => {
    const christmas = sanitizeBranding({ ...DEFAULT_BRANDING, ...festiveThemePatch(DEFAULT_BRANDING, 'christmas') });
    const next = sanitizeBranding({
      ...christmas,
      ...gymLookPatch({ workColor: '#FFFFFF', uiColor: '#FFFFFF', backgroundColor: '#000000' }),
    });
    expect(next.festiveTheme).toBe('off');
    expect(next.festiveRestore).toBeNull();
    expect(next.workColor).toBe('#FFFFFF');
  });

  it('keeps festive accents behind the logo, the warning wash, and the clock', () => {
    expect(TIMER_BACKDROP_LAYERS).toEqual(['background', 'festive', 'logo', 'vignette', 'wash', 'clock']);
    expect(festiveSitsBehindLogoAndWash()).toBe(true);
  });
});

describe('saved festive theme', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('defaults a missing or unknown theme to Off', () => {
    expect(sanitizeBranding({}).festiveTheme).toBe('off');
    expect(sanitizeBranding({ festiveTheme: 'easter' }).festiveTheme).toBe('off');
    expect(sanitizeBranding({ festiveTheme: 'christmas' }).festiveTheme).toBe('christmas');
    expect(sanitizeBranding({ festiveTheme: 'auto' }).festiveTheme).toBe('auto');
    expect(sanitizeBranding({ festiveTheme: 'valentine' }).festiveTheme).toBe('valentine');
  });

  it('survives a close and reopen through branding storage', async () => {
    const christmas = sanitizeBranding({ ...DEFAULT_BRANDING, ...festiveThemePatch(DEFAULT_BRANDING, 'christmas') });
    await saveBranding(christmas);
    const loaded = await loadBranding();
    expect(loaded.festiveTheme).toBe('christmas');
    expect(loaded.workColor).toBe('#E23B3B');
    expect(loaded.festiveRestore?.workColor).toBe(DEFAULT_BRANDING.workColor);
    expect(loaded.gymName).toBe(DEFAULT_BRANDING.gymName);
  });
});

function festiveThemeByMotion(
  id: 'christmas' | 'halloween' | 'july4' | 'newYear' | 'stPatrick' | 'valentine' | 'thanksgiving' | 'cinco',
) {
  return FESTIVE_THEMES.find((theme) => theme.id === id)?.motion;
}
