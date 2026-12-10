import { clampSensitivity } from './types';

export interface RingOutset {
  x: number;
  y: number;
}

/**
 * Space the drawing uses outside the digit box.
 * Vertical room stays small so the phase word above the clock is not crowded.
 * The digits themselves are not resized.
 */
export function ringOutset(width: number, height: number, maxWidth = Number.POSITIVE_INFINITY, maxHeight = Number.POSITIVE_INFINITY): RingOutset {
  const desiredX = Math.min(40, Math.max(10, Math.round(height * 0.16)));
  const desiredY = Math.min(28, Math.max(8, Math.round(height * 0.1)));
  const roomX = Number.isFinite(maxWidth) ? Math.max(0, (maxWidth - width) / 2) : desiredX;
  const roomY = Number.isFinite(maxHeight) ? Math.max(0, (maxHeight - height) / 2) : desiredY;
  return {
    x: Math.min(desiredX, roomX),
    y: Math.min(desiredY, roomY),
  };
}

/** How far the wave, including its echo strokes, may reach. Never past the outset. */
export function waveReach(outset: RingOutset, swell: number, echoIndex: number, echoCount: number): number {
  const room = Math.max(0, Math.min(outset.x, outset.y));
  const clamped = Math.max(0, Math.min(1, swell));
  const base = room * (0.2 + clamped * 0.5);
  const share = echoCount <= 1 ? 0 : (echoIndex / (echoCount - 1)) * room * 0.22;
  return Math.min(room, base + share);
}

export function visualGain(sensitivity: number): number {
  return 0.42 + (clampSensitivity(sensitivity) / 100) * 0.58;
}

interface Point {
  x: number;
  y: number;
}

function roundedRectPoint(t: number, width: number, height: number, radius: number): { point: Point; normal: Point } {
  const r = Math.min(radius, width / 2, height / 2);
  const straightX = Math.max(0, width - 2 * r);
  const straightY = Math.max(0, height - 2 * r);
  const arc = (Math.PI * r) / 2;
  const perimeter = 2 * (straightX + straightY) + 4 * arc;
  let distance = ((t % 1) + 1) % 1 * perimeter;
  const edge = (length: number): boolean => {
    if (distance > length) {
      distance -= length;
      return false;
    }
    return true;
  };
  if (edge(straightX)) {
    return { point: { x: r + distance, y: 0 }, normal: { x: 0, y: -1 } };
  }
  if (edge(arc)) {
    const angle = -Math.PI / 2 + (r === 0 ? 0 : distance / r);
    return {
      point: { x: width - r + Math.cos(angle) * r, y: r + Math.sin(angle) * r },
      normal: { x: Math.cos(angle), y: Math.sin(angle) },
    };
  }
  if (edge(straightY)) {
    return { point: { x: width, y: r + distance }, normal: { x: 1, y: 0 } };
  }
  if (edge(arc)) {
    const angle = 0 + (r === 0 ? 0 : distance / r);
    return {
      point: { x: width - r + Math.cos(angle) * r, y: height - r + Math.sin(angle) * r },
      normal: { x: Math.cos(angle), y: Math.sin(angle) },
    };
  }
  if (edge(straightX)) {
    return { point: { x: width - r - distance, y: height }, normal: { x: 0, y: 1 } };
  }
  if (edge(arc)) {
    const angle = Math.PI / 2 + (r === 0 ? 0 : distance / r);
    return {
      point: { x: r + Math.cos(angle) * r, y: height - r + Math.sin(angle) * r },
      normal: { x: Math.cos(angle), y: Math.sin(angle) },
    };
  }
  if (edge(straightY)) {
    return { point: { x: 0, y: height - r - distance }, normal: { x: -1, y: 0 } };
  }
  const angle = Math.PI + (r === 0 ? 0 : distance / r);
  return {
    point: { x: r + Math.cos(angle) * r, y: r + Math.sin(angle) * r },
    normal: { x: Math.cos(angle), y: Math.sin(angle) },
  };
}

