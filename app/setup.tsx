import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useBranding } from '@/src/branding/BrandingProvider';
import { readableDigitColor } from '@/src/branding/color';
import { PresetShelf } from '@/src/components/PresetShelf';
import { ProductMark } from '@/src/components/ProductMark';
import { TvSetupFocus, useTvSetupFocus } from '@/src/components/TvSetupFocus';
import { BigButton, Chip, HeaderBack, NumberStepper, TimeField, TvCountRow, TvLinkedStart, TvToggle } from '@/src/components/ui';
import { useTimerSession } from '@/src/session/TimerSession';
import { unlockAudio } from '@/src/audio/sounds';
import { chrome } from '@/src/theme/chrome';
import { readableColumn } from '@/src/theme/layout';
import { TV_BODY_FONT, TV_SAFE_HORIZONTAL, tvSafeBox } from '@/src/tv/layout';
import { tvSetupFrame, tvSetupMetrics, tvSetupScaled } from '@/src/tv/setupLayout';
import { conditioningSetupRows } from '@/src/tv/setupNav';
import { showsOnScreenBack } from '@/src/tv/timerTransport';
import { normalizeConfig } from '@/src/timer/engine';
import { modeTitle } from '@/src/timer/labels';
import { defaultConfig, INTERVAL_PRESETS, type IntervalPreset } from '@/src/timer/presets';
import { listPresets, presetSummary, type SavedPreset } from '@/src/timer/presetStorage';
import { getWorkoutDraft, setWorkoutDraft, useWorkoutDraft } from '@/src/timer/workoutDraft';
import { partEditorExitField } from '@/src/tv/partEditorFocus';
import { editedPartName, replacePart } from '@/src/timer/workoutParts';
import type { TimerConfig, TimerMode } from '@/src/timer/types';

function readParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

function readMode(value: string | string[] | undefined): TimerMode | null {
  const raw = readParam(value);
  switch (raw) {
    case 'forTime':
    case 'amrap':
    case 'emom':
      return raw;
    case 'tabata':
    case 'rounds':
    case 'intervals':
      return 'intervals';
    default:
      return null;
  }
}

export default function SetupScreen() {
  const params = useLocalSearchParams<{ mode?: string; presetId?: string; part?: string }>();
  const mode = readMode(params.mode);
  const presetId = readParam(params.presetId);
  const { branding } = useBranding();
  const { setSession } = useTimerSession();
  const accent = readableDigitColor(branding.uiColor, branding.backgroundColor);
  // Opened from the multi-part builder to edit one part of the draft workout.
  const draft = useWorkoutDraft();
  const partIndex = Number.parseInt(readParam(params.part), 10);
  const editingPart = Number.isInteger(partIndex) ? draft.config.parts?.[partIndex] : undefined;
  const partEdit =
    editingPart && editingPart.config.mode === mode
      ? { index: partIndex, total: draft.config.parts?.length ?? 1, config: editingPart.config, name: editingPart.name }
      : null;

  if (!mode) {
    const showBack = showsOnScreenBack(Platform.isTV === true, Platform.OS);
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.title}>Pick a conditioning mode.</Text>
        {showBack ? <BigButton label="Back" color={accent} onPress={() => router.back()} /> : null}
      </SafeAreaView>
    );
  }

  return (
    <SetupForm
      key={partEdit ? `${mode}-part-${partEdit.index}` : mode}
      mode={mode}
      accent={accent}
      presetId={presetId}
      partEdit={partEdit}
      onStart={(config, label) => {
        if (partEdit) {
          // A built-in or saved preset name (Tabata, Boxing) names the part.
          // A name the app made up is regenerated for the new settings.
          const current = getWorkoutDraft().config;
          const name = editedPartName(current.parts?.[partEdit.index], label, modeTitle(mode));
          setWorkoutDraft({ config: replacePart(current, partEdit.index, config, name) });
          router.back();
          return;
        }
        unlockAudio();
        setSession({ config, label });
        router.push('/timer');
      }}
    />
  );
}

interface PartEdit {
  index: number;
  total: number;
  config: TimerConfig;
  name: string;
}

