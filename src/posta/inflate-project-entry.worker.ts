import { inflateEntrySlices } from "./inflate-project-entry";

self.onmessage = ({ data }: MessageEvent<{ blob: Blob; limit: number }>) => {
  void inflateEntrySlices(data.blob, data.limit).then(
    (blob) => self.postMessage({ blob }),
    (error: unknown) => self.postMessage({ error: error instanceof Error ? error.message : "Couldn't expand the file." }),
  );
};
