import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactElement } from 'react';
import {
  BackHandler,
  findNodeHandle,
  Platform,

  ScrollView,
  StyleSheet,
  Text,
  TVEventControl,
  TVFocusGuideView,
  useWindowDimensions,
  View,
} from 'react-native';
import { useTVEventHandler } from '@/src/tv/tvEvents';

import { BrandLogo } from '@/src/components/BrandLogo';
import { committedGymName, gymNameDraftToSave, GYM_NAME_SAVE_MS } from '@/src/branding/gymNameDraft';
import { FESTIVE_THEMES, festiveThemePatch, gymLookPatch } from '@/src/branding/festive';
import { HOLIDAY_WINDOWS } from '@/src/branding/holidayCalendar';
import { holidayPreviewEnabled, setHolidayPreview } from '@/src/branding/holidayPreview';
import { festivePickerSelection } from '@/src/branding/resolveFestive';
import { useHolidayPreview } from '@/src/branding/useHolidayPreview';
import { BRAND_TEMPLATES, COLOR_PALETTES, paletteColors, paletteMatches, templateMatches, templatePatch } from '@/src/branding/palettes';
import { RESET_BRAND_LABEL, type BackgroundStyle, type Branding, type ClockWeight, type LogoPlacement } from '@/src/branding/types';
import { QrMark } from '@/src/branding/lan/QrMark';
import { TvLogoTransfer } from '@/src/branding/lan/TvLogoTransfer';
import { ColorPicker } from '@/src/components/ColorPicker';
import { TvBeatSection } from '@/src/components/TvBeatSection';
import { TvFocusPressable, TvTextField } from '@/src/components/TvFocus';
import { requestTvFocus, useTvTabFocus, type TvFocusTag } from '@/src/components/TvTabFocus';
import { TvLogoUrl } from '@/src/components/TvLogoUrl';
import { TvToggle } from '@/src/components/ui';
import { usePreferences } from '@/src/preferences/PreferencesProvider';
import { chrome } from '@/src/theme/chrome';
import { formatPairingCode } from '@/src/remote/relay/pairing';
import { scrollOffsetForFocus } from '@/src/tv/scroll';
import { tvFocusGutter, tvScaled } from '@/src/tv/layout';
import { acceptRemotePress } from '@/src/tv/keyAction';
import {
  settingsAction,
  settingsBackTab,
  settingsCategoryRows,
  settingsColorToggleId,
  settingsColumnGap,
  settingsDetailBottomPadding,
  settingsDetailContentWidth,
  settingsDetailInset,
  settingsDetailTestId,
  settingsItemWidth,
  ignoreSettingsLeft,
  REMOTE_PAIRING_STOP_MS,
  SETTINGS_LEFT_RETURN_MS,
  settingsNeighbor,
  shouldStopRemotePairing,
  phoneUnpairId,
  TV_SETTINGS_CATEGORIES,
  tvSettingsMetrics,
  visibleSettingsCategories,
  type SettingsCategoryId,
  type SettingsNeighbor,
  type SettingsPlace,
  type SettingsRow,
} from '@/src/tv/settingsLayout';
import { TV_TAB_ROUTES } from '@/src/tv/tabFocus';

const Guide = TVFocusGuideView ?? View;
/** react-native-web has no TV event hook. The preview still has to lay out the pane. */
const useTvRemote = typeof useTVEventHandler === 'function' ? useTVEventHandler : () => {};

const PLACEMENTS: { id: LogoPlacement; label: string }[] = [
  { id: 'watermark', label: 'Watermark' },
  { id: 'fullBleed', label: 'Full bleed' },
  { id: 'corner', label: 'Corner' },
];

const BACKGROUNDS: { id: BackgroundStyle; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'vignette', label: 'Vignette' },
  { id: 'edge', label: 'Edge' },
];

const CLOCKS: { id: ClockWeight; label: string }[] = [
  { id: 'bold', label: 'Bold' },
  { id: 'regular', label: 'Regular' },
];

const COLOR_FIELDS = [
  ['Work', 'color-work', 'workColor'],
  ['Rest', 'color-rest', 'restColor'],
  ['Lead-in', 'color-lead', 'leadInColor'],
  ['Warning', 'color-warning', 'warningColor'],
  ['Digits', 'color-digits', 'digitColor'],
  ['Background', 'color-background', 'backgroundColor'],
  ['Accent', 'color-ui', 'uiColor'],
] as const;

const SETTINGS_TAB = TV_TAB_ROUTES.findIndex((tab) => tab.testID === 'tab-settings');

function readHostTag(node: unknown): TvFocusTag | null {
  if (!node || (typeof node !== 'object' && typeof node !== 'function')) return null;
  try {
    const tag = findNodeHandle(node as never);
    return typeof tag === 'number' ? tag : null;
  } catch {
    return null;
  }
}

export interface TvWatchPane {
  message: string | null;
  code: string | null;
  offerUnpair: boolean;
  onPresent: () => void;
  onRefresh: () => void;
  onUnpair: () => void;
}

/** Phone pairing on the Remote page. Every TV has it. */
export interface TvRemotePane {
  /** 6-digit code while one is on screen. */
  code: string | null;
  /** What the QR code encodes. Null while there is no code. */
  pairUrl: string | null;
  message: string;
  phones: { pairingId: string; label: string; status: string }[];
  onPair: () => void;
  onStop: () => void;
  onUnpair: (pairingId: string) => void;
  /** Set after the key exchange, until someone at the TV allows the controller. */
  pendingLabel?: string | null;
  onAllow?: () => void;
  onDeny?: () => void;
}

function settingsRows(
  includeWatch: boolean,
  phoneIds: readonly string[],
  pendingApproval: boolean,
  phonePairing: boolean,
): SettingsRow[][] {
  return settingsCategoryRows(
    BRAND_TEMPLATES.map((template) => `template-${template.id}`),
    COLOR_PALETTES.map((palette) => `palette-${palette.id}`),
    { includeWatch, phoneIds, pendingApproval, phonePairing, holidayPreview: holidayPreviewEnabled() },
  );
}

/** One Back press can arrive as both a menu event and a hardware back. */
/** Focus landing records its time outside render. Beat ring uses that stamp to ignore a guide Left. */
function markDetailFocus(stamp: { current: number }) {
  stamp.current = Date.now();
}

function takeBack(lastBack: { current: number }): boolean {
  const now = Date.now();
  if (now - lastBack.current < 400) return false;
  lastBack.current = now;
  return true;
}

function visualLines(groups: readonly SettingsRow[]): { key: string; ids: string[] }[] {
  const lines: { key: string; ids: string[] }[] = [];
  groups.forEach((group, groupIndex) => {
    const columns = Math.max(1, group.columns);
    for (let start = 0; start < group.ids.length; start += columns) {
      lines.push({ key: `${groupIndex}-${start}`, ids: group.ids.slice(start, start + columns) });
    }
  });
  return lines;
}

/**
 * TV settings is a sidebar and one category's options.
 * Up from the first category targets the Settings tab, because the sidebar
 * sits under WOD. Left from the leftmost option returns to the open category.
 * Back from an option returns to the sidebar. Back from the sidebar opens the
 * previous tab and stays in the app.
 */
