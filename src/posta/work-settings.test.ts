import { expect, it } from "vitest";
import { backupStartedKey, isWorkSetting, lastCopyKey, saveFileBindingKey } from "./work-settings";
it("only lets work settings travel, keeping copy history and device fonts here", () => {
  expect(isWorkSetting("posta:ruler-guides:v1")).toBe(true);
  for (const key of [lastCopyKey, backupStartedKey, saveFileBindingKey, "posta:installed-fonts:v1", "posta:installed-fonts:v1:read-at", "posta:reel-default:v1", "theme", "toolcraft:posta:state:v2"]) expect(isWorkSetting(key)).toBe(false);
});
