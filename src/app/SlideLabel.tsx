// The label above each slide on the canvas: click to select the slide
// (Shift/Cmd-click adds it to the selection), drag it sideways to move the
// slide, and its ⋯ menu duplicates, inserts, moves or deletes the slide.
// Every change is one undo step (slide-commands.ts).

import { MoreHorizontal } from "lucide-react";
import { useRef, useState } from "react";

import { useToolcraftDispatch } from "@/toolcraft/runtime/react";
import { useToolcraftStore } from "@/toolcraft/runtime/react/app-shell/toolcraft-store-context";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/toolcraft/ui";

import { maxSlides } from "../posta/slide-model";
import { moveSlideTo, runSlideAction, slideActionLabels, type SlideAction } from "./slide-commands";
import { requestSlideDelete } from "./slide-delete";
import styles from "./PostaCanvas.module.css";

const dragThreshold = 6;

export function SlideLabel({
  count,
  index,
  missingFonts,
  onSelect,
  pressed,
  slideId,
  stride,
}: Readonly<{
  count: number;
  index: number;
  // Families this slide's text uses that can't be drawn (a warning badge).
  missingFonts: readonly string[];
  onSelect: (additive: boolean) => void;
  pressed: boolean;
  slideId: string;
  // Distance to the next slide as a fraction of this slide's width.
  stride: number;
}>) {
  const dispatch = useToolcraftDispatch();
  const store = useToolcraftStore();
  const drag = useRef<{ moved: boolean; pointerId: number; slideWidth: number; startX: number } | null>(null);
  const [offset, setOffset] = useState<number | null>(null);
  const number = index + 1;

  // Delete asks first when the slide has content (slide-delete.tsx).
  const run = (action: SlideAction) => action === "delete"
    ? requestSlideDelete(dispatch, store.getState(), [slideId])
    : runSlideAction(dispatch, store.getState(), slideId, action);
  const items: readonly (SlideAction | null)[] = ["duplicate", "insert-before", "insert-after", null, "move-left", "move-right", null, "delete"];
  const disabled = (action: SlideAction) =>
    (action === "move-left" && index === 0)
    || (action === "move-right" && index === count - 1)
    || ((action === "duplicate" || action.startsWith("insert")) && count >= maxSlides);
  // Where a drag would drop the slide, as a slide index.
  const target = (dx: number, slideWidth: number) =>
    Math.max(0, Math.min(count - 1, index + Math.round(dx / (slideWidth * stride))));

  return (
    <div className={styles.labelRow} data-dragging={offset !== null ? "" : undefined}
      style={offset !== null ? { transform: `translateX(${offset}px)` } : undefined}>
      <button
        aria-label={`Select slide ${number}`}
        aria-pressed={pressed}
        className={styles.slideLabel}
        data-posta-slide-label={number}
        onClick={(event) => {
          if (drag.current?.moved) return;
          // Safari doesn't focus a clicked button; Cmd+A and Delete need the focus here.
          event.currentTarget.focus({ preventScroll: true });
          onSelect(event.shiftKey || event.metaKey || event.ctrlKey);
        }}
        onKeyDown={(event) => {
          // Alt+Arrow moves the slide from the keyboard.
          if (!event.altKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
          event.preventDefault();
          event.stopPropagation();
          if (!disabled(event.key === "ArrowLeft" ? "move-left" : "move-right")) run(event.key === "ArrowLeft" ? "move-left" : "move-right");
        }}
        onPointerCancel={() => { drag.current = null; setOffset(null); }}
        onPointerDown={(event) => {
          event.stopPropagation();
          if (event.button !== 0 || count < 2) return;
          const slide = event.currentTarget.closest<HTMLElement>("[data-posta-slide]");
          drag.current = { moved: false, pointerId: event.pointerId, slideWidth: slide?.getBoundingClientRect().width ?? 1, startX: event.clientX };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const state = drag.current;
          if (!state || state.pointerId !== event.pointerId) return;
          const dx = event.clientX - state.startX;
          if (!state.moved && Math.abs(dx) < dragThreshold) return;
          state.moved = true;
          setOffset(dx);
        }}
        onPointerUp={(event) => {
          const state = drag.current;
          if (!state || state.pointerId !== event.pointerId) return;
          setOffset(null);
          if (state.moved) {
            const to = target(event.clientX - state.startX, state.slideWidth);
            if (to !== index) moveSlideTo(dispatch, store.getState(), slideId, to);
          }
          // The click that follows a drag is ignored, then the next one counts.
          setTimeout(() => { drag.current = null; });
        }}
        title="Click to select; drag sideways to move the slide"
        type="button"
      >
        Slide {number}
        {missingFonts.length ? (
          <span className={styles.fontWarning} data-posta-missing-font-badge={number}
            title={`Missing font${missingFonts.length > 1 ? "s" : ""}: ${missingFonts.join(", ")}`}>
            {" "}⚠ Missing font
          </span>
        ) : null}
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<button aria-label={`Slide ${number} options`} className={styles.slideMenuButton} onPointerDown={(event) => event.stopPropagation()} type="button" />}
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="posta-compact-menu">
          {items.map((action, at) => action === null
            ? <DropdownMenuSeparator key={`separator-${at}`} />
            : <DropdownMenuItem disabled={disabled(action)} key={action} onClick={() => run(action)}>{slideActionLabels[action]}</DropdownMenuItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
