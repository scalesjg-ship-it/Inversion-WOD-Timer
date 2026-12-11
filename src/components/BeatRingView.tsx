import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Ellipse, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useBeatFrame } from '@/src/beat/BeatProvider';
import { BEAT_FRAME_MS, pulseEnvelope, type BeatProjection } from '@/src/beat/clock';
import { equalizerBars, ringOutset, visualGain, waveReach, wavyFramePath } from '@/src/beat/geometry';
import type { BeatRingStyle } from '@/src/beat/types';

function mixHex(from: string, to: string, amount: number): string {
  const read = (hex: string): [number, number, number] | null => {
    const match = /^#([0-9a-fA-F]{6})$/.exec(hex);
    if (!match?.[1]) return null;
    const value = match[1];
    return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
  };
  const left = read(from);
  const right = read(to);
  if (!left || !right) return from;
  const mix = Math.max(0, Math.min(1, amount));
  const channel = (index: number) => Math.round(left[index] + (right[index] - left[index]) * mix);
  return `#${[0, 1, 2].map((index) => channel(index).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Draws outside the digit box. The parent keeps the text at its own size,
 * and this view does not take part in layout.
 */
export function BeatRingView({
  width,
  height,
  variant,
  sensitivity,
  phase,
  energy,
  color,
  maxWidth,
  maxHeight,
  testID = 'beat-ring-visual',
}: {
  width: number;
  height: number;
  variant: BeatRingStyle;
  sensitivity: number;
  phase: number;
  energy: number;
  color: string;
  /** Screen box the ring must stay inside. Defaults to the digit box plus its own margin. */
  maxWidth?: number;
  maxHeight?: number;
  testID?: string;
}) {
  if (width < 8 || height < 8) return null;
  const outset = ringOutset(width, height, maxWidth ?? width + 80, maxHeight ?? height + 72);
  const outerW = width + outset.x * 2;
  const outerH = height + outset.y * 2;
  const gain = visualGain(sensitivity);
  const swell = pulseEnvelope(phase) * Math.max(0.15, energy) * gain;
  const amber = '#FFB020';

  if (variant === 'glow') {
    const alpha = 0.22 + swell * 0.2;
    return (
      <View pointerEvents="none" focusable={false} style={styles.glow} testID={testID} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg pointerEvents="none" width={width} height={height}>
          <Defs>
            <RadialGradient id="beatGlow" cx="50%" cy="50%" r="55%">
              <Stop offset="0" stopColor={color} stopOpacity={alpha} />
              <Stop offset="0.62" stopColor={color} stopOpacity={alpha * 0.35} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Ellipse cx={width / 2} cy={height / 2} rx={width * 0.48} ry={height * 0.46} fill="url(#beatGlow)" />
        </Svg>
      </View>
    );
  }

  if (variant === 'equalizer') {
    const bars = equalizerBars({ width, height, phase, energy: Math.max(energy, 0.35 + swell * 0.65), sensitivity, maxWidth: maxWidth ?? width + outset.x * 2, maxHeight: maxHeight ?? height + outset.y * 2 });
    return (
      <View pointerEvents="none" focusable={false} style={[styles.frame, { left: -outset.x, top: -outset.y, width: outerW, height: outerH, overflow: 'hidden' }]} testID={testID} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg pointerEvents="none" width={outerW} height={outerH}>
          {bars.map((bar, index) => (
            <Rect
              key={index}
              x={bar.x}
              y={bar.y}
              width={bar.width}
              height={bar.height}
              rx={1.5}
              fill={mixHex(color, amber, bar.mix)}
              opacity={0.55 + swell * 0.45}
            />
          ))}
        </Svg>
      </View>
    );
  }

  const rings = [0, 1, 2];
  return (
    <View pointerEvents="none" focusable={false} style={[styles.frame, { left: -outset.x, top: -outset.y, width: outerW, height: outerH, overflow: 'hidden' }]} testID={testID} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg pointerEvents="none" width={outerW} height={outerH}>
        <G x={outset.x} y={outset.y}>
          {rings.map((index) => (
            <Path
              key={index}
              d={wavyFramePath(width, height, waveReach(outset, swell, index, rings.length), phase + index * 0.08)}
              stroke={color}
              strokeWidth={index === 0 ? 3 : 2}
              fill="none"
              opacity={(1 - index * 0.35) * (0.7 + swell * 0.3)}
            />
          ))}
        </G>
      </Svg>
    </View>
  );
}

export function LiveBeatRing(props: {
  width: number;
  height: number;
  variant: BeatRingStyle;
  sensitivity: number;
  color: string;
  maxWidth: number;
  maxHeight: number;
}) {
  const frame = useBeatFrame(true);
  // An idle ring is a frozen shape. The settings line says what will make it move.
  if (frame.source === 'idle') return null;
  return <BeatRingView {...props} phase={frame.phase} energy={frame.energy} testID="beat-ring-live" />;
}

/**
 * Settings preview. Its phase state stays in this component so the surrounding
 * buttons do not render on every paint.
 */
export function BeatPreviewRing({
  active,
  width,
  height,
  variant,
  sensitivity,
  color,
}: {
  active: boolean;
  width: number;
  height: number;
  variant: BeatRingStyle;
  sensitivity: number;
  color: string;
}) {
  const live = useBeatFrame(active);
  const preview = usePreviewBeat(live, active && live.source !== 'idle');
  const bucket = Math.floor((((preview.phase % 1) + 1) % 1) * 8);
  return (
    <View testID="beat-preview" accessible accessibilityLabel={`Beat preview ${bucket}`} focusable={false} pointerEvents="none" collapsable={false}>
      <BeatRingView
        width={width}
        height={height}
        variant={variant}
        sensitivity={sensitivity}
        phase={preview.phase}
        energy={preview.energy}
        color={color}
      />
    </View>
  );
}

/** A steady preview pulse so a style can be judged before a phone or microphone is driving the ring. */
export function usePreviewBeat(live: BeatProjection, followLive: boolean): { phase: number; energy: number } {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (followLive) return undefined;
    const started = Date.now();
    // setInterval, not requestAnimationFrame. tvOS does not keep painting frames for a settings pane.
    const timer = setInterval(() => setNow(Date.now() - started), BEAT_FRAME_MS);
    return () => clearInterval(timer);
  }, [followLive]);
  if (followLive) return { phase: live.phase, energy: live.energy };
  const phase = (now % 500) / 500;
  return { phase, energy: pulseEnvelope(phase) };
}

const styles = StyleSheet.create({
  frame: {
    position: 'absolute',
  },
  glow: {
    ...StyleSheet.absoluteFill,
  },
});
