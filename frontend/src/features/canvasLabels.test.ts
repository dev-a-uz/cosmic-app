import { describe, expect, it } from 'vitest';

import { drawLabels } from './canvasLabels';

/** A stand-in for a 300×200 canvas that records where text was drawn (8 px per letter). */
function fakeContext() {
  const drawn: { text: string; x: number; y: number }[] = [];
  const ctx = {
    canvas: { width: 300, height: 200 },
    getTransform: () => ({ a: 1 }),
    measureText: (text: string) => ({ width: text.length * 8 }),
    fillText: (text: string, x: number, y: number) => drawn.push({ text, x, y }),
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
  } as unknown as CanvasRenderingContext2D;
  return { ctx, drawn };
}

describe('drawLabels', () => {
  it('puts a lone label at the upper right of its dot', () => {
    const { ctx, drawn } = fakeContext();
    drawLabels(ctx, [{ x: 100, y: 100, text: 'Mars', color: '#fff' }]);
    expect(drawn).toEqual([{ text: 'Mars', x: 108, y: 94 }]);
  });

  it('moves a second label at the same spot so the two do not overlap', () => {
    const { ctx, drawn } = fakeContext();
    drawLabels(ctx, [
      { x: 100, y: 100, text: 'Saturn', color: '#fff' },
      { x: 101, y: 100, text: 'Neptune', color: '#fff' },
    ]);
    expect(drawn[0]).toEqual({ text: 'Saturn', x: 108, y: 94 });
    expect(Math.abs(drawn[1]!.y - drawn[0]!.y) >= 14 || drawn[1]!.x < 100).toBe(true);
  });

  it('keeps labels inside the canvas', () => {
    const { ctx, drawn } = fakeContext();
    drawLabels(ctx, [{ x: 290, y: 100, text: 'Earth', color: '#fff' }]);
    expect(drawn[0]!.x + 5 * 8).toBeLessThanOrEqual(300); // flipped to the left of the dot
  });
});
