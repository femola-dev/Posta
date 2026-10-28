"use client";

import * as React from "react";
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";

import { cn } from "../../lib/utils";
import {
  PortalLayerContainerProvider,
  type PortalLayerContainer,
  usePortalLayerContainer,
} from "./portal-layer-context";

function TooltipProvider({
  delay = 0,
  ...props
}: TooltipPrimitive.Provider.Props) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delay={delay}
      {...props}
    />
  );
}

// Posta: the trigger's element, so TooltipContent can place the tooltip
// outside the frame (toolbar, playback chip) the trigger sits in.
const TooltipTriggerElementContext =
  React.createContext<React.RefObject<Element | null> | null>(null);

/** Frames hugging their buttons by at most this much are cleared whole;
    in a roomier one (the controls panel) the tooltip stays by its button. */
const FRAME_CLEARANCE_MAX_PX = 12;

/** How far the trigger's frame reaches past the trigger on `side`, when
    the frame hugs it. */
function frameClearance(trigger: Element | null, side: string): number {
  const frame = trigger?.closest(".floating-popup-surface");
  if (!trigger || !frame) {
    return 0;
  }
  const t = trigger.getBoundingClientRect();
  const f = frame.getBoundingClientRect();
  const reach =
    side === "top" ? t.top - f.top
    : side === "bottom" ? f.bottom - t.bottom
    : side === "left" || side === "inline-start" ? t.left - f.left
    : f.right - t.right;
  return reach > 0 && reach <= FRAME_CLEARANCE_MAX_PX ? reach : 0;
}

function Tooltip({
  disableHoverablePopup = true,
  ...props
}: TooltipPrimitive.Root.Props) {
  const triggerElementRef = React.useRef<Element | null>(null);

  return (
    <TooltipTriggerElementContext.Provider value={triggerElementRef}>
      <TooltipPrimitive.Root
        data-slot="tooltip"
        disableHoverablePopup={disableHoverablePopup}
        {...props}
      />
    </TooltipTriggerElementContext.Provider>
  );
}

function TooltipTrigger({
  className,
  ref,
  ...props
}: TooltipPrimitive.Trigger.Props) {
  const triggerElementRef = React.useContext(TooltipTriggerElementContext);
  const attachTrigger = React.useCallback(
    (node: HTMLButtonElement | null) => {
      if (triggerElementRef) {
        triggerElementRef.current = node;
      }
      if (typeof ref === "function") {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    },
    [ref, triggerElementRef],
  );

  return (
    <TooltipPrimitive.Trigger
      className={className}
      data-slot="tooltip-trigger"
      ref={attachTrigger}
      {...props}
    />
  );
}

function TooltipContent({
  className,
  side = "top",
  sideOffset = 4,
  align = "center",
  alignOffset = 0,
  children,
  interactive = false,
  portalContainer,
  ...props
}: TooltipPrimitive.Popup.Props &
  Pick<
    TooltipPrimitive.Positioner.Props,
    "align" | "alignOffset" | "side"
  > & {
    /** The gap past the trigger, or past its frame when the frame hugs it. */
    sideOffset?: number;
    interactive?: boolean;
    portalContainer?: PortalLayerContainer;
  }) {
  const resolvedContainer = usePortalLayerContainer(portalContainer);
  const portalNodeRef = React.useRef<HTMLDivElement | null>(null);
  const triggerElementRef = React.useContext(TooltipTriggerElementContext);
  // Posta: measured from the edge of the frame the trigger sits in, so the
  // tooltip never overlaps the toolbar or the playback chip.
  const resolveSideOffset = React.useCallback(
    (data: { side: string }) =>
      sideOffset + frameClearance(triggerElementRef?.current ?? null, data.side),
    [sideOffset, triggerElementRef],
  );

  return (
    <TooltipPrimitive.Portal container={resolvedContainer} ref={portalNodeRef}>
      <PortalLayerContainerProvider container={portalNodeRef}>
        {/* Posta: z-[100], above every panel (the toolbar is z-[70]) and the
            delete dialog (60), so a tooltip is never drawn behind a frame.
            `flex`: as an inline box the popup sat in a line that the text
            trim (styles.css) shrank to 12 px, so it hung 14 px past the
            positioner, over its trigger and frame. */}
        <TooltipPrimitive.Positioner
          align={align}
          alignOffset={alignOffset}
          side={side}
          sideOffset={resolveSideOffset}
          className="isolate z-[100] flex"
        >
          <TooltipPrimitive.Popup
            data-slot="tooltip-content"
            className={cn(
              "z-50 inline-flex w-fit max-w-xs origin-(--transform-origin) items-center gap-1.5 rounded-lg border border-[color:color-mix(in_oklab,var(--border)_10%,transparent)] bg-[color:color-mix(in_oklab,var(--muted)_95%,transparent)] px-1.5 py-1 popup-text-xs-plus text-[color:var(--foreground)] shadow-md has-data-[slot=kbd]:pr-1.5 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-sm data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
              interactive ? null : "pointer-events-none",
              className,
            )}
            {...props}
          >
            {children}
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </PortalLayerContainerProvider>
    </TooltipPrimitive.Portal>
  );
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
