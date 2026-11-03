import {
  IndexedDbBinaryAssetRepositoryLifecycle,
  type IndexedDbRepositoryOperationContext,
} from "./indexeddb-binary-asset-lifecycle";
import {
  StaleIndexedDbLeaseError,
  invalidateIndexedDbOwnerReachability,
  maintainIndexedDbRepositoryMetadata,
  publishAndUnionIndexedDbReachability,
  type IndexedDbRepositoryMetadataContext,
} from "./indexeddb-binary-asset-metadata";
import {
  createIndexedDbRepositoryIdentity,
  createIndexedDbRepositorySetup,
  type IndexedDbToolcraftBinaryAssetRepositoryOptions,
} from "./indexeddb-binary-asset-options";
import {
  assertToolcraftBinaryAssetRef,
  createToolcraftBinaryAssetConflictError,
  createToolcraftBinaryAssetRepositoryEntry,
  type ToolcraftBinaryAssetLease,
  type ToolcraftBinaryAssetRepository,
  type ToolcraftBinaryAssetRepositoryEntry,
  type ToolcraftPersistedResourceRefsReader,
  type ToolcraftBinaryAssetStorageUsage,
  type ToolcraftBinaryAssetDescriptor,
} from "./binary-asset-repository";
import { expandToolcraftBinaryAssetReachability } from "./binary-asset-reachability";
import {
  ENTRIES_STORE,
  LEASES_STORE,
  LEASE_ID_INDEX,
  METADATA_STORE,
  loadStoredEntry,
  storedEntriesEqual,
  storedEntrySize,
  storedEntryDependencies,
  summarizeStoredEntries,
  visitStoredEntries,
  deleteStagedLeaseRows,
  leaseMetadataKey,
  requestResult,
  runIndexedDbTransaction,
  type IndexedDbEntryRecord,
  type IndexedDbLeaseMetadata,
  type IndexedDbLeaseRecord,
} from "./indexeddb-binary-asset-storage";

export type { IndexedDbHeartbeatScheduler } from "./indexeddb-binary-asset-lifecycle";
export type { IndexedDbOwnerLivenessProvider } from "./indexeddb-binary-asset-liveness";
export type { IndexedDbToolcraftBinaryAssetRepositoryOptions } from "./indexeddb-binary-asset-options";
// Whether this browser stores Blobs in IndexedDB: unknown until the first write.
let blobStorage: boolean | undefined;