export function TvSettings({
  branding,
  accent,
  update,
  reset,
  saveError = null,
  voiceCountdown,
  onVoiceCountdown,
  includeWatch = false,
  watch = null,
  remote = null,
  phonePairing = true,
}: {
  branding: Branding;
  accent: string;
  update: (patch: Partial<Branding>) => Promise<void> | void;
  reset: () => Promise<void> | void;
  saveError?: string | null;
  voiceCountdown: boolean;
  onVoiceCountdown: (value: boolean) => void;
  includeWatch?: boolean;
  watch?: TvWatchPane | null;
  remote?: TvRemotePane | null;
  phonePairing?: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const metrics = tvSettingsMetrics(width, height);
  const tabFocus = useTvTabFocus();
  const tabFocusRef = useRef(tabFocus);
  const [selected, setSelected] = useState(() => {
    const id = (globalThis as { __TV_SETTINGS_CATEGORY__?: string }).__TV_SETTINGS_CATEGORY__;
    if (!id) return 0;
    const index = visibleSettingsCategories(includeWatch).findIndex((item) => item.id === id);
    return index >= 0 ? index : 0;
  });
  const [name, setName] = useState(branding.gymName);
  const [trackedName, setTrackedName] = useState(branding.gymName);
  const [tags, setTags] = useState<Record<string, TvFocusTag | null>>({});
  const [paneWidth, setPaneWidth] = useState(0);
  const hosts = useRef<Record<string, unknown>>({});
  const placeRef = useRef<SettingsPlace>({ zone: 'sidebar', index: 0 });
  /** Last option that had focus. A text field's Left press moves focus before this event arrives. */
  const detailEdgeRef = useRef<SettingsPlace | null>(null);
  const lastBack = useRef(0);
  const pendingDown = useRef(new Set<string>());
  const detailFocusedAt = useRef(0);
  /** Left from a detail row. Neighbor focus must not open that category. */
  const leftReturn = useRef<number | null>(null);
  const leftReturnTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const viewport = useRef(0);
  const detailRootTop = useRef(0);
  const sectionTops = useRef<Record<string, number>>({});
  const rowLocals = useRef<Record<string, { section: string; y: number; height: number }>>({});
  const places = useRef<Record<string, { y: number; height: number }>>({});
  if (branding.gymName !== trackedName) {
    setTrackedName(branding.gymName);
    setName(branding.gymName);
  }

  const categories = useMemo(() => visibleSettingsCategories(includeWatch), [includeWatch]);
  const phoneKey = (remote?.phones ?? []).map((phone) => phone.pairingId).join(',');
  const pendingApproval = Boolean(remote?.pendingLabel);
  const categoryRows = useMemo(
    () => settingsRows(includeWatch, phoneKey ? phoneKey.split(',') : [], pendingApproval, phonePairing),
    [includeWatch, phoneKey, pendingApproval, phonePairing],
  );
  useEffect(() => {
    tabFocusRef.current = tabFocus;
  }, [tabFocus]);
  const pendingLabel = remote?.pendingLabel ?? '';
  const remoteIndex = categories.findIndex((item) => item.id === 'remote');
  const [openedPending, setOpenedPending] = useState('');
  if (!pendingLabel && openedPending) setOpenedPending('');
  if (pendingLabel && openedPending !== pendingLabel && remoteIndex >= 0) {
    if (selected !== remoteIndex) setSelected(remoteIndex);
    else setOpenedPending(pendingLabel);
  }
  const category = categories[selected] ?? categories[0] ?? TV_SETTINGS_CATEGORIES[0];
  const selectedTag = tags[category.testID] ?? null;
  const stopRemote = useRef(remote?.onStop);
  const categoryIdRef = useRef(category.id);
  useEffect(() => {
    stopRemote.current = remote?.onStop;
  }, [remote?.onStop]);
  useEffect(() => {
    const previous = categoryIdRef.current;
    categoryIdRef.current = category.id;
    if (!shouldStopRemotePairing(previous, category.id)) return undefined;
    const timer = setTimeout(() => {
      if (categoryIdRef.current === 'remote') return;
      stopRemote.current?.();
    }, REMOTE_PAIRING_STOP_MS);
    return () => clearTimeout(timer);
  }, [category.id]);
  useEffect(() => {
    return () => {
      if (categoryIdRef.current === 'remote') stopRemote.current?.();
    };
  }, []);
  useEffect(() => {
    if (!pendingLabel || openedPending !== pendingLabel || category.id !== 'remote') return undefined;
    placeRef.current = { zone: 'detail', index: remoteIndex, id: 'pair-allow' };
    offset.current = 0;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    let frames = 0;
    let raf = 0;
    const aim = () => {
      const node = hosts.current['pair-allow'];
      if (node) {
        requestTvFocus(node);
        return;
      }
      frames += 1;
      if (frames < 8) raf = requestAnimationFrame(aim);
    };
    raf = requestAnimationFrame(aim);
    return () => cancelAnimationFrame(raf);
  }, [category.id, openedPending, pendingLabel, remoteIndex]);

  const bind = useCallback((id: string, node: unknown) => {
    hosts.current[id] = node;
    const apply = (tag: TvFocusTag | null) => {
      setTags((current) => (current[id] === tag ? current : { ...current, [id]: tag }));
    };
    const tag = readHostTag(node);
    apply(tag);
    if (node && tag == null) requestAnimationFrame(() => apply(readHostTag(hosts.current[id])));
  }, []);

  const tagFor = useCallback(
    (neighbor: SettingsNeighbor, selfId: string): TvFocusTag | null => {
      switch (neighbor.zone) {
        case 'tab':
          // The sidebar is under WOD. Up must name the Settings tab, not whichever tab is open.
          return tabFocus?.tabTags[SETTINGS_TAB] ?? null;
        case 'self':
          return tags[selfId] ?? null;
        case 'sidebar':
          return tags[categories[neighbor.index]?.testID ?? ''] ?? null;
        case 'detail':
          return tags[neighbor.id] ?? null;
        default: {
          const unexpected: never = neighbor;
          return unexpected;
        }
      }
    },
    [categories, tabFocus?.tabTags, tags],
  );

  const linksFor = (place: SettingsPlace, selfId: string) => {
    const up = settingsNeighbor(place, 'up', categoryRows);
    const down = settingsNeighbor(place, 'down', categoryRows);
    const left = settingsNeighbor(place, 'left', categoryRows);
    const right = settingsNeighbor(place, 'right', categoryRows);
    return {
      focusUp: tagFor(up, selfId),
      focusDown: tagFor(down, selfId),
      focusLeft: tagFor(left, selfId),
      focusRight: tagFor(right, selfId),
    };
  };

  const reveal = (id: string) => {
    const place = places.current[id];
    if (!place) return;
    // The focused row grows from its center. Scroll the grown frame into view.
    const bleed = tvFocusGutter(place.height);
    const next = scrollOffsetForFocus(place.y - bleed, place.height + bleed * 2, viewport.current, offset.current);
    if (next === offset.current) return;
    offset.current = next;
    scrollRef.current?.scrollTo({ y: next, animated: true });
  };

  const recomputePlaces = useCallback(() => {
    const rootY = detailRootTop.current;
    const next: Record<string, { y: number; height: number }> = {};
    for (const [id, entry] of Object.entries(rowLocals.current)) {
      const sectionY = entry.section ? (sectionTops.current[entry.section] ?? 0) : 0;
      next[id] = { y: rootY + sectionY + entry.y, height: entry.height };
    }
    places.current = next;
  }, []);

  const rememberDetailRoot = useCallback((y: number) => {
    detailRootTop.current = y;
    recomputePlaces();
  }, [recomputePlaces]);

  const rememberSection = useCallback((section: string, y: number) => {
    sectionTops.current[section] = y;
    recomputePlaces();
  }, [recomputePlaces]);

  const rememberPlace = useCallback((id: string, y: number, height: number, section = '') => {
    rowLocals.current[id] = { section, y, height };
    const sectionY = section ? (sectionTops.current[section] ?? 0) : 0;
    places.current[id] = { y: detailRootTop.current + sectionY + y, height };
  }, []);

  useEffect(() => {
    sectionTops.current = {};
    rowLocals.current = {};
    places.current = {};
    offset.current = 0;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [category.id]);

  const focusHost = useCallback((node: unknown) => {
    if (!node || typeof node !== 'object') return;
    // On Vega TV, TextInput opens the on-screen keyboard via .focus().
    if ('focus' in node && typeof (node as { focus?: unknown }).focus === 'function') {
      (node as { focus: () => void }).focus();
    }
    requestTvFocus(node);
  }, []);

  const focusDetail = (index: number) => {
    const action = settingsAction({ zone: 'sidebar', index }, 'select', categoryRows);
    if (action.zone !== 'detail') return;
    focusHost(hosts.current[action.id]);
    placeRef.current = { zone: 'detail', index, id: action.id };
  };

  const leaveSettings = useCallback(() => {
    const focus = tabFocusRef.current;
    const count = TV_TAB_ROUTES.length;
    const target = settingsBackTab(focus?.selectedTab ?? SETTINGS_TAB, focus?.previousTab ?? 0, count);
    const route = TV_TAB_ROUTES[target];
    if (focus?.focusTab(target)) return;
    if (route) router.navigate(route.path as Href);
  }, []);

  const handleBack = useCallback(() => {
    if (!takeBack(lastBack)) return;
    const action = settingsAction(placeRef.current, 'back', categoryRows);
    if (action.zone === 'sidebar') {
      const id = categories[action.index]?.testID;
      if (id) requestTvFocus(hosts.current[id]);
      placeRef.current = { zone: 'sidebar', index: action.index };
      setSelected(action.index);
      return;
    }
    if (action.zone === 'leave') leaveSettings();
  }, [categories, categoryRows, leaveSettings]);

  useFocusEffect(
    useCallback(() => {
      TVEventControl?.enableTVMenuKey();
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        handleBack();
        return true;
      });
      return () => {
        subscription.remove();
        TVEventControl?.disableTVMenuKey();
      };
    }, [handleBack]),
  );

  useTvRemote((event) => {
    const type = event.eventType;
    if (type !== 'menu' && type !== 'back' && type !== 'left') return;
    if ((Platform.OS as string) === 'kepler' && type === 'back') return;
    const decision = acceptRemotePress(
      type,
      event.eventKeyAction as number | string | undefined,
      pendingDown.current,
    );
    pendingDown.current = decision.pendingDown;
    if (!decision.accept) return;
    if (type === 'left') {
      const edge = detailEdgeRef.current;
      if (!edge || edge.zone !== 'detail') return;
      // Never yank focus out of a TextInput while the user is typing on the TV keyboard.
      if (edge.id === 'brand-name' || edge.id === 'logo-url') return;
      // Focus landing on Beat ring can emit a Left as its guide attaches.
      // A real Left press comes after the viewer has been on that control.
      // Other rows must still pull Left back to the open category. The watch
      // pairing code sits left of Colors, and a missed pull leaves Remote and
      // clears the code.
      if (ignoreSettingsLeft(edge.id, detailFocusedAt.current, Date.now())) return;
      const neighbor = settingsNeighbor(edge, 'left', categoryRows);
      if (neighbor.zone !== 'sidebar') return;
      // The text field's inner view ignores nextFocusLeft, so the focus
      // engine lands on a neighboring category. Pull focus back after that.
      const index = neighbor.index;
      leftReturn.current = index;
      if (leftReturnTimer.current) clearTimeout(leftReturnTimer.current);
      leftReturnTimer.current = setTimeout(() => {
        leftReturn.current = null;
        leftReturnTimer.current = null;
      }, SETTINGS_LEFT_RETURN_MS);
      const pull = () => {
        if (leftReturn.current !== index) return;
        const id = categories[index]?.testID;
        if (!id) return;
        requestTvFocus(hosts.current[id]);
        placeRef.current = { zone: 'sidebar', index };
        setSelected(index);
      };
      pull();
      requestAnimationFrame(pull);
      setTimeout(pull, 80);
      setTimeout(pull, 200);
      setTimeout(pull, 400);
      return;
    }
    handleBack();
  });

  const reportEntry = tabFocus?.reportEntry;
  useEffect(() => {
    reportEntry?.(SETTINGS_TAB, selectedTag);
  }, [reportEntry, selectedTag]);
  useEffect(() => {
    return () => reportEntry?.(null, null);
  }, [reportEntry]);

  const onSidebar = (index: number) => {
    const pending = leftReturn.current;
    if (pending != null && index !== pending) {
      // Left from the watch code can land on Colors. Stay on Remote and put
      // focus back on that row so the pairing code is not cleared.
      const id = categories[pending]?.testID;
      if (id) requestTvFocus(hosts.current[id]);
      placeRef.current = { zone: 'sidebar', index: pending };
      setSelected(pending);
      return;
    }
    if (pending === index) leftReturn.current = null;
    placeRef.current = { zone: 'sidebar', index };
    const edge = detailEdgeRef.current;
    if (edge?.zone === 'detail' && edge.index === index) detailEdgeRef.current = null;
    setSelected(index);
  };

  const onDetail = (id: string) => {
    const place: SettingsPlace = { zone: 'detail', index: selected, id };
    placeRef.current = place;
    detailEdgeRef.current = place;
    markDetailFocus(detailFocusedAt);
    reveal(id);
  };

  const optionLinks = (id: string) => linksFor({ zone: 'detail', index: selected, id }, id);
  // A focused row scales from its center. This inset is the room that scale needs
  // so the label and the yellow ring stay inside the detail column.
  const detailInset = settingsDetailInset(paneWidth);
  const contentWidth = settingsDetailContentWidth(paneWidth);
  const lineGap = (count: number) => settingsColumnGap(contentWidth, count, metrics.gap);
  const lineWidth = (count: number) => {
    if (count <= 1 || contentWidth <= 0) return undefined;
    const width = settingsItemWidth(contentWidth, count, lineGap(count));
    return width > 0 ? width : undefined;
  };

  const choice = (id: string, label: string, active: boolean, onPress: () => void, itemWidth: number | undefined) => (
    <SettingChoice
      key={id}
      id={id}
      label={label}
      selected={active}
      accent={accent}
      width={itemWidth}
      minHeight={Math.max(tvScaled(56, width, height), metrics.row - tvScaled(16, width, height))}
      fontSize={metrics.body}
      onPress={onPress}
      onBind={bind}
      onFocus={() => onDetail(id)}
      {...optionLinks(id)}
    />
  );

  const settingsTabTag = tabFocus?.tabTags[SETTINGS_TAB] ?? null;
  // Vega OS 2.0 supports native nextFocus* directly; TVFocusGuideView trap/destinations fight it.
  const plain = Guide === View || (Platform.OS as string) === 'kepler';
  const sidebarDestinations = selectedTag != null ? [selectedTag] : [];
  const tabDestinations = settingsTabTag != null ? [settingsTabTag] : [];

  return (
    <View style={styles.screen} testID="screen-settings" collapsable={false}>
      <View style={[styles.split, { paddingHorizontal: metrics.padH, paddingBottom: metrics.padV, gap: metrics.gap }]}>
        <View style={[styles.sidebar, { width: metrics.sidebarWidth }]} collapsable={false}>
          {/*
            Brand sits under the WOD tab. This band is the whole gap under the
            tab bar, and it sends Up to Settings. The 1px nextFocusUp guide loses
            to the WOD tab.
          */}
          <Guide
            collapsable={false}
            style={{ minHeight: metrics.padV, justifyContent: 'flex-end', paddingBottom: metrics.gap }}
            {...(plain || tabDestinations.length === 0 ? null : { destinations: tabDestinations })}
          >
            <Text style={[styles.title, { fontSize: metrics.title, lineHeight: metrics.title + 6, color: accent }]}>Settings</Text>
          </Guide>
          <Guide style={{ gap: metrics.gap }} collapsable={false} {...(plain ? null : { trapFocusLeft: true })}>
          {categories.map((item, index) => {
            const selfId = item.testID;
            const place: SettingsPlace = { zone: 'sidebar', index };
            const open = index === selected;
            // Pair a phone sits at the top of a tall pane. A guide on this row
            // sends Right into those controls. Display's 1px nextFocusRight lines
            // up with the style chips, so the same kind of guide sends Right to Beat ring.
            const remoteEntry = item.id === 'remote' && !plain
              ? [tags['pair-allow'], tags['phone-pair'], tags['watch-action']].filter((tag): tag is TvFocusTag => tag != null)
              : item.id === 'display' && !plain
                ? [tags['beat-ring']].filter((tag): tag is TvFocusTag => tag != null)
                : [];
            const rowStyle = {
              minHeight: metrics.row,
              justifyContent: 'center' as const,
              paddingHorizontal: tvScaled(18, width, height),
              borderRadius: tvScaled(16, width, height),
              backgroundColor: open ? chrome.surfaceRaised : 'transparent',
            };
            return (
              <View key={item.id} style={remoteEntry.length > 0 ? styles.remoteRow : undefined}>
              <TvFocusPressable
                testID={item.testID}
                accessibilityRole="button"
                accessibilityState={{ selected: open }}
                accessibilityLabel={item.label}
                dim={false}
                scale={false}
                onHost={(node) => bind(selfId, node)}
                onFocus={() => onSidebar(index)}
                onPress={() => focusDetail(index)}
                {...linksFor(place, selfId)}
                {...(remoteEntry.length > 0 ? { focusRight: null } : {})}
                style={remoteEntry.length > 0 ? [rowStyle, styles.remoteButton] : rowStyle}
              >
                <View style={styles.sideRow}>
                  <View style={[styles.mark, { backgroundColor: open ? accent : 'transparent' }]} />
                  <Text
                    style={{
                      flex: 1,
                      fontFamily: 'Oswald',
                      fontSize: metrics.label,
                      lineHeight: metrics.label + 6,
                      color: open ? chrome.text : chrome.muted,
                    }}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                </View>
              </TvFocusPressable>
              {remoteEntry.length > 0 ? (
                <Guide destinations={remoteEntry} style={styles.remoteEntry} collapsable={false} />
              ) : null}
              </View>
            );
          })}
          </Guide>
        </View>
        <View style={styles.detail} collapsable={false}>
          {/*
            The Settings tab is centered over this pane. Down would otherwise
            open the gym-name field. This band sends that Down into the sidebar.
          */}
          <Guide
            collapsable={false}
            style={{ height: metrics.padV }}
            {...(plain || sidebarDestinations.length === 0 ? null : { destinations: sidebarDestinations })}
          />
          <Guide
            style={styles.detailBody}
            collapsable={false}
            testID={settingsDetailTestId(category.id)}
            {...(plain ? null : { trapFocusUp: true, trapFocusDown: true, trapFocusRight: true })}
            onLayout={(event) => {
              const next = Math.round(event.nativeEvent.layout.width);
              setPaneWidth((current) => (current === next ? current : next));
            }}
          >
            <ScrollView
            ref={scrollRef}
            style={category.id === 'sound' ? styles.detailScrollShrink : styles.detailScroll}
            contentContainerStyle={{
              gap: metrics.gap,
              paddingBottom: settingsDetailBottomPadding(Math.max(tvScaled(56, width, height), metrics.row - tvScaled(16, width, height)), metrics.gap),
              paddingHorizontal: detailInset,
            }}
            onLayout={(event) => {
              viewport.current = event.nativeEvent.layout.height;
            }}
            onScroll={(event) => {
              offset.current = event.nativeEvent.contentOffset.y;
            }}
            scrollEventThrottle={16}
          >
            <Text style={[styles.detailTitle, { fontSize: metrics.title, lineHeight: metrics.title + 4, color: accent }]}>
              {category.label}
            </Text>
            <DetailBody
              categoryId={category.id}
              branding={branding}
              accent={accent}
              name={name}
              setName={setName}
              update={update}
              reset={reset}
              saveError={saveError}
              voiceCountdown={voiceCountdown}
              onVoiceCountdown={onVoiceCountdown}
              watch={includeWatch ? watch : null}
              remote={remote}
              phonePairing={phonePairing}
              metricsHeader={metrics.header}
              metricsBody={metrics.body}
              contentWidth={contentWidth}
              gap={metrics.gap}
              lineWidth={lineWidth}
              lineGap={lineGap}
              groups={categoryRows[selected] ?? []}
              width={width}
              height={height}
              rememberDetailRoot={rememberDetailRoot}
              rememberSection={rememberSection}
              rememberPlace={rememberPlace}
              choice={choice}
              optionLinks={optionLinks}
              bind={bind}
              onDetail={onDetail}
              focusOption={(id) => {
                focusHost(hosts.current[id]);
              }}
            />
            </ScrollView>
            {category.id === 'sound' && tags['voice-countdown'] != null ? (
              // The switch sits at the top. This guide is the empty area beside
              // the Sound row, so Right from that row lands on the switch.
              <Guide style={styles.soundGuide} destinations={[tags['voice-countdown']]} collapsable={false} />
            ) : null}
          </Guide>
        </View>
      </View>
    </View>
  );
}

