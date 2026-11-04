// cleanness: 0 keeps the rippled, fine-grained flow; 100 smooths the flow
// field into broad, slow waves and re-rounds every edge after it moves.
export type GooSettings = { amount: number; frameIntensity: number; blobCount: number; blobSize: number; speed: number; hoverBoost: number; cleanness: number };
export const maxGooBlobs = 12;
export const gooSettingsKey = "posta:landing-goo:v1";
export const defaultGooSettings: Readonly<GooSettings> = { amount: 100, frameIntensity: 100, blobCount: 7, blobSize: 58, speed: 90, hoverBoost: 78, cleanness: 77 };
export const gooPresets: Readonly<Record<string, Readonly<GooSettings>>> = {
  Subtle: { amount: 30, frameIntensity: 35, blobCount: 0, blobSize: 25, speed: 25, hoverBoost: 35, cleanness: 85 },
  Liquid: defaultGooSettings,
  Bold: { amount: 100, frameIntensity: 100, blobCount: 4, blobSize: 80, speed: 45, hoverBoost: 70, cleanness: 55 },
};

/** Preferences cannot push the effect outside its readability limits. */
export function readGooSettings(): GooSettings {
  let value: Partial<GooSettings> = {};
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(gooSettingsKey) ?? "null");
    if (saved && typeof saved === "object" && !Array.isArray(saved)) value = saved;
  } catch { /* Defaults still work when site settings are blocked. */ }
  const settings = { ...defaultGooSettings };
  for (const key of Object.keys(settings) as (keyof GooSettings)[]) {
    const number = value[key];
    if (typeof number === "number" && Number.isFinite(number)) settings[key] = Math.round(Math.max(0, Math.min(key === "blobCount" ? maxGooBlobs : 100, number)));
  }
  return settings;
}
