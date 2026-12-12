import { gunzipSync, strFromU8 } from "fflate";

export function unpackText(value) {
  return strFromU8(gunzipSync(Uint8Array.from(atob(value), (char) => char.charCodeAt(0))));
}
