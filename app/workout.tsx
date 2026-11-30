import { router, useLocalSearchParams } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ComponentRef } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TVFocusGuideView,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { unlockAudio } from '@/src/audio/sounds';
import { useBranding } from '@/src/branding/BrandingProvider';
import { readableDigitColor } from '@/src/branding/color';
import { PresetShelf } from '@/src/components/PresetShelf';
import { ProductMark } from '@/src/components/ProductMark';
import { TvFocusPressable } from '@/src/components/TvFocus';
import { BigButton, Chip, HeaderBack, TimeField } from '@/src/components/ui';
import { useTimerSession } from '@/src/session/TimerSession';
import { chrome } from '@/src/theme/chrome';
import { readableColumn } from '@/src/theme/layout';
import { MAX_PARTS, normalizeConfig } from '@/src/timer/engine';
import { formatSeconds } from '@/src/timer/format';
import { modeTitle } from '@/src/timer/labels';
import { listPresets, presetSummary, type SavedPreset } from '@/src/timer/presetStorage';
import type { TimerConfig } from '@/src/timer/types';
import { draftAction, setWorkoutDraft, useWorkoutDraft } from '@/src/timer/workoutDraft';
import {
  addPart,
  canAddPart,
  editedPartName,
  movePart,
  newPart,
  PART_CHOICES,
  PART_REST_CHOICES,
  removePart,
  replacePart,
  setPartRest,
  setWorkoutLeadIn,
} from '@/src/timer/workoutParts';
import type { TvFocusTag } from '@/src/components/TvTabFocus';
import { TV_BODY_FONT, tvSafeBox, tvScaled } from '@/src/tv/layout';
import { useTvFocusTag } from '@/src/tv/useTvFocusTag';
import { showsOnScreenBack } from '@/src/tv/timerTransport';
import { workoutFocusLinks, workoutFocusRows, type FocusNeighbor } from '@/src/tv/workoutFocus';

const LEAD_IN_CHOICES = [0, 10, 20, 30] as const;
/** Phones and web have no focus guide. The same screen still lays out. */
const Guide = TVFocusGuideView ?? View;

type Host = ComponentRef<typeof Pressable>;

const RememberHostContext = createContext<(id: string, node: Host | null) => void>(() => {});

function FocusBridge({ destination, style }: { destination: Host; style: StyleProp<ViewStyle> }) {
  // Re-render once the button is in the window. tvOS keeps the first destination
  // it was given, and that pass can run before the button exists.
  const [, setPass] = useState(0);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setPass((current) => current + 1));
    return () => cancelAnimationFrame(frame);
  }, [destination]);
  return <Guide destinations={[destination]} collapsable={false} style={style} />;
}

function readParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

/** One part's settings without the lead-in, which a part does not have. */
function partDetail(config: TimerConfig): string {
  return presetSummary(config).replace(/^(No lead-in|\d+s lead-in) · /, '');
}

function restLabel(seconds: number): string {
  return seconds === 0 ? 'None' : formatSeconds(seconds);
}

/**
 * Build a multi-part workout: add, reorder, and remove parts, set the rest
 * between them, and save the whole thing as one named preset. Editing a part
 * opens the normal setup screen for that part's mode.
 */
