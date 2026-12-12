import { createHash, createPrivateKey, createPublicKey, sign } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { PRODUCT, RELEASE_LIMIT, validRelease, validateConfig } from "../src/updates/release.mjs";

const [configPath, keyPath, keyId, packagePath, outputPath, ...channelIds] = process.argv.slice(2);
if (!outputPath || !channelIds.length) {
  console.error("用法: node scripts/sign-release.mjs <渠道.json> <离线私钥.pem> <keyId> <安装包.user.js> <release.json> <渠道ID...>");
  process.exit(1);
}
const config = validateConfig(JSON.parse(await readFile(configPath, "utf8")));
if (channelIds.some((id) => !config.channels.some((channel) => channel.id === id)))
  throw new Error("该渠道未在发布配置中登记");
const privateKey = createPrivateKey(await readFile(keyPath));
const publicKey = createPublicKey(privateKey).export({ type: "spki", format: "der" }).toString("base64url");
if (privateKey.asymmetricKeyDetails?.namedCurve !== "prime256v1" ||
    !Object.hasOwn(config.publicKeys, keyId) || config.publicKeys[keyId] !== publicKey)
  throw new Error("私钥与渠道配置中的 P-256 公钥不匹配");
const script = await readFile(packagePath);
const configHash = createHash("sha256").update(JSON.stringify(config)).digest("hex");
if (!script.subarray(0, 16384).toString("utf8").split(/\r?\n/).includes("// Update configuration SHA-256: " + configHash))
  throw new Error("安装包与签发配置不一致，请按该配置重新构建");
const meta = script.toString("utf8").match(/^\/\/ ==UserScript==\r?\n[\s\S]*?^\/\/ ==\/UserScript==$/m)?.[0];
const header = (field) => meta?.match(new RegExp("^// @" + field + "[ \t]+([^\\r\\n]+)$", "m"))?.[1].trim();
if (header("namespace") !== "local.yjcm.stargazer" || header("name") !== "观星问计" ||
    header("updateURL") !== config.native?.updateUrl ||
    header("downloadURL") !== config.native?.downloadUrl)
  throw new Error("安装包标识或原生更新地址与发布配置不符");
const release = {
  schema: 1, product: PRODUCT, track: "stable", version: header("version"),
  size: script.length, sha256: createHash("sha256").update(script).digest("hex"),
  publishedAt: new Date().toISOString(), channels: channelIds,
};
if (!validRelease(release)) throw new Error("要签发的版本消息无效");
const payload = Buffer.from(JSON.stringify(release));
const signature = sign("sha256", payload, { key: privateKey, dsaEncoding: "ieee-p1363" });
const output = JSON.stringify({
  keyId, payload: payload.toString("base64url"), signature: signature.toString("base64url"),
}) + "\n";
if (Buffer.byteLength(output) > RELEASE_LIMIT) throw new Error("签名消息超出体积限制");
await writeFile(outputPath, output, { flag: "wx" });
