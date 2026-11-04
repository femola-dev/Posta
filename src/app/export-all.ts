// Export all slides (panel footer): every slide, in order, through the same
// export as Export PNG / Export MP4 (and so the same renderSlide) — a video
// for slides with a clip, an image for the rest — saved as one zip of
// posta-01.png, posta-02.mp4, … It runs as one export job: the footer shows
// "Slide 2 of 5" and a Cancel button, and nothing is saved when cancelled.

import { downloadToolcraftArtifact } from "@/toolcraft/runtime/export/artifact-download";
import { ToolcraftArtifactExportError } from "@/toolcraft/runtime/export/export-error";
import type { ToolcraftPanelActionContext } from "@/toolcraft/runtime/react/controls-panel/actions/controls-panel-actions";
import type { ToolcraftState } from "@/toolcraft/runtime/state/types";

import { planSlideExports, valuesForSlide, zipFiles, type ZipEntry } from "../posta/export-all";
import type { PostaMediaAsset } from "../posta/slide-model";

export const exportAllZipName = "posta-slides";

function failureMessage(error: unknown): string {
  if (error instanceof Error && "feedback" in error) {
    const feedback = (error as { feedback?: { message?: unknown } }).feedback;
    if (typeof feedback?.message === "string") return feedback.message;
  }
  return error instanceof Error && error.message ? error.message : "Try the export again.";
}

/** The Export all slides footer action. */
export async function exportAllSlides(context: ToolcraftPanelActionContext): Promise<void> {
  const state = context.state;
  const plan = planSlideExports(state.values, state.mediaAssets as readonly PostaMediaAsset[]);
  const job = context.exportArtifacts(async (session) => {
    const entries: ZipEntry[] = [];
    for (const [index, item] of plan.entries()) {
      const detail = `Slide ${index + 1} of ${plan.length}`;
      const share = (progress: number) => session.reportProgress((index + progress * 0.95) / plan.length, detail);
      share(0);
      try {
        const slideState: ToolcraftState = { ...state, values: valuesForSlide(state.values, item.slide.id) };
        const role = item.kind === "video" ? "export-video" : "export-image";
        const { blob, extension } = await session.renderArtifact(role, slideState, share);
        entries.push({ bytes: new Uint8Array(await blob.arrayBuffer()), name: `${item.baseFileName}${extension}` });
      } catch (error) {
        if (session.signal.aborted) throw error;
        // Say which slide failed, keeping the export's own reason.
        throw new ToolcraftArtifactExportError(
          { code: "export-all-failed", message: `Slide ${index + 1} couldn't be exported. ${failureMessage(error)}` },
          { cause: error },
        );
      }
      session.signal.throwIfAborted();
    }
    session.reportProgress(0.97, "Zipping");
    const zip = await zipFiles(entries);
    session.signal.throwIfAborted();
    downloadToolcraftArtifact({
      blob: new Blob([zip as BlobPart], { type: "application/zip" }),
      extension: ".zip",
      rawBaseFileName: exportAllZipName,
    });
    session.reportProgress(1);
  });
  if (!job) {
    context.reportFeedback({ code: "export-busy", message: "An export is already in progress." });
    return;
  }
  await job;
}
