import { describe, expect, it } from 'vitest';

import { tvSafeBox } from './layout';
import {
  SETTINGS_SIDEBAR_FRACTION,
  frameContains,
  settingsAction,
  settingsBackTab,
  settingsCategoryRows,
  settingsColumnGap,
  settingsDetailBottomPadding,
  settingsDetailContentWidth,
  settingsDetailInset,
  settingsDetailTestId,
  settingsFocusedFrame,
  settingsItemWidth,
  settingsNeighbor,
  ignoreSettingsLeft,
  REMOTE_PAIRING_STOP_MS,
  SETTINGS_LEFT_RETURN_MS,
  shouldStopRemotePairing,
  TV_SETTINGS_CATEGORIES,
  tvSettingsMetrics,
  type SettingsFrame,
  type SettingsPlace,
} from './settingsLayout';

const templates = Array.from({ length: 10 }, (_, index) => `template-${index}`);
const palettes = Array.from({ length: 10 }, (_, index) => `palette-${index}`);

function rows() {
  return settingsCategoryRows(templates, palettes);
}

function logoIndex(categories: ReturnType<typeof rows>): number {
  return categories.findIndex((_, index) => TV_SETTINGS_CATEGORIES[index]?.id === 'logo');
}

describe('TV settings layout', () => {
  it('keeps a 30% sidebar and every category inside the safe area', () => {
    for (const size of [
      { width: 1920, height: 1080 },
      { width: 1280, height: 720 },
      { width: 960, height: 540 },
    ]) {
      const metrics = tvSettingsMetrics(size.width, size.height);
      const safe = tvSafeBox(true, size.width, size.height);
      const inner = size.width - safe.horizontal * 2;
      expect(metrics.sidebarBlock).toBeLessThanOrEqual(metrics.viewport);
      expect(metrics.padH).toBeGreaterThanOrEqual(safe.horizontal);
      expect(metrics.padV).toBeGreaterThanOrEqual(safe.vertical);
      expect(metrics.row).toBeGreaterThanOrEqual(40);
      expect(metrics.sidebarWidth / (inner - metrics.gap)).toBeCloseTo(SETTINGS_SIDEBAR_FRACTION, 2);
      expect(metrics.label).toBeGreaterThanOrEqual(20);
    }
  });

  it('names the categories that already exist on the settings screen', () => {
    expect(TV_SETTINGS_CATEGORIES.map((category) => category.label)).toEqual([
      'Brand',
      'Look',
      'Display',
      'Colors',
      'Logo',
      'Sound',
      'Remote',
    ]);
    expect(settingsDetailTestId('brand')).toBe('settings-detail-brand');
    expect(settingsDetailTestId('logo')).toBe('settings-detail-logo');
  });

  it('walks the sidebar, enters the option pane, and returns to the tab', () => {
    const categories = rows();
    let place: SettingsPlace = { zone: 'sidebar', index: 0 };
    expect(settingsNeighbor(place, 'up', categories)).toEqual({ zone: 'tab' });
    expect(settingsNeighbor(place, 'left', categories)).toEqual({ zone: 'self' });

    for (let index = 1; index < TV_SETTINGS_CATEGORIES.length; index += 1) {
      const next = settingsNeighbor(place, 'down', categories);
      expect(next).toEqual({ zone: 'sidebar', index });
      place = { zone: 'sidebar', index };
    }
    expect(settingsNeighbor(place, 'down', categories)).toEqual({ zone: 'self' });

    const entered = settingsNeighbor(place, 'right', categories);
    expect(entered).toEqual({ zone: 'detail', id: 'phone-pair' });
    expect(settingsAction(place, 'select', categories)).toEqual({ zone: 'detail', id: 'phone-pair' });
    if (entered.zone !== 'detail') return;
    const option: SettingsPlace = { zone: 'detail', index: place.index, id: entered.id };
    expect(settingsNeighbor(option, 'left', categories)).toEqual({ zone: 'sidebar', index: place.index });
    expect(settingsAction(option, 'back', categories)).toEqual({ zone: 'sidebar', index: place.index });
    expect(settingsAction(place, 'back', categories)).toEqual({ zone: 'leave' });

    let cursor: SettingsPlace = { zone: 'sidebar', index: TV_SETTINGS_CATEGORIES.length - 1 };
    for (let step = 0; step < TV_SETTINGS_CATEGORIES.length; step += 1) {
      const next = settingsNeighbor(cursor, 'up', categories);
      if (next.zone === 'tab') {
        expect(step).toBe(TV_SETTINGS_CATEGORIES.length - 1);
        return;
      }
      expect(next).toEqual({ zone: 'sidebar', index: TV_SETTINGS_CATEGORIES.length - 2 - step });
      if (next.zone === 'sidebar') cursor = { zone: 'sidebar', index: next.index };
    }
    throw new Error('Up from the sidebar did not reach the tab');
  });

  it('moves inside a category and sends the leftmost option back to the sidebar', () => {
    const categories = rows();
    const look = TV_SETTINGS_CATEGORIES.findIndex((category) => category.id === 'look');
    const first: SettingsPlace = { zone: 'detail', index: look, id: 'template-0' };
    expect(settingsNeighbor(first, 'left', categories)).toEqual({ zone: 'sidebar', index: look });
    expect(settingsNeighbor(first, 'right', categories)).toEqual({ zone: 'detail', id: 'template-1' });
    expect(settingsNeighbor(first, 'down', categories)).toEqual({ zone: 'detail', id: 'template-2' });
    expect(settingsNeighbor({ zone: 'detail', index: look, id: 'template-1' }, 'left', categories)).toEqual({
      zone: 'detail',
      id: 'template-0',
    });
    expect(settingsNeighbor({ zone: 'detail', index: look, id: 'template-8' }, 'down', categories)).toEqual({
      zone: 'detail',
      id: 'placement-watermark',
    });
    expect(settingsNeighbor({ zone: 'detail', index: look, id: 'placement-watermark' }, 'left', categories)).toEqual({
      zone: 'sidebar',
      index: look,
    });
    expect(settingsNeighbor({ zone: 'detail', index: look, id: 'placement-corner' }, 'right', categories)).toEqual({
      zone: 'self',
    });
    expect(settingsNeighbor({ zone: 'detail', index: look, id: 'template-0' }, 'up', categories)).toEqual({
      zone: 'self',
    });

    const colors = TV_SETTINGS_CATEGORIES.findIndex((category) => category.id === 'colors');
    expect(settingsNeighbor({ zone: 'sidebar', index: colors }, 'right', categories)).toEqual({
      zone: 'detail',
      id: 'palette-0',
    });
    expect(settingsNeighbor({ zone: 'detail', index: colors, id: 'palette-8' }, 'down', categories)).toEqual({
      zone: 'detail',
      id: 'festive-off',
    });
    expect(settingsNeighbor({ zone: 'detail', index: colors, id: 'festive-off' }, 'left', categories)).toEqual({
      zone: 'sidebar',
      index: colors,
    });
    expect(settingsNeighbor({ zone: 'detail', index: colors, id: 'festive-off' }, 'right', categories)).toEqual({
      zone: 'detail',
      id: 'festive-auto',
    });
    expect(settingsNeighbor({ zone: 'detail', index: colors, id: 'festive-cinco' }, 'down', categories)).toEqual({
      zone: 'detail',
      id: 'color-work-toggle',
    });
    expect(settingsNeighbor({ zone: 'detail', index: colors, id: 'color-work-toggle' }, 'left', categories)).toEqual({
      zone: 'sidebar',
      index: colors,
    });
    expect(settingsNeighbor({ zone: 'detail', index: colors, id: 'color-work-toggle' }, 'up', categories)).toEqual({
      zone: 'detail',
      id: 'festive-thanksgiving',
    });
    expect(settingsNeighbor({ zone: 'detail', index: colors, id: 'color-work-toggle' }, 'down', categories)).toEqual({
      zone: 'detail',
      id: 'color-rest-toggle',
    });

    const display = TV_SETTINGS_CATEGORIES.findIndex((category) => category.id === 'display');
    expect(settingsNeighbor({ zone: 'sidebar', index: display }, 'right', categories)).toEqual({
      zone: 'detail',
      id: 'beat-ring',
    });
    expect(settingsNeighbor({ zone: 'detail', index: display, id: 'beat-ring' }, 'left', categories)).toEqual({
      zone: 'sidebar',
      index: display,
    });
    expect(settingsNeighbor({ zone: 'detail', index: display, id: 'beat-ring' }, 'down', categories)).toEqual({
      zone: 'detail',
      id: 'beat-style-pulse',
    });
    expect(settingsNeighbor({ zone: 'detail', index: display, id: 'beat-style-pulse' }, 'right', categories)).toEqual({
      zone: 'detail',
      id: 'beat-style-equalizer',
    });
    expect(settingsNeighbor({ zone: 'detail', index: display, id: 'beat-style-glow' }, 'right', categories)).toEqual({
      zone: 'self',
    });
    expect(settingsNeighbor({ zone: 'detail', index: display, id: 'beat-sensitivity-down' }, 'right', categories)).toEqual({
      zone: 'detail',
      id: 'beat-sensitivity-up',
    });
    expect(settingsNeighbor({ zone: 'detail', index: display, id: 'beat-sensitivity-up' }, 'down', categories)).toEqual({
      zone: 'detail',
      id: 'beat-tap',
    });
    expect(settingsNeighbor({ zone: 'detail', index: display, id: 'beat-bpm-up' }, 'down', categories)).toEqual({
      zone: 'detail',
      id: 'background-edge',
    });
    expect(settingsNeighbor({ zone: 'detail', index: display, id: 'clock-regular' }, 'down', categories)).toEqual({
      zone: 'detail',
      id: 'holiday-animations',
    });
    expect(settingsNeighbor({ zone: 'detail', index: display, id: 'holiday-animations' }, 'left', categories)).toEqual({
      zone: 'sidebar',
      index: display,
    });
    expect(settingsAction({ zone: 'detail', index: display, id: 'beat-tap' }, 'back', categories)).toEqual({
      zone: 'sidebar',
      index: display,
    });

    const sound = TV_SETTINGS_CATEGORIES.findIndex((category) => category.id === 'sound');
    const watch = TV_SETTINGS_CATEGORIES.findIndex((category) => category.id === 'remote');
    const logo = TV_SETTINGS_CATEGORIES.findIndex((category) => category.id === 'logo');
    expect(settingsNeighbor({ zone: 'sidebar', index: logo }, 'right', categories)).toEqual({
      zone: 'detail',
      id: 'logo-entry',
    });
    expect(settingsNeighbor({ zone: 'sidebar', index: sound }, 'down', categories)).toEqual({
      zone: 'sidebar',
      index: watch,
    });
    expect(settingsNeighbor({ zone: 'sidebar', index: watch }, 'down', categories)).toEqual({ zone: 'self' });
    expect(settingsNeighbor({ zone: 'sidebar', index: watch }, 'right', categories)).toEqual({
      zone: 'detail',
      id: 'phone-pair',
    });
    expect(settingsNeighbor({ zone: 'detail', index: watch, id: 'phone-pair' }, 'down', categories)).toEqual({
      zone: 'detail',
      id: 'watch-action',
    });
    expect(settingsNeighbor({ zone: 'detail', index: watch, id: 'watch-action' }, 'down', categories)).toEqual({
      zone: 'detail',
      id: 'watch-unpair',
    });
    expect(settingsNeighbor({ zone: 'detail', index: sound, id: 'voice-countdown' }, 'left', categories)).toEqual({
      zone: 'sidebar',
      index: sound,
    });
    expect(settingsNeighbor({ zone: 'detail', index: sound, id: 'voice-countdown' }, 'right', categories)).toEqual({
      zone: 'self',
    });
    expect(settingsNeighbor({ zone: 'detail', index: sound, id: 'voice-countdown' }, 'up', categories)).toEqual({
      zone: 'self',
    });
    expect(settingsNeighbor({ zone: 'detail', index: sound, id: 'voice-countdown' }, 'down', categories)).toEqual({
      zone: 'self',
    });
    expect(settingsAction({ zone: 'detail', index: sound, id: 'voice-countdown' }, 'back', categories)).toEqual({
      zone: 'sidebar',
      index: sound,
    });
  });

  it('keeps a pairing code when focus returns to the Remote sidebar row', () => {
    expect(shouldStopRemotePairing(null, 'remote')).toBe(false);
    expect(shouldStopRemotePairing('brand', 'remote')).toBe(false);
    expect(shouldStopRemotePairing('remote', 'remote')).toBe(false);
    expect(shouldStopRemotePairing('remote', 'logo')).toBe(true);
    expect(shouldStopRemotePairing('remote', 'sound')).toBe(true);
    const categories = rows();
    const remote = TV_SETTINGS_CATEGORIES.findIndex((category) => category.id === 'remote');
    const logo = TV_SETTINGS_CATEGORIES.findIndex((category) => category.id === 'logo');
    expect(settingsNeighbor({ zone: 'sidebar', index: logo }, 'right', categories)).toEqual({
      zone: 'detail',
      id: 'logo-entry',
    });
    expect(settingsNeighbor({ zone: 'detail', index: remote, id: 'watch-action' }, 'left', categories)).toEqual({
      zone: 'sidebar',
      index: remote,
    });
  });

  it('treats Left from the watch pairing code as a press, and ignores Beat ring guide Left', () => {
    const focusedAt = 1_000;
    expect(ignoreSettingsLeft('watch-action', focusedAt, focusedAt + 200)).toBe(false);
    expect(ignoreSettingsLeft('phone-pair', focusedAt, focusedAt + 200)).toBe(false);
    expect(ignoreSettingsLeft('beat-ring', focusedAt, focusedAt + 200)).toBe(true);
    expect(ignoreSettingsLeft('beat-ring', focusedAt, focusedAt + 700)).toBe(false);
    expect(REMOTE_PAIRING_STOP_MS).toBeGreaterThan(SETTINGS_LEFT_RETURN_MS);
  });

  it('moves between Allow, Not now, and New code without leaving the pane', () => {
    const pending = settingsCategoryRows(templates, palettes, { includeWatch: true, pendingApproval: true });
    const remote = TV_SETTINGS_CATEGORIES.findIndex((category) => category.id === 'remote');
    const rowsForRemote = pending[remote] ?? [];
    expect(rowsForRemote[0]?.ids).toEqual(['pair-allow', 'pair-deny']);
    expect(rowsForRemote[1]?.ids[0]).toBe('phone-pair');
    expect(settingsNeighbor({ zone: 'sidebar', index: remote }, 'right', pending)).toEqual({
      zone: 'detail',
      id: 'pair-allow',
    });
    expect(settingsNeighbor({ zone: 'detail', index: remote, id: 'pair-allow' }, 'right', pending)).toEqual({
      zone: 'detail',
      id: 'pair-deny',
    });
    expect(settingsNeighbor({ zone: 'detail', index: remote, id: 'pair-allow' }, 'left', pending)).toEqual({
      zone: 'sidebar',
      index: remote,
    });
    expect(settingsNeighbor({ zone: 'detail', index: remote, id: 'pair-allow' }, 'down', pending)).toEqual({
      zone: 'detail',
      id: 'phone-pair',
    });
    expect(settingsNeighbor({ zone: 'detail', index: remote, id: 'pair-deny' }, 'down', pending)).toEqual({
      zone: 'detail',
      id: 'phone-pair',
    });
    expect(settingsNeighbor({ zone: 'detail', index: remote, id: 'phone-pair' }, 'up', pending)).toEqual({
      zone: 'detail',
      id: 'pair-allow',
    });
    expect(settingsNeighbor({ zone: 'detail', index: remote, id: 'phone-pair' }, 'left', pending)).toEqual({
      zone: 'sidebar',
      index: remote,
    });
    expect(settingsNeighbor({ zone: 'sidebar', index: logoIndex(pending) }, 'right', pending)).toEqual({
      zone: 'detail',
      id: 'logo-entry',
    });
  });

  it('pads the bottom of every settings pane without moving the first row', () => {
    for (const size of [
      { width: 1920, height: 1080 },
      { width: 1280, height: 720 },
      { width: 960, height: 540 },
    ]) {
      const metrics = tvSettingsMetrics(size.width, size.height);
      const rowHeight = Math.max(56, metrics.row - 16);
      const padding = settingsDetailBottomPadding(rowHeight, metrics.gap);
      expect(padding).toBeGreaterThan(metrics.gap);
      expect(padding).toBeGreaterThanOrEqual(64);
    }
  });

  it('keeps every focused row inside the detail pane at 1080p and 720p', () => {
    const templates = Array.from({ length: 10 }, (_, index) => `template-${index}`);
    const palettes = Array.from({ length: 10 }, (_, index) => `palette-${index}`);
    for (const size of [
      { width: 1920, height: 1080 },
      { width: 1280, height: 720 },
      { width: 960, height: 540 },
    ]) {
      const metrics = tvSettingsMetrics(size.width, size.height);
      const safe = tvSafeBox(true, size.width, size.height);
      const inner = size.width - safe.horizontal * 2;
      const paneWidth = inner - metrics.gap - metrics.sidebarWidth;
      const pane: SettingsFrame = { x: 0, y: 0, width: paneWidth, height: metrics.viewport };
      const inset = settingsDetailInset(paneWidth);
      const contentWidth = settingsDetailContentWidth(paneWidth);
      expect(inset).toBeGreaterThan(0);
      expect(contentWidth).toBeGreaterThan(paneWidth * 0.7);
      expect(safe.horizontal).toBeGreaterThanOrEqual(Math.round(size.width * 0.05));

      for (const groups of settingsCategoryRows(templates, palettes)) {
        for (const group of groups) {
          const columns = Math.max(1, group.columns);
          const gap = settingsColumnGap(contentWidth, columns, metrics.gap);
          const itemWidth = settingsItemWidth(contentWidth, columns, gap);
          expect(itemWidth).toBeGreaterThan(0);
          const rowHeight = Math.max(56, metrics.row - 16);
          group.ids.forEach((_, index) => {
            const column = index % columns;
            const line = Math.floor(index / columns);
            const frame: SettingsFrame = {
              x: inset + column * (itemWidth + gap),
              y: inset + line * (rowHeight + metrics.gap),
              width: itemWidth,
              height: rowHeight,
            };
            const focused = settingsFocusedFrame(frame);
            expect(focused.x).toBeGreaterThanOrEqual(-1);
            expect(focused.x + focused.width).toBeLessThanOrEqual(pane.width + 1);
            if (line === 0) {
              expect(frameContains(pane, focused)).toBe(true);
            }
            if (column + 1 < columns && index + 1 < group.ids.length) {
              const neighborX = inset + (column + 1) * (itemWidth + gap);
              expect(focused.x + focused.width).toBeLessThanOrEqual(neighborX + 1);
            }
          });
        }
      }
    }
  });

  it('keeps Pair a phone in the Remote focus order when phone pairing is on', () => {
    const withPair = settingsCategoryRows(templates, palettes, { includeWatch: false, phonePairing: true });
    const withoutPair = settingsCategoryRows(templates, palettes, { includeWatch: false, phonePairing: false });
    const remote = TV_SETTINGS_CATEGORIES.findIndex((category) => category.id === 'remote');
    expect(settingsNeighbor({ zone: 'sidebar', index: remote }, 'right', withPair)).toEqual({
      zone: 'detail',
      id: 'phone-pair',
    });
    expect(settingsAction({ zone: 'sidebar', index: remote }, 'select', withPair)).toEqual({
      zone: 'detail',
      id: 'phone-pair',
    });
    expect(settingsNeighbor({ zone: 'sidebar', index: remote }, 'right', withoutPair)).toEqual({ zone: 'self' });
  });

  it('returns to the previous tab, and to WOD when there is no previous tab', () => {
    expect(settingsBackTab(1, 0, 3)).toBe(0);
    expect(settingsBackTab(1, 2, 3)).toBe(2);
    expect(settingsBackTab(1, 1, 3)).toBe(0);
    expect(settingsBackTab(0, 0, 3)).toBe(0);
  });
});
