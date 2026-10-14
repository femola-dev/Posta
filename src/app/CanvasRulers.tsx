import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useToolcraftSelector } from "@/toolcraft/runtime/react";
import { useCanvasViewportTransform } from "@/toolcraft/runtime/react/canvas/canvas-viewport-world";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/toolcraft/ui/components/composites/context-menu";
import styles from "./CanvasRulers.module.css";

type Guide = { id: string; axis: "x" | "y"; position: number };
const storageKey = "posta:ruler-guides:v1";
const rulerSize = 24;
function loadGuides(): Guide[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(value) ? value.filter((g): g is Guide =>
      g && typeof g.id === "string" && (g.axis === "x" || g.axis === "y") && Number.isFinite(g.position)) : [];
  } catch { return []; }
}

/** Editor furniture only: coordinates are pixels measured from slide 1's origin. */
export function CanvasRulers() {
  const root = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const { offsetX, offsetY, zoom } = useCanvasViewportTransform();
  const size = useToolcraftSelector((s) => s.canvas.size);
  const scale = zoom / 100;
  const origin = { x: viewport.width / 2 + offsetX - size.width * scale / 2,
    y: viewport.height / 2 + offsetY - size.height * scale / 2 };
  const [guides, setGuides] = useState(loadGuides);
  const [draft, setDraft] = useState<Guide | null>(null);
  const drag = useRef<{ guide: Guide; pointerId: number } | null>(null);

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setViewport({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(guides)); } catch { /* Guides still work without storage. */ }
  }, [guides]);

  function position(event: PointerEvent, axis: Guide["axis"]) {
    const rect = root.current!.getBoundingClientRect();
    return Math.round(((axis === "x" ? event.clientX - rect.left : event.clientY - rect.top) - origin[axis]) / scale);
  }
  function begin(event: PointerEvent, axis: Guide["axis"], guide?: Guide) {
    if (event.button !== 0 || drag.current) return;
    event.preventDefault();
    event.stopPropagation();
    const next = guide ?? { id: crypto.randomUUID(), axis, position: position(event, axis) };
    drag.current = { guide: next, pointerId: event.pointerId };
    setDraft(next);
    root.current!.focus();
    root.current!.setPointerCapture(event.pointerId);
  }
  function cancel() { drag.current = null; setDraft(null); }
  function finish(event: PointerEvent) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.stopPropagation();
    const rect = root.current!.getBoundingClientRect();
    const inside = event.clientX >= rect.left + rulerSize && event.clientX <= rect.right &&
      event.clientY >= rect.top + rulerSize && event.clientY <= rect.bottom;
    const next = { ...active.guide, position: position(event, active.guide.axis) };
    setGuides((current) => [...current.filter((g) => g.id !== next.id), ...(inside ? [next] : [])]);
    cancel();
    root.current!.releasePointerCapture(event.pointerId);
  }
  function ticks(axis: Guide["axis"]) {
    // Keep major labels roughly 80–160 screen pixels apart at every zoom.
    const power = 10 ** Math.floor(Math.log10(80 / scale));
    const major = [1, 2, 5, 10].map((n) => n * power).find((n) => n * scale >= 80)!;
    const step = major / 5;
    const length = axis === "x" ? viewport.width : viewport.height;
    const start = Math.ceil((rulerSize - origin[axis]) / scale / step);
    const end = Math.floor((length - origin[axis]) / scale / step);
    return Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => {
      const n = start + index;
      const value = Math.round(n * step * 100) / 100;
      return <span key={n} className={styles.tick} data-major={n % 5 === 0 ? "" : undefined}
        style={axis === "x" ? { left: origin.x + value * scale - rulerSize } : { top: origin.y + value * scale - rulerSize }}>
        {n % 5 === 0 && <span>{value}</span>}
      </span>;
    });
  }
  const visible = [...guides.filter((g) => g.id !== draft?.id), ...(draft ? [draft] : [])];
  return <div className={styles.overlay} ref={root} tabIndex={-1} data-posta-rulers=""
    onPointerMove={(event) => {
      const active = drag.current;
      if (active && active.pointerId === event.pointerId) {
        event.stopPropagation();
        setDraft({ ...active.guide, position: position(event, active.guide.axis) });
      }
    }} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}
    onKeyDown={(event) => { if (event.key === "Escape" && drag.current) { event.preventDefault(); event.stopPropagation(); cancel(); } }}>
    <div className={styles.guideArea}>
      {visible.map((guide) => <ContextMenu key={guide.id}>
        <ContextMenuTrigger render={<button type="button" />} className={styles.guide}
        data-axis={guide.axis} data-posta-guide={guide.axis} data-position={guide.position}
        aria-label={`${guide.axis === "x" ? "Vertical" : "Horizontal"} guide at ${guide.position} pixels`}
        title="Drag to move; right-click to delete ruler"
        style={guide.axis === "x" ? { left: origin.x + guide.position * scale - rulerSize } : { top: origin.y + guide.position * scale - rulerSize }}
        onPointerDown={(event) => begin(event, guide.axis, guide)}
        onDoubleClick={() => setGuides((all) => all.filter((g) => g.id !== guide.id))}
        onKeyDown={(event) => {
          const delta = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : 0;
          if (event.key === "Delete" || event.key === "Backspace" || delta) {
            event.preventDefault(); event.stopPropagation();
            setGuides((all) => delta ? all.map((g) => g.id === guide.id ? { ...g, position: g.position + delta * (event.shiftKey ? 10 : 1) } : g) : all.filter((g) => g.id !== guide.id));
          }
        }} />
        <ContextMenuContent style={{ pointerEvents: "auto" }}>
          <ContextMenuItem variant="destructive" onClick={() => setGuides((all) => all.filter((g) => g.id !== guide.id))}>
            Delete ruler
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>)}
    </div>
    <button type="button" className={styles.top} aria-label="Top ruler: drag to add a horizontal guide"
      title="Drag down to add a horizontal guide (pixels)" onPointerDown={(e) => begin(e, "y")}
      onClick={(e) => { if (e.detail === 0) setGuides((all) => [...all, { id: crypto.randomUUID(), axis: "y", position: Math.round(size.height / 2) }]); }}>{ticks("x")}</button>
    <button type="button" className={styles.left} aria-label="Left ruler: drag to add a vertical guide"
      title="Drag right to add a vertical guide (pixels)" onPointerDown={(e) => begin(e, "x")}
      onClick={(e) => { if (e.detail === 0) setGuides((all) => [...all, { id: crypto.randomUUID(), axis: "x", position: Math.round(size.width / 2) }]); }}>{ticks("y")}</button>
    <span className={styles.corner} title="Ruler units: pixels">px</span>
    {draft && <output className={styles.readout}>{draft.axis.toUpperCase()}: {draft.position} px</output>}
  </div>;
}
