// Posta: the controls panel's icons are the Figma panel design's own SVGs
// (Personal Brand file, node 59:144), used as drawn. Their fills are the
// design's light-on-dark colors; the light theme inverts them (panel-skin.css).

import arrowLoopDownLeft from "./arrow-loop-down-left.svg";
import chevronBottom from "./chevron-bottom.svg";
import chevronTop from "./chevron-top.svg";
import crossMedium from "./cross-medium.svg";
import questionmarkCircle from "./questionmark-circle.svg";
import sectionHelp from "./section-help.svg";
import selectChevron from "./select-chevron.svg";

import { cn } from "../lib/utils";

export const panelIcons = {
  /** 12 px: a section's reset button. */
  arrowLoopDownLeft,
  /** 16 px: the footer's Export as menu. */
  chevronBottom,
  /** 16 px: the panel header's collapse button. */
  chevronTop,
  /** 12 px: closes the color picker. */
  crossMedium,
  /** 14 px: a field's help button, and Insert's and Selection's section help. */
  questionmarkCircle,
  /** 14 px: the section help on Slides. */
  sectionHelp,
  /** 14 px: a select's chevron, drawn pointing up and flipped. */
  selectChevron,
} as const;

/** One of the design's SVG icons at its own size. */
export function PanelAssetIcon({ className, size, src }: { className?: string; size: number; src: string }) {
  return (
    <img
      alt=""
      aria-hidden="true"
      className={cn("posta-panel-icon pointer-events-none block shrink-0 select-none", className)}
      data-slot="panel-asset-icon"
      draggable={false}
      height={size}
      src={src}
      width={size}
    />
  );
}
