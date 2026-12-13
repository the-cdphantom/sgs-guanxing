import assert from "node:assert/strict";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import manifest from "../assets/2v2/manifest.json" with { type: "json" };
import { createLineupIndex } from "../src/two-v-two/recommend.mjs";

const data = JSON.parse(
  gunzipSync(
    readFileSync(new URL(`../assets/2v2/${manifest.payload}`, import.meta.url)),
  ),
);
const recommend = createLineupIndex(manifest, data.rows);

const idFor = (name) => {
  const index = manifest.names.indexOf(name);
  const entry = Object.entries(manifest.idToNameIndex).find(
    ([, value]) => value === index,
  );
  assert.ok(entry, `缺少已核实武将编号 ${name}`);
  return Number(entry[0]);
};
const cards = (names) => names.map((name) => ({ id: idFor(name) }));
const open = { state: "open", id: null };
const locked = (name) => ({ state: "locked", id: idFor(name) });
const self = cards(["戏志才", "张琪瑛", "吴范", "李婉"]);
const teammate = cards(["星曹仁", "威孙权", "诸葛均", "张嫙", "崔芷", "陈珪"]);
const query = {
  kind: "avatars",
  round: 8,
  revision: 14,
  order: "first",
  selfSeat: 4,
  teammateSeat: 1,
  self,
  teammate,
  locks: { self: open, teammate: open },
};
const find = (items, name) => items.find(({ id }) => id === idFor(name));

test("B 查表一次返回全框，保留每张头像至多三个搭档与样本状态", () => {
  const result = recommend({ ...query, self: [...self, { id: 987654 }] });
  assert.equal(result.mode, "both-open");
  assert.equal(result.round, 8);
  assert.equal(result.revision, 14);
  assert.equal(result.self.length, self.length + 1);
  assert.equal(result.teammate.length, teammate.length);
  const first = find(result.self, "张琪瑛").options[0];
  assert.equal(first.odd, "威孙权");
  assert.equal(first.even, "张琪瑛");
  assert.deepEqual([first.wins, first.total], [379, 656]);
  assert.ok(result.self.every(({ options }) => options.length <= 3));
  assert.equal(find(result.self, "李婉").status, "low-sample");
  assert.deepEqual(find(result.self, "李婉").options, []);
  assert.equal(result.self.at(-1).status, "unmapped");
  const low = find(recommend({ ...query, includeLow: true }).self, "李婉");
  assert.ok(
    low.options.length && low.options.every(({ total }) => total <= 50),
  );
});

test("C 支持任一方先锁及双方锁定，查询覆盖第二排候选", () => {
  const own = recommend({
    ...query,
    locks: { self: locked("戏志才"), teammate: open },
  });
  assert.equal(own.mode, "self-locked");
  assert.equal(own.self.length, 1);
  assert.equal(own.teammate.length, teammate.length);
  const cuizhi = find(own.teammate, "崔芷");
  assert.equal(cuizhi.status, "ready");
  assert.deepEqual(
    cuizhi.options.map(({ wins, total }) => [wins, total]),
    [[53, 138]],
  );
  assert.equal(find(own.teammate, "星曹仁").best, true);

  const ally = recommend({
    ...query,
    locks: { self: open, teammate: locked("星曹仁") },
  });
  assert.equal(ally.mode, "teammate-locked");
  assert.equal(ally.self.length, self.length);
  assert.equal(ally.teammate.length, 1);
  assert.equal(find(ally.self, "吴范").best, true);
  const both = recommend({
    ...query,
    locks: { self: locked("戏志才"), teammate: locked("星曹仁") },
  });
  assert.equal(both.mode, "both-locked");
  assert.deepEqual(both.self[0].options, both.teammate[0].options);
  assert.deepEqual(
    both.self[0].options.map(({ wins, total }) => [wins, total]),
    [[128, 234]],
  );
});

