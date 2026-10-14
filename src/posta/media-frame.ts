/** A media object's bounds in slide pixels, independent of the background. */
export type MediaFrame = Readonly<{ x: number; y: number; width: number; height: number }>;

/** Place uploads at their natural aspect ratio with breathing room on the slide. */
export function initialMediaFrame(
  slide: Readonly<{ width: number; height: number }>,
  source: Readonly<{ width: number; height: number }>,
): MediaFrame {
  const scale = Math.min(slide.width * 0.7 / source.width, slide.height * 0.7 / source.height);
  const width = Math.max(16, Math.round(source.width * scale));
  const height = Math.max(16, Math.round(source.height * scale));
  return { x: Math.round((slide.width - width) / 2), y: Math.round((slide.height - height) / 2), width, height };
}

export function readMediaFrame(value: unknown): MediaFrame | null {
  if (!value || typeof value !== "object") return null;
  const frame = value as Record<string, unknown>;
  if (![frame.x, frame.y, frame.width, frame.height].every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  return {
    x: frame.x as number, y: frame.y as number,
    width: Math.max(16, frame.width as number), height: Math.max(16, frame.height as number),
  };
}

export type MediaItem = MediaFrame & Readonly<{
  id: string; assetId: string; fit: "fill" | "fit"; zoom: number; clipStart: number;
  tint?: string;
}>;

export function readMediaItems(value: unknown): MediaItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((item) => {
    const frame = readMediaFrame(item);
    if (!frame || typeof item.id !== "string" || typeof item.assetId !== "string" || seen.has(item.id)) return [];
    seen.add(item.id);
    return [{ ...frame, id: item.id, assetId: item.assetId, fit: item.fit === "fill" ? "fill" as const : "fit" as const,
      ...(typeof item.tint === "string" && /^#[0-9a-f]{6}$/iu.test(item.tint) ? { tint: item.tint } : {}),
      zoom: Number.isFinite(item.zoom) ? Math.max(100, Math.min(300, item.zoom)) : 100,
      clipStart: Number.isFinite(item.clipStart) ? Math.max(0, item.clipStart) : 0 }];
  });
}
