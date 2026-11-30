/** Text labels on 2D canvases (the sky views and the scale journey), placed so they don't overlap. */

export interface CanvasLabel {
  x: number; // the dot the label belongs to
  y: number;
  text: string;
  color: string;
  /** Opacity (for labels fading in or out with their layer); default 1. */
  alpha?: number;
}

/**
 * Draw labels without overlaps, in the order given (put the most important first). Each label
 * tries a few spots around its dot (upper right, lower right, upper left, lower left, then further
 * above or below) and takes the first that stays inside the canvas and hits no label already
 * placed. Labels pushed beyond the four spots next to the dot get a faint line back to it.
 */
export function drawLabels(ctx: CanvasRenderingContext2D, labels: CanvasLabel[]) {
  ctx.font = '600 12px -apple-system, system-ui, sans-serif';
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  const H = 14;
  // Canvas size in CSS pixels (the context is scaled by devicePixelRatio).
  const scale = ctx.getTransform().a || 1;
  const maxX = ctx.canvas.width / scale;
  const maxY = ctx.canvas.height / scale;
  for (const l of labels) {
    const w = ctx.measureText(l.text).width;
    const spots: [number, number][] = [
      [8, -6],
      [8, 14],
      [-w - 8, -6],
      [-w - 8, 14],
      [8, -22],
      [8, 30],
      [-w / 2, -24],
      [-w / 2, 34],
    ];
    let chosen = spots[0]!;
    for (const spot of spots) {
      const box = { x: l.x + spot[0], y: l.y + spot[1] - H + 3, w, h: H };
      const outside = box.x < 0 || box.y < 0 || box.x + w > maxX || box.y + H > maxY;
      const hit =
        outside ||
        placed.some(
          (b) =>
            box.x < b.x + b.w && b.x < box.x + box.w && box.y < b.y + b.h && b.y < box.y + box.h,
        );
      if (!hit) {
        chosen = spot;
        break;
      }
    }
    const [dx, dy] = chosen;
    ctx.globalAlpha = l.alpha ?? 1;
    placed.push({ x: l.x + dx, y: l.y + dy - H + 3, w, h: H });
    if (chosen !== spots[0] && chosen !== spots[1]) {
      ctx.strokeStyle = 'rgba(148,163,184,0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.lineTo(l.x + dx + (dx < 0 ? w : 0), l.y + dy - 4);
      ctx.stroke();
    }
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, l.x + dx, l.y + dy);
  }
  ctx.globalAlpha = 1;
}
