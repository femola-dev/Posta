import { afterEach, describe, expect, it, vi } from "vitest";

import { requestPersistentStorage, resetPersistentStorageRequest } from "./storage-persistence";

afterEach(resetPersistentStorageRequest);

describe("requestPersistentStorage", () => {
  it("asks once, and not at all when storage is already persistent", async () => {
    const persist = vi.fn(async () => true);
    const storage = { persist, persisted: async () => false };
    expect(await requestPersistentStorage(storage)).toBe("granted");
    expect(await requestPersistentStorage(storage)).toBe("granted");
    expect(persist).toHaveBeenCalledTimes(1);

    resetPersistentStorageRequest();
    const already = vi.fn(async () => true);
    expect(await requestPersistentStorage({ persist: already, persisted: async () => true })).toBe("granted");
    expect(already).not.toHaveBeenCalled();
  });

  it("reports browsers without a storage manager, refusals and errors", async () => {
    expect(await requestPersistentStorage(undefined)).toBe("unsupported");
    resetPersistentStorageRequest();
    expect(await requestPersistentStorage({})).toBe("unsupported");
    resetPersistentStorageRequest();
    expect(await requestPersistentStorage({ persist: async () => false })).toBe("denied");
    resetPersistentStorageRequest();
    expect(await requestPersistentStorage({ persist: async () => { throw new Error("no"); } })).toBe("denied");
  });
});
