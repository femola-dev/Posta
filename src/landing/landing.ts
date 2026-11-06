// The landing page's light / dark switch (startThemeSwitch) and its two
// motions (index.html):
// - the card ring turns slowly; scrolling (the page itself never moves) spins
//   it forwards or backwards with the scroll;
// - a moving displacement field makes the actual letter outlines flow;
//   optional blobs merge into the edges through blur and an alpha threshold.
//   Pointing at the word turns the melt up.
// The ring turns one composited transform every frame. The melt re-rasterises
// two SVG filters whenever an attribute changes, so it updates at most
// meltFps times a second (fewer on phones), writes only attributes whose
// value changed, and pauses while the wordmark is off screen (browsers already
// stop frames in hidden tabs). Both stop entirely for prefers-reduced-motion.
import "./landing.css";
import { startLandingTransition } from "../page-transition";

// The wordmark's liquid look, fixed. It was tuned with a local tweak panel
// (removed 2026-11-05) and these are the chosen values, all 0–100 except the
// blob count: amount (how strong the melt is), frameIntensity (how far the
// letter outlines themselves flow), blobCount and blobSize, speed (of the
// flow), hoverBoost (extra melt while pointed at) and cleanness (0 keeps a
// rippled, fine-grained flow; 100 smooths it into broad, slow waves and
// re-rounds every edge after it moves).
const settings = { amount: 100, frameIntensity: 100, blobCount: 7, blobSize: 58, speed: 90, hoverBoost: 78, cleanness: 77 } as const;
// The blobs start spread as twelve slots were when the look was tuned, so
// they move exactly as they did then.
const blobPhaseSlots = 12;

// Ring: one turn in 90 s, clockwise. Scrolling down spins it on clockwise and
// scrolling up spins it back, up to 90°/s either way, which eases away; it
// then drifts on in the direction of the last scroll.
const ringDriftSpeed = 360 / 90;
const ringMaxBoost = 90;
const ringBoostPerPixel = 0.12;
const ringBoostDecaySeconds = 0.6;
const ringTurnaroundSeconds = 0.8;

// Wordmark: a gentle melt all the time, a strong one while pointed at. The
// hover amount eases in quickly and back out slowly, like thick liquid.
const hoverInSeconds = 0.45;
const hoverOutSeconds = 0.9;
// The flow moves under a pixel per update at these rates, so the look holds;
// each skipped update saves a full filter repaint.
const meltFps = 30;
const lightMeltFps = 20;
// Phones: the melt flows for this long after the page opens and after each
// touch or scroll, then holds its last frame, so an idle phone doesn't keep
// repainting the filters (about a quarter of a core) for nobody.
const lightMeltAwakeMs = 8_000;

/** [time 0–1, x, y, radius] in the wordmark's 686 × 238 glyph box. */
type BlobKey = readonly [number, number, number, number];

/** A blob's closed path (its last key repeats the first) and its period. */
type BlobLoop = Readonly<{ keys: readonly BlobKey[]; seconds: number }>;

// Each loop goes back through a stroke with a small radius, so a blob never
// leaves a speck. The periods differ, so they never repeat together.
const blobLoops: readonly BlobLoop[] = [
  {
    // Swells out of the P's shoulder, bridges over to the o and sinks into its top.
    keys: [[0, 200, 110, 4], [0.2, 174, 60, 10], [0.4, 175, 40, 20], [0.65, 235, 55, 18], [0.85, 250, 80, 8], [1, 200, 110, 4]],
    seconds: 9,
  },
  {
    // Pools out under the o and s along the baseline and is drawn back into the t.
    keys: [[0, 400, 200, 4], [0.25, 300, 222, 8], [0.45, 330, 240, 17], [0.7, 400, 242, 19], [0.85, 488, 205, 8], [1, 400, 200, 4]],
    seconds: 11,
  },
  {
    // Lifts off the top of the t, hangs above it, then falls into the a.
    keys: [[0, 560, 120, 4], [0.15, 484, 40, 8], [0.4, 484, -10, 18], [0.6, 540, -30, 16], [0.85, 645, 140, 8], [1, 560, 120, 4]],
    seconds: 13,
  },
  {
    keys: [[0, 60, 185, 3], [0.25, 38, 220, 15], [0.5, 85, 247, 19], [0.75, 100, 219, 11], [1, 60, 185, 3]],
    seconds: 12,
  },
  {
    keys: [[0, 587, 88, 3], [0.25, 610, 62, 13], [0.5, 649, 83, 18], [0.75, 660, 126, 10], [1, 587, 88, 3]],
    seconds: 10,
  },
];

