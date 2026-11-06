import type { Palette, ShaderController, SweepHandle } from "glimm";

/* Get Started → editor, as Glimm's own page transition (useTransitionRouter /
 * playCoveredSweep) plays it, split across the two documents:
 *   cover  – on the homepage the band sweeps up; behind it a curtain in the
 *            page's own background color wipes the homepage away;
 *   hold   – the editor's page opens under that same plain curtain while the
 *            editor loads (no band, nothing to watch, like a page load);
 *   reveal – the band sweeps up again and uncovers the ready editor behind it.
 * Glimm's `useTransitionRouter()` needs Next.js's router; Posta's two pages
 * are separate documents, so this drives the same pieces directly. */

const lightEntryId = "posta-enter";
const darkEntryId = "posta-enter-dark";
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let glimmModule: Promise<typeof import("glimm")> | undefined;
const loadGlimm = () => glimmModule ??= import("glimm");
/** easeOutQuart, as CSS, for the no-WebGL fallback. */
const easeOutQuart = "cubic-bezier(0.25, 1, 0.5, 1)";

/** The owner's Glimm settings. Everything else is Glimm's default. */
const palette: Palette = { a: [0.04, 0.72, 0.83], b: [0.06, 0.25, 0.19], c: [0.5, 0.5, 0.5], d: [0.31, 0.96, 0.62] };
const shaderOptions = { direction: "btt", palette, bandTight: 24, waveSpeed: 1 } as const;
/** Glimm's covered sweep: the whole run, and the share spent covering. */
const sweepMs = 900;
const coverShare = 0.56;

/** Speculation rules that prerender the editor, one per curtain. The text is
 * fixed so the deployed site's CSP can allow each by its hash (public/_headers;
 * page-transition.test.ts keeps the two in step). */
export const prerenderRules = {
  light: `{"prerender":[{"urls":["/app/#${lightEntryId}"],"eagerness":"immediate"}]}`,
  dark: `{"prerender":[{"urls":["/app/#${darkEntryId}"],"eagerness":"immediate"}]}`,
} as const;

