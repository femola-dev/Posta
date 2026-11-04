import type { ResolvedToolcraftAppSchema } from "../schema/resolved-app-schema";
import type { ToolcraftPersistencePayload } from "./persistence-shared";
import type { ToolcraftState } from "./types";
import { equalToolcraftPersistenceSnapshots, equalToolcraftPersistenceWork } from "./persistence-snapshot-equality";

// Posta: a write may finish later (IndexedDB, persistence-storage.ts).
export type ToolcraftPersistenceStorage = {
  /** Posta fork: the outgoing editor must not write during project restore. */
  replacing?: boolean;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void | Promise<void>;
};

export type ToolcraftPersistenceWriteResult =
  | { status: "disabled" | "success" }
  | {
      reason: "incompatible-version" | "stale-snapshot" | "quota" | "unavailable" | "unknown";
      status: "failed";
    };

export type ToolcraftPersistenceStatus = ToolcraftPersistenceWriteResult | { status: "pending" };

type PersistenceFailure = Extract<ToolcraftPersistenceWriteResult, { status: "failed" }>;

// Owned by the store: effect restarts must not adopt another tab's snapshot.
export type ToolcraftPersistenceCheckpoint = {
  current?: { snapshot: string | null } | PersistenceFailure;
};

export type ToolcraftPersistenceController = {
  dispose(): ToolcraftPersistenceWriteResult;
  flush(): ToolcraftPersistenceWriteResult;
  getStatus(): ToolcraftPersistenceStatus;
  /** Posta: a change hasn't been stored yet (waiting, being written, or failed). */
  hasUnsavedChanges(): boolean;
  /** `changed`: called for an edit, not just to check the saved state. */
  schedule(options?: { changed?: boolean }): void;
};

function classifyPersistenceFailure(
  error: unknown,
): Extract<ToolcraftPersistenceWriteResult, { status: "failed" }>["reason"] {
  if (typeof DOMException !== "undefined" && error instanceof DOMException) {
    if (error.name === "QuotaExceededError") {
      return "quota";
    }

    if (error.name === "InvalidStateError" || error.name === "SecurityError") {
      return "unavailable";
    }
  }

  return "unknown";
}

