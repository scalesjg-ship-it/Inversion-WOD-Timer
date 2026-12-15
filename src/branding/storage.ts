import AsyncStorage from '@react-native-async-storage/async-storage';

import { readDocument, writeDocument } from '../storage/documents';
import { brandingWithoutLogo } from '../storage/durable';
import { normalizeHex } from './color';
import { festiveThemeId, sanitizeFestiveRestore } from './festive';
import {
  DEFAULT_BRANDING,
  type BackgroundStyle,
  type BrandColors,
  type Branding,
  type ClockWeight,
  type LogoPlacement,
} from './types';

/** Saved branding. The key stays put so a gym name already on the device is not dropped. */
export const BRANDING_STORAGE_KEY = 'americana.branding.v1';
/** The logo image, kept off the colour document so a colour change does not rewrite it. */
export const BRANDING_LOGO_KEY = 'americana.branding.logo.v1';

function placement(value: unknown): LogoPlacement {
  if (value === 'watermark' || value === 'fullBleed' || value === 'corner') return value;
  return DEFAULT_BRANDING.logoPlacement;
}

function clockWeight(value: unknown): ClockWeight {
  if (value === 'regular' || value === 'bold') return value;
  return DEFAULT_BRANDING.clockWeight;
}

function backgroundStyle(value: unknown): BackgroundStyle {
  if (value === 'solid' || value === 'vignette' || value === 'edge') return value;
  return DEFAULT_BRANDING.backgroundStyle;
}

function colorField(value: unknown, fallback: string): string {
  return typeof value === 'string' ? normalizeHex(value) ?? fallback : fallback;
}

export function sanitizeBranding(value: unknown): Branding {
  const raw = value && typeof value === 'object' ? (value as Partial<Branding> & { primaryColor?: string; accentColor?: string }) : {};
  const gymName = typeof raw.gymName === 'string' ? raw.gymName.trim().slice(0, 48) : '';
  const colors: BrandColors = {
    workColor: colorField(raw.workColor ?? raw.primaryColor, DEFAULT_BRANDING.workColor),
    restColor: colorField(raw.restColor ?? raw.accentColor, DEFAULT_BRANDING.restColor),
    leadInColor: colorField(raw.leadInColor, DEFAULT_BRANDING.leadInColor),
    warningColor: colorField(raw.warningColor, DEFAULT_BRANDING.warningColor),
    digitColor: colorField(raw.digitColor, DEFAULT_BRANDING.digitColor),
    backgroundColor: colorField(raw.backgroundColor, DEFAULT_BRANDING.backgroundColor),
    uiColor: colorField(raw.uiColor ?? raw.primaryColor, DEFAULT_BRANDING.uiColor),
  };
  return {
    gymName: gymName || DEFAULT_BRANDING.gymName,
    ...colors,
    logoUri: typeof raw.logoUri === 'string' && raw.logoUri.length > 0 ? raw.logoUri : null,
    logoPlacement: placement(raw.logoPlacement),
    logoBlur: raw.logoBlur !== false,
    clockWeight: clockWeight(raw.clockWeight),
    backgroundStyle: backgroundStyle(raw.backgroundStyle),
    festiveTheme: festiveThemeId(raw.festiveTheme),
    festiveRestore: sanitizeFestiveRestore(raw.festiveRestore),
  };
}

export async function loadBranding(): Promise<Branding> {
  try {
    const raw = await readDocument(BRANDING_STORAGE_KEY, brandingWithoutLogo);
    const logo = await AsyncStorage.getItem(BRANDING_LOGO_KEY);
    const logoUri = logo && logo.length > 0 ? logo : null;
    if (!raw) return logoUri ? { ...DEFAULT_BRANDING, logoUri } : DEFAULT_BRANDING;
    const branding = sanitizeBranding(JSON.parse(raw) as unknown);
    return logoUri ? { ...branding, logoUri } : branding;
  } catch {
    return DEFAULT_BRANDING;
  }
}

export async function saveBranding(branding: Branding): Promise<void> {
  const clean = sanitizeBranding(branding);
  if (clean.logoUri) await AsyncStorage.setItem(BRANDING_LOGO_KEY, clean.logoUri);
  else await AsyncStorage.removeItem(BRANDING_LOGO_KEY);
  await writeDocument(
    BRANDING_STORAGE_KEY,
    JSON.stringify({ ...clean, logoUri: null }),
    brandingWithoutLogo,
  );
}