test("同名编号共用胜率，榜单与头像搭档去重，锁定时保留实际编号", () => {
  const calculate = createLineupIndex({
    rows: 3, names: ["丁奉", "乐进"],
    idToNameIndex: {1990:0, 2044:0, 1996:1, 2014:1},
  }, [[0,0,0,99,100], [0,0,1,70,100], [0,1,0,60,100]]);
  const pool = [1990,2044,1996,2014].map(id => ({id}));
  const frame = {...query, selfSeat:1, teammateSeat:4, self:pool, teammate:pool,
    locks:{self:open, teammate:open}, poolKind:"shared"};
  const both = calculate(frame);
  assert.deepEqual(both.topPairs.map(p=>[p.selfName,p.teammateName,p.wins,p.total]),
    [["丁奉","乐进",70,100]]);
  assert.equal(both.self.length, 4);
  for (const card of [...both.self,...both.teammate]) assert.equal(card.options.length, 1);
  const split = calculate({...frame,poolKind:"split"});
  assert.deepEqual(split.topPairs.map(p=>p.wins), [70,60]);
  const locked = calculate({...frame,locks:{self:{state:"locked",id:2044}, teammate:open}});
  assert.equal(locked.topPairs[0].selfId, 2044);
  assert.deepEqual(locked.teammate.map(c=>c.id), [1996,2014]);
  assert.ok(locked.teammate.every(c=>c.best));
  assert.equal(calculate({order:"first",odd:pool.slice(0,2),even:pool.slice(2)}).eligibleCount, 1);
});

test("后手按奇偶位查表并拒绝不匹配的座次和未核实锁定状态", () => {
  const swapped = {
    ...query,
    order: "second",
    selfSeat: 3,
    teammateSeat: 2,
    self: cards(["星曹仁"]),
    teammate: cards(["戏志才"]),
  };
  const result = recommend(swapped);
  assert.deepEqual(result.self[0].options, result.teammate[0].options);
  const match = result.self[0].options[0];
  assert.equal(match.odd, "星曹仁");
  assert.equal(match.even, "戏志才");
  assert.notEqual(match.total, 234);
  assert.throws(() => recommend({ ...query, order: "second" }), /座次/);
  assert.throws(
    () =>
      recommend({
        ...query,
        locks: { self: { state: "unresolved" }, teammate: open },
      }),
    /尚未确认/,
  );
});

test("中间榜单按月表中的全框原始胜率选前五，两侧编号和名字随座次对应", () => {
  const ownNames = new Map(
    self.map(({ id }) => [manifest.idToNameIndex[id], id]),
  );
  const allyNames = new Map(
    teammate.map(({ id }) => [manifest.idToNameIndex[id], id]),
  );
  const expected = data.rows
    .flatMap(([order, odd, even, wins, total]) => {
      if (
        order !== 0 ||
        total <= 50 ||
        !ownNames.has(even) ||
        !allyNames.has(odd)
      )
        return [];
      return [
        {
          selfId: ownNames.get(even),
          selfName: manifest.names[even],
          teammateId: allyNames.get(odd),
          teammateName: manifest.names[odd],
          wins,
          total,
          rate: wins / total,
        },
      ];
    })
    .sort((a, b) => b.rate - a.rate || b.total - a.total);
  assert.deepEqual(recommend(query).topPairs, expected.slice(0, 5));

  const own = recommend({
    ...query,
    locks: { self: locked("戏志才"), teammate: open },
  });
  assert.deepEqual(
    own.topPairs,
    expected.filter(({ selfName }) => selfName === "戏志才").slice(0, 5),
  );
  assert.ok(
    own.topPairs.some(
      ({ teammateName, wins, total }) =>
        teammateName === "崔芷" && wins === 53 && total === 138,
    ),
  );
  const ally = recommend({
    ...query,
    locks: { self: open, teammate: locked("星曹仁") },
  });
  assert.deepEqual(
    ally.topPairs,
    expected.filter(({ teammateName }) => teammateName === "星曹仁"),
  );
  const both = recommend({
    ...query,
    locks: { self: locked("戏志才"), teammate: locked("星曹仁") },
  });
  assert.deepEqual(
    both.topPairs,
    expected.filter(
      ({ selfName, teammateName }) =>
        selfName === "戏志才" && teammateName === "星曹仁",
    ),
  );
});

