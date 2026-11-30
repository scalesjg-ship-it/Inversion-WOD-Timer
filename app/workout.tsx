import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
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
import { resetWorkoutDraft, setWorkoutDraft, useWorkoutDraft } from '@/src/timer/workoutDraft';
import {
  addPart,
  canAddPart,
  movePart,
  newPart,
  PART_CHOICES,
  PART_REST_CHOICES,
  removePart,
  replacePart,
  setPartRest,
  setWorkoutLeadIn,
} from '@/src/timer/workoutParts';
import { TV_BODY_FONT, tvSafeBox, tvScaled } from '@/src/tv/layout';

const LEAD_IN_CHOICES = [0, 10, 20, 30] as const;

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
  const bodySize = tv ? tvScaled(TV_BODY_FONT - 6, width, height) : 15;
  const titleSize = tv ? tvScaled(36, width, height) : 22;

  // A fresh visit starts from the sample workout; a preset link loads that preset.
  useEffect(() => {
    if (!presetId) {
      resetWorkoutDraft();
      return undefined;
    }
    let active = true;
    void listPresets('multi').then((presets) => {
      if (!active) return;
      const match = presets.find((preset) => preset.id === presetId);
      if (match) setWorkoutDraft({ config: match.config, presetId: match.id, name: match.name });
    });
    return () => {
      active = false;
    };
  }, [presetId]);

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
    <SafeAreaView
      style={[styles.safe, tv && { paddingHorizontal: box.horizontal, paddingTop: box.vertical, paddingBottom: box.vertical }]}
      edges={tv ? [] : ['top', 'bottom']}
    >
      <View style={[styles.header, !tv && readableColumn]}>
        <HeaderBack onPress={() => router.back()} color={accent} />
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
                  <Action label="Edit" accent={accent} onPress={() => editPart(index)} testID={`workout-part-${index}-edit`} />
                  <Action
                    label="Move up"
                    accent={accent}
                    disabled={index === 0}
                    onPress={() => update(movePart(config, index, -1))}
                    testID={`workout-part-${index}-up`}
                  />
                  <Action
                    label="Move down"
                    accent={accent}
                    disabled={last}
                    onPress={() => update(movePart(config, index, 1))}
                    testID={`workout-part-${index}-down`}
                  />
                  <Action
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
                    onChange={(seconds) =>
                      update(replacePart(config, index, { ...part.config, workSeconds: Math.max(1, seconds) }, ''))
                    }
                    testID={`workout-part-${index}-countdown`}
                    accent={accent}
                  />
                ) : null}
              </View>
              {last ? null : (
                <View style={styles.restRow} testID={`workout-rest-${index}`}>
                  <Text style={[styles.restLabel, { fontSize: bodySize }]}>Rest before part {index + 2}</Text>
                  <View style={styles.chips}>
                    {PART_REST_CHOICES.map((seconds) => (
                      <Chip
                        key={seconds}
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
          {PART_CHOICES.map((choice) => (
            <Chip
              key={choice.id}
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
          {LEAD_IN_CHOICES.map((seconds) => (
            <Chip
              key={seconds}
              label={seconds === 0 ? 'Off' : `${seconds}s`}
              selected={config.leadInSeconds === seconds}
              onPress={() => update(setWorkoutLeadIn(config, seconds))}
              color={accent}
              testID={`workout-lead-in-${seconds}`}
            />
          ))}
        </View>
      </ScrollView>
      <View style={[styles.footer, !tv && readableColumn]}>
        <BigButton
          testID="workout-start"
          label="Start"
          color={accent}
          onPress={() => start(config, draft.presetId ? draft.name : modeTitle('multi'))}
        />
      </View>
    </SafeAreaView>
  );
}

function Action({
  label,
  accent,
  onPress,
  disabled = false,
  testID,
}: {
  label: string;
  accent: string;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
}) {
  const tv = Platform.isTV === true;
  return (
    <TvFocusPressable
      accent={accent}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      hitSlop={tv ? undefined : 6}
      style={({ pressed }) => [styles.action, tv && styles.actionTv, disabled && styles.actionOff, pressed && styles.actionPressed]}
    >
      <Text style={[styles.actionText, tv && styles.actionTextTv, { color: disabled ? chrome.muted : accent }]}>{label}</Text>
    </TvFocusPressable>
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
  footer: { paddingVertical: 12, width: '100%' },
});
