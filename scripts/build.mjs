import { build } from "esbuild";
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { gzipSync, gunzipSync } from "node:zlib";
import metadata from "../package.json" with { type: "json" };
import releaseChannels from "../release-channels.json" with { type: "json" };
import lineups from "../assets/2v2/manifest.json" with { type: "json" };
import { encodeRows, decodeRows } from "../src/two-v-two/row-codec.mjs";
import { validVersion, validateConfig } from "../src/updates/release.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const target = ["chrome89", "firefox115"];
const configPath = process.env.STARGAZER_UPDATE_CONFIG;
const updateConfig = validateConfig(
  configPath === "off" ? {} : configPath ? JSON.parse(await fs.readFile(configPath, "utf8")) : releaseChannels,
);
const updateConfigHash = createHash("sha256").update(JSON.stringify(updateConfig)).digest("hex");
if (!validVersion(metadata.version)) throw new Error("项目版本号无效");
const fflateLicense = await fs.readFile(
  new URL("../node_modules/fflate/LICENSE", import.meta.url),
  "utf8",
);
const notice = [
  "Third-party notices",
  "Leper (Byte.js, CtrUtil.js, decrypt.wasm) — GPL v3",
  "Source: https://github.com/llsccm/Leper",
  "CtrUtil.Init adapted to accept WASM bytes, return a Promise and propagate errors.",
  "Browser build omits Node fs. See vendor/leper/LICENSE in the corresponding source.",
  "",
  "fflate — https://github.com/101arrowz/fflate",
  fflateLicense.trimEnd(),
]
  .join("\n")
  .split(/\r?\n/)
  .map((line) => "// " + line)
  .join("\n");
const worker = await build({
  absWorkingDir: root,
  entryPoints: ["src/worker.mjs"],
  bundle: true,
  write: false,
  format: "iife",
  target,
  minify: true,
  loader: { ".wasm": "base64" },
  banner: { js: notice },
  legalComments: "inline",
});
const workerCode = worker.outputFiles[0].text;
if (!/^lineups-\d{4}-\d{2}-[a-f0-9]{12}\.json\.gz$/.test(lineups.payload))
  throw new Error("2v2 胜率数据文件名无效");
const payload = await fs.readFile(
  new URL("../assets/2v2/" + lineups.payload, import.meta.url),
);
if (
  createHash("sha256").update(payload).digest("hex") !== lineups.payloadSha256
)
  throw new Error("2v2 胜率数据与清单哈希不符");
const { schema, rows } = JSON.parse(gunzipSync(payload));
const packedRows = encodeRows(rows, lineups.names.length);
if (schema !== 1 || JSON.stringify(decodeRows(packedRows, lineups.names.length, lineups.rows)) !== JSON.stringify(rows))
  throw new Error("胜率数据无损压缩校验失败");
const lineupData = gzipSync(packedRows, { level: 9 });

function embeddedStrings(sources, official) {
  return {
    name: "embedded-stargazer-strings",
    setup(builder) {
      if (official) {
        builder.onResolve({ filter: /\/assets\/2v2\/manifest\.json$/ }, () =>
          ({ path: "lineups", namespace: "stargazer-cache" }));
        builder.onResolve({ filter: /^\.\.\/official-cache\.json$/ }, () =>
          ({ path: "official-cache", namespace: "stargazer-cache" }));
        builder.onLoad({ filter: /.*/, namespace: "stargazer-cache" }, ({ path }) => ({
          contents: 'import { unpackText } from "./src/embedded.mjs"; export default JSON.parse(unpackText(' +
            JSON.stringify(path === "lineups" ? compressed(JSON.stringify(lineups)) : official) + '));',
          loader: "js",
          resolveDir: root,
        }));
      }
      builder.onResolve(
        {
          filter: /^stargazer-(worker|lineup-worker|lineup-data|match-audio|updates)$/,
        },
        ({ path }) =>
          sources.has(path) ? { path, namespace: "stargazer-inline" } : null,
      );
      builder.onLoad(
        { filter: /.*/, namespace: "stargazer-inline" },
        ({ path }) => ({
          contents: "export default " + JSON.stringify(sources.get(path)),
          loader: "js",
        }),
      );
    },
  };
}

