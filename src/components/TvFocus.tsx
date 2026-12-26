import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type PressableProps,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { type TvFocusTag, type TvPressableHost } from '@/src/components/TvTabFocus';
import { focusChrome, TV_FOCUS_BORDER, TV_FOCUS_RING, type FocusOptions } from '@/src/tv/controls';
import { tvScaled } from '@/src/tv/layout';
import { tvParallaxProps } from '@/src/tv/pressable';
import { usePointerFocus } from '@/src/tv/usePointerFocus';

type FocusStyle = (state: { pressed: boolean; focused: boolean }) => StyleProp<ViewStyle>;

/** A native tag, or the pressable host Pressable will resolve when it renders. */
type FocusDest = number | TvPressableHost | null;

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
  /** Fired when the native host mounts, and with `null` when it unmounts. */
  onHost?: (node: TvPressableHost | null) => void;
  focusable?: boolean;
}) {
  const tv = Platform.isTV === true;
  const { width, height } = useWindowDimensions();
  const pointer = usePointerFocus();
  const onHostRef = useRef(onHost);
  useEffect(() => {
    onHostRef.current = onHost;
  }, [onHost]);
  const setHost = useCallback((node: TvPressableHost | null) => {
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
  const kepler = (Platform.OS as string) === 'kepler';
  const { width, height } = useWindowDimensions();
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const onHostRef = useRef(onHost);
  useEffect(() => {
    onHostRef.current = onHost;
  }, [onHost]);
  const setHost = useCallback((node: ComponentRef<typeof TextInput> | null) => {
    inputRef.current = node;
    onHostRef.current?.(node);
  }, []);
  const linked =
    tv && (focusUp != null || focusDown != null || focusLeft != null || focusRight != null || onHost != null);
  const flat = StyleSheet.flatten(style) ?? {};
  const ring = focusChrome(tv, focused, accent, {
    scale: false,
    tint: false,
    borderWidth: tv ? tvScaled(TV_FOCUS_BORDER, width, height) : undefined,
  });
  const field = (
    <TextInput
      {...rest}
      editable={rest.editable !== false}
      showSoftInputOnFocus={rest.showSoftInputOnFocus !== false}
      {...(linked || tv ? { focusable: true as const } : {})}
      {...(tv && focusUp != null ? { nextFocusUp: focusUp } : {})}
      {...(tv && focusDown != null ? { nextFocusDown: focusDown } : {})}
      {...(tv && focusLeft != null ? { nextFocusLeft: focusLeft } : {})}
      {...(tv && focusRight != null ? { nextFocusRight: focusRight } : {})}
      ref={setHost}
      onFocus={(event) => {
        if (tv) setFocused(true);
        // Vega opens the IME from TextInput.focus(), not from TV focus alone.
        if (kepler) inputRef.current?.focus();
        onFocus?.(event);
      }}
      onBlur={(event) => {
        if (tv) setFocused(false);
        onBlur?.(event);
      }}
      style={[style, tv ? { borderWidth: 0, width: '100%' } : ring]}
    />
  );
  if (!tv) return field;
  // Vega insets a native TextInput border, so the yellow ring sits on a wrapper.
  return (
    <View
      collapsable={false}
      style={[
        {
          alignSelf: 'stretch',
          borderRadius: typeof flat.borderRadius === 'number' ? flat.borderRadius : 14,
          backgroundColor: typeof flat.backgroundColor === 'string' ? flat.backgroundColor : undefined,
        },
        ring,
      ]}
    >
      {field}
    </View>
  );
}