/** A smooth closed curve through the keys (cubic Hermite, tangents from the neighbours). */
function sampleBlob(keys: readonly BlobKey[], time: number): [number, number, number] {
  const last = keys.length - 1;
  let k = 0;
  while (k < last - 1 && time > keys[k + 1]![0]) k += 1;
  const a = keys[k]!;
  const b = keys[k + 1]!;
  const span = b[0] - a[0];
  const t = Math.min(1, Math.max(0, (time - a[0]) / span));
  const t2 = t * t;
  const t3 = t2 * t;
  // The ends are the same point, so their neighbours wrap around the loop.
  const tangent = (index: number, axis: number) => {
    const before = index === 0 || index === last ? keys[last - 1]! : keys[index - 1]!;
    const after = index === 0 || index === last ? keys[1]! : keys[index + 1]!;
    const gap = index === 0 || index === last ? 1 - before[0] + after[0] : after[0] - before[0];
    return ((after[axis]! - before[axis]!) / gap) * span;
  };
  const value = (axis: number) =>
    (2 * t3 - 3 * t2 + 1) * a[axis]! +
    (t3 - 2 * t2 + t) * tangent(k, axis) +
    (-2 * t3 + 3 * t2) * b[axis]! +
    (t3 - t2) * tangent(k + 1, axis);
  return [value(1), value(2), Math.max(0, value(3))];
}

/**
 * The deployed site has no frozen copies: an old /builds/v<N>/… link falls
 * back to this page. Send it to the current editor (dist/_redirects does the
 * same on Cloudflare; this covers any host that doesn't read it).
 */
