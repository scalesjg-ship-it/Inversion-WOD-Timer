import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { inkOn } from '@/src/branding/color';
import { chrome } from '@/src/theme/chrome';
import { LANDSCAPE_ROUND_BAR_HEIGHT } from '@/src/timer/phoneStack';
import type { RoundSummary } from '@/src/timer/roundCounter';

/**
 * Phone: the round tap target. It is tall and full width so a coach can hit it
 * with a thumb mid-workout without looking. Undo sits to the side and is
 * smaller, so the big target is never the undo.
 */
export function RoundTapBar({
  count,
  color,
  enabled,
  canUndo,
  onCount,
  onUndo,
  compact = false,
}: {
  count: number;
  color: string;
  enabled: boolean;
  canUndo: boolean;
  onCount: () => void;
  onUndo: () => void;
  /** Phone landscape: a narrow column beside the clock. */
  compact?: boolean;
}) {
  const ink = inkOn(color);
  return (
    <View style={styles.bar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Add one round. ${count} counted.`}
        accessibilityState={{ disabled: !enabled }}
        disabled={!enabled}
        onPressIn={onCount}
        testID="round-count"
        style={({ pressed }) => [
          styles.count,
          compact && styles.countCompact,
          { backgroundColor: color },
          !enabled && styles.off,
          pressed && styles.pressed,
        ]}
      >
        <Text style={[styles.countLabel, compact && styles.countLabelCompact, { color: ink }]} numberOfLines={1}>
          {compact ? '+1' : '+1 ROUND'}
        </Text>
        <Text style={[styles.countValue, { color: ink }]} testID="round-count-value">
          {compact ? `${count} ${count === 1 ? 'round' : 'rounds'}` : count}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Undo the last round"
        accessibilityState={{ disabled: !canUndo }}
        disabled={!canUndo}
        onPress={onUndo}
        hitSlop={6}
        testID="round-undo"
        style={({ pressed }) => [
        styles.undo,
        compact && styles.undoCompact,
        { borderColor: color },
        !canUndo && styles.off,
        pressed && styles.pressed,
      ]}
      >
        <Text style={[styles.undoText, { color }]}>Undo</Text>
      </Pressable>
    </View>
  );
}

/** The finish card: rounds and reps, splits, fastest and slowest. */
export function RoundSummaryCard({
  summary,
  timeText,
  showSplits,
  accent,
  scale = 1,
  onReps,
  onHide,
  onUndo,
}: {
  summary: RoundSummary;
  /** Final time for For Time, the length for AMRAP. */
  timeText: string;
  showSplits: boolean;
  accent: string;
  /** TV type scale. 1 on a phone. */
  scale?: number;
  /** Phone only. Reps past the last full round. */
  onReps?: (reps: number | null) => void;
  /** Phone only. Hide the card to see the clock and Go again. */
  onHide?: () => void;
  /** Phone only. Take back the last counted round, including a late tap. */
  onUndo?: () => void;
}) {
  const s = (value: number) => Math.round(value * scale);
  const reps = summary.reps ?? 0;
  return (
    <View
      style={[styles.card, { borderColor: accent, padding: s(18), gap: s(10), borderRadius: s(20) }]}
      testID="round-summary"
      accessible={false}
      focusable={false}
      accessibilityLabel={`${summary.headline}. ${timeText}.`}
    >
      <Text style={[styles.headline, { fontSize: s(34), lineHeight: s(42) }]} testID="round-summary-headline">
        {summary.headline}
      </Text>
      <Text style={[styles.muted, { fontSize: s(18), lineHeight: s(24) }]}>{timeText}</Text>
      {onReps ? (
        <View style={styles.repsRow}>
          <Text style={[styles.body, { flex: 1 }]}>Reps in the last round</Text>
          <Stepper label="−" onPress={() => onReps(reps > 1 ? reps - 1 : null)} disabled={reps === 0} testID="round-reps-minus" />
          <Text style={styles.repsValue} testID="round-reps-value">
            {reps}
          </Text>
          <Stepper label="+" onPress={() => onReps(reps + 1)} testID="round-reps-plus" />
          <Stepper label="+5" onPress={() => onReps(reps + 5)} testID="round-reps-plus5" />
        </View>
      ) : null}
      {summary.fastest && summary.slowest ? (
        <View style={styles.extremes}>
          <Text style={[styles.body, { fontSize: s(18), lineHeight: s(24) }]} testID="round-summary-fastest">
            Fastest: round {summary.fastest.round}, {summary.fastest.text}
          </Text>
          <Text style={[styles.body, { fontSize: s(18), lineHeight: s(24) }]} testID="round-summary-slowest">
            Slowest: round {summary.slowest.round}, {summary.slowest.text}
          </Text>
        </View>
      ) : null}
      {showSplits && summary.splits.length > 0 ? (
        <ScrollView
          style={{ maxHeight: s(onReps ? 180 : 260) }}
          contentContainerStyle={styles.splits}
          testID="round-summary-splits"
          focusable={false}
        >
          {summary.splits.map((split) => (
            <Text key={split.round} style={[styles.split, { fontSize: s(18), lineHeight: s(24), width: s(120) }]}>
              R{split.round} {split.text}
            </Text>
          ))}
          {summary.tail ? (
            <Text style={[styles.split, styles.muted, { fontSize: s(18), lineHeight: s(24), width: s(160) }]}>
              After R{summary.rounds}: {summary.tail.text}
            </Text>
          ) : null}
        </ScrollView>
      ) : null}
      {onUndo || onHide ? (
        <View style={styles.hideRow}>
          {onUndo ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Undo the last round"
              disabled={summary.rounds === 0}
              onPress={onUndo}
              hitSlop={10}
              testID="round-summary-undo"
              style={[styles.hide, summary.rounds === 0 && styles.off]}
            >
              <Text style={[styles.hideText, { color: accent }]}>Undo</Text>
            </Pressable>
          ) : null}
          {onHide ? (
            <Pressable accessibilityRole="button" onPress={onHide} hitSlop={10} testID="round-summary-hide" style={styles.hide}>
              <Text style={[styles.hideText, { color: accent }]}>Hide</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Stepper({ label, onPress, disabled = false, testID }: { label: string; onPress: () => void; disabled?: boolean; testID: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label === '−' ? 'One fewer rep' : label === '+' ? 'One more rep' : 'Five more reps'}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.stepper, disabled && styles.off, pressed && styles.pressed]}
    >
      <Text style={styles.stepperText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 10, alignItems: 'stretch' },
  count: {
    flex: 1,
    minHeight: 96,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  countCompact: {
    minHeight: LANDSCAPE_ROUND_BAR_HEIGHT,
  },
  countLabel: { fontFamily: 'Oswald', fontSize: 28, letterSpacing: 2 },
  countLabelCompact: { fontSize: 36, letterSpacing: 1 },
  undoCompact: { width: 64 },
  countValue: { fontFamily: 'OswaldMedium', fontSize: 18 },
  undo: {
    width: 84,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(7,8,10,0.6)',
  },
  undoText: { fontFamily: 'OswaldMedium', fontSize: 18 },
  off: { opacity: 0.35 },
  pressed: { opacity: 0.7 },
  card: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 560,
    borderWidth: 2,
    backgroundColor: chrome.bg,
  },
  headline: { color: chrome.text, fontFamily: 'Oswald', textAlign: 'center' },
  body: { color: chrome.text, fontSize: 16, lineHeight: 22 },
  muted: { color: chrome.muted, textAlign: 'center' },
  extremes: { gap: 2 },
  splits: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4 },
  split: { color: chrome.text, fontFamily: 'OswaldMedium', fontVariant: ['tabular-nums'] },
  repsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  repsValue: { color: chrome.text, fontFamily: 'Oswald', fontSize: 26, minWidth: 40, textAlign: 'center' },
  stepper: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: chrome.line,
    backgroundColor: chrome.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  stepperText: { color: chrome.text, fontFamily: 'OswaldMedium', fontSize: 20 },
  hideRow: { flexDirection: 'row', justifyContent: 'center', gap: 24 },
  hide: { alignSelf: 'center', paddingVertical: 6 },
  hideText: { fontFamily: 'OswaldMedium', fontSize: 18 },
});
