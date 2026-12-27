export type LogoPlacement = 'watermark' | 'fullBleed' | 'corner';

/** Oswald Bold is the clock the app shipped with. Regular is Oswald Medium. */
export type ClockWeight = 'regular' | 'bold';

/** Solid is the flat field the app shipped with. */
export type BackgroundStyle = 'solid' | 'vignette' | 'edge';

/**
 * Off keeps the gym colors. Auto follows the local date and leaves the gym
 * colors alone. A holiday look swaps in its own palette until Off is chosen.
 */
export type FestiveThemeId =
  | 'off'
  | 'auto'
  | 'christmas'
  | 'halloween'
  | 'july4'
  | 'newYear'
  | 'stPatrick'
  | 'valentine'
  | 'thanksgiving'
  | 'cinco';

export interface BrandColors {
  workColor: string;
  restColor: string;
  leadInColor: string;
  warningColor: string;
  digitColor: string;
  backgroundColor: string;
  uiColor: string;
}

export interface Branding extends BrandColors {
  gymName: string;
  logoUri: string | null;
  logoPlacement: LogoPlacement;
  /** Blurs a full-bleed logo so the digits stay readable. */
  logoBlur: boolean;
  clockWeight: ClockWeight;
  backgroundStyle: BackgroundStyle;
  festiveTheme: FestiveThemeId;
  /** Gym colors saved when a festive theme was turned on. Restored by Off. */
  festiveRestore: BrandColors | null;
}

/** First-run gym name. A name already stored on the device is left as saved. */
export const DEFAULT_GYM_NAME = 'Your Gym';

/** Brand-screen control. Reset writes DEFAULT_BRANDING, including this name, and clears the logo. */
export const RESET_BRAND_LABEL = 'Reset to default';

export const RESET_BRAND_MESSAGE = `Restore the default colors and the name ${DEFAULT_GYM_NAME}, turn off any festive theme, and remove the logo from this device?`;

export const DEFAULT_BRANDING: Branding = {
  gymName: DEFAULT_GYM_NAME,
  workColor: '#FF4D2E',
  restColor: '#3DDC97',
  leadInColor: '#F5C451',
  warningColor: '#FFB020',
  digitColor: '#F4F7FB',
  backgroundColor: '#07080A',
  uiColor: '#FF4D2E',
  logoUri: null,
  logoPlacement: 'watermark',
  logoBlur: true,
  clockWeight: 'bold',
  backgroundStyle: 'solid',
  festiveTheme: 'off',
  festiveRestore: null,
};

export interface ThemePreset extends BrandColors {
  id: string;
  name: string;
}

