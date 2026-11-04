// Where the workspace (slides, text, layout, canvas view: everything but the
// media bytes) is saved. It used to be localStorage, which browsers cap at
// about 5 MB per site, so a big deck could stop saving ("storage is full")
// with plenty of disk left. It now lives in IndexedDB, which shares the much
// larger quota media already uses.
//
// The runtime reads the workspace synchronously (persistence-storage.ts), so
// it is read once before the app renders and kept in memory here; each write
// updates that copy at once and is stored in the background. Other tabs hear
// about every stored write (BroadcastChannel), so "Saving paused" still
// notices when another tab changed the workspace. The message carries only
// the key: copying megabytes into every tab after each save cost more than
// the other tabs re-reading the stored value.
//
// Framework-independent: the IndexedDB side is `openIndexedDbWorkspaceBackend`.

import type { ToolcraftWorkspaceStorage } from "@/toolcraft/runtime/state/persistence-storage";

/** Where the values are stored; async. */
export type WorkspaceBackend = {
  read(key: string): Promise<string | null>;
  remove(key: string): Promise<void>;
  write(key: string, value: string): Promise<void>;
};

/**
 * Tells other tabs about stored writes. Without `value` the receiver re-reads
 * the key from the backend (older senders and tests still send the value).
 */
export type WorkspaceMessage = { key: string; value?: string | null };
export type WorkspaceChannel = {
  close(): void;
  onMessage(listener: (message: WorkspaceMessage) => void): void;
  post(message: WorkspaceMessage): void;
};

export type WorkspaceStorage = ToolcraftWorkspaceStorage & {
  /** The editor must not flush an old workspace over an incoming project. */
  replacing?: boolean;
  /** Publish a replacement only after its durable write succeeds. */
  replaceItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  setItem(key: string, value: string): Promise<void>;
};

type LegacyStorage = Pick<Storage, "getItem" | "removeItem">;

const asDomException = (error: unknown): DOMException =>
  error instanceof DOMException ? error : new DOMException(error instanceof Error ? error.message : String(error), "InvalidStateError");

/**
 * Reads `keys` from `backend` (or `null` when it couldn't be opened). A key
 * found only in `legacy` (localStorage) is moved over, then removed there.
 * When the backend can't be used, what was found is still readable and every
 * write fails with `unavailable`.
 */