export default function WorkoutScreen() {
  const params = useLocalSearchParams<{ presetId?: string }>();
  const presetId = readParam(params.presetId);
  const tv = Platform.isTV === true;
  const { width, height } = useWindowDimensions();
  const box = tvSafeBox(tv, width, height);
  const { branding } = useBranding();
  const accent = readableDigitColor(branding.uiColor, branding.backgroundColor);
  const { setSession } = useTimerSession();
  const draft = useWorkoutDraft();
  const config = draft.config;
  const parts = config.parts ?? [];
  const [editingCountdown, setEditingCountdown] = useState<number | null>(null);
  const [tags, setTags] = useState<Record<string, TvFocusTag | null>>({});
  const [hosts, setHosts] = useState<Record<string, Host | null>>({});
  const rememberHost = useCallback((id: string, node: Host | null) => {
    setHosts((current) => (current[id] === node ? current : { ...current, [id]: node }));
  }, []);
  const setTag = useCallback((id: string, tag: TvFocusTag | null) => {
    setTags((current) => (current[id] === tag ? current : { ...current, [id]: tag }));
  }, []);
  const focusRows = useMemo(
    () =>
      workoutFocusRows({
        partCount: parts.length,
        countdownPart: editingCountdown,
        restChoiceCount: PART_REST_CHOICES.length,
        addChoiceCount: PART_CHOICES.length,
        canAdd: parts.length < MAX_PARTS,
        leadInChoiceCount: LEAD_IN_CHOICES.length,
        includeBack: showsOnScreenBack(tv, Platform.OS),
      }),
    [editingCountdown, parts.length, tv],
  );
  const links = useMemo(() => workoutFocusLinks(focusRows), [focusRows]);
  const neighbor = (id: string, direction: keyof FocusNeighbor): TvFocusTag | null => {
    const next = links[id]?.[direction];
    return next ? tags[next] ?? null : null;
  };
  const bodySize = tv ? tvScaled(TV_BODY_FONT - 6, width, height) : 15;
  const titleSize = tv ? tvScaled(36, width, height) : 22;

  // The menu resets a new workout, and a preset card loads that preset, both
  // before navigation. Mounting again on the way back from the part editor
  // keeps the draft. A deep link whose preset is not loaded yet still loads.
  useEffect(() => {
    if (draftAction(presetId, draft.presetId) !== 'load') return undefined;
    let active = true;
    void listPresets('multi').then((presets) => {
      if (!active) return;
      const match = presets.find((preset) => preset.id === presetId);
      if (match) setWorkoutDraft({ config: match.config, presetId: match.id, name: match.name });
    });
    return () => {
      active = false;
    };
  }, [draft.presetId, presetId]);

  const update = (next: TimerConfig) => setWorkoutDraft({ config: next });
  const loadPreset = (preset: SavedPreset) => setWorkoutDraft({ config: preset.config, presetId: preset.id, name: preset.name });
  const start = (workout: TimerConfig, name: string) => {
    unlockAudio();
    setSession({ config: normalizeConfig(workout), label: name });
    router.push('/timer');
  };

  const editPart = (index: number) => {
    const part = parts[index];
    if (!part) return;
    if (part.config.mode === 'countdown') {
      setEditingCountdown((current) => (current === index ? null : index));
      return;
    }
    router.push({ pathname: '/setup', params: { mode: part.config.mode, part: String(index) } });
  };

  return (
    <RememberHostContext.Provider value={rememberHost}>
    <SafeAreaView
      style={[styles.safe, tv && { paddingHorizontal: box.horizontal, paddingTop: box.vertical, paddingBottom: box.vertical }]}
      edges={tv ? [] : ['top', 'bottom']}
    >
      <View style={[styles.header, !tv && readableColumn]}>
        <FocusBack color={accent} focusDown={neighbor('back', 'down')} onTag={(tag) => setTag('back', tag)} />
        <ProductMark variant="kicker" />
      </View>
      <ScrollView contentContainerStyle={[styles.content, !tv && readableColumn]} testID="screen-workout">
        <Text style={[styles.title, tv && { fontSize: tvScaled(56, width, height), lineHeight: tvScaled(64, width, height) }]}>
          {modeTitle('multi')}
        </Text>
        <Text style={[styles.summary, { fontSize: bodySize, lineHeight: bodySize + 6 }]} testID="workout-summary">
          {presetSummary(config)}
        </Text>

        <PresetShelf
          mode="multi"
          accent={accent}
          config={config}
          selectedId={draft.presetId}
          onLoad={loadPreset}
          onStart={(preset) => start(preset.config, preset.name)}
          onClearSelection={() => setWorkoutDraft({ presetId: '', name: modeTitle('multi') })}
          focusUp={neighbor('presets', 'up')}
          focusDown={neighbor('presets', 'down')}
          onAnchor={(tag) => setTag('presets', tag)}
        />

        <Text style={styles.section}>Parts</Text>
        {parts.map((part, index) => {
          const last = index === parts.length - 1;
          return (
            <View key={`${index}-${part.name}`} style={styles.partBlock} testID={`workout-part-${index}`}>
              <View style={[styles.partCard, tv && styles.partCardTv]}>
                <Text style={[styles.partTitle, { fontSize: titleSize, lineHeight: titleSize + 6 }]} numberOfLines={1}>
                  {index + 1}. {part.name}
                </Text>
                <Text style={[styles.partDetail, { fontSize: bodySize, lineHeight: bodySize + 6 }]} numberOfLines={2}>
                  {modeTitle(part.config.mode)} · {partDetail(part.config)}
                </Text>
                <View style={styles.actions}>
                  <Action
                    id={`part-${index}-edit`}
                    links={links}
                    tags={tags}
                    onTag={setTag}
                    preferred={index === 0}
                    label="Edit"
                    accent={accent}
                    onPress={() => editPart(index)}
                    testID={`workout-part-${index}-edit`}
                  />
                  <Action
                    id={`part-${index}-up`}
                    links={links}
                    tags={tags}
                    onTag={setTag}
                    label="Move up"
                    accent={accent}
                    disabled={index === 0}
                    onPress={() => update(movePart(config, index, -1))}
                    testID={`workout-part-${index}-up`}
                  />
                  <Action
                    id={`part-${index}-down`}
                    links={links}
                    tags={tags}
                    onTag={setTag}
                    label="Move down"
                    accent={accent}
                    disabled={last}
                    onPress={() => update(movePart(config, index, 1))}
                    testID={`workout-part-${index}-down`}
                  />
                  <Action
                    id={`part-${index}-remove`}
                    links={links}
                    tags={tags}
                    onTag={setTag}
                    label="Remove"
                    accent={accent}
                    disabled={parts.length <= 1}
                    onPress={() => {
                      setEditingCountdown(null);
                      update(removePart(config, index));
                    }}
                    testID={`workout-part-${index}-remove`}
                  />
                </View>
                {editingCountdown === index && part.config.mode === 'countdown' ? (
                  <TimeField
                    label="Countdown"
                    seconds={part.config.workSeconds}
                    onChange={(seconds) => {
                      const name = editedPartName(part, part.name, modeTitle('countdown'));
                      update(replacePart(config, index, { ...part.config, workSeconds: Math.max(1, seconds) }, name));
                    }}
                    testID={`workout-part-${index}-countdown`}
                    accent={accent}
                  />
                ) : null}
              </View>
              {last ? null : (
                <View style={styles.restRow} testID={`workout-rest-${index}`}>
                  <Text style={[styles.restLabel, { fontSize: bodySize }]}>Rest before part {index + 2}</Text>
                  <View style={styles.chips}>
                    {PART_REST_CHOICES.map((seconds, choice) => (
                      <FocusChip
                        key={seconds}
                        id={`rest-${index}-${choice}`}
                        links={links}
                        tags={tags}
                        onTag={setTag}
                        label={restLabel(seconds)}
                        selected={part.restAfterSeconds === seconds}
                        onPress={() => update(setPartRest(config, index, seconds))}
                        color={accent}
                        testID={`workout-rest-${index}-${seconds}`}
                      />
                    ))}
                  </View>
                  {PART_REST_CHOICES.some((seconds) => seconds === part.restAfterSeconds) ? null : (
                    <Text style={[styles.partDetail, { fontSize: bodySize }]}>Now {formatSeconds(part.restAfterSeconds)}</Text>
                  )}
                </View>
              )}
            </View>
          );
        })}

        <Text style={styles.section}>
          Add part {canAddPart(config) ? '' : `(the limit is ${MAX_PARTS})`}
        </Text>
        <View style={styles.chips}>
          {PART_CHOICES.map((choice, choiceIndex) => (
            <FocusChip
              key={choice.id}
              id={`add-${choiceIndex}`}
              links={links}
              tags={tags}
              onTag={setTag}
              focusable={canAddPart(config)}
              label={`+ ${choice.label}`}
              selected={false}
              onPress={() => {
                if (!canAddPart(config)) return;
                update(addPart(config, newPart(choice.id)));
              }}
              color={accent}
              testID={`workout-add-${choice.id}`}
            />
          ))}
        </View>

        <Text style={styles.section}>Lead-in</Text>
        <View style={styles.chips}>
          {LEAD_IN_CHOICES.map((seconds, choice) => (
            <FocusChip
              key={seconds}
              id={`lead-${choice}`}
              links={links}
              tags={tags}
              onTag={setTag}
              releaseDown={tv}
              label={seconds === 0 ? 'Off' : `${seconds}s`}
              selected={config.leadInSeconds === seconds}
              onPress={() => update(setWorkoutLeadIn(config, seconds))}
              color={accent}
              testID={`workout-lead-in-${seconds}`}
            />
          ))}
        </View>
        {tv && hosts.start ? (
          // The chips sit in the scroller and Start sits under it. Down lands on
          // this strip, which sends focus to Start.
          <FocusBridge destination={hosts.start} style={styles.focusBridge} />
        ) : null}
      </ScrollView>
      <View style={[styles.footer, !tv && readableColumn]}>
        {tv && hosts.start ? (
          // Same hop outside the scroller, for a Down that has already left it.
          <FocusBridge destination={hosts.start} style={styles.focusBridge} />
        ) : null}
        {tv && hosts['lead-0'] ? (
          // Up from Start hits this strip, directly above the button, and returns
          // to the lead-in row. It is closer to Start than the strip above it.
          <FocusBridge destination={hosts['lead-0']} style={styles.focusBridge} />
        ) : null}
        <FocusStart
          id="start"
          links={links}
          tags={tags}
          onTag={setTag}
          releaseUp={tv}
          label="Start"
          color={accent}
          onPress={() => start(config, draft.presetId ? draft.name : modeTitle('multi'))}
        />
      </View>
    </SafeAreaView>
    </RememberHostContext.Provider>
  );
}

