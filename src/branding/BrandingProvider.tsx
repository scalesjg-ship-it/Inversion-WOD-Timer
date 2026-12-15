import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { createReadyGate } from '../storage/readyGate';
import { persistLogo } from './persistLogo';
import { loadBranding, sanitizeBranding, saveBranding } from './storage';
import { DEFAULT_BRANDING, type Branding } from './types';

interface BrandingContextValue {
  branding: Branding;
  ready: boolean;
  saveError: string | null;
  update: (patch: Partial<Branding>) => Promise<void>;
  reset: () => Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue | null>(null);

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [branding, setBranding] = useState<Branding>(DEFAULT_BRANDING);
  const [ready, setReady] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const brandingRef = useRef(branding);
  const gate = useRef(createReadyGate());

  useEffect(() => {
    brandingRef.current = branding;
  }, [branding]);

  useEffect(() => {
    let cancelled = false;
    void loadBranding()
      .then(async (loaded) => {
        if (cancelled) return;
        let next = loaded;
        if (loaded.logoUri) {
          try {
            const logoUri = await persistLogo(loaded.logoUri);
            if (logoUri !== loaded.logoUri) {
              next = sanitizeBranding({ ...loaded, logoUri });
              await saveBranding(next);
            }
          } catch {
            next = loaded;
          }
        }
        if (cancelled) return;
        brandingRef.current = next;
        setBranding(next);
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

  const persist = useCallback(async (next: Branding | ((current: Branding) => Branding)) => {
    await gate.current.run(async () => {
      const resolved = typeof next === 'function' ? next(brandingRef.current) : next;
      const clean = sanitizeBranding(resolved);
      brandingRef.current = clean;
      setBranding(clean);
      try {
        await saveBranding(clean);
        setSaveError(null);
      } catch {
        setSaveError('Settings could not be saved on this device.');
      }
    });
  }, []);

  const update = useCallback(
    async (patch: Partial<Branding>) => {
      await persist((current) => ({ ...current, ...patch }));
    },
    [persist],
  );

  const reset = useCallback(async () => {
    await persist(DEFAULT_BRANDING);
  }, [persist]);

  const value = useMemo(
    () => ({ branding, ready, saveError, update, reset }),
    [branding, ready, saveError, update, reset],
  );

  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
}

export function useBranding(): BrandingContextValue {
  const value = useContext(BrandingContext);
  if (!value) {
    throw new Error('useBranding must be used within BrandingProvider');
  }
  return value;
}
