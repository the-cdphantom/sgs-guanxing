import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { createDecryptor, decodeArchive, fetchArchive } from "./archive.mjs";
import { SCHEMA, validateSnapshot } from "./core.mjs";
import { trustedConfig } from "./platform.mjs";

const MONITORING_SCHEMA = 1;
const wasmPath = new URL("../vendor/leper/decrypt.wasm", import.meta.url);

export async function fetchMonitoringSnapshot(
  source,
  { timeout = 60000 } = {},
) {
  const url = trustedConfig(source);
  if (!url) throw new Error("观星配置地址不受支持");
  const bytes = await fetchArchive(url, { timeout });
  const snapshot = await decodeArchive(bytes, {
    source: url,
    decrypt: await createDecryptor(await readFile(wasmPath)),
  });
  // Keep the video workflow's snapshot format separate from browser backups.
  return { ...snapshot, schema: MONITORING_SCHEMA };
}

export async function readMonitoringSnapshot(file) {
  const snapshot = JSON.parse(
    gunzipSync(await readFile(file), { maxOutputLength: 180 * 1024 * 1024 }),
  );
  if (snapshot?.schema !== MONITORING_SCHEMA && snapshot?.schema !== SCHEMA)
    throw new Error("观星快照格式不受支持");
  validateSnapshot({ ...snapshot, schema: SCHEMA });
  return snapshot;
}