/** A rounded frame with an outward wave. The wave does not cross into the digits. */
export function wavyFramePath(width: number, height: number, amplitude: number, phase: number): string {
  const radius = Math.min(width, height) * 0.22;
  const steps = 96;
  const wave = Math.max(0, amplitude);
  let path = '';
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    const { point, normal } = roundedRectPoint(t, width, height, radius);
    const ripple = (0.55 + 0.45 * Math.sin(t * Math.PI * 2 * 7 + phase * Math.PI * 2)) * wave;
    const x = point.x + normal.x * ripple;
    const y = point.y + normal.y * ripple;
    path += `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)} `;
  }
  return `${path}Z`;
}

export interface EqualizerBar {
  x: number;
  y: number;
  width: number;
  height: number;
  /** 0 at the start of the frame, 1 at the end. */
  mix: number;
}

/**
 * Bars around the digit box, growing outward only.
 * `width` and `height` are the digit box. Coordinates include the outset,
 * so the digit box starts at (outset.x, outset.y).
 */
export function equalizerBars(input: {
  width: number;
  height: number;
  phase: number;
  energy: number;
  sensitivity: number;
  maxWidth?: number;
  maxHeight?: number;
}): EqualizerBar[] {
  const outset = ringOutset(input.width, input.height, input.maxWidth, input.maxHeight);
  const gain = visualGain(input.sensitivity);
  const energy = Math.max(0.2, Math.min(1, input.energy)) * gain;
  const bars: EqualizerBar[] = [];
  const topCount = 16;
  const sideCount = 5;
  const gap = 5;
  const place = (index: number, total: number, along: number, thickness: number, maxReach: number, edge: 'top' | 'bottom' | 'left' | 'right') => {
    const mix = total <= 1 ? 0 : index / (total - 1);
    const wobble = 0.35 + 0.65 * Math.abs(Math.sin(index * 1.7 + input.phase * Math.PI * 6));
    const reach = maxReach <= 0 ? 0 : Math.min(maxReach, Math.max(2, maxReach * (0.28 + 0.72 * energy * wobble)));
    const slot = (along - gap * (total - 1)) / total;
    const size = Math.max(2, slot);
    const offset = index * (size + gap);
    if (edge === 'top') {
      bars.push({ x: outset.x + offset, y: outset.y - reach, width: size, height: reach, mix });
      return;
    }
    if (edge === 'bottom') {
      bars.push({ x: outset.x + offset, y: outset.y + input.height, width: size, height: reach, mix });
      return;
    }
    if (edge === 'left') {
      bars.push({ x: outset.x - reach, y: outset.y + offset, width: reach, height: size, mix });
      return;
    }
    bars.push({ x: outset.x + input.width, y: outset.y + offset, width: reach, height: size, mix });
  };
  for (let index = 0; index < topCount; index += 1) {
    place(index, topCount, input.width, gap, outset.y, 'top');
    place(index, topCount, input.width, gap, outset.y, 'bottom');
  }
  for (let index = 0; index < sideCount; index += 1) {
    place(index, sideCount, input.height, gap, outset.x * 0.72, 'left');
    place(index, sideCount, input.height, gap, outset.x * 0.72, 'right');
  }
  return bars;
}

export function digitBox(width: number, height: number): { x: number; y: number; width: number; height: number } {
  const outset = ringOutset(width, height);
  return { x: outset.x, y: outset.y, width, height };
}

/** True when a bar stays outside the digit box, touching its edge at most. */
export function barOutsideDigits(bar: EqualizerBar, width: number, height: number): boolean {
  const box = digitBox(width, height);
  const right = bar.x + bar.width;
  const bottom = bar.y + bar.height;
  const boxRight = box.x + box.width;
  const boxBottom = box.y + box.height;
  const overlapsX = right > box.x + 0.5 && bar.x < boxRight - 0.5;
  const overlapsY = bottom > box.y + 0.5 && bar.y < boxBottom - 0.5;
  return !(overlapsX && overlapsY);
}
