"use client";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../../primitives/popover";
import {
  blurActiveBrowserElement,
  requestBrowserAnimationFrame,
  setBrowserTimeout,
} from "../../primitives/browser-transport";
import { StyleGuideColorPicker } from "./style-guide-color-picker";
import { cn } from "../../../lib/utils";
import { PanelAssetIcon, panelIcons } from "../../../icons";
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";

type ColorPickerPopoverSize = "default" | "sm";

type ColorPickerPopoverProps = {
  disabled?: boolean;
  label: string;
  opacitySlot?: ReactNode;
  pickerValue: string;
  showOpacity?: boolean;
  size?: ColorPickerPopoverSize;
  swatchColor: string;
  onColorChange: (nextColor: string) => void;
  onCommit?: () => void;
};

export function ColorPickerPopover({
  disabled = false,
  label,
  opacitySlot,
  pickerValue,
  showOpacity = false,
  size = "default",
  swatchColor,
  onColorChange,
  onCommit,
}: ColorPickerPopoverProps): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const commitColor = useCallback(() => {
    onCommit?.();
  }, [onCommit]);
  const clearTriggerFocus = useCallback(() => {
    const blurTrigger = () => {
      blurActiveBrowserElement(triggerRef.current);
    };

    blurTrigger();
    requestBrowserAnimationFrame(blurTrigger);
    setBrowserTimeout(blurTrigger, 0);
  }, []);
  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen);
      if (!nextOpen) {
        commitColor();
        clearTriggerFocus();
      }
    },
    [clearTriggerFocus, commitColor],
  );
  // Posta: from the controls panel the picker opens just outside it, 8 px to
  // its left and level with the swatch (the Figma panel design); elsewhere
  // it opens under the swatch.
  const panelAnchor = useMemo(() => ({
    getBoundingClientRect: () => {
      const trigger = triggerRef.current?.getBoundingClientRect() ?? new DOMRect();
      const panel = triggerRef.current?.closest('[data-panel-id="properties"]')?.getBoundingClientRect();
      return panel ? new DOMRect(panel.left, trigger.top, 0, trigger.height) : trigger;
    },
  }), []);
  const inPanel = open && Boolean(triggerRef.current?.closest('[data-panel-id="properties"]'));

  return (
    <Popover onOpenChange={handleOpenChange} open={open}>
      <PopoverTrigger
        aria-label={`Pick ${label}`}
        className={cn(
          "group/button inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg border font-medium whitespace-nowrap transition-colors outline-none select-none focus-visible:border-[color:var(--ring)] focus-visible:ring-2 focus-visible:ring-[color:color-mix(in_oklab,var(--ring)_30%,transparent)]",
          "border-[color:color-mix(in_oklab,var(--border)_12%,transparent)] bg-[color:color-mix(in_oklab,var(--input)_5%,transparent)]",
          size === "sm"
            ? "size-6 text-xs/relaxed"
            : "size-7 text-[13px] leading-[1.125rem]",
          "relative aspect-square flex-none p-0 [&:not(:focus):not([aria-expanded=true]):not([data-open]):not([data-popup-open]):not([data-state=open]):hover]:!border-[color:color-mix(in_oklab,var(--border)_20%,transparent)] [&:not(:focus):not([aria-expanded=true]):not([data-open]):not([data-popup-open]):not([data-state=open]):hover]:text-[color:var(--foreground)] aria-expanded:border-[color:color-mix(in_oklab,var(--border)_30%,transparent)] data-open:border-[color:color-mix(in_oklab,var(--border)_30%,transparent)] data-popup-open:border-[color:color-mix(in_oklab,var(--border)_30%,transparent)] data-[state=open]:border-[color:color-mix(in_oklab,var(--border)_30%,transparent)] disabled:pointer-events-none disabled:opacity-50",
        )}
        data-slot="button"
        disabled={disabled}
        ref={triggerRef}
        type="button"
      >
        <span
          aria-hidden="true"
          className={cn(
            "aspect-square shrink-0 rounded-[3px] border border-[color:color-mix(in_oklab,var(--border)_10%,transparent)]",
            size === "sm" ? "size-3.5" : "size-4",
          )}
          style={{ backgroundColor: swatchColor }}
        />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        anchor={inPanel ? panelAnchor : undefined}
        className="posta-color-popup w-[212px] gap-0 overflow-visible p-0"
        finalFocus={false}
        side={inPanel ? "left" : "bottom"}
        sideOffset={inPanel ? 8 : 6}
      >
        {/* Posta: the design's title row with a close key. */}
        <div className="flex items-center justify-between py-2 pr-3 pl-2" data-slot="color-picker-header">
          <p className="m-0 text-[11px] leading-[11px] text-[color:var(--posta-text-title,currentColor)]">Colour Picker</p>
          <button
            aria-label="Close color picker"
            className="inline-flex size-4 cursor-pointer items-center justify-center rounded-sm border-0 bg-transparent p-0 hover:opacity-80"
            onClick={() => handleOpenChange(false)}
            type="button"
          >
            <PanelAssetIcon size={12} src={panelIcons.crossMedium} />
          </button>
        </div>
        <StyleGuideColorPicker
          value={pickerValue}
          defaultFormatMode="hex"
          disabled={disabled}
          opacitySlot={opacitySlot}
          showOpacity={showOpacity}
          surfaceClassName="!aspect-auto h-40"
          onChange={onColorChange}
          onCommit={commitColor}
        />
      </PopoverContent>
    </Popover>
  );
}
