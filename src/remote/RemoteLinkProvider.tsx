import { router, usePathname } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { File, Paths } from 'expo-file-system';

import { useBranding } from '@/src/branding/BrandingProvider';
import { prepareLogo } from '@/src/branding/logo';
import { unlockAudio } from '@/src/audio/sounds';
import { useTimerSession } from '@/src/session/TimerSession';
import { defaultConfig } from '@/src/timer/presets';
import { loadPresets } from '@/src/timer/presetStorage';
import type { TimerConfig, TimerSnapshot } from '@/src/timer/types';
import { watchDirectLinkEnabled, watchLinkEnabled } from '@/src/watch/gate';

import { resolveRemotePreset } from './presets';
import { useRemoteLink, type RemoteTimerBinding } from './useRemoteLink';

const IDLE_SNAPSHOT: TimerSnapshot = {
  phase: 'idle',
  round: 0,
  totalRounds: 1,
  displayMs: 0,
  remainingInPhaseMs: 0,
  elapsedInPhaseMs: 0,
  warningActive: false,
  running: false,
  paused: false,
  totalElapsedMs: 0,
  segmentIndex: -1,
};

const IDLE_CONFIG: TimerConfig = defaultConfig('forTime');

type RemoteLinkValue = ReturnType<typeof useRemoteLink> & {
  /** Any TV. Phones can pair. */
  enabled: boolean;
  /** Any TV. The Apple Watch can pair with a 6-digit code, or the Apple TV direct link. */
  appleWatch: boolean;
};

const RemoteLinkContext = createContext<RemoteLinkValue | null>(null);

/**
 * The remote hub stays mounted for the whole TV session. Pairing lives on
 * Settings, the timer screen lends its clock, and a phone can start a preset
 * from any screen.
 */
export function RemoteLinkProvider({ children }: { children: ReactNode }) {
  const tv = Platform.isTV === true;
  const appleWatch = watchLinkEnabled({ os: Platform.OS, tv });
  const appleTv = watchDirectLinkEnabled({ os: Platform.OS, tv });
  const { branding, update } = useBranding();
  const tvNameRef = useRef(branding.gymName);
  useEffect(() => {
    tvNameRef.current = branding.gymName;
  }, [branding.gymName]);
  const { setSession } = useTimerSession();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  const onPreset = useCallback(
    async (presetId: string) => {
      const resolved = resolveRemotePreset(presetId, await loadPresets());
      if (!resolved) return false;
      unlockAudio();
      // A new session remounts an open timer screen, so the preset replaces
      // the clock on screen instead of stacking a second timer.
      setSession({ config: resolved.config, label: resolved.label });
      if (pathRef.current !== '/timer') router.push('/timer');
      return true;
    },
    [setSession],
  );

  const link = useRemoteLink({
    tv,
    appleTv,
    idleSnapshot: IDLE_SNAPSHOT,
    idleConfig: IDLE_CONFIG,
    onPreset,
    loadPresets,
    tvName: () => tvNameRef.current,
    onBrand: async (patch) => {
      if (patch.gymName) await update({ gymName: patch.gymName });
      if (patch.logoBytes && patch.mime) {
        const file = new File(Paths.cache, `americana-remote-logo.${patch.mime === 'png' ? 'png' : 'jpg'}`);
        file.create({ overwrite: true });
        await file.write(patch.logoBytes);
        try {
          const logoUri = await prepareLogo(file.uri);
          await update({ logoUri });
        } finally {
          if (file.exists) file.delete();
        }
      }
    },
  });
  const latest = useRef(link);
  useEffect(() => {
    latest.current = link;
  }, [link]);
  const stable = useMemo(
    () => ({
      bindTimer: (live: RemoteTimerBinding | null) => latest.current.bindTimer(live),
      publishNow: () => latest.current.publishNow(),
    }),
    [],
  );

  const value = useMemo<RemoteLinkValue>(
    () => ({
      ...link,
      enabled: tv,
      appleWatch,
      bindTimer: stable.bindTimer,
      publishNow: stable.publishNow,
    }),
    [appleWatch, link, stable, tv],
  );

  return <RemoteLinkContext.Provider value={value}>{children}</RemoteLinkContext.Provider>;
}

export function useRemoteLinkContext(): RemoteLinkValue {
  const value = useContext(RemoteLinkContext);
  if (!value) {
    throw new Error('useRemoteLinkContext must be used within RemoteLinkProvider');
  }
  return value;
}
