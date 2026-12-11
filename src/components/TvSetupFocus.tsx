import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { findNodeHandle, type Pressable } from 'react-native';

import type { TvFocusTag } from '@/src/components/TvTabFocus';
import { setupNavLinks, type SetupNavLink } from '@/src/tv/setupNav';

type Host = React.ComponentRef<typeof Pressable>;

interface TvSetupFocusApi {
  /** Down from the last stepper row. Always Start. */
  down: TvFocusTag | null;
  /** Down from a row that sits under the steppers. */
  bridgeDown: TvFocusTag | null;
  /** Up from Start. The minus button on the last stepper row. */
  lastEntry: TvFocusTag | null;
  /** Up from Save preset. The last stepper row. */
  abovePreset: TvFocusTag | null;
  startTag: TvFocusTag | null;
  startHost: Host | null;
  exitHosts: Host[];
  bindLast: (tag: TvFocusTag | null) => void;
  bindStart: (node: Host | null) => void;
  bindPreset: (node: Host | null) => void;
  bindBridge: (node: Host | null) => void;
  setExitHosts: (hosts: (Host | null)[]) => void;
  /** Registers one control's native tag for the D-pad map. */
  bindControl: (id: string, tag: TvFocusTag | null) => void;
  /** Preset buttons on the row between the form and Start, left to right. */
  setShelfIds: (ids: readonly string[]) => void;
  linked: (id: string) => boolean;
  directions: (id: string) => { up: TvFocusTag | null; down: TvFocusTag | null; left: TvFocusTag | null; right: TvFocusTag | null } | null;
}

const TvSetupFocusContext = createContext<TvSetupFocusApi | null>(null);

export function useTvSetupFocus(): TvSetupFocusApi | null {
  return useContext(TvSetupFocusContext);
}

function readTag(node: Host | null): TvFocusTag | null {
  if (!node) return null;
  try {
    const tag = findNodeHandle(node);
    return typeof tag === 'number' ? tag : null;
  } catch {
    return null;
  }
}

function publishTag(
  node: Host | null,
  setter: (updater: (current: TvFocusTag | null) => TvFocusTag | null) => void,
) {
  let tries = 0;
  const attempt = () => {
    const tag = readTag(node);
    setter((current) => (current === tag ? current : tag));
    if (node != null && tag == null && tries < 24) {
      tries += 1;
      requestAnimationFrame(attempt);
    }
  };
  attempt();
}

function sameHosts(left: Host[], right: (Host | null)[]): boolean {
  const next = right.filter((host): host is Host => host != null);
  if (left.length !== next.length) return false;
  return left.every((host, index) => host === next[index]);
}

/** Shares native focus targets between the last stepper row and Start. */
export function TvSetupFocus({
  rows = [],
  startId = 'start-timer',
  children,
}: {
  /** Form rows, top to bottom. The shelf and Start are added under them. */
  rows?: readonly (readonly string[])[];
  startId?: string;
  children: ReactNode;
}) {
  const [lastEntry, setLastEntry] = useState<TvFocusTag | null>(null);
  const [startTag, setStartTag] = useState<TvFocusTag | null>(null);
  const [startHost, setStartHost] = useState<Host | null>(null);
  const [presetTag, setPresetTag] = useState<TvFocusTag | null>(null);
  const [exitHosts, setExitHostsState] = useState<Host[]>([]);
  const [controlTags, setControlTags] = useState<Record<string, TvFocusTag | null>>({});
  const [shelfIds, setShelfIdsState] = useState<string[]>(['save-preset']);

  const bindLast = useCallback((tag: TvFocusTag | null) => {
    setLastEntry((current) => (current === tag ? current : tag));
  }, []);
  const bindStart = useCallback((node: Host | null) => {
    setStartHost(node);
    publishTag(node, setStartTag);
  }, []);
  const bindPreset = useCallback((node: Host | null) => {
    publishTag(node, setPresetTag);
  }, []);
  const bindBridge = useCallback((node: Host | null) => {
    void node;
  }, []);
  const setExitHosts = useCallback((hosts: (Host | null)[]) => {
    setExitHostsState((current) => (sameHosts(current, hosts) ? current : hosts.filter((host): host is Host => host != null)));
  }, []);
  const bindControl = useCallback((id: string, tag: TvFocusTag | null) => {
    setControlTags((current) => {
      if (current[id] === tag) return current;
      if (tag == null && !(id in current)) return current;
      return { ...current, [id]: tag };
    });
  }, []);
  const setShelfIds = useCallback((ids: readonly string[]) => {
    const next = ids.filter((id) => id.length > 0);
    setShelfIdsState((current) => (current.join('|') === next.join('|') ? current : next));
  }, []);
  const links = useMemo(
    () => setupNavLinks([['setup-back'], ...rows, shelfIds.length > 0 ? shelfIds : ['save-preset'], [startId]]),
    [rows, shelfIds, startId],
  );
  const linked = useCallback((id: string) => links[id] != null, [links]);
  const directions = useCallback(
    (id: string) => {
      const link: SetupNavLink | undefined = links[id];
      if (!link) return null;
      const tag = (target: string) => controlTags[target] ?? null;
      return { up: tag(link.up), down: tag(link.down), left: tag(link.left), right: tag(link.right) };
    },
    [controlTags, links],
  );

  const api = useMemo<TvSetupFocusApi>(
    () => ({
      down: startTag,
      bridgeDown: startTag,
      lastEntry,
      abovePreset: lastEntry ?? presetTag,
      startTag,
      startHost,
      exitHosts,
      bindLast,
      bindStart,
      bindPreset,
      bindBridge,
      setExitHosts,
      bindControl,
      setShelfIds,
      linked,
      directions,
    }),
    [
      bindBridge,
      bindControl,
      bindLast,
      bindPreset,
      bindStart,
      directions,
      exitHosts,
      lastEntry,
      linked,
      presetTag,
      setExitHosts,
      setShelfIds,
      startHost,
      startTag,
    ],
  );

  return <TvSetupFocusContext.Provider value={api}>{children}</TvSetupFocusContext.Provider>;
}

export interface SetupDirections {
  up: TvFocusTag | null;
  down: TvFocusTag | null;
  left: TvFocusTag | null;
  right: TvFocusTag | null;
}

/** Binds one setup control into the D-pad map. Null when this screen has no map for `id`. */
export function useSetupControl(id: string | null, tag: TvFocusTag | null): SetupDirections | null {
  const setup = useTvSetupFocus();
  const bind = setup?.bindControl;
  const known = id != null && setup?.linked(id) === true;
  useEffect(() => {
    if (!bind || !id || !known) return undefined;
    bind(id, tag);
    return () => bind(id, null);
  }, [bind, id, known, tag]);
  if (!setup || !id || !known) return null;
  return setup.directions(id);
}
