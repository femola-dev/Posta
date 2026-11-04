// Editor-only Instagram guides, drawn over a slide (never exported). Each
// format shows the area Instagram's own UI covers ("UI Elements") and the
// safe zone where text and faces stay visible. Reels also mark the 3:4
// profile-grid crop. Measurements are for a 1080-wide frame and scale with it.

import type { SlideFormat } from "./slide-model";

type Point = Readonly<{ x: number; y: number }>;
type Rect = Readonly<{ height: number; width: number; x: number; y: number }>;

export type GuideLabel = Readonly<{
  kind: "ui" | "grid" | "safe";
  text: string;
  x: number;
  y: number;
}>;

export type GuideGeometry = Readonly<{
  // Darker bands covered by Instagram UI outside the profile grid (reels).
  uiBands: readonly Rect[];
  // Light-blue area: this rect minus the safe zone.
  zoneArea: Rect;
  // The profile-grid crop, drawn as a grey dashed rectangle (reels).
  grid: Rect | null;
  safeZone: readonly Point[];
  labels: readonly GuideLabel[];
}>;

function rectPolygon(left: number, top: number, right: number, bottom: number): Point[] {
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

export function guideGeometry(format: SlideFormat, width: number, height: number): GuideGeometry {
  const sx = width / 1080;
  const full: Rect = { height, width, x: 0, y: 0 };
  const left = 89 * sx;
  const right = width - 89 * sx;
  if (format === "reel") {
    const sy = height / 1920;
    const gridTop = 240 * sy;
    const gridBottom = 1680 * sy;
    const notchY = 862 * sy;
    const notchX = 910 * sx;
    const safeBottom = 1469 * sy;
    const grid: Rect = { height: gridBottom - gridTop, width, x: 0, y: gridTop };
    return {
      grid,
      labels: [
        { kind: "ui", text: "UI Elements", x: width / 2, y: gridTop / 2 },
        { kind: "grid", text: "Profile Grid", x: width / 2, y: gridTop },
        { kind: "safe", text: "Safe Zone – Reel", x: width / 2, y: (gridTop + safeBottom) / 2 },
      ],
      safeZone: [
        { x: left, y: gridTop },
        { x: right, y: gridTop },
        { x: right, y: notchY },
        { x: notchX, y: notchY },
        { x: notchX, y: safeBottom },
        { x: left, y: safeBottom },
      ],
      uiBands: [
        { height: gridTop, width, x: 0, y: 0 },
        { height: height - gridBottom, width, x: 0, y: gridBottom },
      ],
      zoneArea: grid,
    };
  }
  if (format === "story") {
    const sy = height / 1920;
    const top = 219 * sy;
    const bottom = height - 219 * sy;
    return {
      grid: null,
      labels: [
        { kind: "ui", text: "UI Elements", x: width / 2, y: top },
        { kind: "safe", text: "Safe Zone – Story", x: width / 2, y: height / 2 },
      ],
      safeZone: rectPolygon(left, top, right, bottom),
      uiBands: [],
      zoneArea: full,
    };
  }
  const top = height * 0.0825;
  const bottom = height - top;
  return {
    grid: null,
    labels: [
      { kind: "ui", text: "UI Elements", x: width / 2, y: top },
      { kind: "safe", text: `Safe Zone – Post ${Math.round(width)} × ${Math.round(height)} px`, x: width / 2, y: height / 2 },
    ],
    safeZone: rectPolygon(left, top, right, bottom),
    uiBands: [],
    zoneArea: full,
  };
}

const colors = {
  gridLine: "rgba(110, 118, 125, 0.95)",
  gridPill: "#4B4B50",
  safeLine: "#88D0F3",
  safePillBorder: "#5F6368",
  safePillFill: "rgba(255, 255, 255, 0.9)",
  safePillText: "#5F6368",
  uiBand: "rgba(160, 184, 196, 0.6)",
  uiPill: "#8AD3F5",
  uiPillText: "#0B1B26",
  zone: "rgba(198, 232, 251, 0.45)",
} as const;

function tracePolygon(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.moveTo(points[0]!.x, points[0]!.y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.closePath();
}

function drawPill(ctx: CanvasRenderingContext2D, label: GuideLabel, baseUnit: number, labelScale: number, frameWidth: number): void {
  // Zoomed out, a 22 px label is a few screen pixels: scale it up, but keep
  // the pill inside the slide.
  ctx.font = `500 ${22 * baseUnit}px system-ui, -apple-system, sans-serif`;
  const baseWidth = ctx.measureText(label.text).width + 40 * baseUnit;
  const unit = baseUnit * Math.max(1, Math.min(labelScale, (frameWidth * 0.92) / baseWidth));
  ctx.font = `500 ${22 * unit}px system-ui, -apple-system, sans-serif`;
  const textWidth = ctx.measureText(label.text).width;
  const height = 46 * unit;
  const width = textWidth + 40 * unit;
  const x = label.x - width / 2;
  const y = label.y - height / 2;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, height / 2);
  if (label.kind === "ui") {
    ctx.fillStyle = colors.uiPill;
    ctx.fill();
    ctx.fillStyle = colors.uiPillText;
  } else if (label.kind === "grid") {
    ctx.fillStyle = colors.gridPill;
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
  } else {
    ctx.fillStyle = colors.safePillFill;
    ctx.fill();
    ctx.lineWidth = 2 * unit;
    ctx.setLineDash([]);
    ctx.strokeStyle = colors.safePillBorder;
    ctx.stroke();
    ctx.fillStyle = colors.safePillText;
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.letterSpacing = "0px";
  ctx.fillText(label.text, label.x, label.y + unit);
}

export function drawGuides(ctx: CanvasRenderingContext2D, width: number, height: number, format: SlideFormat, labelScale = 1): void {
  const unit = width / 1080;
  const geometry = guideGeometry(format, width, height);
  ctx.save();
  // UI bands outside the grid.
  ctx.fillStyle = colors.uiBand;
  for (const band of geometry.uiBands) ctx.fillRect(band.x, band.y, band.width, band.height);
  // Light-blue zones: the area minus the safe zone.
  const area = geometry.zoneArea;
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.width, area.height);
  tracePolygon(ctx, geometry.safeZone);
  ctx.fillStyle = colors.zone;
  ctx.fill("evenodd");
  // Profile grid (reels): grey dashed.
  ctx.lineWidth = 2 * unit;
  if (geometry.grid) {
    ctx.setLineDash([10 * unit, 8 * unit]);
    ctx.strokeStyle = colors.gridLine;
    const grid = geometry.grid;
    ctx.strokeRect(grid.x + unit, grid.y, grid.width - 2 * unit, grid.height);
  }
  // Safe zone: light-blue dashed.
  ctx.setLineDash([10 * unit, 8 * unit]);
  ctx.strokeStyle = colors.safeLine;
  ctx.beginPath();
  tracePolygon(ctx, geometry.safeZone);
  ctx.stroke();
  for (const label of geometry.labels) drawPill(ctx, label, unit, labelScale, width);
  ctx.restore();
}
