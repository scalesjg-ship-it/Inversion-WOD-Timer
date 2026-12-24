import { describe, expect, it } from 'vitest';

import {
  INITIAL_ROUTER,
  backRoute,
  canGoBack,
  currentRoute,
  navigateRoute,
  pushRoute,
  setRouteParams,
} from './shims/routerState';

describe('Vega router state', () => {
  it('opens the WOD tab and pushes the timer', () => {
    const opened = pushRoute(INITIAL_ROUTER, '/timer');
    expect(currentRoute(opened).path).toBe('/timer');
    expect(canGoBack(opened)).toBe(true);
    expect(currentRoute(backRoute(opened)).path).toBe('/');
  });

  it('keeps setup params for the workout editor', () => {
    const opened = pushRoute(INITIAL_ROUTER, {
      pathname: '/setup',
      params: { mode: 'amrap', presetId: 'saved-1' },
    });
    expect(currentRoute(opened)).toEqual({
      path: '/setup',
      params: { mode: 'amrap', presetId: 'saved-1' },
    });
  });

  it('returns from setup to the WOD tab, and from the timer to setup', () => {
    const setup = pushRoute(INITIAL_ROUTER, { pathname: '/setup', params: { mode: 'amrap' } });
    expect(currentRoute(setup).path).toBe('/setup');
    expect(currentRoute(backRoute(setup)).path).toBe('/');

    const timer = pushRoute(setup, '/timer');
    expect(currentRoute(timer).path).toBe('/timer');
    expect(currentRoute(backRoute(timer))).toEqual({
      path: '/setup',
      params: { mode: 'amrap' },
    });
  });

  it('navigating to a TV tab returns to the tab shell', () => {
    const timer = pushRoute(INITIAL_ROUTER, '/timer');
    const settings = navigateRoute(timer, '/brand');
    expect(settings.stack).toEqual([{ path: '/brand', params: {} }]);
    expect(canGoBack(settings)).toBe(false);
  });

  it('clears a consumed pairing param', () => {
    const remote = navigateRoute(INITIAL_ROUTER, { pathname: '/remote', params: { code: '123456', t: 'abc' } });
    const cleared = setRouteParams(remote, { code: undefined, t: undefined, lan: undefined });
    expect(currentRoute(cleared).params).toEqual({});
  });
});