function SetupForm({
  mode,
  accent,
  presetId,
  partEdit = null,
  onStart,
}: {
  mode: TimerMode;
  accent: string;
  presetId: string;
  /** Editing one part of a multi-part workout: no lead-in, and Save part instead of Start. */
  partEdit?: PartEdit | null;
  onStart: (config: TimerConfig, label: string) => void;
}) {
  const tv = Platform.isTV === true;
  const { width, height } = useWindowDimensions();
  const box = tvSafeBox(tv, width, height);
  const initial = partEdit?.config ?? defaultConfig(mode);
  const [leadInSeconds, setLeadInSeconds] = useState(partEdit ? 0 : initial.leadInSeconds);
  const [workSeconds, setWorkSeconds] = useState(
    mode === 'forTime' ? (initial.workSeconds > 0 ? initial.workSeconds : 12 * 60) : initial.workSeconds,
  );
  const [restSeconds, setRestSeconds] = useState(initial.restSeconds);
  const [rounds, setRounds] = useState(initial.rounds);
  const [warningSeconds, setWarningSeconds] = useState(initial.warningSeconds);
  const [capOn, setCapOn] = useState(mode === 'forTime' && partEdit !== null && initial.workSeconds > 0);
  const [pickedPreset, setPickedPreset] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [runLabel, setRunLabel] = useState(partEdit?.name || modeTitle(mode));
  const startLabel = partEdit ? 'Save part' : 'Start';
  const title = partEdit ? `Part ${partEdit.index + 1} · ${modeTitle(mode)}` : modeTitle(mode);
  // A For Time part before the last needs a cap, or the parts after it never start.
  const capRequired = mode === 'forTime' && partEdit !== null && partEdit.index < partEdit.total - 1;
  // Lead-in is the row that links Down to Start. A part has no lead-in, so the
  // last control of that mode takes the link instead.
  const exitField = partEdit ? partEditorExitField(mode) : null;

  const loadPreset = useCallback((preset: SavedPreset) => {
    setLeadInSeconds(preset.config.leadInSeconds);
    setRestSeconds(preset.config.restSeconds);
    setRounds(preset.config.rounds);
    setWarningSeconds(preset.config.warningSeconds);
    setPickedPreset(null);
    if (preset.config.mode === 'forTime') {
      if (preset.config.workSeconds > 0) {
        setCapOn(true);
        setWorkSeconds(preset.config.workSeconds);
      } else {
        setCapOn(false);
      }
    } else {
      setWorkSeconds(preset.config.workSeconds);
    }
    setSelectedId(preset.id);
    setRunLabel(preset.name);
  }, []);

  useEffect(() => {
    if (!presetId) return undefined;
    let active = true;
    void listPresets(mode).then((presets) => {
      if (!active) return;
      const match = presets.find((preset) => preset.id === presetId);
      if (match) loadPreset(match);
    });
    return () => {
      active = false;
    };
  }, [loadPreset, mode, presetId]);

  const capActive = capOn || capRequired;
  const editing = partEdit != null;
  const formRows = useMemo(() => {
    if (mode === 'countdown' || mode === 'multi') return [];
    return conditioningSetupRows({
      mode,
      partEdit: editing,
      capVisible: mode === 'forTime' && capActive,
      capSwitch: mode === 'forTime' && !capRequired,
      intervalPresetIds: INTERVAL_PRESETS.map((preset) => `interval-preset-${preset.id}`),
    });
  }, [capActive, capRequired, editing, mode]);
  const config = normalizeConfig({
    mode,
    leadInSeconds,
    workSeconds: mode === 'forTime' && !capActive ? 0 : workSeconds,
    restSeconds,
    rounds,
    warningSeconds: mode === 'intervals' ? warningSeconds : 0,
  });

  const summary = presetSummary(config);
  const applyBuiltIn = (preset: IntervalPreset) => {
    setWorkSeconds(preset.workSeconds);
    setRestSeconds(preset.restSeconds);
    setRounds(preset.rounds);
    setLeadInSeconds(preset.leadInSeconds);
    setWarningSeconds(preset.warningSeconds);
    setPickedPreset(preset.id);
    setSelectedId('');
    setRunLabel(preset.name);
  };
  const editInterval = () => setPickedPreset(null);
  const intervalPresets = mode === 'intervals' ? (
    <ChipRow
      centered={tv}
      accent={accent}
      options={INTERVAL_PRESETS.map((preset) => ({
        label: preset.name,
        selected: pickedPreset === preset.id,
        onPress: () => applyBuiltIn(preset),
        testID: `interval-preset-${preset.id}`,
      }))}
    />
  ) : null;
  const intervalWarning = mode === 'intervals' ? (
    <ChipRow
      alignSteppers={tv}
      accent={accent}
      exit={exitField === 'warning'}
      options={[0, 10, 30].map((seconds) => ({
        label: seconds === 0 ? 'Off' : `${seconds}s`,
        selected: warningSeconds === seconds,
        onPress: () => {
          editInterval();
          setWarningSeconds(seconds);
        },
        testID: `interval-warning-${seconds}`,
      }))}
    />
  ) : null;
  const shelf = (
    <PresetShelf
      mode={mode}
      accent={accent}
      config={config}
      selectedId={selectedId}
      wideSave={tv}
      onLoad={loadPreset}
      onStart={(preset) => onStart(preset.config, preset.name)}
      onClearSelection={() => {
        setSelectedId('');
        setRunLabel(modeTitle(mode));
      }}
    />
  );

  if (tv) {
    const metrics = tvSetupMetrics(width, height);
    const frame = tvSetupFrame(width, height);
    const titleSize = tvSetupScaled(40, width, height);
    const formWidth = frame.formWidth;
    const appleTv = !showsOnScreenBack(true, Platform.OS);
    return (
      <TvSetupFocus rows={formRows}>
      <View style={[styles.safe, { paddingHorizontal: frame.horizontal, paddingTop: frame.vertical }]}>
        <View style={[styles.header, appleTv && styles.headerApple]}>
          <HeaderBack testID="setup-back" onPress={() => router.back()} color={accent} />
          <ProductMark variant="kicker" color={chrome.text} />
        </View>
        <View style={[styles.tvBody, { paddingBottom: frame.vertical, gap: metrics.rowGap }]}>
          <Text testID="screen-setup" style={[styles.title, styles.titleCenter, { fontSize: titleSize, lineHeight: titleSize + 6 }]}>{title}</Text>
          <Text style={[styles.summary, styles.summaryTv, styles.titleCenter]}>{summary}</Text>
          <View style={[styles.tvForm, { width: formWidth, gap: metrics.rowGap }]}>
            {capRequired ? (
              <Text style={[styles.summary, styles.summaryTv, styles.titleCenter]} testID="part-cap-required">
                A part before another part needs a cap.
              </Text>
            ) : mode === 'forTime' ? (
              <TvToggle
                preferred
                label="Time cap"
                help="Stop the clock when the cap hits."
                value={capOn}
                onValueChange={setCapOn}
                testID="for-time-cap"
                accent={accent}
              />
            ) : null}
            {mode === 'forTime' && capActive ? (
              <TimeField
                compact
                preferred={capRequired}
                exit={exitField === 'cap'}
                label="Cap"
                seconds={workSeconds}
                onChange={setWorkSeconds}
                testID="cap"
                accent={accent}
              />
            ) : null}
            {mode === 'amrap' ? (
              <>
                <ChipRow
                  centered
                  preferred
                  accent={accent}
                  options={[8, 10, 12, 15, 20].map((minutes) => ({
                    label: `${minutes} min`,
                    selected: workSeconds === minutes * 60,
                    onPress: () => setWorkSeconds(minutes * 60),
                    testID: `amrap-${minutes}`,
                  }))}
                />
                <TimeField
                  compact
                  exit={exitField === 'time'}
                  label="Time"
                  seconds={workSeconds}
                  onChange={setWorkSeconds}
                  testID="amrap"
                  accent={accent}
                />
              </>
            ) : null}
            {mode === 'emom' ? (
              <>
                <TimeField compact preferred label="Every" seconds={workSeconds} onChange={setWorkSeconds} testID="emom-every" accent={accent} />
                <ChipRow
                  centered
                  accent={accent}
                  options={[8, 10, 12, 20].map((count) => ({
                    label: `${count} rounds`,
                    selected: rounds === count,
                    onPress: () => setRounds(count),
                    testID: `emom-rounds-${count}`,
                  }))}
                />
              </>
            ) : null}
            {mode === 'intervals' ? (
              <>
                {intervalPresets}
                <TimeField
                  compact
                  preferred
                  label="Work"
                  seconds={workSeconds}
                  onChange={(value) => {
                    editInterval();
                    setWorkSeconds(value);
                  }}
                  testID="work"
                  accent={accent}
                />
                <TimeField
                  compact
                  label="Rest"
                  seconds={restSeconds}
                  onChange={(value) => {
                    editInterval();
                    setRestSeconds(value);
                  }}
                  testID="rest"
                  accent={accent}
                />
              </>
            ) : null}
            {mode !== 'forTime' && mode !== 'amrap' ? (
              <TvCountRow
                label="Rounds"
                value={rounds}
                min={1}
                max={99}
                suffix="rds"
                testID="rounds"
                accent={accent}
                exit={exitField === 'rounds'}
                onChange={(value) => {
                  editInterval();
                  setRounds(value);
                }}
              />
            ) : null}
            {intervalWarning}
            {partEdit ? null : (
              <TimeField
                compact
                exit
                label="Lead-in"
                seconds={leadInSeconds}
                onChange={(value) => setLeadInSeconds(Math.min(600, value))}
                testID="lead-in"
                accent={accent}
              />
            )}
          </View>
          <View style={[styles.tvShelf, { width: formWidth }]}>{shelf}</View>
          <View style={styles.footer}>
            <TvLinkedStart roomy testID="start-timer" label={startLabel} color={accent} onPress={() => onStart(config, runLabel)} />
          </View>
        </View>
      </View>
      </TvSetupFocus>
    );
  }

  return (
    <SafeAreaView
      style={[
        styles.safe,
        tv && {
          paddingHorizontal: box.horizontal,
          paddingTop: box.vertical,
          paddingBottom: 36,
        },
      ]}
      edges={tv ? [] : ['top', 'bottom']}
    >
      <View style={[styles.header, !tv && readableColumn]}>
        <HeaderBack onPress={() => router.back()} color={accent} />
        <ProductMark variant="kicker" />
      </View>
      <ScrollView
        style={tv ? styles.scrollTv : undefined}
        contentContainerStyle={[styles.content, tv ? styles.contentTv : readableColumn]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[styles.title, tv && styles.titleTv]} testID={partEdit ? 'screen-setup-part' : undefined}>
          {title}
        </Text>
        <Text style={[styles.summary, tv && styles.summaryTv]}>{summary}</Text>
        <PresetShelf
          mode={mode}
          accent={accent}
          config={config}
          selectedId={selectedId}
          onLoad={loadPreset}
          onStart={(preset) => onStart(preset.config, preset.name)}
          onClearSelection={() => {
            setSelectedId('');
            setRunLabel(modeTitle(mode));
          }}
        />
        {capRequired ? (
          <Text style={styles.switchHelp} testID="part-cap-required">
            A part before another part needs a cap.
          </Text>
        ) : mode === 'forTime' ? (
          Platform.isTV ? (
            <TvToggle
              label="Time cap"
              help="Stop the clock when the cap hits."
              value={capOn}
              onValueChange={setCapOn}
              testID="for-time-cap"
              accent={accent}
            />
          ) : (
            <View style={styles.switchRow}>
              <View>
                <Text style={styles.fieldLabel}>Time cap</Text>
                <Text style={styles.switchHelp}>Stop the clock when the cap hits.</Text>
              </View>
              <Switch
                testID="for-time-cap"
                value={capOn}
                onValueChange={setCapOn}
                trackColor={{ false: '#2A3140', true: accent }}
                thumbColor={chrome.text}
              />
            </View>
          )
        ) : null}
        {mode === 'forTime' && capActive ? (
          <TimeField label="Cap" seconds={workSeconds} onChange={setWorkSeconds} testID="cap" accent={accent} />
        ) : null}
        {mode === 'amrap' ? (
          <>
            <ChipRow
              accent={accent}
              options={[8, 10, 12, 15, 20].map((minutes) => ({
                label: `${minutes} min`,
                selected: workSeconds === minutes * 60,
                onPress: () => setWorkSeconds(minutes * 60),
                testID: `amrap-${minutes}`,
              }))}
            />
            <TimeField label="Time" seconds={workSeconds} onChange={setWorkSeconds} testID="amrap" accent={accent} />
          </>
        ) : null}
        {mode === 'emom' ? (
          <>
            <TimeField
              label="Every"
              seconds={workSeconds}
              onChange={setWorkSeconds}
              testID="emom-every"
              accent={accent}
            />
            <ChipRow
              accent={accent}
              options={[8, 10, 12, 20].map((count) => ({
                label: `${count} rounds`,
                selected: rounds === count,
                onPress: () => setRounds(count),
                testID: `emom-rounds-${count}`,
              }))}
            />
          </>
        ) : null}
        {mode === 'intervals' ? (
          <>
            {intervalPresets}
            <TimeField
              label="Work"
              seconds={workSeconds}
              onChange={(value) => {
                editInterval();
                setWorkSeconds(value);
              }}
              testID="work"
              accent={accent}
            />
            <TimeField
              label="Rest"
              seconds={restSeconds}
              onChange={(value) => {
                editInterval();
                setRestSeconds(value);
              }}
              testID="rest"
              accent={accent}
            />
          </>
        ) : null}
        {mode !== 'forTime' && mode !== 'amrap' ? (
          <View style={styles.field}>
            <Text style={[styles.fieldLabel, Platform.isTV && styles.fieldLabelTv]}>Rounds</Text>
            <NumberStepper
              value={rounds}
              min={1}
              max={99}
              suffix="rds"
              testID="rounds"
              accent={accent}
              onChange={setRounds}
            />
          </View>
        ) : null}
        {intervalWarning}
        {partEdit ? null : (
          <TimeField
            label="Lead-in"
            seconds={leadInSeconds}
            onChange={(value) => setLeadInSeconds(Math.min(600, value))}
            testID="lead-in"
            accent={accent}
          />
        )}
      </ScrollView>
      <View style={[styles.footer, !tv && readableColumn]}>
        <BigButton testID="start-timer" label={startLabel} color={accent} onPress={() => onStart(config, runLabel)} />
      </View>
    </SafeAreaView>
  );
}

