import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';

import {
  FESTIVE_FLYOVER_OPACITY,
  festiveParticles,
  festiveThemeById,
  type FestiveFlyoverId,
  type FestiveMotion,
  type FestiveParticle,
} from '@/src/branding/festive';
import {
  createFestiveFlyoverSchedule,
  festiveNewYearLabel,
  finishFestiveFlyover,
  startFestiveFlyover,
  type FestiveFlyoverRun,
} from '@/src/branding/festiveFlyover';
import type { FestiveThemeId } from '@/src/branding/types';
import { FlyoverMark, ParticleMark } from '@/src/components/FestiveMarks';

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
  const yearLabel = festiveNewYearLabel();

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
          yearLabel={theme.id === 'newYear' ? yearLabel : undefined}
        />
      ))}
      {theme.flyover ? (
        <FestiveFlyover
          key={`${theme.flyover}-${width}x${height}`}
          flyover={theme.flyover}
          color={theme.particleColors[0] ?? '#F4F7FB'}
          width={width}
          height={height}
          animate={!reduceMotion}
          yearLabel={yearLabel}
        />
      ) : null}
    </View>
  );
}

function FestiveSprite({
  particle,
  width,
  height,
  motion,
  animate,
  yearLabel,
}: {
  particle: FestiveParticle;
  width: number;
  height: number;
  motion: Exclude<FestiveMotion, 'none'>;
  animate: boolean;
  yearLabel?: string;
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
      <ParticleMark shape={particle.shape} color={particle.color} size={particle.size} yearLabel={yearLabel} />
    </Animated.View>
  );
}

function FestiveFlyover({
  flyover,
  color,
  width,
  height,
  animate,
  yearLabel,
}: {
  flyover: FestiveFlyoverId;
  color: string;
  width: number;
  height: number;
  animate: boolean;
  yearLabel: string;
}) {
  const size = Math.max(56, Math.min(120, Math.min(width, height) * 0.22));
  const [run, setRun] = useState<FestiveFlyoverRun | null>(null);
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!animate) return undefined;
    let cancelled = false;
    let waitTimer: ReturnType<typeof setTimeout> | null = null;
    let travelTimer: ReturnType<typeof setTimeout> | null = null;
    let schedule = createFestiveFlyoverSchedule(Date.now());

    const arm = () => {
      if (cancelled || schedule.active) return;
      const wait = Math.max(0, schedule.nextAt - Date.now());
      waitTimer = setTimeout(() => {
        if (cancelled) return;
        schedule = startFestiveFlyover(schedule, Date.now());
        if (!schedule.active) {
          arm();
          return;
        }
        const active = schedule.active;
        setRun(active);
        travelTimer = setTimeout(() => {
          if (cancelled) return;
          setRun(null);
          schedule = finishFestiveFlyover(schedule, Date.now());
          arm();
        }, active.travelMs);
      }, wait);
    };

    arm();
    return () => {
      cancelled = true;
      if (waitTimer) clearTimeout(waitTimer);
      if (travelTimer) clearTimeout(travelTimer);
    };
  }, [animate, flyover, height, width]);

  useEffect(() => {
    if (!animate) {
      progress.setValue(0.45);
      return undefined;
    }
    if (!run) {
      progress.setValue(0);
      return undefined;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: run.travelMs,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    animation.start();
    return () => {
      animation.stop();
    };
  }, [animate, progress, run]);

  const showStill = !animate;
  if (!showStill && run === null) return null;

  const travel = width + size * 2.2;
  const translateX = animate
    ? progress.interpolate({
        inputRange: [0, 1],
        outputRange: [-size * 2, travel],
      })
    : width * 0.08;
  const translateY = animate
    ? progress.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [0, -Math.max(6, height * 0.03), 0],
      })
    : 0;
  const opacity = animate
    ? progress.interpolate({
        inputRange: [0, 0.12, 0.88, 1],
        outputRange: [0, FESTIVE_FLYOVER_OPACITY, FESTIVE_FLYOVER_OPACITY, 0],
      })
    : FESTIVE_FLYOVER_OPACITY;

  return (
    <Animated.View
      pointerEvents="none"
      focusable={false}
      testID="festive-flyover"
      style={[
        styles.flyover,
        {
          top: Math.max(8, height * 0.1),
          opacity,
          transform: [{ translateX }, { translateY }],
        },
      ]}
    >
      <FlyoverMark flyover={flyover} color={color} size={size} yearLabel={yearLabel} />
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

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  sprite: {
    position: 'absolute',
  },
  flyover: {
    position: 'absolute',
    left: 0,
  },
});