function useNeighbor(
  id: string,
  links: Record<string, FocusNeighbor>,
  tags: Record<string, TvFocusTag | null>,
  onTag: (id: string, tag: TvFocusTag | null) => void,
  focusable: boolean,
) {
  const rememberHost = useContext(RememberHostContext);
  const [tag, onHost] = useTvFocusTag();
  const remember = useCallback(
    (node: Host | null) => {
      rememberHost(id, focusable ? node : null);
      onHost(node);
    },
    [focusable, id, onHost, rememberHost],
  );
  useEffect(() => {
    onTag(id, focusable ? tag : null);
  }, [focusable, id, onTag, tag]);
  const dest = (direction: keyof FocusNeighbor): TvFocusTag | null => {
    const next = links[id]?.[direction];
    return next ? tags[next] ?? null : null;
  };
  return { up: dest('up'), down: dest('down'), left: dest('left'), right: dest('right'), onHost: remember };
}

function FocusBack({
  color,
  focusDown,
  onTag,
}: {
  color: string;
  focusDown: TvFocusTag | null;
  onTag: (tag: TvFocusTag | null) => void;
}) {
  const [tag, onHost] = useTvFocusTag();
  useEffect(() => {
    onTag(tag);
  }, [onTag, tag]);
  return <HeaderBack onPress={() => router.back()} color={color} focusDown={focusDown} onHost={onHost} />;
}

