"use client";
import * as React from "react";

export const spatialHandleLayer = Object.freeze({
  controlType: "orientationGizmo" as const,
  // Posta: the orientation gizmo went with the 3D runtime; nothing is drawn.
  Layer: React.lazy(async () => ({ default: () => null })),
});
