import { describe, expect, it } from 'vitest';

import {
  IPHONE_SE_LANDSCAPE_HEIGHT,
  LANDSCAPE_ROUND_BAR_HEIGHT,
  landscapeControlStackHeight,
  PORTRAIT_ROUND_BAR_HEIGHT,
} from './phoneStack';

describe('phone landscape control stack', () => {
  it('fits the round bar, Finish, and Reset on an iPhone SE', () => {
    expect(LANDSCAPE_ROUND_BAR_HEIGHT).toBeLessThan(PORTRAIT_ROUND_BAR_HEIGHT);
    const height = landscapeControlStackHeight({
      showRoundBar: true,
      transportButtons: 2,
      safeBottom: 34,
    });
    expect(height).toBeLessThanOrEqual(IPHONE_SE_LANDSCAPE_HEIGHT);
  });

  it('still fits if Pause is stacked with them', () => {
    const height = landscapeControlStackHeight({
      showRoundBar: true,
      transportButtons: 3,
      safeBottom: 20,
    });
    expect(height).toBeLessThanOrEqual(IPHONE_SE_LANDSCAPE_HEIGHT);
  });
});
