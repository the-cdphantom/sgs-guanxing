import { gunzipSync, strFromU8 } from "fflate";
import { base64Bytes } from "./base64.mjs";

export function unpackText(value) {
  return strFromU8(gunzipSync(base64Bytes(value)));
}
