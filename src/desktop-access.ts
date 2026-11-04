export type DesktopAccessSignals = Readonly<{
  width: number;
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  mobile?: boolean;
  touchOnly: boolean;
}>;

/** CSS pixels, independent of device pixel ratio / Retina resolution. */
export function supportsDesktopApp(signals: DesktopAccessSignals): boolean {
  const mobileOrTablet =
    signals.mobile === true ||
    /Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle|PlayBook/i.test(signals.userAgent) ||
    (/Mac/i.test(signals.platform) && signals.maxTouchPoints > 1) ||
    signals.touchOnly;

  return signals.width >= 1024 && !mobileOrTablet;
}

/** Run before importing the router, React or any product/rendering modules. */
export function startDesktopApp(loadApp: () => Promise<unknown>): () => void {
  const touchInput = window.matchMedia("(hover: none) and (pointer: coarse)");
  const fineInput = window.matchMedia("(any-pointer: fine)");
  const notice = document.createElement("dialog");
  notice.id = "toolcraft-desktop-notice";
  notice.setAttribute("aria-label", "Desktop app required");
  notice.setAttribute("aria-describedby", "toolcraft-desktop-description");
  // Posta: a phone or small window used to get a bare black screen. Name
  // Posta, offer a way back to the landing page, and let people send the link
  // to their computer.
  notice.innerHTML = `
    <div class="toolcraft-desktop-message">
      <p class="posta-desktop-name">Posta</p>
      <p id="toolcraft-desktop-description" tabindex="-1" autofocus>The Posta editor needs a computer. Open this link on a desktop or laptop with a window at least 1024&nbsp;px wide.</p>
      <div class="posta-desktop-actions">
        <button type="button" data-posta-share-link>Copy link</button>
        <a href="/">Back to Posta</a>
      </div>
      <p class="posta-desktop-status" role="status" aria-live="polite"></p>
    </div>`;
  const shareButton = notice.querySelector<HTMLButtonElement>("[data-posta-share-link]")!;
  const shareStatus = notice.querySelector<HTMLElement>(".posta-desktop-status")!;
  const canShare = typeof navigator.share === "function";
  if (canShare) shareButton.textContent = "Share link";
  shareButton.addEventListener("click", () => {
    const url = window.location.href;
    if (canShare) {
      void navigator.share({ title: "Posta", text: "Open Posta on a computer", url }).catch(() => undefined);
      return;
    }
    void (navigator.clipboard?.writeText(url) ?? Promise.reject(new Error("No clipboard"))).then(
      () => { shareStatus.textContent = "Link copied. Open it on your computer."; },
      () => { shareStatus.textContent = url; },
    );
  });
  // The modal also blocks focus and interaction with portals outside #root.
  notice.addEventListener("cancel", (event) => event.preventDefault());
  document.body.append(notice);
  let started = false;
  let failed = false;
  let disposed = false;

  function blockAppShortcuts(event: KeyboardEvent) {
    if (notice.open) event.stopImmediatePropagation();
  }

  function update() {
    const browser = navigator as Navigator & { userAgentData?: { mobile: boolean } };
    const supported = supportsDesktopApp({
      width: window.innerWidth,
      userAgent: browser.userAgent,
      platform: browser.platform,
      maxTouchPoints: browser.maxTouchPoints,
      mobile: browser.userAgentData?.mobile,
      touchOnly: touchInput.matches && !fineInput.matches,
    });

    if (!supported || failed) {
      if (!notice.open) notice.showModal();
      return;
    }

    if (notice.open) notice.close();
    if (!started) {
      started = true;
      void loadApp().catch((error: unknown) => {
        if (disposed) return;
        failed = true;
        console.error("Unable to start Toolcraft app", error);
        notice.setAttribute("aria-label", "Unable to load the app");
        notice.querySelector("#toolcraft-desktop-description")!.textContent = "Unable to load the app. Please reload this page to try again.";
        update();
      });
    }
  }

  window.addEventListener("resize", update);
  window.addEventListener("keydown", blockAppShortcuts, true);
  window.addEventListener("keyup", blockAppShortcuts, true);
  touchInput.addEventListener("change", update);
  fineInput.addEventListener("change", update);
  update();

  return () => {
    disposed = true;
    window.removeEventListener("resize", update);
    window.removeEventListener("keydown", blockAppShortcuts, true);
    window.removeEventListener("keyup", blockAppShortcuts, true);
    touchInput.removeEventListener("change", update);
    fineInput.removeEventListener("change", update);
    notice.remove();
  };
}
