"""从月度组阵胜率表生成观星问计可内置的数据。输入文件只读。"""
import argparse
import gzip
import hashlib
import json
import re
import tempfile
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

from openpyxl import load_workbook

HEADERS = ("先后手", "奇数位武将", "偶数位武将", "胜场", "总场", "胜率")
ORDERS = {"先手": 0, "后手": 1}
ROOT = Path(__file__).resolve().parent.parent
# 月表名与玩家核准的正式编号。普通曹植、界曹植保留各自的统计名。
PREFERRED_IDS = {
    "乐曹植": 1341, "伍孚": 1724, "张梁": 445, "张郃": 51,
    "荀勖": 1729, "蔡邕": 423, "谋胡烈": 1741,
}


def clean(value):
    return unicodedata.normalize("NFC", re.sub(r"<[^>]*>", "", str(value or ""))).strip()


def read_results(path):
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        for sheet in workbook.worksheets:
            cells = sheet.iter_rows(min_col=1, max_col=len(HEADERS), values_only=True)
            if tuple(next(cells, ())) == HEADERS:
                return read_rows(cells, sheet.title)
        raise ValueError("找不到包含六列标准表头的工作表")
    finally:
        workbook.close()


def read_rows(cells, title):
    results = []
    keys = set()
    for line, row in enumerate(cells, 2):
        if all(cell is None for cell in row):
            continue
        order, odd, even, wins, total, rate = row
        if (order not in ORDERS or not isinstance(odd, str) or
                not isinstance(even, str) or not clean(odd) or not clean(even)):
            raise ValueError(f"{title} 第 {line} 行阵容键无效")
        if (type(wins) is not int or type(total) is not int or not 0 <= wins <= total
                or total <= 0 or total > 0xFFFFFFFF or type(rate) not in (int, float)
                or not 0 <= rate <= 1 or abs(wins / total - rate) > 0.000050000001):
            raise ValueError(f"{title} 第 {line} 行胜场、总场或胜率无效")
        key = (ORDERS[order], clean(odd), clean(even))
        if key in keys:
            raise ValueError(f"{title} 第 {line} 行阵容键重复")
        keys.add(key)
        results.append((*key, wins, total))
    if not results:
        raise ValueError("胜率表没有数据行")
    return results


def read_config(path):
    with gzip.open(path, "rt", encoding="utf-8") as stream:
        source = json.load(stream)
    tables = source["tables"]
    generals = tables["GameGeneralConfig.sgs"]["GeneralConf"]
    items = {
        int(row["ItemID"]): row.get("ItemName")
        for row in tables["GameItemConfig.sgs"].get("ItemConf", [])
        if row.get("ItemID")
    }
    characters = {
        int(row["CharacterId"]): row.get("Name")
        for row in tables["GeneralCards.sgs"].get("Character", [])
        if row.get("CharacterId")
    }
    names = defaultdict(set)
    runtime_names = {}
    trials = set()
    ids = set()
    for row in generals:
        gid = int(row["GeneralID"])
        if gid <= 0:
            continue
        ids.add(gid)
        base = clean(row.get("GeneralName"))
        prefixes = row.get("NamePrefix") or []
        prefix = clean("".join(map(str, prefixes)) if isinstance(prefixes, list) else prefixes)
        full = prefix + base if base and prefix and not base.startswith(prefix) else base
        item_name = clean(items.get(int(row.get("GeneralItemId") or 0)))
        if gid in characters:
            runtime_names[gid] = (item_name or full, bool(item_name and 5 in (row.get("InRuleType") or [])), full)
            if base.endswith("·体验"):
                trials.add(gid)
        for name in (base, full, item_name,
                     clean(characters.get(gid))):
            if name:
                names[name].add(gid)
    modes = {}
    mode_config = tables.get("GameModeConfig.sgs", {})
    for table, name_field in (("ModeConf", "ModeName"), ("ModeClientConf", "ModeName"),
                              ("ModeActivityConf", "ActivityName")):
        for row in mode_config.get(table, []):
            label = clean(row.get(name_field))
            if re.search(r"2v2|欢乐成双", label, re.I) and row.get("ModeID"):
                modes[int(row["ModeID"])] = label
    return source["hash"], names, ids, modes, runtime_names, trials


def resolve_playable(names, candidates, runtime_names, trials, by_id):
    """保留已有归属。只在月表同名、可用于 2v2 的未占用编号中消歧。"""
    reserved_names = {label for labels in by_id.values() for label in labels}
    available = defaultdict(set)
    for gid, (label, playable, _) in runtime_names.items():
        if (playable and label in names and label not in reserved_names
                and gid in candidates[label] and gid not in by_id):
            available[label].add(gid)
    matches = {}
    for label, ids in available.items():
        # “·体验”来自配置原名。道具显示名常把这个后缀去掉。
        choices = ids - trials if len(ids) > 1 else ids
        if label in PREFERRED_IDS:
            preferred = PREFERRED_IDS[label]
            if preferred in choices:
                matches[label] = [preferred]
        elif len(choices) == 1 or (choices and all(runtime_names[i][2] == label for i in choices)):
            # 多个编号只有在道具名、带前缀的配置原名都与月表名一致时才共用一行。
            matches[label] = sorted(choices)
    return matches