function ChipRow({
  options,
  accent,
  centered = false,
  alignSteppers = false,
  preferred = false,
  exit = false,
}: {
  accent: string;
  options: { label: string; selected: boolean; onPress: () => void; testID: string }[];
  centered?: boolean;
  /** Line the first chip up with the stepper minus, not the form's left edge. */
  alignSteppers?: boolean;
  preferred?: boolean;
  /** TV only. Down from this row moves to Start, and Up from Start returns to the first chip. */
  exit?: boolean;
}) {
  const setup = useTvSetupFocus();
  const { width, height } = useWindowDimensions();
  const down = exit ? setup?.startHost ?? setup?.down ?? null : undefined;
  const chips = (
    <View style={[styles.chips, centered && !alignSteppers && styles.chipsCentered]}>
      {options.map((option, index) => (
        <Chip
          key={option.testID}
          label={option.label}
          selected={option.selected}
          onPress={option.onPress}
          color={accent}
          testID={option.testID}
          preferred={preferred && index === 0}
          focusDown={down}
          onHost={
            exit && index === 0
              ? (node) => {
                  setup?.setExitHosts(node ? [node] : []);
                }
              : undefined
          }
        />
      ))}
    </View>
  );
  if (!alignSteppers) return chips;
  const labelWidth = tvSetupMetrics(width, height).labelWidth;
  return (
    <View style={styles.chips}>
      <View style={{ width: labelWidth }} />
      {chips}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: chrome.bg,
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
  },
  headerApple: {
    justifyContent: 'flex-end',
  },
  tvStack: {
    flex: 1,
    justifyContent: 'space-evenly',
  },
  tvBody: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tvForm: {
    alignSelf: 'center',
  },
  tvShelf: {
    alignSelf: 'center',
    maxWidth: '100%',
  },
  titleCenter: {
    textAlign: 'center',
    alignSelf: 'stretch',
  },
  // The scroll view reaches the screen edge so a focused control's 1.08 scale is not clipped;
  // the content pads back in to the safe margin.
  scrollTv: {
    flex: 1,
    alignSelf: 'stretch',
    marginHorizontal: -TV_SAFE_HORIZONTAL,
  },
  content: {
    gap: 18,
    paddingTop: 12,
    paddingBottom: 24,
  },
  contentTv: {
    paddingHorizontal: TV_SAFE_HORIZONTAL,
    gap: 14,
    paddingTop: 4,
    paddingBottom: 8,
  },
  tvPage: {
    gap: 12,
    paddingBottom: 4,
  },
  title: {
    fontFamily: 'Oswald',
    fontSize: 48,
    color: chrome.text,
    lineHeight: 52,
  },
  titleTv: {
    fontSize: 56,
    lineHeight: 64,
  },
  summary: {
    color: chrome.muted,
    fontSize: 16,
    marginTop: -8,
  },
  summaryTv: {
    color: chrome.muted,
    fontSize: TV_BODY_FONT,
    lineHeight: TV_BODY_FONT + 8,
  },
  field: {
    gap: 10,
  },
  fieldLabel: {
    color: chrome.muted,
    fontSize: 13,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    fontFamily: 'OswaldMedium',
  },
  fieldLabelTv: {
    color: chrome.muted,
    fontSize: 20,
    letterSpacing: 1.2,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  switchHelp: {
    color: chrome.text,
    marginTop: 4,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipsCentered: {
    justifyContent: 'center',
    alignSelf: 'center',
  },
  footer: {
    paddingVertical: 12,
    width: '100%',
  },
});
