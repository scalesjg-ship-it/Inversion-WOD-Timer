import type { ReactElement } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';

import { useBeat } from '@/src/beat/BeatProvider';
import { beatStatusLine } from '@/src/beat/source';
import { BEAT_RING_HELP, BEAT_RING_STYLES, BEAT_RING_STYLE_LABELS } from '@/src/beat/types';
import { usePreferences } from '@/src/preferences/PreferencesProvider';
import { chrome } from '@/src/theme/chrome';
import type { SettingsRow } from '@/src/tv/settingsLayout';
import type { TvFocusTag } from '@/src/components/TvTabFocus';
import { tvScaled } from '@/src/tv/layout';

import { BeatPreviewRing } from './BeatRingView';
import { TvFocusPressable } from './TvFocus';
import { TvToggle } from './ui';

/**
 * Beat ring rows inside TV Settings → Display.
 * Every control is a focus target the existing D-pad walker already understands.
 * The preview is not focusable, so Left and Right never land on it.
 */
export function TvBeatSection({
  accent,
  digits,
  background,
  metricsBody,
  gap,
  styleGroup,
  tempoGroup,
  lineWidth,
  lineGap,
  rememberPlace,
  rememberSection,
  choice,
  optionLinks,
  bind,
  onDetail,
}: {
  accent: string;
  digits: string;
  background: string;
  metricsBody: number;
  gap: number;
  styleGroup: SettingsRow | undefined;
  tempoGroup: SettingsRow | undefined;
  lineWidth: (count: number) => number | undefined;
  lineGap: (count: number) => number;
  rememberPlace: (id: string, y: number, height: number, section?: string) => void;
  rememberSection: (section: string, y: number) => void;
  choice: (id: string, label: string, active: boolean, onPress: () => void, itemWidth: number | undefined) => ReactElement;
  optionLinks: (id: string) => {
    focusUp: TvFocusTag | null;
    focusDown: TvFocusTag | null;
    focusLeft: TvFocusTag | null;
    focusRight: TvFocusTag | null;
  };
  bind: (id: string, node: unknown) => void;
  onDetail: (id: string) => void;
}) {
  const { preferences } = usePreferences();
  const beat = useBeat();
  const { width, height } = useWindowDimensions();
  // The preview digits and ring are drawn at 1080p sizes. Scale them with the
  // rest of the pane so the 960×540 Vega screen shows the whole preview.
  const previewRingWidth = tvScaled(280, width, height);
  const previewRingHeight = tvScaled(84, width, height);
  const status = beatStatusLine({
    enabled: preferences.beatRing,
    plan: beat.plan,
    permission: beat.reading.permission,
    listening: beat.reading.listening,
    source: beat.status.source,
    bpm: beat.status.bpm || preferences.beatRingBpm,
  });
  const rowStyle = {
    minHeight: Math.max(tvScaled(56, width, height), metricsBody + tvScaled(28, width, height)),
    borderRadius: tvScaled(14, width, height),
    paddingHorizontal: tvScaled(16, width, height),
    justifyContent: 'center' as const,
    backgroundColor: chrome.surface,
    borderWidth: 2,
    borderColor: chrome.line,
  };

  return (
    <View
      style={{ gap }}
      testID="beat-ring-settings"
      onLayout={(event) => {
        rememberSection('beat', event.nativeEvent.layout.y);
      }}
    >
      <View
        onLayout={(event) => {
          const next = event.nativeEvent.layout;
          rememberPlace('beat-ring', next.y, next.height, 'beat');
        }}
      >
        <TvToggle
          label="Beat ring"
          help={BEAT_RING_HELP}
          value={preferences.beatRing}
          onValueChange={(on) => void beat.setEnabled(on)}
          testID="beat-ring"
          accent={accent}
          scale={false}
          onHost={(node) => bind('beat-ring', node)}
          onFocus={() => onDetail('beat-ring')}
          {...optionLinks('beat-ring')}
        />
      </View>
      <Text testID="beat-status" style={{ color: chrome.muted, fontSize: metricsBody, lineHeight: metricsBody + 6 }}>
        {status}
      </Text>
      <Text style={{ color: chrome.text, fontFamily: 'OswaldMedium', fontSize: metricsBody }}>Style</Text>
      <View
        style={{ flexDirection: 'row', gap: lineGap(Math.max(1, styleGroup?.columns ?? 3)) }}
        onLayout={(event) => {
          const next = event.nativeEvent.layout;
          for (const id of styleGroup?.ids ?? []) rememberPlace(id, next.y, next.height, 'beat');
        }}
      >
        {(styleGroup?.ids ?? BEAT_RING_STYLES.map((style) => `beat-style-${style}`)).map((id) => {
          const style = BEAT_RING_STYLES.find((item) => `beat-style-${item}` === id);
          if (!style) return null;
          return choice(id, BEAT_RING_STYLE_LABELS[style], preferences.beatRingStyle === style, () => beat.setStyle(style), lineWidth(styleGroup?.columns ?? 3));
        })}
      </View>
      <Text style={{ color: chrome.text, fontFamily: 'OswaldMedium', fontSize: metricsBody }}>
        Sensitivity {preferences.beatRingSensitivity}
      </Text>
      <View
        style={{ flexDirection: 'row', gap: lineGap(2) }}
        onLayout={(event) => {
          const next = event.nativeEvent.layout;
          rememberPlace('beat-sensitivity-down', next.y, next.height, 'beat');
          rememberPlace('beat-sensitivity-up', next.y, next.height, 'beat');
        }}
      >
        <TvFocusPressable
          testID="beat-sensitivity-down"
          accessibilityRole="button"
          accessibilityLabel="Lower sensitivity"
          accent={accent}
          onHost={(node) => bind('beat-sensitivity-down', node)}
          onPress={() => beat.stepSensitivityBy(-1)}
          onFocus={() => onDetail('beat-sensitivity-down')}
          {...optionLinks('beat-sensitivity-down')}
          style={[rowStyle, { flex: 1 }]}
        >
          <Text style={{ color: chrome.text, fontFamily: 'OswaldMedium', fontSize: metricsBody }}>Lower</Text>
        </TvFocusPressable>
        <TvFocusPressable
          testID="beat-sensitivity-up"
          accessibilityRole="button"
          accessibilityLabel="Higher sensitivity"
          accent={accent}
          onHost={(node) => bind('beat-sensitivity-up', node)}
          onPress={() => beat.stepSensitivityBy(1)}
          onFocus={() => onDetail('beat-sensitivity-up')}
          {...optionLinks('beat-sensitivity-up')}
          style={[rowStyle, { flex: 1 }]}
        >
          <Text style={{ color: chrome.text, fontFamily: 'OswaldMedium', fontSize: metricsBody }}>Higher</Text>
        </TvFocusPressable>
      </View>
      <View
        style={{ flexDirection: 'row', gap: lineGap(3) }}
        onLayout={(event) => {
          const next = event.nativeEvent.layout;
          for (const id of tempoGroup?.ids ?? []) rememberPlace(id, next.y, next.height, 'beat');
        }}
      >
        {(tempoGroup?.ids ?? ['beat-bpm-down', 'beat-tap', 'beat-bpm-up']).map((id) => {
          const label = id === 'beat-tap' ? (preferences.beatRingBpm > 0 ? `Tap ${preferences.beatRingBpm}` : 'Tap tempo') : id === 'beat-bpm-down' ? '−5 BPM' : '+5 BPM';
          const press = () => {
            if (id === 'beat-tap') beat.tap();
            else if (id === 'beat-bpm-down') beat.stepTempo(-1);
            else beat.stepTempo(1);
          };
          return (
            <TvFocusPressable
              key={id}
              testID={id}
              accessibilityRole="button"
              accessibilityLabel={label}
              accent={accent}
              onHost={(node) => bind(id, node)}
              onPress={press}
              onFocus={() => onDetail(id)}
              {...optionLinks(id)}
              style={[rowStyle, { flex: 1 }]}
            >
              <Text style={{ color: chrome.text, fontFamily: 'OswaldMedium', fontSize: metricsBody }}>{label}</Text>
            </TvFocusPressable>
          );
        })}
      </View>
      <View
        testID="beat-preview"
        style={{
          minHeight: tvScaled(180, width, height),
          borderRadius: tvScaled(18, width, height),
          borderWidth: 1,
          borderColor: chrome.line,
          backgroundColor: background,
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: tvScaled(18, width, height),
          overflow: 'visible',
        }}
      >
        <Text style={{ color: accent, fontFamily: 'OswaldMedium', letterSpacing: 3, fontSize: tvScaled(14, width, height), marginBottom: tvScaled(8, width, height) }}>COUNTDOWN</Text>
        <View style={{ width: previewRingWidth, height: previewRingHeight, alignItems: 'center', justifyContent: 'center' }}>
          <BeatPreviewRing
            active={preferences.beatRing}
            width={previewRingWidth}
            height={previewRingHeight}
            variant={preferences.beatRingStyle}
            sensitivity={preferences.beatRingSensitivity}
            color={accent}
          />
          <Text style={{ color: digits, fontFamily: 'Oswald', fontSize: tvScaled(72, width, height), lineHeight: tvScaled(84, width, height), fontVariant: ['tabular-nums'] }}>12:34</Text>
        </View>
      </View>
    </View>
  );
}