function Action({
  id,
  links,
  tags,
  onTag,
  label,
  accent,
  onPress,
  disabled = false,
  preferred = false,
  testID,
}: {
  id: string;
  links: Record<string, FocusNeighbor>;
  tags: Record<string, TvFocusTag | null>;
  onTag: (id: string, tag: TvFocusTag | null) => void;
  label: string;
  accent: string;
  onPress: () => void;
  disabled?: boolean;
  preferred?: boolean;
  testID: string;
}) {
  const tv = Platform.isTV === true;
  const focus = useNeighbor(id, links, tags, onTag, !disabled);
  return (
    <TvFocusPressable
      accent={accent}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      focusable={disabled ? false : undefined}
      onHost={focus.onHost}
      focusUp={focus.up}
      focusDown={focus.down}
      focusLeft={focus.left}
      focusRight={focus.right}
      hasTVPreferredFocus={tv && preferred ? true : undefined}
      onPress={onPress}
      testID={testID}
      hitSlop={tv ? undefined : 6}
      style={({ pressed }) => [styles.action, tv && styles.actionTv, disabled && styles.actionOff, pressed && styles.actionPressed]}
    >
      <Text style={[styles.actionText, tv && styles.actionTextTv, { color: disabled ? chrome.muted : accent }]}>{label}</Text>
    </TvFocusPressable>
  );
}

