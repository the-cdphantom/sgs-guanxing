import { configFetcher, fetchAnnouncementText } from "./transport.mjs";
import { trustedConfig } from "./platform.mjs";
import { JSDOM } from "jsdom";
import { fetchOfficial, selectOfficialCache } from "./official.mjs";
import officialCache from "./official-cache.json" with { type: "json" };
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  createDecryptor,
  decodeArchive,
  fetchArchive,
  packSnapshot,
  unpackSnapshot,
} from "./archive.mjs";
import {
  buildReport,
  DEFAULT_URL,
  reportMarkdown,
  sourceKey,
  sha256,
} from "./core.mjs";
import { reportHTML } from "./report.mjs";
const root = fileURLToPath(new URL("../", import.meta.url));
const { values: opts } = parseArgs({
  options: {
    url: { type: "string", default: DEFAULT_URL },
    file: { type: "string" },
    baseline: { type: "string" },
    watch: { type: "boolean", default: false },
    interval: { type: "string", default: "30" },
    help: { type: "boolean", default: false },
  },
});
if (opts.help) {
  console.log(
    "npm run scan -- [--url 地址] [--file Config.sgs] [--baseline 快照.json.gz]\nnpm run watch -- --interval 30\n按官网当期和结束后的下期窗口筛选，轮询间隔为分钟。来源分开保存；首次只建立基线。",
  );
  process.exit(0);
}
const minutes = Number(opts.interval);
if (!Number.isFinite(minutes) || minutes < 5)
  throw new Error("间隔至少 5 分钟");
const publicConfig = trustedConfig(opts.url);
if (!publicConfig) throw new Error("请填写可信的公开 Config.sgs 地址");
const source = sourceKey(publicConfig),
  sourceId = (await sha256(new TextEncoder().encode(source))).slice(0, 16);
const dataDir = path.join(root, "data", "snapshots", sourceId),
  reportDir = path.join(root, "reports");
const downloadDir = path.join(root, "data", "downloads", sourceId);
await Promise.all(
  [dataDir, reportDir, downloadDir].map((p) =>
    fs.mkdir(p, { recursive: true }),
  ),
);
const latestPath = path.join(dataDir, "latest.json"),
  lockPath = path.join(dataDir, "scan.lock");
const decrypt = await createDecryptor(
  await fs.readFile(path.join(root, "vendor/leper/decrypt.wasm")),
);
async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}
async function atomic(file, bytes) {
  const tmp = file + ".tmp-" + process.pid;
  await fs.writeFile(tmp, bytes);
  await fs.rename(tmp, file);
}
async function lock() {
  try {
    const fd = await fs.open(lockPath, "wx");
    await fd.writeFile(String(process.pid));
    return fd;
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    const pid = Number(await fs.readFile(lockPath, "utf8"));
    let active = true;
    try {
      process.kill(pid, 0);
    } catch (err) {
      if (err.code === "ESRCH") active = false;
    }
    if (active) throw new Error("该来源已有检测进程在运行");
    await fs.unlink(lockPath);
    const fd = await fs.open(lockPath, "wx");
    await fd.writeFile(String(process.pid));
    return fd;
  }
}
async function scan() {
  const fd = await lock();
  try {
    const latest = await readJson(latestPath);
    const previous = opts.baseline
      ? unpackSnapshot(await fs.readFile(path.resolve(opts.baseline)))
      : latest
        ? unpackSnapshot(await fs.readFile(path.join(dataDir, latest.snapshot)))
        : null;
    console.log("正在读取配置：" + (opts.file || source));
    const bytes = opts.file
      ? new Uint8Array(await fs.readFile(path.resolve(opts.file)))
      : await fetchArchive(publicConfig, {
          fetcher: configFetcher({ fetcher: fetch }),
        });
    const current = await decodeArchive(bytes, { source, decrypt });
    let official = selectOfficialCache(
        officialCache,
        await readJson(path.join(root, "data/official/latest.json")),
      ),
      officialWarning = "";
    if (opts.file) {
      officialWarning = "离线文件检测，使用已保存公告。";
    } else {
      try {
        official = await fetchOfficial(
          (html) => new JSDOM(html).window.document,
          (url) => fetchAnnouncementText(url, { fetcher: fetch }),
          Date.now(), official,
        );
        await fs.mkdir(path.join(root, "data/official"), { recursive: true });
        await atomic(
          path.join(root, "data/official/latest.json"),
          JSON.stringify(official, null, 2),
        );
      } catch (error) {
        officialWarning = "官网更新失败，使用缓存公告：" + error.message;
      }
    }
    const report = buildReport(previous, current, {
      official,
      officialWarning,
    });
    const stamp = current.capturedAt.replace(/[:.]/g, "-"),
      base = stamp + "-" + current.hash.slice(0, 12);
    const changed = !latest || latest.hash !== current.hash;
    const snapshot = changed ? base + ".json.gz" : latest.snapshot;
    const reportBase = path.join(
      reportDir,
      changed || opts.baseline ? base : "current-" + sourceId,
    );
    if (changed) {
      await atomic(path.join(downloadDir, current.hash + ".sgs"), bytes);
      await atomic(path.join(dataDir, snapshot), packSnapshot(current));
    }
    // All artifacts succeed before the single baseline pointer is committed.
    await atomic(reportBase + ".json", JSON.stringify(report, null, 2));
    await atomic(reportBase + ".md", reportMarkdown(report));
    await atomic(reportBase + ".html", reportHTML(report));
    await atomic(
      latestPath,
      JSON.stringify(
        {
          snapshot,
          hash: current.hash,
          report: path.basename(reportBase),
          source,
          capturedAt: changed ? current.capturedAt : latest.capturedAt,
          checkedAt: current.capturedAt,
        },
        null,
        2,
      ),
    );
    await atomic(path.join(reportDir, "最新报告.html"), reportHTML(report));
    await atomic(path.join(reportDir, "最新报告.md"), reportMarkdown(report));
    console.log(
      JSON.stringify(
        {
          files: report.files,
          baseline: report.baseline,
          ...report.counts,
          upcoming: report.upcoming.length,
          ongoing: report.ongoing.length,
          newGenerals: report.newGenerals.length,
          report: reportBase + ".html",
          snapshot: path.join(dataDir, snapshot),
        },
        null,
        2,
      ),
    );
  } finally {
    await fd.close();
    await fs.unlink(lockPath);
  }
}
do {
  try {
    await scan();
  } catch (e) {
    console.error("检测失败，已有基线保留：" + e.message);
    if (!opts.watch) process.exitCode = 1;
  }
  if (opts.watch) {
    console.log(`下次检测约在 ${minutes} 分钟后，Ctrl+C 停止。`);
    await new Promise((r) => setTimeout(r, minutes * 60000));
  }
} while (opts.watch);
