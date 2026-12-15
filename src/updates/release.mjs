import { base64Bytes } from "../base64.mjs";

export const RELEASE_LIMIT = 16 * 1024;
export const PRODUCT = "yjcm-stargazer";
const versionPattern = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
export const validVersion = (value) =>
  typeof value === "string" && versionPattern.test(value);

export function compareVersions(left, right) {
  if (!validVersion(left) || !validVersion(right)) throw new Error("版本号无效");
  const parts = right.split(".").map(Number);
  return left.split(".").map(Number).reduce((order, part, index) => order || part - parts[index], 0);
}

export function approvedUrl(value, suffix = "") {
  if (typeof value !== "string" || /[\s\\]/.test(value)) throw new Error("更新地址无效");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.port || url.username || url.password ||
      url.search || url.hash || url.href !== value || !url.pathname.endsWith(suffix))
    throw new Error("更新地址必须是固定的 HTTPS 地址");
  return url;
}

export function validateConfig(input = {}) {
  const { channels = [], publicKeys = {}, native = null } = input;
  if (!Array.isArray(channels) || channels.length > 2 || !publicKeys ||
      Object.getPrototypeOf(publicKeys) !== Object.prototype)
    throw new Error("更新渠道配置无效");
  const ids = new Set(), endpoints = new Set();
  const approvedChannels = channels.map(({ id, label, manifestUrl, installUrlTemplate, releasePageUrl }) => {
    if (typeof id !== "string" || !/^[a-z][a-z0-9-]{0,31}$/.test(id) || ids.has(id) ||
        typeof label !== "string" || !label.trim() || label.length > 40 ||
        typeof installUrlTemplate !== "string" ||
        installUrlTemplate.split("{version}").length !== 2 ||
        !installUrlTemplate.includes("/{version}/"))
      throw new Error("更新渠道编号、名称或安装路径无效");
    const url = approvedUrl(manifestUrl, "/release.json").href;
    if (endpoints.has(url)) throw new Error("更新渠道使用了相同的检查地址");
    approvedUrl(installUrlTemplate.replace("{version}", "0.0.0"), ".user.js");
    approvedUrl(releasePageUrl);
    ids.add(id);
    endpoints.add(url);
    return { id, label, manifestUrl, installUrlTemplate, releasePageUrl };
  });
  for (const [id, value] of Object.entries(publicKeys)) {
    if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(id) || typeof value !== "string" ||
        !/^[A-Za-z0-9_-]{100,200}$/.test(value))
      throw new Error("更新公钥配置无效");
  }
  if (channels.length && !Object.keys(publicKeys).length)
    throw new Error("更新渠道必须配置签名公钥");
  if (native !== null) {
    approvedUrl(native.updateUrl, ".meta.js");
    approvedUrl(native.downloadUrl, ".user.js");
  }
  return {
    channels: approvedChannels,
    publicKeys,
    native: native && { updateUrl: native.updateUrl, downloadUrl: native.downloadUrl },
  };
}

export function validRelease(value) {
  return value && value.schema === 1 && value.product === PRODUCT &&
    value.track === "stable" && validVersion(value.version) &&
    typeof value.sha256 === "string" && /^[a-f0-9]{64}$/.test(value.sha256) &&
    Number.isSafeInteger(value.size) && value.size > 0 &&
    typeof value.publishedAt === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.publishedAt) &&
    Number.isFinite(Date.parse(value.publishedAt)) &&
    Array.isArray(value.channels) && value.channels.length >= 1 && value.channels.length <= 2 &&
    value.channels.every((id) => typeof id === "string" && /^[a-z][a-z0-9-]{0,31}$/.test(id)) &&
    new Set(value.channels).size === value.channels.length;
}

function decodeBase64(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value))
    throw new Error("签名编码无效");
  return base64Bytes(value.replaceAll("-", "+").replaceAll("_", "/"));
}

export async function verifyRelease(text, keys, subtle) {
  if (typeof text !== "string" || new TextEncoder().encode(text).length > RELEASE_LIMIT)
    throw new Error("更新消息过大");
  const { keyId, payload, signature } = JSON.parse(text);
  if (typeof keyId !== "string" || !Object.hasOwn(keys, keyId))
    throw new Error("更新签名来源未知");
  const bytes = decodeBase64(payload);
  const signed = decodeBase64(signature);
  if (signed.length !== 64) throw new Error("更新签名无效");
  const key = await subtle.importKey(
    "spki", decodeBase64(keys[keyId]), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"],
  );
  if (!await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, signed, bytes))
    throw new Error("更新签名无效");
  const release = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!validRelease(release)) throw new Error("更新消息内容无效");
  return release;
}
