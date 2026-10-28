// The landing page's two motions (index.html):
// - the card ring turns slowly; scrolling (the page itself never moves) spins
//   it forwards or backwards with the scroll;
// - blobs drift through the wordmark in a loop and a gooey SVG filter (blur,
//   then a hard alpha threshold) melts them together; pointing at the word
//   turns the melt up.
// Both animate one transform or a few SVG attributes per frame, and stop
// entirely for prefers-reduced-motion.
import "./landing.css";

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
const restLook = { blobScale: 0.7, blur: 1.8, speed: 1, wobble: 3 };
// Above ~4.5 the blur eats the t's thin crossbar and Chrome draws seams there.
const hoverLook = { blobScale: 1.15, blur: 4.5, speed: 1.8, wobble: 10 };
const hoverInSeconds = 0.45;
const hoverOutSeconds = 0.9;

/** [time 0–1, x, y, radius] in the wordmark's 686 × 238 glyph box. */
type BlobKey = readonly [number, number, number, number];

/** A blob's closed path (its last key repeats the first) and its period. */
type BlobLoop = Readonly<{ keys: readonly BlobKey[]; seconds: number }>;

// Each loop goes back through a stroke with a small radius, so a blob never
// leaves a speck. The periods differ, so the three never repeat together.
const blobLoops: readonly BlobLoop[] = [
  {
    // Swells out of the P's shoulder, bridges over to the o and sinks into its top.
    keys: [[0, 200, 110, 4], [0.2, 150, 70, 10], [0.4, 175, 40, 20], [0.65, 235, 55, 18], [0.85, 250, 80, 8], [1, 200, 110, 4]],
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
];

const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;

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

function startLanding(): void {
  const ring = document.querySelector<HTMLElement>(".landing-ring");
  const wordmark = document.querySelector<HTMLElement>(".landing-wordmark");
  const goo = document.querySelector<SVGGElement>(".landing-goo");
  const blur = document.querySelector<SVGFEGaussianBlurElement>("#landing-goo-blur");
  const wobble = document.querySelector<SVGFEDisplacementMapElement>("#landing-goo feDisplacementMap");
  const blobs = [...document.querySelectorAll<SVGCircleElement>(".landing-blob")];
  if (!ring || !wordmark || !goo || !blur || !wobble) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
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
  // Where each blob is along its loop, 0–1.
  const blobPhases = blobLoops.map((_, index) => index / blobLoops.length);

  function drawMelt(dt: number) {
    const easing = hovering ? hoverInSeconds : hoverOutSeconds;
    hover += ((hovering ? 1 : 0) - hover) * (1 - Math.exp(-dt / easing));
    const speed = mix(restLook.speed, hoverLook.speed, hover);
    const blobScale = mix(restLook.blobScale, hoverLook.blobScale, hover);
    goo!.setAttribute("filter", "url(#landing-goo)");
    blur!.setAttribute("stdDeviation", mix(restLook.blur, hoverLook.blur, hover).toFixed(2));
    wobble!.setAttribute("scale", mix(restLook.wobble, hoverLook.wobble, hover).toFixed(2));
    blobs.forEach((blob, index) => {
      const loop = blobLoops[index]!;
      blobPhases[index] = (blobPhases[index]! + (dt * speed) / loop.seconds) % 1;
      const [x, y, r] = sampleBlob(loop.keys, blobPhases[index]!);
      blob.setAttribute("cx", x.toFixed(1));
      blob.setAttribute("cy", y.toFixed(1));
      blob.setAttribute("r", (r * blobScale).toFixed(1));
    });
  }

  function clearMelt() {
    // Still: the plain SVG keeps its anti-aliased edges.
    goo!.removeAttribute("filter");
    for (const blob of blobs) blob.setAttribute("r", "0");
  }

  function tick(now: number) {
    const dt = lastFrameAt ? Math.min((now - lastFrameAt) / 1000, 0.05) : 0;
    lastFrameAt = now;

    ringAngle = (ringAngle + (ringDrift + ringBoost) * dt) % 360;
    ringBoost *= Math.exp(-dt / ringBoostDecaySeconds);
    ringDrift += (ringDriftDirection * ringDriftSpeed - ringDrift) * (1 - Math.exp(-dt / ringTurnaroundSeconds));
    ring!.style.transform = `rotate(${ringAngle.toFixed(3)}deg)`;

    drawMelt(dt);
    frame = requestAnimationFrame(tick);
  }

  /** `pixels` as a scroll would move the page: positive is down. */
  function spinRing(pixels: number) {
    if (!frame || pixels === 0) return;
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
  window.addEventListener("touchstart", (event) => (lastTouchY = event.touches[0]?.clientY ?? null), { passive: true });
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
  wordmark.addEventListener("pointerenter", () => (hovering = true));
  wordmark.addEventListener("pointerleave", () => (hovering = false));

  function play() {
    if (frame) return;
    lastFrameAt = 0;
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

  const followMotionSetting = () => (reducedMotion.matches ? stop() : play());
  reducedMotion.addEventListener("change", followMotionSetting);
  followMotionSetting();
}

startLanding();