const lineupWorker = await build({
  absWorkingDir: root,
  entryPoints: ["src/two-v-two/worker.mjs"],
  bundle: true,
  write: false,
  format: "iife",
  target,
  minify: true,
  banner: { js: notice },
  legalComments: "inline",
  plugins: [
    embeddedStrings(
      new Map([["stargazer-lineup-data", lineupData.toString("base64")]]),
    ),
  ],
});
const audioEnabled = process.env.STARGAZER_NO_BUILTIN_AUDIO !== "1";
const matchAudio = audioEnabled ? Object.fromEntries(
  await Promise.all(
    ["friendly", "enemy", "loop"].map(async (slot) => {
      const bytes = await fs.readFile(
        new URL("../assets/match-audio/" + slot + ".ogg", import.meta.url),
      );
      return [slot, { type: "audio/ogg", base64: bytes.toString("base64") }];
    }),
  ),
) : {};
const meta = [
  "// ==UserScript==",
  "// @name         观星问计",
  "// @namespace    local.yjcm.stargazer",
  "// @version      " + metadata.version,
  "// @description  观星问计：一将成名活动配置、武将资料、斗地主图鉴与 2v2 组阵",
  "// @match        *://*.sanguosha.com/10/*",
  "// @match        *://*.sanguosha.com/x/*",
  "// @match        *://*.sanguosha.com/10th/*",
  "// @grant        GM_xmlhttpRequest",
  "// @grant        unsafeWindow",
  "// @connect      sanguosha.com",
  "// @connect      game.4399iw2.com",
  ...new Set(updateConfig.channels.map(({ manifestUrl }) =>
    "// @connect      " + new URL(manifestUrl).hostname)),
  ...(updateConfig.native ? [
    "// @updateURL    " + updateConfig.native.updateUrl,
    "// @downloadURL  " + updateConfig.native.downloadUrl,
  ] : []),
  "// @run-at       document-end",
  "// @license      GPL-3.0-only",
  "// ==/UserScript==",
].join("\n");
const compressed = (source) => gzipSync(source, { level: 9 }).toString("base64");
const official = await fs.readFile(new URL("../src/official-cache.json", import.meta.url));
await fs.mkdir(new URL("../dist/", import.meta.url), { recursive: true });
await fs.writeFile(
  new URL("../dist/compute.worker.js", import.meta.url),
  workerCode,
);
await build({
  absWorkingDir: root,
  entryPoints: ["src/entry/userscript.mjs"],
  outfile: "dist/yjcm-stargazer.user.js",
  define: {
    __COMMUNITY_IMAGE__: JSON.stringify("data:image/jpeg;base64," +
      await fs.readFile(new URL("../assets/community.jpg", import.meta.url), "base64")),
  },
  charset: "utf8",
  minifyIdentifiers: true,
  bundle: true,
  format: "iife",
  target,
  // This runs before static imports unpack the embedded tables. Never print
  // exception text, the page address or script-manager objects here.
  banner: { js: meta + "\n// Update configuration SHA-256: " + updateConfigHash + "\n" + notice +
    '\ntry { console.info("[观星问计] 01 已注入 ' + metadata.version + '"); } catch {}\ntry {' },
  footer: { js: '} catch { try { console.error("[观星问计] E01 初始化失败"); } catch {} }' },
  minifyWhitespace: true,
  minifySyntax: true,
  legalComments: "inline",
  plugins: [
    embeddedStrings(
      new Map([
        ["stargazer-worker", compressed(workerCode)],
        ["stargazer-lineup-worker", compressed(lineupWorker.outputFiles[0].text)],
        ["stargazer-match-audio", JSON.stringify(matchAudio)],
        ["stargazer-updates", JSON.stringify({ version: metadata.version, config: updateConfig })],
      ]),
      compressed(official),
    ),
  ],
});
await fs.writeFile(new URL("../dist/yjcm-stargazer.meta.js", import.meta.url), meta + "\n");
console.log("已构建 dist/yjcm-stargazer.user.js 与 .meta.js", {
  lineupBytes: lineupData.length,
  audioBytes: Object.values(matchAudio).reduce((sum, track) => sum + Buffer.from(track.base64, "base64").length, 0),
});