def json_bytes(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()


def atomic_write(path, content):
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=path.name + ".", delete=False) as f:
        temporary = Path(f.name)
    try:
        temporary.write_bytes(content)
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)


def make_month(path, sheet_month, snapshot, alias_file):
    raw = read_results(path)
    names = sorted({name for _, odd, even, _, _ in raw for name in (odd, even)})
    name_index = {name: index for index, name in enumerate(names)}
    config_hash, candidates, public_ids, modes, runtime_names, trials = read_config(snapshot)
    overrides = json.loads(alias_file.read_text(encoding="utf-8")) if alias_file else {}
    if not isinstance(overrides, dict):
        raise ValueError("审阅别名必须是以月表武将名为键的 JSON 对象")
    by_id = defaultdict(set)
    lookup_status = {}
    review = []
    uses = Counter(name for _, odd, even, _, _ in raw for name in (odd, even))
    for label in overrides:
        if label not in name_index:
            raise ValueError(f"审阅别名不在本月表中：{label}")
    for label in names:
        ids = sorted(candidates[label])
        approved = overrides.get(label)
        if label in overrides:
            if (not isinstance(approved, list) or not approved or
                    any(type(gid) is not int or gid not in public_ids for gid in approved) or
                    len(set(approved)) != len(approved)):
                raise ValueError(f"审阅别名包含未知配置 ID：{label}")
        assigned = approved if approved is not None else ids if len(ids) == 1 else []
        status = "reviewed" if approved is not None else "unique" if assigned else "ambiguous" if ids else "unmatched"
        lookup_status[label] = status
        if len(ids) != 1:
            review.append({"name": label, "candidateIds": ids, "resolvedIds": assigned,
                           "mentions": uses[label], "status": status})
        for gid in assigned:
            by_id[gid].add(label)
    # A single ID that matches multiple workbook labels also needs an explicit decision.
    conflict_ids = {gid for gid, labels in by_id.items() if len(labels) > 1}
    if any(gid in conflict_ids for values in overrides.values() if values for gid in values):
        raise ValueError("审阅别名将同一 ID 分配给了多个统计名")
    conflicts = [{"id": gid, "names": sorted(by_id[gid])} for gid in sorted(conflict_ids)]
    safe_id_map = {gid: name_index[next(iter(labels))] for gid, labels in sorted(by_id.items())
                   if gid not in conflict_ids}
    matches = resolve_playable(name_index, candidates, runtime_names, trials, by_id)
    runtime_id_map = {gid: name_index[label] for label, ids in matches.items() for gid in ids}
    unresolved = [row for row in review if row["name"] not in matches and not row["resolvedIds"]]
    rows = sorted((order, name_index[odd], name_index[even], wins, total)
                  for order, odd, even, wins, total in raw)
    data = gzip.compress(json_bytes({"schema": 1, "rows": rows}), compresslevel=9, mtime=0)
    checksum = hashlib.sha256(data).hexdigest()
    manifest = {
        "schema": 1,
        "month": sheet_month,
        "workbookSha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "configSha256": config_hash,
        "payload": f"lineups-{sheet_month}-{checksum[:12]}.json.gz",
        "payloadSha256": checksum,
        "rows": len(rows),
        "wins": sum(row[3] for row in rows),
        "matches": sum(row[4] for row in rows),
        "over50": sum(row[4] > 50 for row in rows),
        "gzipBytes": len(data),
        "nameStatus": dict(sorted(Counter(lookup_status.values()).items())),
        "names": names,
        "idToNameIndex": {**safe_id_map, **runtime_id_map},
        "runtimeCharacters": {gid: [gid, label or None] for gid, (label, _, _) in runtime_names.items()},
        "runtimeResolved": len(matches),
        "publicGeneralIds": sorted(public_ids),
        "publicGeneralNames": sorted(set(candidates) | set(names)),
        "modes": modes,
    }
    return manifest, data, {"month": sheet_month, "unresolvedNames": unresolved, "conflictingIds": conflicts,
                            "runtimePlayableMatches": {gid: names[index] for gid, index in sorted(runtime_id_map.items())}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--month", required=True, help="形如 2026-11")
    parser.add_argument("--snapshot", required=True, type=Path, help="公开配置快照 .json.gz")
    parser.add_argument("--aliases", type=Path, help="已审阅的统计武将名到 GeneralID 数组映射")
    args = parser.parse_args()
    if not re.fullmatch(r"\d{4}-(?:0[1-9]|1[0-2])", args.month):
        parser.error("月份须为 YYYY-MM")
    manifest, compressed, review = make_month(args.workbook, args.month, args.snapshot, args.aliases)
    target = ROOT / "assets" / "2v2"
    target.mkdir(parents=True, exist_ok=True)
    atomic_write(target / manifest["payload"], compressed)
    atomic_write(target / f"mapping-review-{args.month}.json", json_bytes(review) + b"\n")
    atomic_write(target / "manifest.json", json_bytes(manifest) + b"\n")
    print(json.dumps({key: manifest[key] for key in (
        "month", "rows", "wins", "matches", "over50", "gzipBytes", "nameStatus", "runtimeResolved", "payload",
    )}, ensure_ascii=False))


if __name__ == "__main__":
    main()