function DetailBody({
  categoryId,
  branding,
  accent,
  name,
  setName,
  update,
  reset,
  saveError,
  voiceCountdown,
  onVoiceCountdown,
  watch,
  remote,
  phonePairing,
  metricsHeader,
  metricsBody,
  contentWidth,
  gap,
  lineWidth,
  lineGap,
  width,
  height,
  groups,
  rememberDetailRoot,
  rememberSection,
  rememberPlace,
  choice,
  optionLinks,
  bind,
  onDetail,
  focusOption,
}: {
  categoryId: SettingsCategoryId;
  branding: Branding;
  accent: string;
  name: string;
  setName: (value: string) => void;
  update: (patch: Partial<Branding>) => Promise<void> | void;
  reset: () => Promise<void> | void;
  saveError: string | null;
  voiceCountdown: boolean;
  onVoiceCountdown: (value: boolean) => void;
  watch: TvWatchPane | null;
  remote: TvRemotePane | null;
  phonePairing: boolean;
  metricsHeader: number;
  metricsBody: number;
  contentWidth: number;
  gap: number;
  lineWidth: (count: number) => number | undefined;
  lineGap: (count: number) => number;
  width: number;
  height: number;
  groups: readonly SettingsRow[];
  rememberDetailRoot: (y: number) => void;
  rememberSection: (section: string, y: number) => void;
  rememberPlace: (id: string, y: number, height: number, section?: string) => void;
  choice: (id: string, label: string, active: boolean, onPress: () => void, itemWidth: number | undefined) => ReactElement;
  optionLinks: (id: string) => {
    focusUp: TvFocusTag | null;
    focusDown: TvFocusTag | null;
    focusLeft: TvFocusTag | null;
    focusRight: TvFocusTag | null;
  };
  bind: (id: string, node: unknown) => void;
  onDetail: (id: string) => void;
  focusOption: (id: string) => void;
}) {
  const nameRef = useRef(name);
  const savedNameRef = useRef(branding.gymName);
  useEffect(() => {
    nameRef.current = name;
    savedNameRef.current = branding.gymName;
  }, [branding.gymName, name]);
  const commitBrandName = useCallback(() => {
    // Save a non-empty draft only. A blank draft is the user clearing the field
    // to type a new name, so never write the saved name back into the field here:
    // the 400 ms autosave used to restore it mid-edit, and the next letters were
    // appended to the old name. A blank draft keeps the saved name in storage.
    const draft = nameRef.current;
    const next = gymNameDraftToSave(draft);
    if (next == null) return;
    if (next !== draft) setName(next);
    if (next !== savedNameRef.current) void update({ gymName: next });
  }, [setName, update]);
  useEffect(() => {
    if (categoryId !== 'brand') return undefined;
    const timer = setTimeout(() => commitBrandName(), GYM_NAME_SAVE_MS);
    return () => clearTimeout(timer);
  }, [categoryId, commitBrandName, name]);
  useEffect(() => {
    return () => {
      const next = committedGymName(nameRef.current, savedNameRef.current);
      if (next !== savedNameRef.current) void update({ gymName: next });
    };
  }, [update]);
  const heading = (label: string) => (
    <Text key={label} style={[styles.header, { fontSize: metricsHeader, lineHeight: metricsHeader + 4 }]}>
      {label}
    </Text>
  );

  const lines = (title: string, group: SettingsRow | undefined, render: (id: string, itemWidth: number | undefined) => ReactElement) => {
    if (!group) return null;
    const rows = visualLines([group]);
    const sectionKey = `section-${title}`;
    return (
      <View
        key={title}
        style={{ gap }}
        onLayout={(event) => {
          rememberSection(sectionKey, event.nativeEvent.layout.y);
        }}
      >
        {heading(title)}
        {rows.map((line) => (
          <View
            key={line.key}
            style={[styles.line, { gap: lineGap(Math.max(1, group.columns)) }]}
            onLayout={(event) => {
              const next = event.nativeEvent.layout;
              for (const id of line.ids) rememberPlace(id, next.y, next.height, sectionKey);
            }}
          >
            {line.ids.map((id) => render(id, lineWidth(Math.max(1, group.columns))))}
          </View>
        ))}
      </View>
    );
  };

  switch (categoryId) {
    case 'brand': {
      return (
        <View style={{ gap }} onLayout={(e) => rememberDetailRoot(e.nativeEvent.layout.y)}>
          {saveError ? heading(saveError) : null}
          {heading('Gym name')}
          {branding.logoUri ? (
            <BrandLogo
              uri={branding.logoUri}
              style={{
                width: tvScaled(96, width, height),
                height: tvScaled(96, width, height),
                borderRadius: tvScaled(12, width, height),
                backgroundColor: chrome.surface,
              }}
              contentFit="contain"
              accessibilityLabel="Current gym logo"
              testID="brand-logo-preview"
            />
          ) : null}
          <View
            onLayout={(event) => {
              const next = event.nativeEvent.layout;
              rememberPlace('brand-name', next.y, next.height);
            }}
          >
            <TvTextField
              testID="brand-name"
              value={name}
              onChangeText={setName}
              returnKeyType="done"
              blurOnSubmit
              onSubmitEditing={commitBrandName}
              onHost={(node) => bind('brand-name', node)}
              onFocus={() => onDetail('brand-name')}
              {...optionLinks('brand-name')}
              onBlur={commitBrandName}
              onEndEditing={commitBrandName}
              placeholder="Gym name"
              placeholderTextColor={chrome.muted}
              autoCorrect={false}
              style={[
                styles.name,
                {
                  width: '100%',
                  minHeight: Math.max(tvScaled(64, width, height), metricsBody + tvScaled(28, width, height)),
                  fontSize: metricsBody,
                  lineHeight: metricsBody + 6,
                  borderRadius: tvScaled(14, width, height),
                  paddingHorizontal: tvScaled(16, width, height),
                  paddingVertical: tvScaled(10, width, height),
                },
              ]}
              maxLength={48}
            />
          </View>
        </View>
      );
    }
    case 'look':
      return (
        <View style={{ gap }} onLayout={(e) => rememberDetailRoot(e.nativeEvent.layout.y)}>
          {lines('Templates', groups[0], (id, itemWidth) => {
            const template = BRAND_TEMPLATES.find((item) => `template-${item.id}` === id);
            return choice(id, template?.name ?? id, template ? templateMatches(branding, template) : false, () => {
              if (!template) return;
              const patch = templatePatch(template);
              if (patch) void update(gymLookPatch(patch));
            }, itemWidth);
          })}
          {lines('Placement', groups[1], (id, itemWidth) => {
            const placement = PLACEMENTS.find((item) => `placement-${item.id}` === id);
            return choice(id, placement?.label ?? id, branding.logoPlacement === placement?.id, () => {
              if (placement) void update({ logoPlacement: placement.id });
            }, itemWidth);
          })}
        </View>
      );
    case 'display':
      return (
        <View style={{ gap }} onLayout={(e) => rememberDetailRoot(e.nativeEvent.layout.y)}>
          <TvBeatSection
            rememberSection={rememberSection}
            accent={accent}
            digits={branding.digitColor}
            background={branding.backgroundColor}
            metricsBody={metricsBody}
            gap={gap}
            styleGroup={groups[1]}
            tempoGroup={groups[3]}
            lineWidth={lineWidth}
            lineGap={lineGap}
            rememberPlace={rememberPlace}
            choice={choice}
            optionLinks={optionLinks}
            bind={bind}
            onDetail={onDetail}
          />
          {lines('Background', groups[4], (id, itemWidth) => {
            const style = BACKGROUNDS.find((item) => `background-${item.id}` === id);
            return choice(id, style?.label ?? id, branding.backgroundStyle === style?.id, () => {
              if (style) void update({ backgroundStyle: style.id });
            }, itemWidth);
          })}
          {lines('Clock', groups[5], (id, itemWidth) => {
            const weight = CLOCKS.find((item) => `clock-${item.id}` === id);
            return choice(id, weight?.label ?? id, branding.clockWeight === weight?.id, () => {
              if (weight) void update({ clockWeight: weight.id });
            }, itemWidth);
          })}
          <HolidayAnimationsToggle
            accent={accent}
            rememberPlace={rememberPlace}
            optionLinks={optionLinks}
            bind={bind}
            onDetail={onDetail}
            branding={branding}
            update={update}
          />
        </View>
      );
    case 'colors':
      return (
        <View style={{ gap }} onLayout={(e) => rememberDetailRoot(e.nativeEvent.layout.y)}>
          {lines('Palettes', groups[0], (id, itemWidth) => {
            const palette = COLOR_PALETTES.find((item) => `palette-${item.id}` === id);
            return choice(id, palette?.name ?? id, palette ? paletteMatches(branding, palette) : false, () => {
              if (palette) void update(gymLookPatch(paletteColors(palette)));
            }, itemWidth);
          })}
          {lines('Festive theme', groups[1], (id, itemWidth) => {
            const theme = FESTIVE_THEMES.find((item) => `festive-${item.id}` === id);
            return (
              <FestiveThemeChoice
                key={id}
                id={id}
                theme={theme}
                branding={branding}
                update={update}
                choice={choice}
                itemWidth={itemWidth}
              />
            );
          })}
          {groups[2]?.ids[0] === 'holiday-preview-live' ? (
            <HolidayPreviewLines group={groups[2]} lines={lines} choice={choice} />
          ) : null}
          {heading('Colors')}
          {COLOR_FIELDS.map(([label, testID, key]) => {
            const toggleId = settingsColorToggleId(testID);
            return (
              <View
                key={testID}
                onLayout={(event) => {
                  const next = event.nativeEvent.layout;
                  rememberPlace(toggleId, next.y, next.height);
                }}
              >
                <ColorPicker
                  label={label}
                  testID={testID}
                  value={branding[key]}
                  onChange={(next) => void update({ [key]: next })}
                  onHost={(node) => bind(toggleId, node)}
                  onFocus={() => onDetail(toggleId)}
                  {...optionLinks(toggleId)}
                />
              </View>
            );
          })}
        </View>
      );
    case 'remote': {
      const action = optionLinks('watch-action');
      const unpair = optionLinks('watch-unpair');
      const code = watch?.code ?? null;
      const actionLabel = code ? formatPairingCode(code) : 'Pair Apple Watch';
      const phoneCode = remote?.code ?? null;
      const rowStyle = {
        minHeight: Math.max(tvScaled(56, width, height), metricsBody + tvScaled(28, width, height)),
        borderRadius: tvScaled(14, width, height),
        paddingHorizontal: 16,
        paddingVertical: 8,
        justifyContent: 'center' as const,
        backgroundColor: chrome.surface,
        borderWidth: 2,
        borderColor: chrome.line,
      };
      return (
        <View style={{ gap }}>
          {heading('Phone')}
          <Text
            testID="phone-status"
            style={[
              remote?.pendingLabel ? styles.prompt : styles.header,
              {
                fontSize: metricsBody,
                lineHeight: metricsBody + (remote?.pendingLabel ? 8 : 6),
                color: chrome.text,
                maxWidth: remote?.pendingLabel && contentWidth > 0 ? contentWidth : undefined,
              },
            ]}
          >
            {remote?.pendingLabel ?? remote?.message ?? 'Pair a phone to run this clock from the gym floor.'}
          </Text>
          {remote?.pendingLabel ? (
            <View style={{ flexDirection: 'row', gap, width: '100%', alignSelf: 'stretch' }}>
              <TvFocusPressable
                testID="pair-allow"
                accessibilityRole="button"
                accessibilityLabel="Allow this controller"
                accent={accent}
                onHost={(node) => bind('pair-allow', node)}
                onPress={() => remote.onAllow?.()}
                onFocus={() => onDetail('pair-allow')}
                {...optionLinks('pair-allow')}
                style={[rowStyle, { flex: 1, flexShrink: 1 }]}
              >
                <Text style={{ fontFamily: 'OswaldMedium', fontSize: metricsBody, lineHeight: metricsBody + 4, color: chrome.text }}>Allow</Text>
              </TvFocusPressable>
              <TvFocusPressable
                testID="pair-deny"
                accessibilityRole="button"
                accessibilityLabel="Do not allow this controller"
                accent={accent}
                onHost={(node) => bind('pair-deny', node)}
                onPress={() => remote.onDeny?.()}
                onFocus={() => onDetail('pair-deny')}
                {...optionLinks('pair-deny')}
                style={[rowStyle, { flex: 1, flexShrink: 1 }]}
              >
                <Text style={{ fontFamily: 'OswaldMedium', fontSize: metricsBody, lineHeight: metricsBody + 4, color: chrome.text }}>Not now</Text>
              </TvFocusPressable>
            </View>
          ) : null}
          {phoneCode && remote?.pairUrl ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: gap * 2 }} testID="phone-pair-card">
              <QrMark value={remote.pairUrl} testID="phone-pair-qr" />
              <View style={{ gap: 4 }}>
                <Text style={{ fontFamily: 'OswaldMedium', fontSize: metricsHeader, color: chrome.muted }}>Or enter this code</Text>
                <Text
                  testID="phone-pair-code"
                  accessibilityLabel={`Pairing code ${phoneCode}`}
                  style={{ fontFamily: 'Oswald', fontSize: metricsBody * 2, lineHeight: metricsBody * 2 + 8, letterSpacing: 6, color: chrome.text }}
                >
                  {formatPairingCode(phoneCode)}
                </Text>
              </View>
            </View>
          ) : null}
          {phonePairing ? (
          <TvFocusPressable
            testID="phone-pair"
            accessibilityRole="button"
            accessibilityLabel={phoneCode ? 'Show a new pairing code' : 'Pair a phone'}
            accent={accent}
            onHost={(node) => bind('phone-pair', node)}
            onPress={() => remote?.onPair()}
            onFocus={() => onDetail('phone-pair')}
            {...optionLinks('phone-pair')}
            style={rowStyle}
          >
            <Text style={{ fontFamily: 'OswaldMedium', fontSize: metricsBody, lineHeight: metricsBody + 4, color: chrome.text }}>
              {phoneCode ? 'New code' : (remote?.phones.length ?? 0) > 0 ? 'Pair another phone' : 'Pair a phone'}
            </Text>
          </TvFocusPressable>
          ) : null}
          {(remote?.phones ?? []).map((phone) => {
            const id = phoneUnpairId(phone.pairingId);
            return (
              <TvFocusPressable
                key={phone.pairingId}
                testID={id}
                accessibilityRole="button"
                accessibilityLabel={`Unpair ${phone.label}`}
                accent={accent}
                onHost={(node) => bind(id, node)}
                onPress={() => remote?.onUnpair(phone.pairingId)}
                onFocus={() => onDetail(id)}
                {...optionLinks(id)}
                style={rowStyle}
              >
                <Text style={{ fontFamily: 'OswaldMedium', fontSize: metricsBody, lineHeight: metricsBody + 4, color: chrome.text }}>
                  Unpair {phone.label}
                </Text>
                <Text style={{ fontSize: metricsHeader, lineHeight: metricsHeader + 4, color: chrome.muted }}>{phone.status}</Text>
              </TvFocusPressable>
            );
          })}
          {watch ? (
            <>
              {heading('Apple Watch')}
              <Text testID="watch-status" style={[styles.header, { fontSize: metricsBody, lineHeight: metricsBody + 6, color: chrome.text }]}>
              {watch?.message ?? 'Open this page to pair. The timer stays clear.'}
            </Text>
            <TvFocusPressable
              testID={code ? 'watch-pair-code' : 'watch-pair'}
              accessibilityRole="button"
              accessibilityLabel={code ? `Pairing code ${code}` : 'Pair Apple Watch'}
              accent={accent}
              onHost={(node) => bind('watch-action', node)}
              onPress={() => {
                if (code) watch?.onRefresh();
                else watch?.onPresent();
              }}
              onFocus={() => onDetail('watch-action')}
              {...action}
              style={{
                minHeight: Math.max(56, metricsBody + 28),
                borderRadius: 14,
                paddingHorizontal: 16,
                justifyContent: 'center',
                backgroundColor: chrome.surface,
                borderWidth: 2,
                borderColor: chrome.line,
              }}
            >
              <Text
                style={{
                  fontFamily: 'Oswald',
                  fontSize: code ? metricsBody + 8 : metricsBody,
                  lineHeight: (code ? metricsBody + 8 : metricsBody) + 4,
                  letterSpacing: code ? 4 : 0,
                  color: chrome.text,
                }}
              >
                {actionLabel}
              </Text>
            </TvFocusPressable>
            {watch?.offerUnpair ? (
              <TvFocusPressable
                testID="watch-unpair"
                accessibilityRole="button"
                accessibilityLabel="Unpair watch"
                accent={accent}
                onHost={(node) => bind('watch-unpair', node)}
                onPress={() => watch.onUnpair()}
                onFocus={() => onDetail('watch-unpair')}
                {...unpair}
                style={{
                  minHeight: Math.max(56, metricsBody + 28),
                  borderRadius: 14,
                  paddingHorizontal: 16,
                  justifyContent: 'center',
                  backgroundColor: chrome.surface,
                  borderWidth: 2,
                  borderColor: chrome.line,
                }}
              >
                <Text style={{ fontFamily: 'OswaldMedium', fontSize: metricsBody, lineHeight: metricsBody + 4, color: chrome.text }}>
                  Unpair watch
                </Text>
              </TvFocusPressable>
            ) : null}
            </>
          ) : null}
        </View>
      );
    }
    case 'sound': {
      const links = optionLinks('voice-countdown');
      return (
        <View
          style={{ gap }}
          onLayout={(event) => {
            const next = event.nativeEvent.layout;
            rememberPlace('voice-countdown', next.y, next.height);
          }}
        >
          {heading('Countdown')}
          <TvToggle
            label="Voice countdown"
            help="Three, two, one before every round and rest ends. The beep at zero stays."
            value={voiceCountdown}
            onValueChange={onVoiceCountdown}
            testID="voice-countdown"
            accent={accent}
            onHost={(node) => bind('voice-countdown', node)}
            onFocus={() => onDetail('voice-countdown')}
            {...links}
          />
        </View>
      );
    }
    case 'logo': {
      const entry = optionLinks('logo-entry');
      const field = optionLinks('logo-url');
      const save = optionLinks('logo-url-load');
      const blur = optionLinks('logo-blur');
      const resetLinks = optionLinks('reset-brand');
      const logoMinHeight = Math.max(tvScaled(56, width, height), metricsBody + tvScaled(28, width, height));
      return (
        <View style={{ gap }} onLayout={(e) => rememberDetailRoot(e.nativeEvent.layout.y)}>
          <View
            onLayout={(e) => {
              const next = e.nativeEvent.layout;
              rememberPlace('logo-entry', next.y, next.height);
            }}
          >
            <SettingChoice
              id="logo-entry"
              label="Send a logo"
              selected={false}
              accent={accent}
              width={undefined}
              minHeight={logoMinHeight}
              fontSize={metricsBody}
              onPress={() => focusOption('logo-url')}
              onBind={bind}
              onFocus={() => onDetail('logo-entry')}
              {...entry}
            />
          </View>
          <View
            onLayout={(e) => {
              const next = e.nativeEvent.layout;
              rememberPlace('logo-url', next.y, next.height);
              rememberPlace('logo-url-load', next.y, next.height);
            }}
          >
            <TvLogoTransfer branding={branding} update={async (patch) => update(patch)} accent={accent}>
              <TvLogoUrl
                onStored={async (logoUri) => update({ logoUri })}
                field={{
                  up: field.focusUp,
                  down: field.focusDown,
                  left: field.focusLeft,
                  right: field.focusRight,
                  onHost: (node) => bind('logo-url', node),
                  onFocus: () => onDetail('logo-url'),
                }}
                save={{
                  up: save.focusUp,
                  down: save.focusDown,
                  left: save.focusLeft,
                  right: save.focusRight,
                  onHost: (node) => bind('logo-url-load', node),
                  onFocus: () => onDetail('logo-url-load'),
                }}
              />
            </TvLogoTransfer>
          </View>
          <View
            onLayout={(e) => {
              const next = e.nativeEvent.layout;
              rememberPlace('logo-blur', next.y, next.height);
            }}
          >
            <TvToggle
              label="Blur the full-bleed logo"
              value={branding.logoBlur}
              onValueChange={(logoBlur) => void update({ logoBlur })}
              disabled={branding.logoPlacement !== 'fullBleed'}
              testID="logo-blur"
              accent={accent}
              onHost={(node) => bind('logo-blur', node)}
              onFocus={() => onDetail('logo-blur')}
              {...blur}
            />
          </View>
          <View
            onLayout={(e) => {
              const next = e.nativeEvent.layout;
              rememberPlace('reset-brand', next.y, next.height);
            }}
          >
            <SettingChoice
              id="reset-brand"
              label={RESET_BRAND_LABEL}
              selected={false}
              accent="#FF8A7A"
              width={undefined}
              minHeight={logoMinHeight}
              fontSize={metricsBody}
              onPress={() => void reset()}
              onBind={bind}
              onFocus={() => onDetail('reset-brand')}
              {...resetLinks}
            />
          </View>
        </View>
      );
    }
    default: {
      const unexpected: never = categoryId;
      return unexpected;
    }
  }
}

