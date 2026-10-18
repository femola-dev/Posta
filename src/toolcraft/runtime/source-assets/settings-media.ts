import { cloneToolcraftMediaAssets } from "../state/media-defaults";
import { readMediaAssets } from "../state/persistence-reader-media";
import { isToolcraftPersistenceRecord } from "../state/persistence-shared";
import type { ToolcraftMediaAsset } from "../state/types";
import { computeToolcraftMediaResourceRef } from "./media-resource-ref";
import type { ToolcraftBinaryAssetRepository } from "./repository/binary-asset-repository";

export type ToolcraftSettingsAttachment = Readonly<{
  paths: readonly string[];
  /** null retains source information for an asset with no durable snapshot yet. */
  asset: ToolcraftMediaAsset | null;
}>;

export function createToolcraftSettingsAttachments(
  assets: readonly ToolcraftMediaAsset[],
): ToolcraftSettingsAttachment[] {
  return cloneToolcraftMediaAssets(assets).map((asset) => {
    const paths = [
      ...(asset.sourcePaths?.length ? asset.sourcePaths : [asset.fileName]),
    ];
    const { sourcePaths: _paths, ...snapshot } = asset;
    return { paths, asset: snapshot };
  });
}

export function parseToolcraftSettingsAttachments(
  entries: readonly unknown[],
): ToolcraftSettingsAttachment[] {
  return entries.map((entry) => {
    if (!isToolcraftPersistenceRecord(entry)) return { paths: [], asset: null };
    const paths = Array.isArray(entry.paths)
      ? entry.paths.filter(
          (path): path is string => typeof path === "string" && path.length > 0,
        )
      : [];
    const asset =
      paths.length && isToolcraftPersistenceRecord(entry.asset)
        ? (readMediaAssets([{ ...entry.asset, sourcePaths: paths }])?.[0] ??
          null)
        : null;
    return { paths, asset };
  });
}

/** Repository-only restoration: a JSON path never authorizes a disk/network read. */
export async function resolveToolcraftSettingsAsset(
  asset: ToolcraftMediaAsset,
  repository: ToolcraftBinaryAssetRepository,
): Promise<ToolcraftMediaAsset | null> {
  try {
    const resource = await repository.get(asset.resourceRef);
    if (
      !resource ||
      (await computeToolcraftMediaResourceRef(asset.assetKind, resource.blob)) !==
        asset.resourceRef
    ) {
      return null;
    }
    const { error: _error, ...record } = { ...asset, error: undefined };
    return { ...record, lifecycle: "ready" };
  } catch {
    // Failure belongs to this attachment, never the surrounding settings file.
    return null;
  }
}
