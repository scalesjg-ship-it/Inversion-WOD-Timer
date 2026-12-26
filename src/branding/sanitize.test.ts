import { describe, expect, it } from 'vitest';

import { sanitizeBranding } from './storage';

describe('saved gym branding', () => {
  it('keeps any gym name and logo and defaults placement to the watermark', () => {
    const logo = 'data:image/png;base64,AAAA';
    const saved = sanitizeBranding({
      gymName: 'Northside Boxing',
      logoUri: logo,
    });
    expect(saved.gymName).toBe('Northside Boxing');
    expect(saved.logoUri).toBe(logo);
    expect(saved.logoPlacement).toBe('watermark');
    expect(saved.workColor).toBe('#FF4D2E');
    expect(saved.backgroundColor).toBe('#07080A');
    expect(saved.clockWeight).toBe('bold');
    expect(saved.backgroundStyle).toBe('solid');
    expect(saved.festiveTheme).toBe('off');
    expect(saved.festiveRestore).toBeNull();
  });

  it('keeps a saved clock weight and background style and ignores unknown ones', () => {
    const saved = sanitizeBranding({ clockWeight: 'regular', backgroundStyle: 'vignette' });
    expect(saved.clockWeight).toBe('regular');
    expect(saved.backgroundStyle).toBe('vignette');
    const ignored = sanitizeBranding({ clockWeight: 'thin', backgroundStyle: 'gradient' });
    expect(ignored.clockWeight).toBe('bold');
    expect(ignored.backgroundStyle).toBe('solid');
  });

  it('uses Your Gym when a saved record has no gym name', () => {
    expect(sanitizeBranding({}).gymName).toBe('Your Gym');
    expect(sanitizeBranding({ gymName: '   ' }).gymName).toBe('Your Gym');
    expect(sanitizeBranding({ gymName: 12 }).gymName).toBe('Your Gym');
  });

  it('reads older work and rest colors and fills the newer roles', () => {
    const saved = sanitizeBranding({
      primaryColor: '#112233',
      accentColor: '#ABCDEF',
    });
    expect(saved.workColor).toBe('#112233');
    expect(saved.restColor).toBe('#ABCDEF');
    expect(saved.uiColor).toBe('#112233');
    expect(saved.leadInColor).toBe('#F5C451');
    expect(saved.warningColor).toBe('#FFB020');
    expect(saved.digitColor).toBe('#F4F7FB');
  });
});
