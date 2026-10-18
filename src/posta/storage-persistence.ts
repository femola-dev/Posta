// Asks the browser to keep Posta's storage (localStorage + IndexedDB) when the
// disk runs low. Without it, Chrome and Safari may evict a site's data,
// uploaded media and fonts included, and Safari also clears it after weeks
// without a visit. Asked the first time the user uploads something: before
// that there is little to lose. Chrome decides silently from site engagement,
// Firefox may show a prompt, older Safari has no storage manager at all.

export type PersistentStorageResult = "granted" | "denied" | "unsupported";

type StorageManagerLike = Partial<Pick<StorageManager, "persist" | "persisted">>;

let request: Promise<PersistentStorageResult> | null = null;

export function requestPersistentStorage(
  storage: StorageManagerLike | undefined = typeof navigator === "undefined" ? undefined : navigator.storage,
): Promise<PersistentStorageResult> {
  request ??= (async () => {
    if (typeof storage?.persist !== "function") return "unsupported";
    try {
      if (typeof storage.persisted === "function" && (await storage.persisted())) return "granted";
      return (await storage.persist()) ? "granted" : "denied";
    } catch {
      return "denied";
    }
  })();
  return request;
}

/** Tests only. */
export function resetPersistentStorageRequest(): void {
  request = null;
}
