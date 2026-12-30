import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import type { TvFocusTag } from '@/src/components/TvTabFocus';

interface UpdateBannerFocusApi {
  /** Later button tag while the banner is on screen. Null when it is hidden. */
  laterTag: TvFocusTag | null;
  setLaterTag: (tag: TvFocusTag | null) => void;
}

const UpdateBannerFocusContext = createContext<UpdateBannerFocusApi | null>(null);

export function UpdateBannerFocusProvider({ children }: { children: ReactNode }) {
  const [laterTag, setLaterTag] = useState<TvFocusTag | null>(null);
  const api = useMemo(() => ({ laterTag, setLaterTag }), [laterTag]);
  return <UpdateBannerFocusContext.Provider value={api}>{children}</UpdateBannerFocusContext.Provider>;
}

/** Tag Down should use when a last-row control would otherwise stay put. */
export function useUpdateBannerLaterTag(): TvFocusTag | null {
  return useContext(UpdateBannerFocusContext)?.laterTag ?? null;
}

export function usePublishUpdateBannerLaterTag(): (tag: TvFocusTag | null) => void {
  return useContext(UpdateBannerFocusContext)?.setLaterTag ?? (() => {});
}
