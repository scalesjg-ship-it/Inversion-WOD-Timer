import { Image as ExpoImage } from 'expo-image';
import { Image as NativeImage, Platform, type ImageStyle, type StyleProp } from 'react-native';

/**
 * Vega's expo-image port is unreliable with data URIs. A durable file URI
 * paints on React Native Image across Vega, Fire OS, Android TV, and Apple TV.
 */
export function BrandLogo({
  uri,
  style,
  contentFit = 'contain',
  blurRadius = 0,
  testID,
  accessibilityLabel,
}: {
  uri: string;
  style?: StyleProp<ImageStyle>;
  contentFit?: 'contain' | 'cover';
  blurRadius?: number;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const kepler = (Platform.OS as string) === 'kepler';
  if (kepler) {
    return (
      <NativeImage
        source={{ uri }}
        resizeMode={contentFit}
        blurRadius={blurRadius}
        accessible={accessibilityLabel ? true : false}
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        style={style}
      />
    );
  }
  return (
    <ExpoImage
      source={{ uri }}
      contentFit={contentFit}
      blurRadius={blurRadius}
      accessible={accessibilityLabel ? true : false}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={style}
    />
  );
}
