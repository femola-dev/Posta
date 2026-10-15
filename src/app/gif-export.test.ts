import { describe, expect, it } from "vitest";

import { readGifSettings } from "./gif-export";

describe("GIF settings", () => {
  it("reads the GIF settings with safe defaults", () => {
    expect(readGifSettings({})).toEqual({ loop: true, seconds: 2, width: 720 });
    expect(readGifSettings({ "export.gif.loop": false, "export.gif.seconds": 3.5, "export.gif.width": "1080" })).toEqual({ loop: false, seconds: 3.5, width: 1080 });
    expect(readGifSettings({ "export.gif.seconds": -1, "export.gif.width": "999" })).toEqual({ loop: true, seconds: 2, width: 720 });
  });
});
