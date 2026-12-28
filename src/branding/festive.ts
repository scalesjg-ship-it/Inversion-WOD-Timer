import { contrastRatio, normalizeHex } from './color';
import type { BrandColors, Branding, FestiveThemeId } from './types';

export type { FestiveThemeId };

export type FestiveMotion = 'none' | 'fall' | 'float' | 'twinkle' | 'fly' | 'fireworks';
export type FestiveShape =
  | 'dot'
  | 'rect'
  | 'star'
  | 'clover'
  | 'heart'
  | 'ghost'
  | 'bat'
  | 'leaf'
  | 'flake'
  | 'tree'
  | 'present'
  | 'pumpkin'
  | 'turkey'
  | 'pie'
  | 'flag'
  | 'confetti'
  | 'champagne'
  | 'clock'
  | 'pot'
  | 'hat'
  | 'cupid'
  | 'papel'
  | 'maraca'
  | 'sombrero';

export type FestiveFlyoverId =
  | 'santaSleigh'
  | 'witchBroom'
  | 'turkey'
  | 'eagle'
  | 'yearSparkle'
  | 'rainbow'
  | 'cupid'
  | 'sombrero';

export interface FestiveTheme {
  id: FestiveThemeId;
  name: string;
  colors: BrandColors | null;
  motion: FestiveMotion;
  shapes: readonly FestiveShape[];
  particleColors: readonly string[];
  /** Occasional large character that crosses the screen. Null for Off and Auto. */
  flyover: FestiveFlyoverId | null;
}

/** Marks that read as holiday characters rather than plain specks. */
export const FESTIVE_CHARACTER_SHAPES: readonly FestiveShape[] = [
  'star',
  'clover',
  'heart',
  'ghost',
  'bat',
  'leaf',
  'flake',
  'tree',
  'present',
  'pumpkin',
  'turkey',
  'pie',
  'flag',
  'confetti',
  'champagne',
  'clock',
  'pot',
  'hat',
  'cupid',
  'papel',
  'maraca',
  'sombrero',
];

export interface FestiveParticle {
  key: string;
  x: number;
  y: number;
  size: number;
  delay: number;
  duration: number;
  drift: number;
  opacity: number;
  color: string;
  shape: FestiveShape;
}

/** Soft enough that a watermark logo and the clock digits stay in front. */
export const FESTIVE_PARTICLE_OPACITY = 0.22;
export const FESTIVE_PARTICLE_COUNT = 14;
export const FESTIVE_DIGIT_CONTRAST = 4.5;
/** Flyovers are larger than particles, so they stay fainter than the clock. */
export const FESTIVE_FLYOVER_OPACITY = 0.18;

/**
 * Timer backdrop order. Festive accents sit behind the gym logo, the vignette,
 * and the yellow warning / red rest wash, so those stay readable.
 */
export const TIMER_BACKDROP_LAYERS = ['background', 'festive', 'logo', 'vignette', 'wash', 'clock'] as const;

export type TimerBackdropLayer = (typeof TIMER_BACKDROP_LAYERS)[number];

const OFF_COLORS: BrandColors | null = null;