/** The editor's theme setting, as the homepage's head script reads it. */
const savedTheme = (): "light" | "dark" => {
  try {
    const value = localStorage.getItem("appearance.theme.v1");
    if (value === "dark") return "dark";
    if (value === "system" && matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
  } catch { /* storage blocked: light, the default */ }
  return "light";
};

/** Where the band is, in % of the screen from the bottom (Glimm's UV runs -0.2 → 1.2). */
const setEdge = (curtain: HTMLElement, progress: number) =>
  curtain.style.setProperty("--edge", `${((-0.2 + 1.4 * progress) * 100).toFixed(2)}%`);

export function startLandingTransition(): () => void {
  const link = document.querySelector<HTMLAnchorElement>(".landing-start");
  if (!link) return () => undefined;
  let overlay: HTMLElement | undefined;
  let shader: ShaderController | null = null;
  let sweep: SweepHandle | undefined;
  let fade: Animation | undefined;
  let navigating = false;
  let navigationTimer: number | undefined;

  // Have Glimm ready before the click, so the band starts on the click itself,
  // and the editor itself: in Chromium browsers it is prerendered in the
  // background, so when the cover finishes it is already drawn and the reveal
  // follows straight on instead of after a plain hold while it loads.
  let prerendered = "";
  const preload = () => {
    void loadGlimm().catch(() => undefined);
    if (reducedMotion() || !HTMLScriptElement.supports?.("speculationrules")) return;
    if (new URL(link.href).pathname !== "/app/") return;
    const rules = prerenderRules[savedTheme()];
    if (prerendered === rules) return;
    prerendered = rules;
    document.querySelector("script[data-posta-prerender]")?.remove();
    const script = document.createElement("script");
    script.type = "speculationrules";
    script.dataset.postaPrerender = "";
    script.textContent = rules;
    document.head.append(script);
  };
  const idleTimer = window.setTimeout(() => { void loadGlimm().catch(() => undefined); }, 1200);
  // Again on each visit, in case the theme changed (it picks the curtain).
  link.addEventListener("pointerenter", preload);
  link.addEventListener("focus", preload);
  link.addEventListener("pointerdown", preload);

  const reset = () => {
    window.clearTimeout(navigationTimer);
    sweep?.cancel();
    fade?.cancel();
    shader?.destroy();
    shader = null;
    overlay?.remove();
    overlay = undefined;
    navigating = false;
    link.removeAttribute("aria-busy");
  };
  const click = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.download || (link.target && link.target !== "_self")) return;
    const destination = new URL(link.href);
    if (destination.origin !== location.origin || reducedMotion()) return;
    event.preventDefault();
    if (navigating) return;
    navigating = true;
    link.setAttribute("aria-busy", "true");
    const theme = savedTheme();
    destination.hash = theme === "dark" ? darkEntryId : lightEntryId;
    const navigate = () => {
      window.clearTimeout(navigationTimer);
      location.assign(destination.href);
    };
    // Navigation still happens if Glimm or the animation stalls.
    navigationTimer = window.setTimeout(navigate, sweepMs * 2);

    const layer = document.createElement("div");
    layer.className = "posta-entry-overlay is-active";
    layer.dataset.phase = "cover";
    layer.dataset.theme = theme;
    layer.setAttribute("aria-hidden", "true");
    const curtain = document.createElement("div");
    curtain.className = "posta-entry-veil";
    layer.append(curtain);
    overlay = layer;

    const fallbackCover = () => {
      if (overlay !== layer) return;
      layer.dataset.renderer = "css";
      if (!layer.isConnected) document.body.append(layer);
      try {
        fade = curtain.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: easeOutQuart, fill: "forwards" });
        void fade.finished.then(navigate, () => undefined);
      } catch { navigate(); }
    };
    void loadGlimm().then((glimm) => {
      if (overlay !== layer) return;
      const canvas = document.createElement("canvas");
      layer.append(canvas);
      setEdge(curtain, 0);
      layer.dataset.renderer = "glimm";
      document.body.append(layer);
      shader = glimm.createShader({ canvas, ...shaderOptions });
      if (!shader) { canvas.remove(); fallbackCover(); return; }
      const controller = shader;
      sweep = glimm.playSweep({
        ...controller,
        getProgress: () => 0,
        setProgress(progress) {
          controller.setProgress(progress);
          setEdge(curtain, progress);
        },
      }, {
        direction: "btt", easing: "easeOutQuart", sweepMs: sweepMs * coverShare, outroMs: 0, midpoint: 1,
        // Covered: hold the plain curtain and hide the band, as Glimm does
        // before committing the new page.
        onMidpoint: () => { layer.dataset.phase = "hold"; controller.setAlpha(0); },
        onComplete: navigate,
      });
    }, fallbackCover);
  };
  link.addEventListener("click", click);
  // A back/forward-cache restore must not return to a covered homepage.
  window.addEventListener("pageshow", reset);
  return () => {
    reset();
    window.clearTimeout(idleTimer);
    link.removeEventListener("click", click);
    link.removeEventListener("pointerenter", preload);
    link.removeEventListener("focus", preload);
    link.removeEventListener("pointerdown", preload);
    window.removeEventListener("pageshow", reset);
  };
}

/** Run before loading the editor. Only Get Started requests this one-off reveal;
 * direct links, reloads, reduced motion and frozen builds open normally. */