function SettingChoice({
  id,
  label,
  selected,
  accent,
  width,
  minHeight,
  fontSize,
  onPress,
  onBind,
  onFocus,
  focusUp,
  focusDown,
  focusLeft,
  focusRight,
}: {
  id: string;
  label: string;
  selected: boolean;
  accent: string;
  width: number | undefined;
  minHeight: number;
  fontSize: number;
  onPress: () => void;
  onBind: (id: string, node: unknown) => void;
  onFocus: () => void;
  focusUp: TvFocusTag | null;
  focusDown: TvFocusTag | null;
  focusLeft: TvFocusTag | null;
  focusRight: TvFocusTag | null;
}) {
  return (
    <TvFocusPressable
      testID={id}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accent={accent}
      onHost={(node) => onBind(id, node)}
      onPress={onPress}
      onFocus={onFocus}
      focusUp={focusUp}
      focusDown={focusDown}
      focusLeft={focusLeft}
      focusRight={focusRight}
      style={{
        minHeight,
        width,
        flexGrow: width ? 0 : 1,
        borderRadius: 14,
        paddingHorizontal: 16,
        justifyContent: 'center',
        backgroundColor: selected ? chrome.surfaceRaised : chrome.surface,
        borderWidth: 2,
        borderColor: selected ? accent : chrome.line,
      }}
    >
      <Text style={{ fontFamily: 'OswaldMedium', fontSize, lineHeight: fontSize + 4, color: selected ? accent : chrome.text }} numberOfLines={1}>
        {label}
      </Text>
    </TvFocusPressable>
  );
}

