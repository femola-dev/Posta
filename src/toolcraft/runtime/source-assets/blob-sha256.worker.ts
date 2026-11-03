import { bytesToHex, createSha256 } from "./sha256";

const hash = createSha256();
self.onmessage = ({ data }: MessageEvent<{ chunk: ArrayBuffer; final: boolean }>) => {
  try {
    hash.update(new Uint8Array(data.chunk));
    self.postMessage(data.final ? { digest: bytesToHex(hash.digest()) } : { ready: true });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Couldn't read this file." });
  }
};
