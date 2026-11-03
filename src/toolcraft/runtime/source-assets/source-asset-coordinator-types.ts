import type { ToolcraftControlSchema } from "../schema/types";
import type { ToolcraftMediaAsset } from "../state/types";
import type { ToolcraftSourceAssetBatch, ToolcraftSourceAssetFeedback, ToolcraftSourceAssetImportOutcome, ToolcraftSourceAssetKind, ToolcraftSourceAssetOperation } from "./source-asset-types";
import type { ToolcraftBinaryMediaHydrationJob } from "./binary-media-hydration";
import type { ToolcraftDefaultResourceUpload } from "./default-resource-capture";
import type { ToolcraftBinaryAssetStorageUsage } from "./repository/binary-asset-repository";

export type ToolcraftSourceAssetCoordinator = {
  /** Posta storage UI: all library files are roots, even without slide placements. */
  inspectStorage?: () => Promise<ToolcraftBinaryAssetStorageUsage>;
  collectUnused?: () => Promise<void>;
  cancelTarget: (target: string) => void;
  captureDefaultResources?: (assets: readonly ToolcraftMediaAsset[]) => Promise<readonly ToolcraftDefaultResourceUpload[]>;
  clearPresentationFeedback: (target: string) => void;
  dispose: () => Promise<void>;
  getOperation: (target: string) => ToolcraftSourceAssetOperation;
  supportsKind: (kind: ToolcraftSourceAssetKind) => boolean;
  hydrateModels: () => Promise<void>;
  hydrateBinaryMedia: (
    jobs: readonly ToolcraftBinaryMediaHydrationJob[],
  ) => Promise<void>;
  importBatch: (
    batch: ToolcraftSourceAssetBatch,
    control?: ToolcraftControlSchema,
  ) => Promise<ToolcraftSourceAssetImportOutcome>;
  repairModel: (
    assetId: string,
  ) => Promise<ToolcraftSourceAssetImportOutcome>;
  reportPresentationFeedback: (
    target: string,
    feedback: ToolcraftSourceAssetFeedback,
  ) => void;
  retainResourceRef?: (ref: string) => () => void;
  resolveSettingsAsset?: (asset: ToolcraftMediaAsset) => Promise<ToolcraftMediaAsset | null>;
  resolveResource?: (
    ref: string,
    options: Readonly<{ signal: AbortSignal; }>,
  ) => Promise<Blob | null>;
  subscribe: (listener: () => void) => () => void;
};

export type ToolcraftModelRepairCoordinator = Pick<
  ToolcraftSourceAssetCoordinator,
  "repairModel"
>;