function FocusChip({
  id,
  links,
  tags,
  onTag,
  focusable = true,
  releaseDown = false,
  ...chip
}: {
  id: string;
  links: Record<string, FocusNeighbor>;
  tags: Record<string, TvFocusTag | null>;
  onTag: (id: string, tag: TvFocusTag | null) => void;
  focusable?: boolean;
  /** Let Down fall into the focus guide under this chip instead of a direct link. */
  releaseDown?: boolean;
  label: string;
  selected: boolean;
  onPress: () => void;
  color: string;
  testID: string;
}) {
  const focus = useNeighbor(id, links, tags, onTag, focusable);
  return (
    <Chip
      {...chip}
      focusable={focusable}
      onHost={focus.onHost}
      focusUp={focus.up}
      focusDown={releaseDown ? null : focus.down}
      focusLeft={focus.left}
      focusRight={focus.right}
    />
  );
}

function FocusStart({
  id,
  links,
  tags,
  onTag,
  releaseUp = false,
  label,
  color,
  onPress,
}: {
  id: string;
  links: Record<string, FocusNeighbor>;
  tags: Record<string, TvFocusTag | null>;
  onTag: (id: string, tag: TvFocusTag | null) => void;
  /** Let Up fall into the focus guide above Start instead of a direct link. */
  releaseUp?: boolean;
  label: string;
  color: string;
  onPress: () => void;
}) {
  const focus = useNeighbor(id, links, tags, onTag, true);
  return (
    <BigButton
      testID="workout-start"
      label={label}
      color={color}
      onPress={onPress}
      onHost={focus.onHost}
      focusUp={releaseUp ? null : focus.up}
      focusDown={focus.down}
      focusLeft={focus.left}
      focusRight={focus.right}
    />
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: chrome.bg, paddingHorizontal: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8 },
  content: { gap: 12, paddingTop: 12, paddingBottom: 24 },
  title: { fontFamily: 'Oswald', fontSize: 48, color: chrome.text, lineHeight: 52 },
  summary: { color: chrome.muted },
  section: {
    marginTop: 8,
    color: chrome.muted,
    fontFamily: 'OswaldMedium',
    fontSize: 13,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  partBlock: { gap: 8 },
  partCard: {
    gap: 6,
    padding: 14,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: chrome.line,
    backgroundColor: chrome.surface,
  },
  partCardTv: { padding: 20, borderRadius: 20 },
  partTitle: { color: chrome.text, fontFamily: 'Oswald' },
  partDetail: { color: chrome.muted },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  action: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: chrome.line,
    justifyContent: 'center',
    backgroundColor: chrome.surfaceRaised,
  },
  actionTv: { minHeight: 56, paddingHorizontal: 18, borderRadius: 14, borderWidth: 2 },
  actionOff: { opacity: 0.4 },
  actionPressed: { opacity: 0.7 },
  actionText: { fontFamily: 'OswaldMedium', fontSize: 16 },
  actionTextTv: { fontSize: 24 },
  restRow: { gap: 6, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: chrome.line, marginLeft: 8 },
  restLabel: { color: chrome.text, fontFamily: 'OswaldMedium' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  /** Invisible focus strip between the lead-in row and Start. Tall enough for tvOS to treat it as a target. */
  focusBridge: { alignSelf: 'stretch', height: 28 },
  footer: { paddingVertical: 12, width: '100%' },
});
