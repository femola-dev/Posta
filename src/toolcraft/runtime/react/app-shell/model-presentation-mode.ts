// Posta: the 3D model runtime (model-import, model-rendering, the three.js
// adapter and orientation gizmo) was removed. App ports still carry a model
// presentation mode, so its types stay here; it is always "runtime" now and
// nothing renders models.

import * as React from "react";

import type { ResolvedToolcraftAppSchema } from "../../schema/resolved-app-schema";

export type ToolcraftModelPresentationConsumerDeclaration = Readonly<{
  id: string;
  orientationTarget?: string;
  sourceTarget: string;
}>;

export type ToolcraftModelPresentationMode =
  | Readonly<{ mode: "runtime" }>
  | Readonly<{
      consumers: readonly ToolcraftModelPresentationConsumerDeclaration[];
      mode: "custom";
    }>;

const RUNTIME_MODEL_PRESENTATION: ToolcraftModelPresentationMode = Object.freeze({ mode: "runtime" });

export function resolveToolcraftModelPresentationMode(
  _schema: ResolvedToolcraftAppSchema,
  mode: ToolcraftModelPresentationMode | undefined,
): ToolcraftModelPresentationMode {
  return mode ?? RUNTIME_MODEL_PRESENTATION;
}

export const ToolcraftModelPresentationModeContext =
  React.createContext<ToolcraftModelPresentationMode>(RUNTIME_MODEL_PRESENTATION);