export function startEditorTransition(): () => void {
  const overlays = [...document.querySelectorAll<HTMLElement>(".posta-entry-overlay")];
  const hash = location.hash.slice(1);
  const overlay = overlays.find((element) => element.id === hash);
  for (const other of overlays) if (other !== overlay) other.remove();
  if (!overlay) return () => undefined;
  history.replaceState(history.state, "", location.pathname + location.search);
  if (reducedMotion()) { overlay.remove(); return () => undefined; }
  overlay.classList.add("is-active");
  overlay.dataset.phase = "hold";
  const curtain = overlay.querySelector<HTMLElement>(".posta-entry-veil")!;
  const root = document.getElementById("root")!;
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let disposed = false;
  let revealing = false;
  let shader: ShaderController | null = null;
  let sweep: SweepHandle | undefined;
  let fallback: Animation | undefined;
  let readyFrame = 0;
  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    window.clearTimeout(safetyTimer);
    cancelAnimationFrame(readyFrame);
    observer.disconnect();
    sweep?.cancel();
    fallback?.cancel();
    shader?.destroy();
    overlay.remove();
    motion.removeEventListener("change", onMotionChange);
    window.removeEventListener("pagehide", cleanup);
  };
  const onMotionChange = () => { if (motion.matches) cleanup(); };
  const fallbackReveal = () => {
    if (disposed) return;
    overlay.dataset.renderer = "css";
    try {
      fallback = curtain.animate([{ clipPath: "inset(0 0 0% 0)" }, { clipPath: "inset(0 0 100% 0)" }], {
        duration: 450, easing: easeOutQuart, fill: "forwards",
      });
      void fallback.finished.then(cleanup, cleanup);
    } catch { cleanup(); }
  };
  // Load Glimm while the editor loads; the band stays hidden until the reveal.
  const prepared = loadGlimm().then((glimm) => {
    if (disposed) return undefined;
    const canvas = document.createElement("canvas");
    overlay.append(canvas);
    shader = glimm.createShader({ canvas, ...shaderOptions });
    if (!shader) { canvas.remove(); return undefined; }
    canvas.addEventListener("webglcontextlost", cleanup, { once: true });
    return glimm;
  }, () => undefined);
  const reveal = async () => {
    if (disposed) return;
    const glimm = await prepared;
    if (disposed) return;
    if (!glimm || !shader) { fallbackReveal(); return; }
    const controller = shader;
    setEdge(curtain, 0);
    overlay.dataset.renderer = "glimm";
    overlay.dataset.phase = "reveal";
    // For timing the hold between the sweeps (performance.getEntriesByName).
    performance.mark("posta-entry-reveal");
    try {
      sweep = glimm.playSweep({
        ...controller,
        getProgress: () => 0,
        setProgress(progress) {
          controller.setProgress(progress);
          setEdge(curtain, progress);
        },
      }, {
        direction: "btt", easing: "easeOutQuart", sweepMs: sweepMs * (1 - coverShare), midpoint: 1,
        onMidpoint: () => { curtain.hidden = true; },
        onComplete: cleanup,
      });
    } catch { fallbackReveal(); }
  };
  const checkReady = () => {
    if (disposed || revealing) return;
    // The desktop notice also counts as a finished view (small screen or load error).
    if (!root.firstElementChild && !document.querySelector("#toolcraft-desktop-notice[open]")) return;
    revealing = true;
    observer.disconnect();
    // Let React's first commit paint before uncovering it.
    readyFrame = requestAnimationFrame(() => { readyFrame = requestAnimationFrame(() => { void reveal(); }); });
  };
  const observer = new MutationObserver(checkReady);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
  // A prerendered editor (startLandingTransition) loads while the homepage is
  // still showing: its safety limits count from when it is shown, not loaded.
  let safetyTimer = 0;
  const armSafety = () => {
    overlay.style.removeProperty("animation");
    safetyTimer = window.setTimeout(cleanup, 6_000);
  };
  const prerendering = (document as Document & { prerendering?: boolean }).prerendering === true;
  if (prerendering) {
    overlay.style.animation = "none";
    document.addEventListener("prerenderingchange", armSafety, { once: true });
  } else armSafety();
  motion.addEventListener("change", onMotionChange);
  window.addEventListener("pagehide", cleanup);
  checkReady();
  return cleanup;
}
