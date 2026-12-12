import { unzipSync, gunzipSync, gzipSync, strFromU8, strToU8 } from "fflate";
import CtrUtil from "../vendor/leper/CtrUtil.js";
import { SCHEMA, sha256, sourceKey, validateSnapshot } from "./core.mjs";
const MAX_ARCHIVE = 40 * 1024 * 1024,
  MAX_ENTRY = 40 * 1024 * 1024,
  MAX_TOTAL = 180 * 1024 * 1024;
let initPromise;
export function createDecryptor(wasm) {
  initPromise ||= CtrUtil.Init(wasm).catch((e) => {
    initPromise = null;
    throw e;
  });
  return initPromise.then(() => (bytes) => {
    const exact = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    );
    return Uint8Array.from(CtrUtil.Ctr.Ofb_Dec(exact));
  });
}
function gunzipBounded(bytes, max = MAX_ENTRY) {
  if (bytes.length < 18) throw new Error("GZIP 文件不完整");
  const n = new DataView(
    bytes.buffer,
    bytes.byteOffset + bytes.length - 4,
    4,
  ).getUint32(0, true);
  if (n > max) throw new Error("解压后大小超出限制");
  return gunzipSync(bytes);
}
export async function decodeArchive(
  bytes,
  {
    source,
    version = "",
    decrypt,
    capturedAt = new Date().toISOString(),
    onProgress = () => {},
  },
) {
  sourceKey(source);
  if (bytes.length > MAX_ARCHIVE) throw new Error("配置包超过 40 MB 限制");
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b)
    throw new Error("响应不是 ZIP 配置包，可能是登录页或 CDN 错误页");
  let outerSize = 0;
  const archive = unzipSync(bytes, {
    filter: (entry) => {
      if (!/\.sgs$/i.test(entry.name)) return false;
      outerSize += entry.originalSize;
      if (entry.originalSize > MAX_ENTRY || outerSize > MAX_TOTAL)
        throw new Error("配置包解压大小超出限制");
      return true;
    },
  });
  const tables = Object.create(null),
    failures = [],
    entries = Object.entries(archive);
  let total = 0;
  for (let i = 0; i < entries.length; i++) {
    const [path, encrypted] = entries[i],
      name = path.split("/").pop();
    try {
      if (Object.prototype.hasOwnProperty.call(tables, name))
        throw new Error("配置文件名重复");
      let plain = encrypted;
      const first = strFromU8(encrypted.subarray(0, 32)).trimStart();
      if (!first.startsWith("{") && !first.startsWith("[")) {
        if (encrypted[0] !== 31 || encrypted[1] !== 139) {
          if (!decrypt) throw new Error("未提供配置解码器");
          plain = await decrypt(encrypted);
        }
        if (plain[0] !== 31 || plain[1] !== 139)
          throw new Error("解码结果不是 GZIP；游戏资源格式可能已变化");
        plain = gunzipBounded(plain);
      }
      total += plain.length;
      if (total > MAX_TOTAL) throw new Error("配置文本总量超出限制");
      const doc = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(plain),
      );
      if (!doc || typeof doc !== "object")
        throw new Error("配置内容不是 JSON 对象");
      tables[name] = doc;
    } catch (e) {
      failures.push(name + ": " + e.message);
    }
    onProgress({ done: i + 1, total: entries.length, file: name });
    if (i % 8 === 7) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  if (failures.length)
    throw new Error(
      `解析失败 ${failures.length} 个文件，本次不更新基线：\n` +
        failures.join("\n"),
    );
  for (const name of [
    "GameGeneralConfig.sgs",
    "GameItemConfig.sgs",
    "Skills.sgs",
  ])
    if (!tables[name])
      throw new Error("缺少必要配置 " + name + "，本次不更新基线");
  if (
    !Array.isArray(tables["GameGeneralConfig.sgs"].GeneralConf) ||
    !tables["GameGeneralConfig.sgs"].GeneralConf.length ||
    !Array.isArray(tables["Skills.sgs"].SpellDesc) ||
    !tables["Skills.sgs"].SpellDesc.length ||
    !Object.values(tables["GameItemConfig.sgs"]).some(
      (rows) => Array.isArray(rows) && rows.some((r) => r?.ItemID),
    )
  )
    throw new Error("必要配置的表结构为空或已改变，本次不更新基线");
  return {
    schema: SCHEMA,
    source: sourceKey(source),
    version: String(version),
    capturedAt,
    hash: await sha256(bytes),
    tables,
  };
}
export function packSnapshot(snapshot) {
  return gzipSync(strToU8(JSON.stringify(snapshot)), { level: 6 });
}
export function unpackSnapshot(bytes) {
  if (bytes.length > MAX_ARCHIVE) throw new Error("快照文件过大");
  return validateSnapshot(
    JSON.parse(
      strFromU8(
        bytes[0] === 31 && bytes[1] === 139
          ? gunzipBounded(bytes, MAX_TOTAL)
          : bytes,
      ),
    ),
  );
}
export async function fetchArchive(
  url,
  { fetcher = globalThis.fetch, timeout = 60000, signal } = {},
) {
  sourceKey(url);
  const target = new URL(url);
  target.searchParams.set("_yjcm_stargazer", String(Date.now()));
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), timeout);
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  else signal?.addEventListener("abort", cancel, { once: true });
  try {
    const response = await fetcher(target.href, {
      signal: controller.signal,
      cache: "no-store",
      credentials: "omit",
    });
    if (!response.ok) throw new Error(`配置下载 HTTP ${response.status}`);
    if (Number(response.headers.get("content-length")) > MAX_ARCHIVE)
      throw new Error("配置包超过大小限制");
    const reader = response.body.getReader(),
      chunks = [];
    let n = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > MAX_ARCHIVE) {
        await reader.cancel();
        throw new Error("配置包超过大小限制");
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(n);
    let at = 0;
    for (const b of chunks) {
      bytes.set(b, at);
      at += b.length;
    }
    return bytes;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
