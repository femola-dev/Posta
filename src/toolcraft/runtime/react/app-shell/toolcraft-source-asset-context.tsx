"use client";

import * as React from "react";

import {
  createToolcraftDefaultBinaryMediaHydrationJobs,
  getToolcraftBinaryMediaHydrationKey,
  type ToolcraftBinaryMediaHydrationJob,
} from "../../source-assets/binary-media-hydration";
import type { ToolcraftSourceAssetCoordinator } from "../../source-assets/source-asset-coordinator";
import type { ToolcraftExternalStore } from "../../state/toolcraft-external-store";
import { ToolcraftMediaPresentationProvider } from "./toolcraft-media-presentation";
import { acquireToolcraftSourceAssetOwner } from "./toolcraft-source-asset-owner";
import { decorateToolcraftUnavailableResourceProofCoordinator } from "./toolcraft-unavailable-resource-proof";

export { useToolcraftMediaPresentationUrls } from "./toolcraft-media-presentation";

export const ToolcraftSourceAssetCoordinatorContext =
  React.createContext<ToolcraftSourceAssetCoordinator | null>(null);
const SourceAssetRetentionContext = React.createContext<(() => () => void) | null>(null);

type ToolcraftSourceAssetCoordinatorFactory = (
  store: ToolcraftExternalStore,
) => ToolcraftSourceAssetCoordinator;

type ToolcraftSourceAssetOwnerLease = ReturnType<
  typeof acquireToolcraftSourceAssetOwner
>;

type ToolcraftSourceAssetAcquisition = Readonly<{
  lease: ToolcraftSourceAssetOwnerLease;
  store: ToolcraftExternalStore;
}>;

function selectBinaryHydrationFingerprint(
  state: ReturnType<ToolcraftExternalStore["getCommittedState"]>,
): string {
  return state.mediaAssets
    .flatMap((asset) =>
      asset.lifecycle === "restoring"
        ? [`${asset.id}\u0000${asset.resourceRef}`]
        : [],
    )
    .sort()
    .join("\u0001");
}

export function ToolcraftSourceAssetProvider({
  children,
  createCoordinator,
  onError,
  store,
}: {
  children: React.ReactNode;
  createCoordinator?: ToolcraftSourceAssetCoordinatorFactory;
  onError?: (error: unknown) => void;
  store: ToolcraftExternalStore;
}): React.JSX.Element {
  const [acquisition, setAcquisition] =
    React.useState<ToolcraftSourceAssetAcquisition | null>(null);
  const activeLease = acquisition?.store === store ? acquisition.lease : null;
  // Construction inputs are captured when the store owner is acquired.
  // Same-store callback identity changes intentionally keep that owner.
  React.useLayoutEffect(() => {
    const lease = acquireToolcraftSourceAssetOwner({
      createCoordinator,
      decorateCoordinator: decorateToolcraftUnavailableResourceProofCoordinator,
      onError,
      store,
    });
    setAcquisition({
      lease,
      store,
    });
    return lease.release;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see above: keyed by store only.
  }, [store]);

  return activeLease ? (
    <ToolcraftSourceAssetProviderContent lease={activeLease} store={store}>
      {children}
    </ToolcraftSourceAssetProviderContent>
  ) : (
    <></>
  );
}

function ToolcraftSourceAssetProviderContent({
  children,
  lease,
  store,
}: {
  children: React.ReactNode;
  lease: ToolcraftSourceAssetOwnerLease;
  store: ToolcraftExternalStore;
}): React.JSX.Element {
  const coordinator = lease.coordinator;
  const binaryHydrationJobs = React.useMemo(() => {
    const jobs = new Map<string, ToolcraftBinaryMediaHydrationJob>();

    for (const job of createToolcraftDefaultBinaryMediaHydrationJobs(
      store.getCommittedState().schema,
    )) {
      jobs.set(
        getToolcraftBinaryMediaHydrationKey(job.assetId, job.resourceRef),
        job,
      );
    }

    return [...jobs.values()];
  }, [store]);
  const binaryBootstrapUrls = React.useMemo(
    () =>
      new Map(binaryHydrationJobs.map((job) => [job.resourceRef, job.dataUrl])),
    [binaryHydrationJobs],
  );

  React.useEffect(() => {
    const hydrateBinaryMedia = (): void => {
      void coordinator
        .hydrateBinaryMedia(binaryHydrationJobs)
        .catch(lease.reportError);
    };
    const unsubscribeBinaryHydration = store.subscribeSelector(
      selectBinaryHydrationFingerprint,
      hydrateBinaryMedia,
    );
    hydrateBinaryMedia();

    return () => {
      unsubscribeBinaryHydration();
    };
  }, [binaryHydrationJobs, coordinator, lease.reportError, store]);

  return (
    <ToolcraftMediaPresentationProvider
      bootstrapUrls={binaryBootstrapUrls}
      resources={lease.presentationResources}
    >
      <ToolcraftSourceAssetCoordinatorContext.Provider value={coordinator}>
        <SourceAssetRetentionContext.Provider value={lease.retain}>
          {children}
        </SourceAssetRetentionContext.Provider>
      </ToolcraftSourceAssetCoordinatorContext.Provider>
    </ToolcraftMediaPresentationProvider>
  );
}

export function useToolcraftSourceAssetCoordinator(): ToolcraftSourceAssetCoordinator {
  const coordinator = React.useContext(ToolcraftSourceAssetCoordinatorContext);

  if (!coordinator) {
    throw new Error(
      "useToolcraftSourceAssetCoordinator must be used inside ToolcraftRoot",
    );
  }

  return coordinator;
}

export function useToolcraftSourceAssetRetention(): () => () => void {
  const retain = React.useContext(SourceAssetRetentionContext);
  if (!retain) throw new Error("Toolcraft export retention requires a source asset owner.");
  return retain;
}
