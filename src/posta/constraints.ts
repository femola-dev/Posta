// Instagram format rules Posta designs against. Instagram changes these without
// versioned documentation, so every value is "last verified" rather than
// guaranteed. Update the date whenever a real test post confirms or corrects one.
export const instagramConstraints = {
  lastVerified: "2026-10-12",
  carousel: {
    maxSlides: 20,
    minSlides: 2,
    maxVideoSlideSeconds: 60,
  },
  video: {
    fps: 30,
  },
  // Profile grid thumbnails show a centered 3:4 crop of the first slide.
  gridCrop: { ratioHeight: 4, ratioWidth: 3 },
  // Approximate areas covered by Instagram UI on 9:16 story/reel frames,
  // in 1080x1920 design pixels.
  // Approximate areas covered by Instagram's UI on a 1080x1920 frame (verify).
  reelSafeZone: { bottom: 440, right: 130, top: 220 },
  storySafeZone: { bottom: 340, right: 0, top: 250 },
} as const;

export function isStoryFrame(width: number, height: number): boolean {
  return Math.abs(width / height - 9 / 16) < 0.01;
}
