import { gunzipSync } from "fflate";
import manifest from "../../assets/2v2/manifest.json" with { type: "json" };
import compressed from "stargazer-lineup-data";
import { createLineupIndex } from "./recommend.mjs";
import { decodeRows } from "./row-codec.mjs";

let recommend;
function loadIndex() {
  const bytes = Uint8Array.from(atob(compressed), (char) => char.charCodeAt(0));
  if (manifest.schema !== 1)
    throw new Error("胜率数据格式不受支持");
  return createLineupIndex(
    manifest,
    decodeRows(gunzipSync(bytes), manifest.names.length, manifest.rows),
  );
}

self.onmessage = ({ data: { id, query } }) => {
  try {
    recommend ??= loadIndex();
    self.postMessage({ id, result: recommend(query) });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
