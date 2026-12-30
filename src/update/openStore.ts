import { Linking } from 'react-native';

import type { PlatformUpdateEntry } from './manifest';
import type { UpdatePlatformId } from './platform';

function urlsFor(platform: UpdatePlatformId, entry: PlatformUpdateEntry): string[] {
  const urls: string[] = [];
  const push = (value: string | undefined) => {
    const text = value?.trim();
    if (text && !urls.includes(text)) urls.push(text);
  };
  if (platform === 'ios' || platform === 'tvos') {
    push(entry.storeUrlNative);
    push(entry.storeUrl);
    push(entry.storeFallbackUrl);
    return urls;
  }
  push(entry.storeUrl);
  push(entry.storeFallbackUrl);
  if (platform === 'vega') {
    push('amzns://apps?asin=B0HR7M7XT7');
    push('https://www.amazon.com/gp/mas/dl/android?asin=B0HR7M7XT7');
  }
  return urls;
}

/** Opens this platform's store page. A failed link tries the next URL, then stops. */
export async function openPlatformStore(platform: UpdatePlatformId, entry: PlatformUpdateEntry): Promise<void> {
  for (const url of urlsFor(platform, entry)) {
    try {
      await Linking.openURL(url);
      return;
    } catch {
      // Try the fallback for this same store.
    }
  }
}
