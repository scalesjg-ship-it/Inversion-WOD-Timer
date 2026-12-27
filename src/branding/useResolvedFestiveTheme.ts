import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { usePreferences } from '@/src/preferences/PreferencesProvider';

import { useBranding } from './BrandingProvider';
import { getHolidayPreview, subscribeHolidayPreview } from './holidayPreview';
import { resolveFestiveTheme } from './resolveFestive';
import type { FestiveThemeId } from './types';

function msUntilNextLocalMidnight(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
  return Math.max(1000, next.getTime() - now.getTime());
}

/** Resolved festive look for the timer and the Brand preview. */
export function useResolvedFestiveTheme(): FestiveThemeId {
  const { branding } = useBranding();
  const { preferences } = usePreferences();
  const [now, setNow] = useState(() => new Date());
  const [preview, setPreview] = useState(() => getHolidayPreview());

  useEffect(() => subscribeHolidayPreview(() => setPreview(getHolidayPreview())), []);

  useEffect(() => {
    const refresh = () => setNow(new Date());
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    const timer = setTimeout(refresh, msUntilNextLocalMidnight(new Date()));
    return () => {
      app.remove();
      clearTimeout(timer);
    };
  }, [now]);

  return resolveFestiveTheme({
    selected: branding.festiveTheme,
    holidayAnimations: preferences.holidayAnimations,
    date: now,
    preview,
  });
}