export async function loadWorkspaceStorage({
  backend,
  channel,
  keys,
  legacy,
}: {
  backend: WorkspaceBackend | Error;
  channel?: WorkspaceChannel;
  keys: readonly string[];
  legacy?: LegacyStorage;
}): Promise<WorkspaceStorage> {
  const values = new Map<string, string>();
  const durable = new Map<string, string>();
  const listeners = new Set<() => void>();
  let replacing = false;
  let unavailable: DOMException | undefined = backend instanceof Error ? asDomException(backend) : undefined;

  const readLegacy = (key: string): string | null => {
    try {
      return legacy?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };

  for (const key of keys) {
    let value: string | null = null;
    if (!unavailable && !(backend instanceof Error)) {
      try {
        value = await backend.read(key);
      } catch (error) {
        unavailable = asDomException(error);
      }
    }
    if (value === null) {
      value = readLegacy(key);
      if (value !== null && !unavailable && !(backend instanceof Error)) {
        try {
          await backend.write(key, value);
          try {
            legacy?.removeItem(key);
          } catch {
            // The copy stays in localStorage; IndexedDB is read first.
          }
        } catch (error) {
          unavailable = asDomException(error);
        }
      }
    }
    if (value !== null) { values.set(key, value); durable.set(key, value); }
  }

  const heard = (key: string, value: string | null) => {
    if (value === null) values.delete(key);
    else values.set(key, value);
    if (value === null) durable.delete(key);
    else durable.set(key, value);
    for (const listener of listeners) listener();
  };
  // Re-reads run one after another, so the newest stored value lands last.
  let rereads: Promise<void> = Promise.resolve();
  channel?.onMessage(({ key, value }) => {
    if (value !== undefined) { heard(key, value); return; }
    if (backend instanceof Error) return;
    const source = backend;
    rereads = rereads.then(() => source.read(key)).then((stored) => heard(key, stored), () => undefined);
  });

  // One write at a time per storage; a newer value for a key replaces one
  // still waiting, and both callers learn how the newer one went.
  let queue: Promise<void> = Promise.resolve();
  const latest = new Map<string, { value: string | null; done: Promise<void> }>();
  const store = (key: string, value: string | null): Promise<void> => {
    if (unavailable) return Promise.reject(unavailable);
    if (backend instanceof Error) return Promise.reject(asDomException(backend));
    const target = backend;
    const waiting = latest.get(key);
    if (waiting) {
      waiting.value = value;
      return waiting.done;
    }
    const entry: { value: string | null; done: Promise<void> } = { value, done: Promise.resolve() };
    entry.done = queue.then(async () => {
      latest.delete(key);
      if (entry.value === null) await target.remove(key);
      else await target.write(key, entry.value);
      if (entry.value === null) durable.delete(key);
      else durable.set(key, entry.value);
      channel?.post({ key });
    });
    latest.set(key, entry);
    queue = entry.done.catch(() => undefined);
    return entry.done;
  };

  return {
    get replacing() { return replacing; },
    set replacing(value) {
      const resume = replacing && !value;
      replacing = value ?? false;
      // A failed restore resumes the outgoing editor's pending save.
      if (resume) for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getItem: (key) => values.get(key) ?? null,
    durableStorage: {
      getItem: (key) => durable.get(key) ?? null,
      key: (index) => [...durable.keys()][index] ?? null,
      get length() { return durable.size; },
    },
    key: (index) => [...values.keys()][index] ?? null,
    get length() {
      return values.size;
    },
    removeItem(key) {
      values.delete(key);
      return store(key, null);
    },
    async replaceItem(key, value) {
      await store(key, value);
      values.set(key, value);
    },
    setItem(key, value) {
      values.set(key, value);
      return store(key, value);
    },
    unavailable,
  };
}

const databaseName = "posta-workspace";
const storeName = "workspace";

/** The IndexedDB backend, or the error that kept it from opening. */
export async function openIndexedDbWorkspaceBackend(
  factory: IDBFactory | undefined = typeof indexedDB === "undefined" ? undefined : indexedDB,
): Promise<WorkspaceBackend | Error> {
  if (!factory) return new DOMException("IndexedDB isn't available.", "InvalidStateError");
  let database: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(databaseName, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(storeName)) request.result.createObjectStore(storeName);
      };
      request.onsuccess = () => {
        const db = request.result;
        // Closed by the browser (site data cleared) or by a newer version: reopen next time.
        db.onclose = () => { database = null; };
        db.onversionchange = () => { db.close(); database = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error ?? new DOMException("IndexedDB couldn't be opened.", "InvalidStateError"));
    }).catch((error: unknown) => {
      database = null;
      throw error;
    });
    return database;
  };
  const transact = async (mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<unknown> => {
    const db = await open();
    const transaction = db.transaction(storeName, mode);
    const request = run(transaction.objectStore(storeName));
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      // A full disk aborts the transaction with QuotaExceededError.
      transaction.onabort = () => reject(transaction.error ?? request.error ?? new DOMException("IndexedDB write was aborted.", "AbortError"));
    });
    return request.result;
  };
  try {
    await open();
  } catch (error) {
    return error instanceof Error ? error : new DOMException(String(error), "InvalidStateError");
  }
  return {
    async read(key) {
      const value = await transact("readonly", (store) => store.get(key));
      return typeof value === "string" ? value : null;
    },
    async remove(key) {
      await transact("readwrite", (store) => store.delete(key));
    },
    async write(key, value) {
      await transact("readwrite", (store) => store.put(value, key));
    },
  };
}

/** Tells other tabs of this site about stored writes. */
export function openWorkspaceChannel(): WorkspaceChannel | undefined {
  if (typeof BroadcastChannel === "undefined") return undefined;
  const channel = new BroadcastChannel(databaseName);
  return {
    close: () => channel.close(),
    onMessage(listener) {
      channel.onmessage = (event: MessageEvent) => {
        const data = event.data as { key?: unknown; value?: unknown } | null;
        if (typeof data?.key !== "string") return;
        if (typeof data.value === "string" || data.value === null) listener({ key: data.key, value: data.value });
        else if (data.value === undefined) listener({ key: data.key });
      };
    },
    post: (message) => channel.postMessage(message),
  };
}