export function createToolcraftPersistenceController({
  blockedReason,
  checkpoint = {},
  // Posta: save soon after an edit pauses. A longer wait (600 ms was tried)
  // let a reload or close right after an edit drop it: the unload flush starts
  // an IndexedDB write the browser may not finish. Continuous editing (a long
  // drag) still saves at least every maxWaitMs.
  debounceMs = 120,
  maxWaitMs = 2_000,
  getCommittedState,
  createSnapshot,
  onStatusChange,
  schema,
  storage,
}: {
  blockedReason?: "incompatible-version";
  checkpoint?: ToolcraftPersistenceCheckpoint;
  debounceMs?: number;
  maxWaitMs?: number;
  getCommittedState: () => ToolcraftState;
  createSnapshot: (
    state: ToolcraftState,
    persistence: ResolvedToolcraftAppSchema["persistence"],
  ) => ToolcraftPersistencePayload | undefined;
  onStatusChange?: (status: ToolcraftPersistenceStatus) => void;
  schema: ResolvedToolcraftAppSchema;
  storage?: ToolcraftPersistenceStorage;
}): ToolcraftPersistenceController {
  let disposed = false;
  let pending = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Posta: when the first edit of the current wait was scheduled.
  let waitingSince: number | undefined;
  // Posta: an edit not yet stored; the write in progress (a newer one replaces
  // it); and a write that failed, so the next flush writes even if nothing changed.
  let unsaved = false;
  let writing: object | undefined;
  let writeFailed = false;

  if (!blockedReason && schema.persistence.storage === "localStorage" && !checkpoint.current) {
    try {
      checkpoint.current = storage
        ? { snapshot: storage.getItem(schema.persistence.key) }
        : { status: "failed", reason: "unavailable" };
    } catch (error) {
      checkpoint.current = { status: "failed", reason: classifyPersistenceFailure(error) };
    }
  }
  let status: ToolcraftPersistenceStatus =
    blockedReason === "incompatible-version"
      ? { reason: "incompatible-version", status: "failed" }
      : schema.persistence.storage === "localStorage"
        ? { status: "pending" }
        : { status: "disabled" };

  const publishStatus = (nextStatus: ToolcraftPersistenceStatus): void => {
    if (nextStatus.status === "success") unsaved = false;
    status = nextStatus;
    onStatusChange?.(status);
  };

  const clearScheduledFlush = (): void => {
    if (timer === undefined) {
      return;
    }

    clearTimeout(timer);
    timer = undefined;
    waitingSince = undefined;
  };

  const flush = (): ToolcraftPersistenceWriteResult => {
    // Posta fork: a save timer scheduled before Open project must not write
    // the outgoing work over the replacement while its durable write waits.
    if (storage?.replacing) {
      clearScheduledFlush();
      pending = false;
      return { status: "disabled" };
    }
    if (blockedReason === "incompatible-version") {
      const result = {
        reason: "incompatible-version",
        status: "failed",
      } as const;

      publishStatus(result);
      return result;
    }

    if (schema.persistence.storage !== "localStorage") {
      const result = { status: "disabled" } as const;

      publishStatus(result);
      return result;
    }

    clearScheduledFlush();
    pending = false;

    if (checkpoint.current && "reason" in checkpoint.current) {
      publishStatus(checkpoint.current);
      return checkpoint.current;
    }

    if (!storage) {
      const result = { reason: "unavailable", status: "failed" } as const;

      publishStatus(result);
      return result;
    }

    try {
      const snapshot = createSnapshot(getCommittedState(), schema.persistence);

      if (!snapshot) {
        const result = { status: "disabled" } as const;

        publishStatus(result);
        return result;
      }

      const serialized = JSON.stringify(snapshot);
      const saved = storage.getItem(schema.persistence.key);
      // Posta fork: only another tab's change to the work pauses saving. A tab
      // that just opened (it collapses panel sections) or only zoomed, panned
      // or selected wrote its own view; this tab saves over it with its own.
      if (
        !checkpoint.current ||
        !equalToolcraftPersistenceWork(saved, checkpoint.current.snapshot)
      ) {
        const result = { reason: "stale-snapshot", status: "failed" } as const;
        checkpoint.current = result;
        publishStatus(result);
        return result;
      }
      if (equalToolcraftPersistenceSnapshots(saved, serialized) && !writeFailed) {
        checkpoint.current = { snapshot: saved };
        // Posta: the write in progress reports how it went.
        if (writing) return { status: "success" };
      } else {
        const written = storage.setItem(schema.persistence.key, serialized);
        checkpoint.current = { snapshot: serialized };
        if (written) {
          // Posta: stored later. Only the newest write reports, and success
          // waits until no further edit is waiting to be saved.
          const write = {};
          writing = write;
          if (status.status !== "pending") publishStatus({ status: "pending" });
          written.then(
            () => {
              if (writing !== write) return;
              writing = undefined;
              writeFailed = false;
              if (!pending) publishStatus({ status: "success" });
            },
            (error: unknown) => {
              if (writing !== write) return;
              writing = undefined;
              writeFailed = true;
              publishStatus({ reason: classifyPersistenceFailure(error), status: "failed" });
            },
          );
          return { status: "success" };
        }
      }

      const result = { status: "success" } as const;

      publishStatus(result);
      return result;
    } catch (error) {
      const result = {
        reason: classifyPersistenceFailure(error),
        status: "failed",
      } as const;

      publishStatus(result);
      return result;
    }
  };

  return {
    dispose() {
      if (disposed) {
        return status.status === "pending" ? flush() : status;
      }

      const result = pending ? flush() : status.status === "pending" ? flush() : status;

      disposed = true;
      clearScheduledFlush();
      return result;
    },
    flush,
    getStatus() {
      return status;
    },
    hasUnsavedChanges() {
      return unsaved && (pending || writing !== undefined || status.status !== "success");
    },
    schedule(options) {
      if (options?.changed) unsaved = true;
      if (
        blockedReason === "incompatible-version" ||
        disposed ||
        schema.persistence.storage !== "localStorage"
      ) {
        return;
      }

      if (checkpoint.current && "reason" in checkpoint.current) {
        publishStatus(checkpoint.current);
        return;
      }

      const since = waitingSince ?? Date.now();
      clearScheduledFlush();
      waitingSince = since;
      pending = true;
      // Posta: a drag schedules a save per frame; re-publishing an unchanged
      // "pending" status re-rendered every status subscriber each time.
      if (status.status !== "pending") publishStatus({ status: "pending" });
      timer = setTimeout(() => {
        timer = undefined;
        waitingSince = undefined;
        flush();
      }, Math.max(0, Math.min(debounceMs, since + maxWaitMs - Date.now())));
    },
  };
}
