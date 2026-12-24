import { describe, expect, it } from 'vitest';

import { watchDirectLinkEnabled, watchLinkEnabled, watchPairingPath } from './gate';

describe('watch pairing gate', () => {
  it('lets every TV pair an Apple Watch, including Vega, Fire TV, and Android TV', () => {
    expect(watchLinkEnabled({ os: 'ios', tv: true })).toBe(true);
    expect(watchLinkEnabled({ os: 'android', tv: true })).toBe(true);
    expect(watchLinkEnabled({ os: 'kepler', tv: true })).toBe(true);
    expect(watchLinkEnabled({ os: 'ios', tv: false })).toBe(false);
    expect(watchLinkEnabled({ os: 'android', tv: false })).toBe(false);
    expect(watchLinkEnabled({ os: 'web', tv: false })).toBe(false);
  });

  it('keeps the direct Watch picker on Apple TV only', () => {
    expect(watchDirectLinkEnabled({ os: 'ios', tv: true })).toBe(true);
    expect(watchDirectLinkEnabled({ os: 'android', tv: true })).toBe(false);
    expect(watchDirectLinkEnabled({ os: 'kepler', tv: true })).toBe(false);
    expect(watchDirectLinkEnabled({ os: 'ios', tv: false })).toBe(false);
    expect(watchPairingPath(true)).toBe('direct-picker');
    expect(watchPairingPath(false)).toBe('relay-code');
  });
});
