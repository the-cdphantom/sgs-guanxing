import { createDecryptor, decodeArchive, unpackSnapshot } from "./archive.mjs";
import { buildReport, sha256, sourceKey } from "./core.mjs";
import { prepareCommit, unpack } from "./storage.mjs";
import { buildDrawCatalog } from "./draw-ledger/catalog.mjs";

export async function compute(type, data, { wasm, progress = () => {} } = {}) {
  if (type === "unpack") return unpack(data.bytes);
  if (type === "draw-catalog") {
    // A blocked worker or unavailable WASM is not a bad configuration source.
    const decrypt = data.packed ? null : await createDecryptor(wasm);
    try {
      const snapshot = data.packed
        ? unpack(data.bytes)
        : await decodeArchive(data.bytes, { source: data.key, decrypt });
      const catalog = buildDrawCatalog(snapshot.tables);
      if (data.checkConfig && !Object.keys(catalog.items).length)
        return { invalidConfig: "配置中缺少道具名称" };
      return catalog;
    } catch (error) {
      if (data.checkConfig) return { invalidConfig: "抽卡配置无法解析" };
      throw error;
    }
  }
  if (type === "inspect") {
    const snapshot = unpackSnapshot(data.bytes);
    if (sourceKey(snapshot.source) !== data.key)
      throw new Error("快照来源与当前配置地址不符");
    return { capturedAt: snapshot.capturedAt };
  }
  const { old, official, officialWarning = "" } = data;
  if (type === "restore") {
    const saved = unpack(old.report);
    const report = buildReport(null, unpack(old.snapshot), {
      official,
      officialWarning: officialWarning || saved.officialWarning || "",
    });
    for (const key of [
      "configFallback",
      "diff",
      "counts",
      "newGenerals",
      "baseline",
      "previousAt",
    ])
      report[key] = saved[key];
    return report;
  }
  let current,
    unchanged = false;
  if (type === "scan") {
    unchanged = !!old && (await sha256(data.bytes)) === old.hash;
    if (unchanged) {
      progress({ message: "配置内容未变化，正在刷新活动时段…" });
      current = {
        ...unpack(old.snapshot),
        capturedAt: new Date().toISOString(),
      };
    } else {
      const decrypt = await createDecryptor(wasm);
      try {
        current = await decodeArchive(data.bytes, {
          source: data.key,
          decrypt,
          onProgress: progress,
        });
      } catch (error) {
        if (data.checkConfig) return { invalidConfig: "配置包损坏或缺少必要数据" };
        throw error;
      }
    }
  } else if (type === "import") {
    current = unpackSnapshot(data.bytes);
    if (sourceKey(current.source) !== data.key)
      throw new Error("快照来源与当前配置地址不符");
  } else throw new Error("未知后台任务");
  const previous = type === "scan" && old && !unchanged ? unpack(old.snapshot) : null;
  let report;
  try {
    report = buildReport(previous, current, { official, officialWarning });
  } catch (error) {
    if (data.checkConfig && error instanceof TypeError)
      return { invalidConfig: "配置表格式无法识别" };
    throw error;
  }
  if (data.checkConfig && !report.hasSchedule)
    return { invalidConfig: "配置中缺少可识别的活动时间表" };
  report.configFallback = !!data.configFallback;
  if (unchanged) {
    report.baseline = false;
    report.diff.baseline = false;
    report.previousAt = old.at;
  }
  return { report, prepared: prepareCommit(current, report, old), unchanged };
}
