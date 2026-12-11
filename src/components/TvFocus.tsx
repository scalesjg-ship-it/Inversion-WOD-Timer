import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  findNodeHandle,
  Platform,
  Pressable,
  TextInput,
  useWindowDimensions,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { type TvFocusTag } from '@/src/components/TvTabFocus';
import { useSetupControl } from '@/src/components/TvSetupFocus';
import { focusChrome, TV_FOCUS_BORDER, TV_FOCUS_RING, type FocusOptions } from '@/src/tv/controls';
import { tvScaled } from '@/src/tv/layout';
import { tvParallaxProps } from '@/src/tv/pressable';
import { usePointerFocus } from '@/src/tv/usePointerFocus';

type FocusStyle = (state: { pressed: boolean; focused: boolean }) => StyleProp<ViewStyle>;

/** A native tag, or the pressable host Pressable will resolve when it renders. */
type FocusDest = number | ComponentRef<typeof Pressable> | null;

/**
 * Pressable with one TV focus treatment: yellow ring, scale, glow, and dimmed neighbors.
 * On a phone this is a normal pressable plus the existing keyboard focus border.
 */
export function TvFocusPressable({
  accent = TV_FOCUS_RING,
  dim = true,
  scale = true,
  style,
  onFocus,
  onBlur,
  children,
  focusDown = null,
  focusUp = null,
  focusLeft = null,
  focusRight = null,
  onHost,
  focusable,
  ...rest
}: Omit<PressableProps, 'style' | 'children' | 'focusable'> & {
  accent?: string;
  dim?: boolean;
  scale?: boolean;
  style?: StyleProp<ViewStyle> | FocusStyle;
  children?: ReactNode;
  /** TV only. Native tag or host focused by Down. */
  focusDown?: FocusDest;
  /** TV only. Native tag or host focused by Up. The first row points this at the open tab. */
  focusUp?: FocusDest;
  /** TV only. Native tag focused by Left. */
  focusLeft?: TvFocusTag | null;
  /** TV only. Native tag focused by Right. */
  focusRight?: TvFocusTag | null;
  /** Fired when the native host mounts. Stable: not called again on render. */
  onHost?: (node: React.ComponentRef<typeof Pressable> | null) => void;
  focusable?: boolean;
}) {
  const tv = Platform.isTV === true;
  const { width, height } = useWindowDimensions();
  const pointer = usePointerFocus();
  const onHostRef = useRef(onHost);
  useEffect(() => {
    onHostRef.current = onHost;
  }, [onHost]);
  const setHost = useCallback((node: React.ComponentRef<typeof Pressable> | null) => {
    onHostRef.current?.(node);
  }, []);
  const options: FocusOptions = {
    dim,
    scale,
    tint: false,
    borderWidth: tv ? tvScaled(TV_FOCUS_BORDER, width, height) : undefined,
  };
  const locked = focusable === false;
  const linked = tv && !locked && (focusDown != null || focusUp != null || focusLeft != null || focusRight != null);
  return (
    <Pressable
      {...rest}
      {...(tv && !locked && focusDown != null ? { nextFocusDown: focusDown as number } : {})}
      {...(tv && !locked && focusUp != null ? { nextFocusUp: focusUp as number } : {})}
      {...(tv && !locked && focusLeft != null ? { nextFocusLeft: focusLeft } : {})}
      {...(tv && !locked && focusRight != null ? { nextFocusRight: focusRight } : {})}
      {...(linked || focusable === true ? { focusable: true as const } : {})}
      {...(locked ? { focusable: false as const } : {})}
      {...(tv ? tvParallaxProps() : {})}
      ref={setHost}
      onFocus={(event) => {
        pointer.onFocus?.();
        onFocus?.(event);
      }}
      onBlur={(event) => {
        pointer.onBlur?.();
        onBlur?.(event);
      }}
      style={(state) => {
        const focused = Boolean(state.focused) || pointer.focused;
        const base = typeof style === 'function' ? style({ pressed: state.pressed, focused }) : style;
        // Transparent first so a TV theme fill cannot paint a band behind the label.
        // A caller background, such as a card surface, still wins because it comes next.
        return [{ backgroundColor: 'transparent' }, base, focusChrome(tv, focused, tv ? TV_FOCUS_RING : accent, options)];
      }}
    >
      {children}
    </Pressable>
  );
}

/** Text field that takes the same TV ring without scaling the caret. */
export function TvTextField({
  accent = TV_FOCUS_RING,
  style,
  onFocus,
  onBlur,
  focusUp = null,
  focusDown = null,
  focusLeft = null,
  focusRight = null,
  onHost,
  ...rest
}: TextInputProps & {
  accent?: string;
  focusUp?: TvFocusTag | null;
  focusDown?: TvFocusTag | null;
  focusLeft?: TvFocusTag | null;
  focusRight?: TvFocusTag | null;
  onHost?: (node: ComponentRef<typeof TextInput> | null) => void;
}) {
  const tv = Platform.isTV === true;
  const { width, height } = useWindowDimensions();
  const [focused, setFocused] = useState(false);
  const [tag, setTag] = useState<TvFocusTag | null>(null);
  const nav = useSetupControl(tv && typeof rest.testID === 'string' ? rest.testID : null, tag);
  const onHostRef = useRef(onHost);
  useEffect(() => {
    onHostRef.current = onHost;
  }, [onHost]);
  const setHost = useCallback((node: ComponentRef<typeof TextInput> | null) => {
    onHostRef.current?.(node);
    if (!node) {
      setTag(null);
      return;
    }
    try {
      const next = findNodeHandle(node);
      setTag(typeof next === 'number' ? next : null);
    } catch {
      setTag(null);
    }
  }, []);
  const linked =
    tv && (focusUp != null || focusDown != null || focusLeft != null || focusRight != null || onHost != null);
  return (
    <TextInput
      {...rest}
      {...(linked ? { focusable: true as const } : {})}
      {...(tv && (nav?.up ?? focusUp) != null ? { nextFocusUp: (nav ? nav.up : focusUp) as number } : {})}
      {...(tv && (nav?.down ?? focusDown) != null ? { nextFocusDown: (nav ? nav.down : focusDown) as number } : {})}
      {...(tv && (nav?.left ?? focusLeft) != null ? { nextFocusLeft: (nav ? nav.left : focusLeft) as number } : {})}
      {...(tv && (nav?.right ?? focusRight) != null ? { nextFocusRight: (nav ? nav.right : focusRight) as number } : {})}
      ref={setHost}
      onFocus={(event) => {
        if (tv) setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        if (tv) setFocused(false);
        onBlur?.(event);
      }}
      style={[
        style,
        focusChrome(tv, focused, accent, {
          scale: false,
          tint: false,
          borderWidth: tv ? tvScaled(TV_FOCUS_BORDER, width, height) : undefined,
        }),
      ]}
    />
  );
}