function leaveMissingBuild(): boolean {
  if (!/^\/builds\//u.test(window.location.pathname)) return false;
  window.location.replace(`/app/${window.location.search}`);
  return true;
}

function startLanding(): void {
  const ring = document.querySelector<HTMLElement>(".landing-ring");
  const wordmark = document.querySelector<HTMLElement>(".landing-wordmark");
  const goo = document.querySelector<SVGGElement>(".landing-goo");
  const blur = document.querySelector<SVGFEGaussianBlurElement>("#landing-goo-blur");
  const surface = document.querySelector<SVGGElement>(".landing-wordmark-surface");
  const wobble = document.querySelector<SVGFEDisplacementMapElement>("#landing-frame-displacement");
  const flowField = document.querySelector<SVGFETurbulenceElement>("#landing-flow-field");
  const flowOffset = document.querySelector<SVGFEOffsetElement>("#landing-flow-offset");
  const flowSmooth = document.querySelector<SVGFEGaussianBlurElement>("#landing-flow-smooth");
  const edgeBlur = document.querySelector<SVGFEGaussianBlurElement>("#landing-edge-blur");
  const edgeThreshold = document.querySelector<SVGFEColorMatrixElement>("#landing-edge-threshold");
  const gooThreshold = document.querySelector<SVGFEColorMatrixElement>("#landing-goo-threshold");
  const blobs = [...document.querySelectorAll<SVGCircleElement>(".landing-blob")];
  if (!ring || !wordmark || !goo || !blur || !wobble || !surface || !flowField || !flowOffset || !flowSmooth || !edgeBlur || !edgeThreshold || !gooThreshold) return;
  while (blobs.length < settings.blobCount) {
    const blob = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    blob.classList.add("landing-blob"); blob.setAttribute("r", "0");
    goo.append(blob); blobs.push(blob);
  }

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  // Phones and small touch screens get the same look at a lower update rate.
  const lightMelt = window.matchMedia("(pointer: coarse), (max-width: 640px)");
  let meltAwakeUntil = performance.now() + lightMeltAwakeMs;
  const wakeMelt = () => { meltAwakeUntil = performance.now() + lightMeltAwakeMs; };
  // Each filter attribute change repaints both filters: write only real changes.
  const written = new WeakMap<Element, Map<string, string>>();
  const setAttr = (element: Element, name: string, value: string) => {
    let values = written.get(element);
    if (!values) written.set(element, (values = new Map()));
    if (values.get(name) === value) return;
    values.set(name, value);
    element.setAttribute(name, value);
  };
  const clearAttr = (element: Element, name: string) => {
    if (!element.hasAttribute(name)) return;
    written.get(element)?.delete(name);
    element.removeAttribute(name);
  };
  let frame = 0;
  let lastFrameAt = 0;
  let ringAngle = 0;
  // °/s: the slow drift (its sign is the last scroll's direction) and the
  // scroll's spin on top of it.
  let ringDrift = ringDriftSpeed;
  let ringDriftDirection = 1;
  let ringBoost = 0;
  // 0 at rest, 1 while the pointer is on the wordmark (eased).
  let hover = 0;
  let hovering = false;
  let flowTime = 0;
  // Time since the melt last updated, and whether it is on screen.
  let meltDue = Infinity;
  let wordmarkVisible = true;
  // Where each blob is along its loop, 0–1.
  const blobPhases = blobs.map((_, index) => index / blobPhaseSlots);

  function drawMelt(dt: number) {
    if (!settings.amount) { clearMelt(); return; }
    const easing = hovering ? hoverInSeconds : hoverOutSeconds;
    hover += ((hovering ? 1 : 0) - hover) * (1 - Math.exp(-dt / easing));
    const strength = settings.amount / 100 * (1 + hover * settings.hoverBoost / 100);
    const speed = settings.speed / 100 * 1.8 * (1 + hover * settings.hoverBoost / 100 * 0.4);
    const blobScale = Math.min(1.8, 3.2 / Math.sqrt(Math.max(1, settings.blobCount)), (0.7 + settings.blobSize / 100 * 0.75) * (0.5 + strength * 0.8));
    flowTime += dt * speed;
    // Advect a smooth noise field across the glyphs themselves. Their edges
    // swell and recede even with zero blobs; counters move with the strokes.
    if (settings.frameIntensity) setAttr(surface!, "filter", "url(#landing-liquid-edge)");
    else clearAttr(surface!, "filter");
    // Cleanness: a single, lower-frequency octave that is blurred before it
    // moves the glyphs gives broad waves instead of ripples; the field no longer
    // "boils" (its frequency stops breathing); and the moved edges are blurred
    // and re-thresholded so displaced pixels can't fray them.
    const clean = settings.cleanness / 100;
    const octaves = clean >= 0.5 ? "1" : "2";
    setAttr(flowField!, "numOctaves", octaves);
    setAttr(flowSmooth!, "stdDeviation", (clean * 5).toFixed(2));
    const edgeSlope = 1 + clean * 6;
    setAttr(edgeBlur!, "stdDeviation", (clean * 1.4).toFixed(2));
    lastEdgeSlope = edgeSlope;
    writeEdgeThreshold();
    // Smoothing the field takes some of its swing; give a little back (still capped).
    setAttr(wobble!, "scale", Math.min(24, settings.frameIntensity / 100 * 24 * Math.sqrt(strength) * (1 + clean * 0.2)).toFixed(2));
    setAttr(flowOffset!, "dx", (Math.sin(flowTime * 0.7) * 26).toFixed(2));
    setAttr(flowOffset!, "dy", (Math.cos(flowTime * 0.53) * 30).toFixed(2));
    // The field "breathes" only below full cleanness; at 100 the frequency is fixed.
    const breathe = 1 - clean;
    setAttr(flowField!, "baseFrequency", `${(0.012 - clean * 0.004 + Math.sin(flowTime * 0.31) * 0.002 * breathe).toFixed(4)} ${(0.024 - clean * 0.01 + Math.cos(flowTime * 0.27) * 0.003 * breathe).toFixed(4)}`);
    if (goo!.style.visibility !== "visible") goo!.style.visibility = "visible";
    setAttr(goo!, "filter", "url(#landing-goo)");
    setAttr(blur!, "stdDeviation", Math.min(6.5, 1.6 + strength * 3.6).toFixed(2));
    blobs.forEach((blob, index) => {
      if (index >= settings.blobCount) { setAttr(blob, "r", "0"); return; }
      const loop = blobLoops[index % blobLoops.length]!;
      blobPhases[index] = (blobPhases[index]! + (dt * speed) / loop.seconds) % 1;
      const [x, y, r] = sampleBlob(loop.keys, blobPhases[index]!);
      setAttr(blob, "cx", x.toFixed(1));
      setAttr(blob, "cy", y.toFixed(1));
      setAttr(blob, "r", (r * blobScale).toFixed(1));
    });
  }

  // Both filters' thresholds sharpen alpha only; colour comes out as this
  // mode's ink. The letter openings are cut out (index.html's clip path), so
  // the wordmark is a single colour, and fixing it keeps nearly clear pixels
  // from carrying stray colour through the filters in Safari.
  let lastEdgeSlope = 1;
  function writeEdgeThreshold() {
    const ink = document.documentElement.dataset.theme === "dark" ? "0.98" : "0";
    const row = `0 0 0 0 ${ink}`;
    setAttr(edgeThreshold!, "values", `${row}  ${row}  ${row}  0 0 0 ${lastEdgeSlope.toFixed(2)} ${(-(lastEdgeSlope - 1) * 0.45).toFixed(2)}`);
    setAttr(gooThreshold!, "values", `${row}  ${row}  ${row}  0 0 0 22 -10`);
  }
  writeEdgeThreshold();
  // The theme switch (startThemeSwitch) changes the ink at once, even while the melt rests.
  window.addEventListener("posta-theme", writeEdgeThreshold);

  function clearMelt() {
    // Still: the plain SVG keeps its anti-aliased edges.
    clearAttr(goo!, "filter");
    goo!.style.visibility = "hidden";
    clearAttr(surface!, "filter");
    for (const blob of blobs) setAttr(blob, "r", "0");
  }

  function tick(now: number) {
    const dt = lastFrameAt ? Math.min((now - lastFrameAt) / 1000, 0.05) : 0;
    lastFrameAt = now;

    ringAngle = (ringAngle + (ringDrift + ringBoost) * dt) % 360;
    ringBoost *= Math.exp(-dt / ringBoostDecaySeconds);
    ringDrift += (ringDriftDirection * ringDriftSpeed - ringDrift) * (1 - Math.exp(-dt / ringTurnaroundSeconds));
    ring!.style.transform = `rotate(${ringAngle.toFixed(3)}deg)`;

    // The melt catches up on the time it skipped, so its speed is unchanged.
    meltDue += dt;
    const meltAwake = !lightMelt.matches || now < meltAwakeUntil;
    if (wordmarkVisible && meltAwake && meltDue >= 1 / (lightMelt.matches ? lightMeltFps : meltFps) - 0.004) {
      drawMelt(Number.isFinite(meltDue) ? Math.min(meltDue, 0.1) : 0);
      meltDue = 0;
    }
    frame = requestAnimationFrame(tick);
  }

  /** `pixels` as a scroll would move the page: positive is down. */
  function spinRing(pixels: number) {
    if (!frame || pixels === 0) return;
    wakeMelt();
    ringDriftDirection = Math.sign(pixels);
    // A scroll the other way takes over at once instead of fighting the spin.
    if (Math.sign(ringBoost) === -ringDriftDirection) ringBoost = 0;
    ringBoost = Math.max(-ringMaxBoost, Math.min(ringMaxBoost, ringBoost + pixels * ringBoostPerPixel));
  }

  // The wheel's deltaY already follows the system's scroll direction (natural
  // scrolling on a Mac trackpad included). A finger moving up scrolls down.
  let lastTouchY: number | null = null;
  window.addEventListener(
    "wheel",
    (event) => {
      if (event.ctrlKey) return; // pinch zoom
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
      spinRing(event.deltaY * unit);
    },
    { passive: true },
  );
  window.addEventListener("touchstart", (event) => { lastTouchY = event.touches[0]?.clientY ?? null; wakeMelt(); }, { passive: true });
  window.addEventListener(
    "touchmove",
    (event) => {
      const y = event.touches[0]?.clientY;
      if (y === undefined || lastTouchY === null) return;
      spinRing(lastTouchY - y);
      lastTouchY = y;
    },
    { passive: true },
  );

  // A tap on a phone counts too: pointerleave follows the finger lifting.
  wordmark.addEventListener("pointerenter", () => { hovering = true; wakeMelt(); });
  wordmark.addEventListener("pointerleave", () => (hovering = false));

  // Off screen (a short landscape phone, a zoomed page) the melt waits.
  new IntersectionObserver(([entry]) => { wordmarkVisible = entry?.isIntersecting ?? true; }).observe(wordmark);

  function play() {
    if (frame) return;
    lastFrameAt = 0;
    meltDue = Infinity;
    frame = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    hover = 0;
    ringBoost = 0;
    ringDrift = ringDriftSpeed;
    ringDriftDirection = 1;
    ring!.style.transform = "";
    clearMelt();
  }

  const followMotionSetting = () => {
    if (reducedMotion.matches) stop(); else play();
  };
  reducedMotion.addEventListener("change", followMotionSetting);
  followMotionSetting();
}

/**
 * Light or dark: the same setting the editor's toolbar switch writes
 * (appearance.theme.v1, theme-runtime.tsx), so what a visitor picks here is
 * what the editor opens in, until they change it there; a change in either
 * reaches the other. index.html's head script applies it before the first
 * paint. Light, the page as designed, is the default.
 */
const themeKey = "appearance.theme.v1";

function storedTheme(): "light" | "dark" {
  let value: string | null = null;
  try { value = localStorage.getItem(themeKey); } catch { /* Site data blocked: the default. */ }
  if (value === "system") return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  return value === "dark" ? "dark" : "light";
}

function startThemeSwitch(): void {
  const button = document.querySelector<HTMLButtonElement>(".landing-theme");
  const apply = (theme: "light" | "dark") => {
    if (theme === "dark") document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    button?.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
    window.dispatchEvent(new Event("posta-theme"));
  };
  apply(storedTheme());
  button?.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem(themeKey, next); } catch { /* Kept for this visit only. */ }
    apply(next);
  });
  // The editor open in another tab switched themes.
  window.addEventListener("storage", (event) => { if (event.key === themeKey) apply(storedTheme()); });
}

if (!leaveMissingBuild()) {
  startThemeSwitch();
  startLanding();
  const disposeTransition = startLandingTransition();
  if (import.meta.hot) import.meta.hot.dispose(disposeTransition);
}