class IndexedDbToolcraftBinaryAssetRepository
  implements ToolcraftBinaryAssetRepository
{
  private readonly activeJobIds = new Set<string>();

  constructor(
    private readonly lifecycle: IndexedDbBinaryAssetRepositoryLifecycle,
    private readonly ownerId: string,
    private readonly idFactory: () => string,
    private readonly getPersistedResourceRefs?: ToolcraftPersistedResourceRefsReader,
  ) {}
  async beginLease(jobId: string): Promise<ToolcraftBinaryAssetLease> {
    return this.lifecycle.runOperation(async (operationContext) => {
      if (jobId.length === 0 || jobId.trim() !== jobId) {
        throw new Error(
          "Binary asset lease job id must be a non-empty trimmed string",
        );
      }
      if (this.activeJobIds.has(jobId)) {
        throw new Error(`Binary asset lease job "${jobId}" is already active`);
      }

      const leaseId = createIndexedDbRepositoryIdentity(this.idFactory, "lease");
      this.activeJobIds.add(jobId);
      try {
        await runIndexedDbTransaction(
          operationContext.database,
          [LEASES_STORE, METADATA_STORE],
          "readwrite",
          async (transaction) => {
            const now = await this.maintainMetadata(
              transaction,
              operationContext,
            );
            const context = this.getMetadataContext();
            const metadata: IndexedDbLeaseMetadata = {
              expiresAt: now + context.staleLeaseMs,
              jobId,
              key: leaseMetadataKey(leaseId),
              kind: "lease",
              leaseId,
              ownerId: this.ownerId,
              updatedAt: now,
            };
            await requestResult(
              transaction.objectStore(METADATA_STORE).add(metadata),
            );
          },
        );
      } catch (error) {
        this.activeJobIds.delete(jobId);
        throw error;
      }
      return this.createLease(jobId, leaseId);
    });
  }
  async collect(reachableRefs: ReadonlySet<string>): Promise<readonly string[]> {
    const reachableRefSnapshot = new Set(reachableRefs);
    return this.lifecycle.runOperation(({ database, liveOwnerIds }) =>
      runIndexedDbTransaction(
        database,
        [ENTRIES_STORE, LEASES_STORE, METADATA_STORE],
        "readwrite",
        async (transaction) => {
          const union = await publishAndUnionIndexedDbReachability(
            this.getMetadataContext(),
            transaction,
            reachableRefSnapshot,
            liveOwnerIds,
          );
          if (!union) return [];

          const entryStore = transaction.objectStore(ENTRIES_STORE);
          const entries = await summarizeStoredEntries(entryStore);
          const persistedRefs = this.getPersistedResourceRefs?.();
          if (persistedRefs === null) return [];
          const reachable = expandToolcraftBinaryAssetReachability(
            new Set([...union, ...(persistedRefs ?? [])]),
            entries,
          );
          const deletedRefs = entries
            .map(({ ref }) => ref)
            .filter((ref) => !reachable.has(ref))
            .sort();
          for (const ref of deletedRefs) entryStore.delete(ref);
          return deletedRefs;
        },
      ),
    );
  }

  // Posta: count Blob sizes without materializing file bytes. The same owner,
  // dependency and durable-workspace protections used by collect apply here.
  async inspectStorage(reachableRefs: ReadonlySet<string>, afterReleaseRefs?: ReadonlySet<string>): Promise<ToolcraftBinaryAssetStorageUsage> {
    return this.lifecycle.runOperation(({ database, liveOwnerIds }) => runIndexedDbTransaction(
      database, [ENTRIES_STORE, LEASES_STORE, METADATA_STORE], "readwrite", async (transaction) => {
        const union = await publishAndUnionIndexedDbReachability(this.getMetadataContext(), transaction, reachableRefs, liveOwnerIds, afterReleaseRefs);
        const entries = await summarizeStoredEntries(transaction.objectStore(ENTRIES_STORE));
        const staged = await summarizeStoredEntries(transaction.objectStore(LEASES_STORE));
        const totalBytes = [...entries, ...staged].reduce((sum, entry) => sum + entry.bytes, 0);
        const persisted = this.getPersistedResourceRefs?.();
        if (!union || persisted === null) return { totalBytes, reclaimableBytes: 0, blocked: true };
        const reachable = expandToolcraftBinaryAssetReachability(new Set([...union, ...(persisted ?? []), ...staged.flatMap((entry) => [entry.ref, ...entry.dependencies])]), entries);
        return { totalBytes, reclaimableBytes: entries.reduce((sum, entry) => sum + (reachable.has(entry.ref) ? 0 : entry.bytes), 0), blocked: false };
      },
    ));
  }

  async get(ref: string): Promise<ToolcraftBinaryAssetRepositoryEntry | null> {
    return this.lifecycle.runOperation(({ database, liveOwnerIds }) => {
      assertToolcraftBinaryAssetRef(ref);
      return runIndexedDbTransaction(
        database,
        [ENTRIES_STORE, LEASES_STORE, METADATA_STORE],
        "readwrite",
        async (transaction) => {
          await this.maintainMetadata(transaction, {
            database,
            liveOwnerIds,
          });
          const record = (await requestResult(
            transaction.objectStore(ENTRIES_STORE).get(ref),
          )) as IndexedDbEntryRecord | undefined;
          return record ? loadStoredEntry(record, (ref) => requestResult(transaction.objectStore(ENTRIES_STORE).get(ref))) : null;
        },
      );
    });
  }

  async describe(ref: string): Promise<ToolcraftBinaryAssetDescriptor | null> {
    assertToolcraftBinaryAssetRef(ref);
    return this.lifecycle.runOperation((context) => runIndexedDbTransaction(
      context.database, [ENTRIES_STORE, LEASES_STORE, METADATA_STORE], "readwrite", async (transaction) => {
        await this.maintainMetadata(transaction, context);
        const record = await requestResult(transaction.objectStore(ENTRIES_STORE).get(ref)) as IndexedDbEntryRecord | undefined;
        return record ? { ref: record.ref, size: storedEntrySize(record), contentType: record.contentType, durable: record.durable, dependencies: storedEntryDependencies(record) } : null;
      },
    ));
  }

  async dispose(): Promise<void> {
    await this.lifecycle.dispose();
    this.activeJobIds.clear();
  }

  private createLease(jobId: string, leaseId: string): ToolcraftBinaryAssetLease {
    const stagedRefs = new Set<string>();
    let operation = Promise.resolve<unknown>(undefined);
    let terminal = false;

    const finish = () => {
      terminal = true;
      stagedRefs.clear();
      this.activeJobIds.delete(jobId);
    };
    const assertActive = () => {
      this.lifecycle.assertActive();
      if (terminal) {
        throw new Error(`Binary asset lease job "${jobId}" is terminal`);
      }
    };
    const run = <Result>(
      action: (context: IndexedDbRepositoryOperationContext) => Promise<Result>,
    ): Promise<Result> => {
      const result = operation.then(() => {
        assertActive();
        return this.lifecycle.runOperation(action);
      });
      operation = result.catch((error: unknown) => {
        if (error instanceof StaleIndexedDbLeaseError) finish();
        return undefined;
      });
      return result;
    };

    return {
      commit: () =>
        run(async (context) => {
          await this.commitLease(context, leaseId);
          finish();
        }),
      get: (ref) => run((context) => this.getLeaseEntry(context, leaseId, ref)),
      put: async (ref, blob, options) => {
        const entry = createToolcraftBinaryAssetRepositoryEntry(
          ref,
          blob,
          options,
        );
        await run(async (context) => {
          await this.putLeaseEntry(
            context,
            leaseId,
            jobId,
            entry,
          );
          stagedRefs.add(entry.ref);
        });
      },
      refs: () =>
        terminal || this.lifecycle.isDisposed() ? [] : [...stagedRefs].sort(),
      rollback: () =>
        run(async (context) => {
          await this.rollbackLease(context, leaseId);
          finish();
        }),
    };
  }

  private async commitLease(
    context: IndexedDbRepositoryOperationContext,
    leaseId: string,
  ): Promise<void> {
    await runIndexedDbTransaction(
      context.database,
      [ENTRIES_STORE, LEASES_STORE, METADATA_STORE],
      "readwrite",
      async (transaction) => {
        await this.maintainMetadata(transaction, context, leaseId);
        await invalidateIndexedDbOwnerReachability(
          this.getMetadataContext(),
          transaction,
        );
        const entryStore = transaction.objectStore(ENTRIES_STORE);
        const leaseStore = transaction.objectStore(LEASES_STORE);
        // Posta: process one byte row per IDB task. getAll() cloned every
        // private-WebKit fallback byte into one main-thread allocation.
        await visitStoredEntries(leaseStore.index(LEASE_ID_INDEX), async (raw) => {
          const record = raw as IndexedDbLeaseRecord;
          const committed = await requestResult(entryStore.get(record.ref)) as IndexedDbEntryRecord | undefined;
          if (committed && !storedEntriesEqual(committed, record)) throw createToolcraftBinaryAssetConflictError(record.ref);
          if (!committed) {
            const { jobId: _jobId, leaseId: _leaseId, ownerId: _ownerId, ...stored } = record;
            entryStore.put(stored);
          }
          leaseStore.delete([leaseId, record.ref]);
        }, leaseId);
        transaction
          .objectStore(METADATA_STORE)
          .delete(leaseMetadataKey(leaseId));
      },
    );
  }

  private async getLeaseEntry(
    context: IndexedDbRepositoryOperationContext,
    leaseId: string,
    ref: string,
  ): Promise<ToolcraftBinaryAssetRepositoryEntry | null> {
    assertToolcraftBinaryAssetRef(ref);
    return runIndexedDbTransaction(
      context.database,
      [ENTRIES_STORE, LEASES_STORE, METADATA_STORE],
      "readwrite",
      async (transaction) => {
        await this.maintainMetadata(transaction, context, leaseId);
        const staged = (await requestResult(
          transaction.objectStore(LEASES_STORE).get([leaseId, ref]),
        )) as IndexedDbLeaseRecord | undefined;
        if (staged) return loadStoredEntry(staged, async (chunkRef) => {
          const stagedChunk = await requestResult(transaction.objectStore(LEASES_STORE).get([leaseId, chunkRef])) as IndexedDbLeaseRecord | undefined;
          return stagedChunk ?? await requestResult(transaction.objectStore(ENTRIES_STORE).get(chunkRef));
        });

        const committed = (await requestResult(
          transaction.objectStore(ENTRIES_STORE).get(ref),
        )) as IndexedDbEntryRecord | undefined;
        return committed ? loadStoredEntry(committed, (chunkRef) => requestResult(transaction.objectStore(ENTRIES_STORE).get(chunkRef))) : null;
      },
    );
  }

  private async maintainMetadata(
    transaction: IDBTransaction,
    context: IndexedDbRepositoryOperationContext,
    protectedLeaseId?: string,
  ): Promise<number> {
    return maintainIndexedDbRepositoryMetadata(
      this.getMetadataContext(),
      transaction,
      context.liveOwnerIds,
      protectedLeaseId,
    );
  }

  private getMetadataContext(): IndexedDbRepositoryMetadataContext {
    return this.lifecycle.getMetadataContext();
  }

  private async putLeaseEntry(
    context: IndexedDbRepositoryOperationContext,
    leaseId: string,
    jobId: string,
    entry: ToolcraftBinaryAssetRepositoryEntry,
  ): Promise<void> {
    // Posta: files are stored as Blobs. Safari won't store a Blob in
    // IndexedDB in a private window (nor WebKit in Playwright): there the
    // first failed write switches this page to storing bytes, the format
    // older saves use (asRepositoryEntry reads both).
    if (blobStorage !== false) {
      try {
        await this.putLeaseRecord(context, leaseId, jobId, entry, { blob: entry.blob });
        blobStorage = true;
        return;
      } catch (error) {
        if (blobStorage === true || (error instanceof DOMException && ["QuotaExceededError", "SecurityError", "InvalidStateError"].includes(error.name))) throw error;
        blobStorage = false;
      }
    }
    const chunkSize = 4 * 1024 * 1024;
    if (entry.blob.size <= chunkSize) {
      const bytes = new Uint8Array(await entry.blob.arrayBuffer());
      await this.putLeaseRecord(context, leaseId, jobId, entry, { bytes });
      return;
    }
    const chunkRefs: string[] = [];
    for (let start = 0; start < entry.blob.size; start += chunkSize) {
      const bytes = new Uint8Array(await entry.blob.slice(start, start + chunkSize).arrayBuffer());
      const ref = `chunk:${entry.ref}:${chunkRefs.length}`;
      const chunk = createToolcraftBinaryAssetRepositoryEntry(ref, new Blob([bytes]), { contentType: "application/octet-stream", durable: entry.durable });
      await this.putLeaseRecord(context, leaseId, jobId, chunk, { bytes });
      chunkRefs.push(ref);
    }
    // Also publish chunk edges in ordinary dependencies so a still-open older
    // Posta tab's collector protects them. Public reads expose source deps only.
    await this.putLeaseRecord(context, leaseId, jobId, entry, { chunkRefs, byteLength: entry.blob.size,
      sourceDependencies: entry.dependencies, dependencies: [...new Set([...entry.dependencies, ...chunkRefs])].sort(),
    });
  }

  private async putLeaseRecord(
    context: IndexedDbRepositoryOperationContext,
    leaseId: string,
    jobId: string,
    entry: ToolcraftBinaryAssetRepositoryEntry,
    data: Readonly<{ blob: Blob }> | Readonly<{ bytes: Uint8Array }> | Readonly<{ chunkRefs: readonly string[]; byteLength: number; sourceDependencies: readonly string[]; dependencies: readonly string[] }>,
  ): Promise<void> {
    await runIndexedDbTransaction(
      context.database,
      [LEASES_STORE, METADATA_STORE],
      "readwrite",
      async (transaction) => {
        await this.maintainMetadata(transaction, context, leaseId);
        const store = transaction.objectStore(LEASES_STORE);
        const existing = (await requestResult(
          store.get([leaseId, entry.ref]),
        )) as IndexedDbLeaseRecord | undefined;
        if (existing) {
          if (
            !storedEntriesEqual(existing, entry)
          ) {
            throw createToolcraftBinaryAssetConflictError(entry.ref);
          }
          return;
        }
        const { blob: _blob, ...fields } = entry;
        store.put({
          ...fields,
          ...data,
          jobId,
          leaseId,
          ownerId: this.ownerId,
        } satisfies IndexedDbLeaseRecord);
      },
    );
  }

  private async rollbackLease(
    context: IndexedDbRepositoryOperationContext,
    leaseId: string,
  ): Promise<void> {
    await runIndexedDbTransaction(
      context.database,
      [LEASES_STORE, METADATA_STORE],
      "readwrite",
      async (transaction) => {
        await this.maintainMetadata(transaction, context, leaseId);
        await deleteStagedLeaseRows(
          transaction.objectStore(LEASES_STORE),
          leaseId,
        );
        transaction
          .objectStore(METADATA_STORE)
          .delete(leaseMetadataKey(leaseId));
      },
    );
  }
}

export function createIndexedDbToolcraftBinaryAssetRepository(
  options: IndexedDbToolcraftBinaryAssetRepositoryOptions = {},
): ToolcraftBinaryAssetRepository {
  const { idFactory, lifecycle, ownerId } =
    createIndexedDbRepositorySetup(options);
  return new IndexedDbToolcraftBinaryAssetRepository(
    lifecycle,
    ownerId,
    idFactory,
    options.getPersistedResourceRefs,
  );
}