export const FESTIVE_THEMES: readonly FestiveTheme[] = [
  {
    id: 'off',
    name: 'Off',
    colors: OFF_COLORS,
    motion: 'none',
    shapes: [],
    particleColors: [],
    flyover: null,
  },
  {
    id: 'auto',
    name: 'Auto (by date)',
    colors: OFF_COLORS,
    motion: 'none',
    shapes: [],
    particleColors: [],
    flyover: null,
  },
  {
    id: 'christmas',
    name: 'Christmas',
    colors: {
      workColor: '#E23B3B',
      restColor: '#2FBF71',
      leadInColor: '#E4C36A',
      warningColor: '#FFB020',
      digitColor: '#F8F1DE',
      backgroundColor: '#0B1410',
      uiColor: '#E4C36A',
    },
    motion: 'fall',
    shapes: ['flake', 'tree', 'present'],
    particleColors: ['#F4F7FB', '#E8EEF6', '#2FBF71', '#E23B3B'],
    flyover: 'santaSleigh',
  },
  {
    id: 'halloween',
    name: 'Halloween',
    colors: {
      workColor: '#FF8A2A',
      restColor: '#B07CFF',
      leadInColor: '#F5C451',
      warningColor: '#FFB020',
      digitColor: '#F8F1FF',
      backgroundColor: '#120814',
      uiColor: '#FF8A2A',
    },
    motion: 'fly',
    shapes: ['ghost', 'bat', 'pumpkin'],
    particleColors: ['#F4F7FB', '#FF8A2A', '#C084FC'],
    flyover: 'witchBroom',
  },
  {
    id: 'july4',
    name: '4th of July',
    colors: {
      workColor: '#FF4D5A',
      restColor: '#6AA6FF',
      leadInColor: '#F4F7FB',
      warningColor: '#FFD23F',
      digitColor: '#F4F7FB',
      backgroundColor: '#0B1D36',
      uiColor: '#FF4D5A',
    },
    motion: 'fireworks',
    shapes: ['star', 'flag'],
    particleColors: ['#FF4D5A', '#F4F7FB', '#6AA6FF'],
    flyover: 'eagle',
  },
  {
    id: 'newYear',
    name: "New Year's",
    colors: {
      workColor: '#E8C872',
      restColor: '#F4E4C1',
      leadInColor: '#FFF4D6',
      warningColor: '#FFD23F',
      digitColor: '#FFF8E7',
      backgroundColor: '#0C0A08',
      uiColor: '#E8C872',
    },
    motion: 'fireworks',
    shapes: ['star', 'confetti', 'champagne', 'clock'],
    particleColors: ['#E8C872', '#FFF4D6', '#F4E4C1', '#F4F7FB'],
    flyover: 'yearSparkle',
  },
  {
    id: 'stPatrick',
    name: "St. Patrick's",
    colors: {
      workColor: '#3DDC84',
      restColor: '#E4C36A',
      leadInColor: '#F4F7FB',
      warningColor: '#FFB020',
      digitColor: '#F3FFE8',
      backgroundColor: '#07140C',
      uiColor: '#3DDC84',
    },
    motion: 'float',
    shapes: ['clover', 'hat', 'pot'],
    particleColors: ['#3DDC84', '#E4C36A', '#8DFF78'],
    flyover: 'rainbow',
  },
  {
    id: 'valentine',
    name: "Valentine's Day",
    colors: {
      workColor: '#FF5A8A',
      restColor: '#FFB3C7',
      leadInColor: '#F4F7FB',
      warningColor: '#FFB020',
      digitColor: '#FFF0F4',
      backgroundColor: '#14080C',
      uiColor: '#FF5A8A',
    },
    motion: 'float',
    shapes: ['heart', 'cupid'],
    particleColors: ['#FF5A8A', '#FFB3C7', '#F4F7FB'],
    flyover: 'cupid',
  },
  {
    id: 'thanksgiving',
    name: 'Thanksgiving',
    colors: {
      workColor: '#E08A2A',
      restColor: '#C45C26',
      leadInColor: '#E4C36A',
      warningColor: '#FFB020',
      digitColor: '#F8F1DE',
      backgroundColor: '#140E08',
      uiColor: '#E08A2A',
    },
    motion: 'fall',
    shapes: ['leaf', 'turkey', 'pumpkin', 'pie'],
    particleColors: ['#E08A2A', '#C45C26', '#E4C36A', '#8B4518'],
    flyover: 'turkey',
  },
  {
    id: 'cinco',
    name: 'Cinco de Mayo',
    colors: {
      workColor: '#2FBF71',
      restColor: '#FF4D5A',
      leadInColor: '#F4F7FB',
      warningColor: '#FFB020',
      digitColor: '#F4F7FB',
      backgroundColor: '#0A140E',
      uiColor: '#2FBF71',
    },
    motion: 'fall',
    shapes: ['papel', 'maraca', 'sombrero'],
    particleColors: ['#2FBF71', '#F4F7FB', '#FF4D5A', '#F5C451'],
    flyover: 'sombrero',
  },
];

export const FESTIVE_CHOICE_IDS = FESTIVE_THEMES.map((theme) => festiveChoiceId(theme.id));

const COLOR_KEYS: (keyof BrandColors)[] = [
  'workColor',
  'restColor',
  'leadInColor',
  'warningColor',
  'digitColor',
  'backgroundColor',
  'uiColor',
];

export function festiveChoiceId(id: FestiveThemeId): string {
  return `festive-${id}`;
}

export function isFestiveThemeId(value: unknown): value is FestiveThemeId {
  return FESTIVE_THEMES.some((theme) => theme.id === value);
}

export function festiveThemeById(id: unknown): FestiveTheme {
  const found = FESTIVE_THEMES.find((theme) => theme.id === id);
  if (found) return found;
  return {
    id: 'off',
    name: 'Off',
    colors: null,
    motion: 'none',
    shapes: [],
    particleColors: [],
    flyover: null,
  };
}

export function festiveThemeId(value: unknown): FestiveThemeId {
  return isFestiveThemeId(value) ? value : 'off';
}

export function brandColorsOf(branding: BrandColors): BrandColors {
  return {
    workColor: branding.workColor,
    restColor: branding.restColor,
    leadInColor: branding.leadInColor,
    warningColor: branding.warningColor,
    digitColor: branding.digitColor,
    backgroundColor: branding.backgroundColor,
    uiColor: branding.uiColor,
  };
}

