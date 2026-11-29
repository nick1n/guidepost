import { optimizePng } from "./png-export";

self.onmessage = async ({ data: png }: MessageEvent<Blob>) => {
  try {
    const bytes = new Uint8Array(await png.arrayBuffer());
    const optimized = optimizePng(bytes);
    self.postMessage(optimized === bytes ? png : new Blob([optimized], { type: png.type }));
  } catch {
    self.postMessage(png);
  }
};
