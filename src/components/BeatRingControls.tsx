import { useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useBeat, useBeatFrame } from '@/src/beat/BeatProvider';
import { beatStatusLine } from '@/src/beat/source';
import { BEAT_RING_HELP, BEAT_RING_STYLES, BEAT_RING_STYLE_LABELS } from '@/src/beat/types';
import { usePreferences } from '@/src/preferences/PreferencesProvider';
import { chrome } from '@/src/theme/chrome';

import { BeatRingView, usePreviewBeat } from './BeatRingView';

/** Phone and tablet controls. The TV uses the same preferences with focusable rows. */
export function BeatRingControls({ accent, digits, background }: { accent: string; digits: string; background: string }) {
  const { preferences } = usePreferences();
  const beat = useBeat();
  const live = useBeatFrame(preferences.beatRing);
  const follow = preferences.beatRing && live.source !== 'idle';
  const preview = usePreviewBeat(live, follow);
  const track = useRef(1);
  const status = beatStatusLine({
    enabled: preferences.beatRing,
    plan: beat.plan,
    permission: beat.reading.permission,
    listening: beat.reading.listening,
    source: beat.status.source,
    bpm: beat.status.bpm || preferences.beatRingBpm,
  });

  const setFromX = (x: number) => {
    const width = Math.max(track.current, 1);
    const next = Math.round((Math.max(0, Math.min(width, x)) / width) * 20) * 5;
    beat.setSensitivity(next);
  };

  return (
    <View style={styles.block} testID="beat-ring-settings">
      <View style={styles.switchRow}>
        <View style={styles.copy}>
          <Text style={styles.title}>Beat ring</Text>
          <Text style={styles.help}>{BEAT_RING_HELP}</Text>
        </View>
        <Pressable
          testID="beat-ring"
          accessibilityRole="switch"
          accessibilityState={{ checked: preferences.beatRing }}
          accessibilityLabel="Beat ring"
          onPress={() => void beat.setEnabled(!preferences.beatRing)}
          style={[styles.switch, { backgroundColor: preferences.beatRing ? accent : '#2A3140' }]}
        >
          <View style={[styles.knob, preferences.beatRing ? styles.knobOn : styles.knobOff]} />
        </Pressable>
      </View>
      <Text style={styles.status} testID="beat-status">
        {status}
      </Text>
      <Text style={styles.label}>Style</Text>
      <View style={styles.styles}>
        {BEAT_RING_STYLES.map((style) => {
          const selected = preferences.beatRingStyle === style;
          return (
            <Pressable
              key={style}
              testID={`beat-style-${style}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => beat.setStyle(style)}
              style={[styles.styleChip, selected ? { backgroundColor: accent } : styles.styleIdle]}
            >
              <Text style={[styles.styleLabel, { color: selected ? '#1A0A06' : chrome.text }]}>{BEAT_RING_STYLE_LABELS[style]}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.sliderHead}>
        <Text style={styles.label}>Sensitivity</Text>
        <Text style={styles.value} testID="beat-sensitivity-value">
          {preferences.beatRingSensitivity}
        </Text>
      </View>
      <View
        testID="beat-sensitivity"
        accessibilityRole="adjustable"
        accessibilityLabel="Sensitivity"
        accessibilityValue={{ min: 0, max: 100, now: preferences.beatRingSensitivity }}
        onLayout={(event) => {
          track.current = event.nativeEvent.layout.width;
        }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={(event) => setFromX(event.nativeEvent.locationX)}
        onResponderMove={(event) => setFromX(event.nativeEvent.locationX)}
        style={styles.track}
      >
        <View style={[styles.fill, { width: `${preferences.beatRingSensitivity}%`, backgroundColor: accent }]} />
        <View style={[styles.thumb, { left: `${preferences.beatRingSensitivity}%` }]} />
      </View>
      <View style={styles.tempoRow}>
        <Pressable testID="beat-bpm-down" accessibilityLabel="Slower tempo" onPress={() => beat.stepTempo(-1)} style={styles.tempoButton}>
          <Text style={styles.tempoLabel}>−5</Text>
        </Pressable>
        <Pressable testID="beat-tap" accessibilityLabel="Tap tempo" onPress={() => beat.tap()} style={[styles.tap, { borderColor: accent }]}>
          <Text style={styles.tapLabel}>Tap tempo</Text>
          <Text style={styles.tapBpm}>{preferences.beatRingBpm > 0 ? `${preferences.beatRingBpm} BPM` : 'Tap the beat'}</Text>
        </Pressable>
        <Pressable testID="beat-bpm-up" accessibilityLabel="Faster tempo" onPress={() => beat.stepTempo(1)} style={styles.tempoButton}>
          <Text style={styles.tempoLabel}>+5</Text>
        </Pressable>
      </View>
      <View style={[styles.preview, { backgroundColor: background }]} testID="beat-preview">
        <Text style={[styles.previewKicker, { color: accent }]}>COUNTDOWN</Text>
        <View style={styles.previewClock}>
          <BeatRingView
            width={210}
            height={72}
            variant={preferences.beatRingStyle}
            sensitivity={preferences.beatRingSensitivity}
            phase={preview.phase}
            energy={preview.energy}
            color={accent}
          />
          <Text style={[styles.previewDigits, { color: digits }]}>12:34</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  copy: {
    flex: 1,
    gap: 4,
  },
  title: {
    color: chrome.text,
    fontFamily: 'OswaldMedium',
    fontSize: 18,
  },
  help: {
    color: chrome.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  status: {
    color: chrome.muted,
    fontSize: 13,
    lineHeight: 18,
  },
  switch: {
    width: 52,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  knob: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: chrome.text,
  },
  knobOn: {
    alignSelf: 'flex-end',
  },
  knobOff: {
    alignSelf: 'flex-start',
  },
  label: {
    color: chrome.text,
    fontFamily: 'OswaldMedium',
    fontSize: 15,
  },
  styles: {
    flexDirection: 'row',
    gap: 8,
  },
  styleChip: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  styleIdle: {
    backgroundColor: chrome.surface,
    borderWidth: 1,
    borderColor: chrome.line,
  },
  styleLabel: {
    fontFamily: 'OswaldMedium',
    fontSize: 13,
  },
  sliderHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  value: {
    color: chrome.muted,
    fontFamily: 'OswaldMedium',
    fontSize: 15,
  },
  track: {
    height: 28,
    borderRadius: 14,
    backgroundColor: '#2A3140',
    justifyContent: 'center',
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 14,
  },
  thumb: {
    position: 'absolute',
    width: 22,
    height: 22,
    marginLeft: -11,
    borderRadius: 11,
    backgroundColor: chrome.text,
  },
  tempoRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'stretch',
  },
  tempoButton: {
    width: 56,
    borderRadius: 12,
    backgroundColor: chrome.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: chrome.line,
  },
  tempoLabel: {
    color: chrome.text,
    fontFamily: 'OswaldMedium',
    fontSize: 16,
  },
  tap: {
    flex: 1,
    minHeight: 52,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: chrome.surface,
  },
  tapLabel: {
    color: chrome.text,
    fontFamily: 'OswaldMedium',
    fontSize: 16,
  },
  tapBpm: {
    color: chrome.muted,
    fontSize: 12,
  },
  preview: {
    marginTop: 4,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: chrome.line,
    minHeight: 150,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    overflow: 'visible',
  },
  previewKicker: {
    fontFamily: 'OswaldMedium',
    fontSize: 12,
    letterSpacing: 3,
    marginBottom: 8,
  },
  previewClock: {
    width: 210,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  previewDigits: {
    fontFamily: 'Oswald',
    fontSize: 64,
    lineHeight: 72,
    fontVariant: ['tabular-nums'],
  },
});