export function sanitizeFestiveRestore(value: unknown): BrandColors | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<BrandColors>;
  const colors: BrandColors = {
    workColor: hexOrEmpty(raw.workColor),
    restColor: hexOrEmpty(raw.restColor),
    leadInColor: hexOrEmpty(raw.leadInColor),
    warningColor: hexOrEmpty(raw.warningColor),
    digitColor: hexOrEmpty(raw.digitColor),
    backgroundColor: hexOrEmpty(raw.backgroundColor),
    uiColor: hexOrEmpty(raw.uiColor),
  };
  if (COLOR_KEYS.some((key) => colors[key].length === 0)) return null;
  return colors;
}

function hexOrEmpty(value: unknown): string {
  return typeof value === 'string' ? normalizeHex(value) ?? '' : '';
}

function restoreGymColors(branding: Branding): Partial<Branding> {
  return branding.festiveRestore ?? {};
}

/**
 * Turns a holiday look on or off. Off and Auto restore the gym colors saved
 * when the first holiday was chosen. Auto then follows the local date without
 * swapping the palette. Switching holidays keeps that saved set.
 */
export function festiveThemePatch(branding: Branding, next: FestiveThemeId): Partial<Branding> {
  const theme = festiveThemeById(next);
  switch (theme.id) {
    case 'off':
      return {
        festiveTheme: 'off',
        festiveRestore: null,
        ...restoreGymColors(branding),
      };
    case 'auto':
      return {
        festiveTheme: 'auto',
        festiveRestore: null,
        ...restoreGymColors(branding),
      };
    case 'christmas':
    case 'halloween':
    case 'july4':
    case 'newYear':
    case 'stPatrick':
    case 'valentine':
    case 'thanksgiving':
    case 'cinco': {
      const restore =
        branding.festiveTheme === 'off' || branding.festiveTheme === 'auto' || !branding.festiveRestore
          ? brandColorsOf(branding)
          : branding.festiveRestore;
      return {
        festiveTheme: theme.id,
        festiveRestore: restore,
        ...(theme.colors ?? {}),
      };
    }
    default: {
      const unexpected: never = theme.id;
      return unexpected;
    }
  }
}

/** Palettes and templates are gym looks. They leave holiday mode and keep the new colors. */
export function gymLookPatch(patch: Partial<Branding>): Partial<Branding> {
  return {
    ...patch,
    festiveTheme: 'off',
    festiveRestore: null,
  };
}

export function festiveParticles(themeId: FestiveThemeId, width: number, height: number): FestiveParticle[] {
  const theme = festiveThemeById(themeId);
  if (theme.motion === 'none' || width <= 0 || height <= 0 || theme.particleColors.length === 0) return [];
  const count = FESTIVE_PARTICLE_COUNT;
  return Array.from({ length: count }, (_, index) => {
    const seed = hash(`${theme.id}:${index}`);
    const shape = theme.shapes[index % theme.shapes.length] ?? 'dot';
    const color = theme.particleColors[index % theme.particleColors.length] ?? '#F4F7FB';
    const fly = theme.motion === 'fly';
    const burst = theme.motion === 'fireworks';
    const character = isFestiveCharacterShape(shape);
    return {
      key: `${theme.id}-${index}`,
      x: ((seed % 1000) / 1000) * Math.max(1, width - 12),
      y: ((((seed >>> 3) % 1000) / 1000) * Math.max(1, height - 12)),
      size: fly ? 26 + (seed % 12) : burst ? 12 + (seed % 8) : character ? 12 + (seed % 8) : 5 + (seed % 6),
      delay: (seed % 2400) / 1000,
      duration: fly ? 11 + (seed % 6) : burst ? 2.4 + (seed % 3) : 9 + (seed % 7),
      drift: ((seed % 17) - 8) * 2,
      opacity: FESTIVE_PARTICLE_OPACITY * (0.7 + ((seed % 30) / 100)),
      color,
      shape,
    };
  });
}

export function festiveDigitContrast(theme: FestiveTheme): number | null {
  if (!theme.colors) return null;
  return contrastRatio(theme.colors.digitColor, theme.colors.backgroundColor);
}

export function layerIndex(layer: TimerBackdropLayer): number {
  return TIMER_BACKDROP_LAYERS.indexOf(layer);
}

export function festiveSitsBehindLogoAndWash(): boolean {
  return layerIndex('festive') < layerIndex('logo') && layerIndex('logo') < layerIndex('wash') && layerIndex('wash') < layerIndex('clock');
}

export function isFestiveCharacterShape(shape: FestiveShape): boolean {
  return FESTIVE_CHARACTER_SHAPES.some((item) => item === shape);
}

export function festiveHolidayThemes(): FestiveTheme[] {
  return FESTIVE_THEMES.filter((theme) => theme.id !== 'off' && theme.id !== 'auto');
}

export function festiveThemeHasCharacterAndFlyover(theme: FestiveTheme): boolean {
  return theme.flyover !== null && theme.shapes.some((shape) => isFestiveCharacterShape(shape));
}

function hash(value: string): number {
  let next = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    next ^= value.charCodeAt(index);
    next = Math.imul(next, 16777619);
  }
  return next >>> 0;
}