test("中间榜单保留全框配阵，按原始胜率和场次排序，启用头像低样本也不混入榜单", () => {
  const calculate = createLineupIndex(
    {
      month: "2026-11",
      names: ["甲", "乙", "丙", "丁", "戊", "己", "庚"],
      rows: 6,
      idToNameIndex: { 100: 0, 200: 1, 300: 2, 400: 3, 500: 4, 600: 5, 700: 6 },
    },
    [
      [0, 0, 1, 50, 100],
      [0, 0, 2, 100, 200],
      [0, 0, 3, 40, 51],
      [0, 0, 4, 45, 50],
      [0, 0, 5, 600, 1000],
      [0, 0, 6, 200, 400],
    ],
  );
  const fixture = {
    ...query,
    selfSeat: 1,
    teammateSeat: 4,
    self: [{ id: 100 }],
    teammate: [200, 300, 400, 500, 600, 700].map((id) => ({ id })),
    includeLow: true,
  };
  const result = calculate(fixture);
  assert.deepEqual(
    result.topPairs.map(({ teammateId }) => teammateId),
    [400, 600, 700, 300, 200],
  );
  assert.equal(result.self[0].options.length, 3);
  assert.equal(result.topPairs[0].selfId, 100);
  assert.equal(result.topPairs[0].selfName, "甲");
  assert.equal(result.topPairs[0].teammateName, "丁");
  const low = calculate({ ...fixture, teammate: [{ id: 500 }] });
  assert.deepEqual(low.topPairs, []);
  assert.equal(low.teammate[0].options[0].total, 50);
});

test("共用十将框从真实月表按座次查榜，反向同一对只保留胜率较高的排法", () => {
  const ids = [509, 222, 1110, 2202, 1693, 1036, 1245, 1095, 1415, 1123];
  const shared = ids.map((id) => ({ id }));
  const candidate = new Map(ids.map((id) => [manifest.idToNameIndex[id], id]));
  const fixture = {
    ...query,
    modeName: "2v2 组队共用将框",
    poolKind: "shared",
    selfSeat: 3,
    teammateSeat: 2,
    order: "second",
    self: shared,
    teammate: shared,
  };
  const rows = data.rows
    .filter(
      ([order, odd, even, , total]) =>
        order === 1 &&
        odd !== even &&
        total > 50 &&
        candidate.has(odd) &&
        candidate.has(even),
    )
    .map(([, odd, even, wins, total]) => ({
      selfId: candidate.get(odd),
      selfName: manifest.names[odd],
      teammateId: candidate.get(even),
      teammateName: manifest.names[even],
      wins,
      total,
      rate: wins / total,
    }))
    .sort(
      (a, b) =>
        b.rate - a.rate ||
        b.total - a.total ||
        a.selfName.localeCompare(b.selfName, "zh-CN") ||
        a.teammateName.localeCompare(b.teammateName, "zh-CN"),
    );
  const byPair = new Map();
  for (const entry of rows) {
    const pair = [entry.selfId, entry.teammateId]
      .sort((a, b) => a - b)
      .join(":");
    if (!byPair.has(pair)) byPair.set(pair, entry);
  }
  assert.ok(rows.length > byPair.size && byPair.size >= 5);
  const result = recommend(fixture);
  assert.equal(result.poolKind, "shared");
  assert.equal(result.modeName, fixture.modeName);
  assert.equal(result.self.length, 10);
  assert.deepEqual(result.topPairs, [...byPair.values()].slice(0, 5));
  const same = locked("钟毓");
  const impossible = recommend({
    ...fixture,
    locks: { self: same, teammate: same },
  });
  assert.deepEqual(impossible.topPairs, []);
  assert.deepEqual(impossible.self[0].options, []);
  for (const card of result.self) {
    assert.ok(
      card.options.every(
        ({ selfId, teammateId }) =>
          selfId === card.id && teammateId !== card.id,
      ),
    );
  }
  for (const [selfLock, allyLock, mode] of [
    [open, locked("柏灵筠"), "teammate-locked"],
    [locked("钟毓"), open, "self-locked"],
    [locked("钟毓"), locked("柏灵筠"), "both-locked"],
  ]) {
    const result = recommend({
      ...fixture,
      locks: { self: selfLock, teammate: allyLock },
    });
    assert.equal(result.mode, mode);
    assert.equal(result.self.length, selfLock.id ? 1 : 9);
    assert.equal(result.teammate.length, allyLock.id ? 1 : 9);
    assert.deepEqual(
      result.topPairs,
      rows
        .filter(
          ({ selfId, teammateId }) =>
            (!selfLock.id || selfId === selfLock.id) &&
            (!allyLock.id || teammateId === allyLock.id),
        )
        .slice(0, 5),
    );
  }
});
