import { compute } from "./compute.mjs";
import wasmBase64 from "../vendor/leper/decrypt.wasm";
self.onmessage = async ({ data: { type, data } }) => {
  try {
    const needsDecryptor =
      type === "scan" || (type === "draw-catalog" && !data?.packed);
    const result = await compute(type, data, {
      wasm: needsDecryptor
        ? Uint8Array.from(atob(wasmBase64), (c) => c.charCodeAt(0))
        : undefined,
      progress: (value) => self.postMessage({ progress: value }),
    });
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
