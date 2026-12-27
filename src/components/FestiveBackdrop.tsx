import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View } from 'react-native';

import {
  festiveParticles,
  festiveThemeById,
  type FestiveMotion,
  type FestiveParticle,
  type FestiveShape,
} from '@/src/branding/festive';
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
    <View
      pointerEvents="none"
      focusable={false}
      testID="festive-backdrop"
      style={styles.layer}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {particles.map((particle) => (
        <FestiveSprite
          key={particle.key}
          particle={particle}
          width={width}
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
  width,
  height,
  motion,
  animate,
}: {
  particle: FestiveParticle;
  width: number;
  height: number;
  motion: Exclude<FestiveMotion, 'none'>;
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
  const flyTravel = width + particle.size * 2;
  const translateY = spriteTranslateY(motion, progress, particle, travel);
  const translateX = spriteTranslateX(motion, progress, particle, flyTravel);
  const opacity = spriteOpacity(motion, progress, particle);
  const scale = motion === 'fireworks' ? progress.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0.3, 1, 1.4] }) : 1;
  const top = spriteTop(motion, particle);
  const left = motion === 'fly' ? -particle.size : particle.x;

  return (
    <Animated.View
      pointerEvents="none"
      focusable={false}
      style={[
        styles.sprite,
        {
          left,
          top,
          width: particle.size,
          height: particle.size,
          opacity,
          transform: [{ translateX }, { translateY }, { scale }],
        },
      ]}
    >
      <ParticleMark shape={particle.shape} color={particle.color} size={particle.size} />
    </Animated.View>
  );
}

function spriteTop(motion: Exclude<FestiveMotion, 'none'>, particle: FestiveParticle): number {
  switch (motion) {
    case 'twinkle':
    case 'fly':
    case 'fireworks':
      return particle.y;
    case 'fall':
    case 'float':
      return 0;
    default: {
      const unexpected: never = motion;
      return unexpected;
    }
  }
}

function spriteTranslateY(
  motion: Exclude<FestiveMotion, 'none'>,
  progress: Animated.Value,
  particle: FestiveParticle,
  travel: number,
): Animated.AnimatedInterpolation<number> | number {
  switch (motion) {
    case 'twinkle':
    case 'fireworks':
      return 0;
    case 'fly':
      return progress.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0, particle.drift, 0],
      });
    case 'float':
      return progress.interpolate({
        inputRange: [0, 1],
        outputRange: [travel * 0.15, -travel * 0.2],
      });
    case 'fall':
      return progress.interpolate({
        inputRange: [0, 1],
        outputRange: [-particle.size, travel],
      });
    default: {
      const unexpected: never = motion;
      return unexpected;
    }
  }
}

function spriteTranslateX(
  motion: Exclude<FestiveMotion, 'none'>,
  progress: Animated.Value,
  particle: FestiveParticle,
  flyTravel: number,
): Animated.AnimatedInterpolation<number> | number {
  switch (motion) {
    case 'twinkle':
    case 'fireworks':
      return 0;
    case 'fly':
      return progress.interpolate({
        inputRange: [0, 1],
        outputRange: [0, flyTravel],
      });
    case 'float':
    case 'fall':
      return progress.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0, particle.drift, 0],
      });
    default: {
      const unexpected: never = motion;
      return unexpected;
    }
  }
}

function spriteOpacity(
  motion: Exclude<FestiveMotion, 'none'>,
  progress: Animated.Value,
  particle: FestiveParticle,
): Animated.AnimatedInterpolation<number> | number {
  switch (motion) {
    case 'twinkle':
      return progress.interpolate({
        inputRange: [0, 0.45, 0.55, 1],
        outputRange: [particle.opacity * 0.25, particle.opacity, particle.opacity, particle.opacity * 0.25],
      });
    case 'fireworks':
      return progress.interpolate({
        inputRange: [0, 0.12, 0.7, 1],
        outputRange: [particle.opacity * 0.35, particle.opacity, particle.opacity, particle.opacity * 0.35],
      });
    case 'fly':
    case 'float':
    case 'fall':
      return particle.opacity;
    default: {
      const unexpected: never = motion;
      return unexpected;
    }
  }
}

function ParticleMark({ shape, color, size }: { shape: FestiveShape; color: string; size: number }) {
  switch (shape) {
    case 'dot':
    case 'flake':
      return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
    case 'rect':
      return <View style={{ width: size, height: Math.max(3, size * 0.45), borderRadius: 1, backgroundColor: color }} />;
    case 'leaf':
      return (
        <View
          style={{
            width: size,
            height: Math.max(4, size * 0.62),
            borderRadius: size,
            backgroundColor: color,
            transform: [{ rotate: '28deg' }],
          }}
        />
      );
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
    case 'heart':
      return (
        <Text style={{ color, fontSize: size + 4, lineHeight: size + 5, opacity: 0.95 }} accessible={false}>
          ♥
        </Text>
      );
    case 'ghost':
      return <GhostMark color={color} size={size} />;
    case 'bat':
      return <BatMark color={color} size={size} />;
    default: {
      const unexpected: never = shape;
      return unexpected;
    }
  }
}

function GhostMark({ color, size }: { color: string; size: number }) {
  const eye = Math.max(2, Math.round(size * 0.14));
  return (
    <View style={{ width: size, height: size, alignItems: 'center' }}>
      <View
        style={{
          width: size * 0.78,
          height: size * 0.86,
          borderTopLeftRadius: size,
          borderTopRightRadius: size,
          borderBottomLeftRadius: size * 0.2,
          borderBottomRightRadius: size * 0.2,
          backgroundColor: color,
        }}
      />
      <View style={{ position: 'absolute', top: size * 0.32, left: size * 0.24, width: eye, height: eye, borderRadius: eye, backgroundColor: '#1A1020' }} />
      <View style={{ position: 'absolute', top: size * 0.32, right: size * 0.24, width: eye, height: eye, borderRadius: eye, backgroundColor: '#1A1020' }} />
    </View>
  );
}

function BatMark({ color, size }: { color: string; size: number }) {
  return (
    <View style={{ width: size, height: size * 0.55, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size * 0.38, height: size * 0.22, backgroundColor: color, borderTopLeftRadius: size, transform: [{ rotate: '-18deg' }] }} />
      <View style={{ width: size * 0.22, height: size * 0.28, borderRadius: size, backgroundColor: color }} />
      <View style={{ width: size * 0.38, height: size * 0.22, backgroundColor: color, borderTopRightRadius: size, transform: [{ rotate: '18deg' }] }} />
    </View>
  );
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