function HolidayAnimationsToggle({
  accent,
  rememberPlace,
  optionLinks,
  bind,
  onDetail,
  branding,
  update,
}: {
  accent: string;
  rememberPlace: (id: string, y: number, height: number, section?: string) => void;
  optionLinks: (id: string) => {
    focusUp: TvFocusTag | null;
    focusDown: TvFocusTag | null;
    focusLeft: TvFocusTag | null;
    focusRight: TvFocusTag | null;
  };
  bind: (id: string, node: unknown) => void;
  onDetail: (id: string) => void;
  branding: Branding;
  update: (patch: Partial<Branding>) => Promise<void> | void;
}) {
  const { preferences, update: updatePreferences } = usePreferences();
  const links = optionLinks('holiday-animations');
  return (
    <View
      onLayout={(event) => {
        const next = event.nativeEvent.layout;
        rememberPlace('holiday-animations', next.y, next.height);
      }}
    >
      <TvToggle
        label="Holiday animations"
        help="On holidays, a light animation with character marks and a rare flyover plays behind the logo. Gym colors stay as they are."
        value={preferences.holidayAnimations}
        onValueChange={(holidayAnimations) => {
          void updatePreferences({ holidayAnimations });
          if (holidayAnimations && branding.festiveTheme === 'off') void update({ festiveTheme: 'auto' });
        }}
        testID="holiday-animations"
        accent={accent}
        scale={false}
        onHost={(node) => bind('holiday-animations', node)}
        onFocus={() => onDetail('holiday-animations')}
        {...links}
      />
    </View>
  );
}

