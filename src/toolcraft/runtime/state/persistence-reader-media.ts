import { readCanvasSize, readPoint } from "./persistence-reader-primitives";
import {
  isToolcraftFiniteNumber,
  isToolcraftPersistenceRecord,
} from "./persistence-shared";
import type {
  ToolcraftFileAsset,
  ToolcraftImageAsset,
  ToolcraftMediaAsset,
  ToolcraftMediaTransform,
} from "./types";

type PersistedMediaBase = Pick<
  ToolcraftMediaAsset,
  "fileName" | "id" | "layerId" | "mimeType"
> & {
  sourcePaths?: readonly string[];
  sourceTarget?: string;
};


function readMediaBase(
  value: Record<string, unknown>,
): PersistedMediaBase | undefined {
  if (
    typeof value.id !== "string" ||
    typeof value.layerId !== "string" ||
    typeof value.fileName !== "string" ||
    typeof value.mimeType !== "string" ||
    (value.sourcePaths !== undefined &&
      (!Array.isArray(value.sourcePaths) ||
        !value.sourcePaths.every((path) => typeof path === "string" && path.length > 0)))
  ) {
    return undefined;
  }

  return {
    fileName: value.fileName,
    id: value.id,
    layerId: value.layerId,
    mimeType: value.mimeType,
    ...(Array.isArray(value.sourcePaths) ? { sourcePaths: [...value.sourcePaths] } : {}),
    ...(typeof value.sourceTarget === "string"
      ? { sourceTarget: value.sourceTarget }
      : {}),
  };
}

function readMediaTransform(
  value: unknown,
): ToolcraftMediaTransform | undefined {
  if (!isToolcraftPersistenceRecord(value)) {
    return undefined;
  }

  const transform: ToolcraftMediaTransform = {};

  if (typeof value.flipHorizontal === "boolean") {
    transform.flipHorizontal = value.flipHorizontal;
  }

  if (typeof value.flipVertical === "boolean") {
    transform.flipVertical = value.flipVertical;
  }

  if (
    value.rotationDeg === 0 ||
    value.rotationDeg === 90 ||
    value.rotationDeg === 180 ||
    value.rotationDeg === 270
  ) {
    transform.rotationDeg = value.rotationDeg;
  }

  return Object.keys(transform).length > 0 ? transform : undefined;
}

function readImageAsset(
  value: Record<string, unknown>,
  base: PersistedMediaBase,
): ToolcraftImageAsset | undefined {
  const position = readPoint(value.position);

  const resourceRef =
    typeof value.resourceRef === "string" ? value.resourceRef : undefined;

  if (!resourceRef || !position || Object.hasOwn(value, "dataUrl")) {
    return undefined;
  }

  const size = readCanvasSize(value.size);
  const sourceSize = readCanvasSize(value.sourceSize);
  const transform = readMediaTransform(value.transform);

  if (!size || !sourceSize) return undefined;
  return {
    ...base,
    assetKind: "image",
    lifecycle: "restoring",
    position,
    resourceRef,
    size,
    sourceSize,
    ...(transform ? { transform } : {}),
  };
}

function readFileAsset(
  value: Record<string, unknown>,
  base: PersistedMediaBase,
): ToolcraftFileAsset | undefined {
  const position = readPoint(value.position);

  const resourceRef =
    typeof value.resourceRef === "string" ? value.resourceRef : undefined;

  if (!resourceRef || !position || Object.hasOwn(value, "dataUrl")) {
    return undefined;
  }

  return {
    ...base,
    assetKind: "file",
    lifecycle: "restoring",
    position,
    resourceRef,
  };
}

function readMediaAsset(
  value: unknown,
): ToolcraftMediaAsset | undefined {
  if (!isToolcraftPersistenceRecord(value)) {
    return undefined;
  }

  const base = readMediaBase(value);

  if (!base) {
    return undefined;
  }

  switch (value.assetKind) {
    case "file":
      return readFileAsset(value, base);
    case "image":
      return readImageAsset(value, base);
    default:
      return undefined;
  }
}

export function readMediaAssets(
  value: unknown,
): ToolcraftMediaAsset[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const assets = value.map(readMediaAsset);
  return assets.some((asset) => asset === undefined)
    ? undefined
    : (assets as ToolcraftMediaAsset[]);
}
