import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { festiveParticles, festiveThemeById, type FestiveParticle, type FestiveShape } from '@/src/branding/festive';
import type { FestiveThemeId } from '@/src/branding/types';

export function FestiveBackdrop({
  themeId,
  width,
  height,
}: {
  themeId: FestiveThemeId;
  width: number;
  height: number;
}) {
  const theme = festiveThemeById(themeId);
  const particles = useMemo(() => festiveParticles(theme.id, width, height), [theme.id, width, height]);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (!cancelled) setReduceMotion(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, []);

  if (theme.motion === 'none' || particles.length === 0 || width <= 0 || height <= 0) return null;
  const motion = theme.motion;

  return (
    <View pointerEvents="none" testID="festive-backdrop" style={styles.layer} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {particles.map((particle) => (
        <FestiveSprite
          key={particle.key}
          particle={particle}
          height={height}
          motion={motion}
          animate={!reduceMotion}
        />
      ))}
    </View>
  );
}

function FestiveSprite({
  particle,
  height,
  motion,
  animate,
}: {
  particle: FestiveParticle;
  height: number;
  motion: 'fall' | 'float' | 'twinkle';
  animate: boolean;
}) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!animate) {
      progress.setValue(0.35);
      return undefined;
    }
    progress.setValue(0);
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: Math.round(particle.duration * 1000),
        delay: Math.round(particle.delay * 1000),
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [animate, particle.delay, particle.duration, progress]);

  const travel = height + particle.size * 2;
  const translateY =
    motion === 'twinkle'
      ? 0
      : progress.interpolate({
          inputRange: [0, 1],
          outputRange: motion === 'float' ? [travel * 0.15, -travel * 0.2] : [-particle.size, travel],
        });
  const translateX =
    motion === 'twinkle'
      ? 0
      : progress.interpolate({
          inputRange: [0, 0.5, 1],
          outputRange: [0, particle.drift, 0],
        });
  const opacity =
    motion === 'twinkle'
      ? progress.interpolate({
          inputRange: [0, 0.45, 0.55, 1],
          outputRange: [particle.opacity * 0.25, particle.opacity, particle.opacity, particle.opacity * 0.25],
        })
      : particle.opacity;

  return (
    <Animated.View
      style={[
        styles.sprite,
        {
          left: particle.x,
          top: motion === 'twinkle' ? particle.y : 0,
          width: particle.size,
          height: particle.size,
          opacity,
          transform: [{ translateX }, { translateY }],
        },
      ]}
    >
      <ParticleMark shape={particle.shape} color={particle.color} size={particle.size} />
    </Animated.View>
  );
}

function ParticleMark({ shape, color, size }: { shape: FestiveShape; color: string; size: number }) {
  switch (shape) {
    case 'dot':
      return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
    case 'rect':
      return <View style={{ width: size, height: Math.max(3, size * 0.45), borderRadius: 1, backgroundColor: color }} />;
    case 'star':
      return (
        <Text style={{ color, fontSize: size + 2, lineHeight: size + 3, opacity: 0.95 }} accessible={false}>
          ✦
        </Text>
      );
    case 'clover':
      return (
        <Text style={{ color, fontSize: size + 2, lineHeight: size + 3, opacity: 0.95 }} accessible={false}>
          ♣
        </Text>
      );
    default: {
      const unexpected: never = shape;
      return unexpected;
    }
  }
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  sprite: {
    position: 'absolute',
  },
});
