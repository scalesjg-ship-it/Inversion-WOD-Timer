import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { createReadyGate } from '../storage/readyGate';
import { DEFAULT_PREFERENCES, loadPreferences, sanitizePreferences, savePreferences, type AppPreferences } from './storage';

interface PreferencesContextValue {
  preferences: AppPreferences;
  ready: boolean;
  saveError: string | null;
  update: (patch: Partial<AppPreferences>) => Promise<void>;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [ready, setReady] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const preferencesRef = useRef(preferences);
  const gate = useRef(createReadyGate());

  useEffect(() => {
    preferencesRef.current = preferences;
  }, [preferences]);

  useEffect(() => {
    let cancelled = false;
    void loadPreferences()
      .then((loaded) => {
        if (cancelled) return;
        preferencesRef.current = loaded;
        setPreferences(loaded);
        setReady(true);
        gate.current.open();
      })
      .catch(() => {
        if (cancelled) return;
        setReady(true);
        gate.current.open();
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const update = useCallback(async (patch: Partial<AppPreferences>) => {
    await gate.current.run(async () => {
      const next = sanitizePreferences({ ...preferencesRef.current, ...patch });
      preferencesRef.current = next;
      setPreferences(next);
      try {
        await savePreferences(next);
        setSaveError(null);
      } catch {
        setSaveError('Settings could not be saved on this device.');
      }
    });
  }, []);

  const value = useMemo(() => ({ preferences, ready, saveError, update }), [preferences, ready, saveError, update]);

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const value = useContext(PreferencesContext);
  if (!value) {
    throw new Error('usePreferences must be used within PreferencesProvider');
  }
  return value;
}