function HolidayPreviewLines({
  group,
  lines,
  choice,
}: {
  group: SettingsRow;
  lines: (title: string, group: SettingsRow | undefined, render: (id: string, itemWidth: number | undefined) => ReactElement) => ReactElement | null;
  choice: (id: string, label: string, active: boolean, onPress: () => void, itemWidth: number | undefined) => ReactElement;
}) {
  const preview = useHolidayPreview();
  return lines('Preview holiday', group, (id, itemWidth) => {
    if (id === 'holiday-preview-live') {
      return choice(id, 'Live date', preview === null, () => setHolidayPreview(null), itemWidth);
    }
    const holiday = HOLIDAY_WINDOWS.find((item) => `holiday-preview-${item.id}` === id);
    return choice(id, holiday?.name ?? id, preview === holiday?.id, () => {
      if (holiday) setHolidayPreview(holiday.id);
    }, itemWidth);
  });
}

function FestiveThemeChoice({
  id,
  theme,
  branding,
  update,
  choice,
  itemWidth,
}: {
  id: string;
  theme: (typeof FESTIVE_THEMES)[number] | undefined;
  branding: Branding;
  update: (patch: Partial<Branding>) => Promise<void> | void;
  choice: (id: string, label: string, active: boolean, onPress: () => void, itemWidth: number | undefined) => ReactElement;
  itemWidth: number | undefined;
}) {
  const { preferences, update: updatePreferences } = usePreferences();
  const selected = festivePickerSelection(branding.festiveTheme, preferences.holidayAnimations);
  return choice(id, theme?.name ?? id, selected === theme?.id, () => {
    if (!theme) return;
    if (theme.id === 'off') {
      void updatePreferences({ holidayAnimations: false });
      void update(festiveThemePatch(branding, 'off'));
      return;
    }
    if (theme.id === 'auto') {
      void updatePreferences({ holidayAnimations: true });
      void update(festiveThemePatch(branding, 'auto'));
      return;
    }
    void update(festiveThemePatch(branding, theme.id));
  }, itemWidth);
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: chrome.bg },
  split: { flex: 1, flexDirection: 'row' },
  sidebar: {
    borderRightWidth: 2,
    borderRightColor: chrome.line,
    paddingRight: 16,
  },
  remoteRow: { flexDirection: 'row', alignItems: 'stretch' },
  remoteButton: { flex: 1 },
  /** Sits on the Remote row's right edge, into the sidebar padding, and redirects into the pairing controls. */
  remoteEntry: { width: 20, marginRight: -16 },
  detail: { flex: 1, minWidth: 0 },
  detailBody: { flex: 1, minWidth: 0 },
  detailScroll: { flex: 1, alignSelf: 'stretch', minWidth: 0 },
  /** Sound sizes to its row so the focus guide below can fill the empty pane. */
  detailScrollShrink: { flexGrow: 0, alignSelf: 'stretch', minWidth: 0 },
  soundGuide: { flex: 1 },
  title: { fontFamily: 'Oswald' },
  detailTitle: { fontFamily: 'Oswald' },
  header: {
    fontFamily: 'OswaldMedium',
    color: chrome.muted,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  prompt: {
    alignSelf: 'stretch',
    width: '100%',
    flexShrink: 1,
    fontFamily: 'OswaldMedium',
  },
  sideRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mark: { width: 8, alignSelf: 'stretch', borderRadius: 4, minHeight: 28 },
  line: { flexDirection: 'row', alignItems: 'stretch' },
  name: {
    color: chrome.text,
    fontFamily: 'Oswald',
    borderWidth: 2,
    borderColor: chrome.line,
    borderRadius: 14,
    paddingHorizontal: 16,
    backgroundColor: chrome.surface,
  },
});
