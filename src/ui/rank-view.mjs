import { RANK_CATEGORIES, signedScore } from "../rank-ledger/periods.mjs";

export const RANK_CSS = `
.draw-rank[hidden],.draw-body[hidden],.draw-status [hidden],.draw-error[hidden]{display:none!important}
.draw-rank,.draw-rank-body,.rk-page,.rk-nav,.rk-main,.rk-periods,.rk-bars,.rk-list{display:grid;gap:10px;min-width:0;align-content:start}
.draw-rank{container-type:inline-size;gap:0}
.draw-rank-body,.rk-main,.rk-nav,.rk-list,.rk-box{grid-template-columns:minmax(0,1fr)}
.draw-rank-body,.rk-page,.rk-box,.rk-total,.rk-list{margin:0!important}
.rk-accounts,.rk-manage{overflow-wrap:anywhere}
.rk-claim [hidden]{display:none!important}
.rk-claim select{flex:0 1 auto;max-width:100%}
.rk-nav .rk-periods button>div{flex:1}
.rk-periods button>div,.rk-accounts button{overflow-wrap:anywhere;min-width:0}
.rk-manage .rk-row:first-child>*{flex:none}
.rk-accounts button small{color:var(--muted)}
.rk-accounts button span{min-width:0;white-space:normal;overflow-wrap:anywhere}
.draw-ledger .rk-row select{max-width:100%;min-width:0}
.rk-manage input{box-sizing:border-box}
.draw-ledger .rk-accounts button{overflow-wrap:anywhere}
.draw-ledger .rk-manage{box-sizing:border-box;margin:auto}
.rk-line,.rk-tag,.rk-row{max-width:100%}
.rk-accounts select,.draw-ledger .rk-row select{min-width:0;max-width:100%;color:var(--ink);background:var(--paper)}
.draw-ledger .rk-manage input{overflow:hidden;color:var(--ink);background:var(--wash)}
.rk-manage:not([open]){display:none!important}
.rk-accounts button[aria-pressed=true] small{background:#fff2!important}
.rk-seal b{overflow-wrap:anywhere}
.draw-ledger .rk-periods button b{white-space:nowrap}
.rk-main{gap:12px}
.rk-scores{font-variant-numeric:tabular-nums}
.rk-nav .rk-periods{overflow-y:auto;max-height:58vh}
.draw-ledger .rk-nav .rk-periods button{min-width:0}
.rk-box,.rk-total{overflow-wrap:anywhere}
.rk-row,.rk-accounts,.rk-line,.rk-scores,.rk-name,.rk-row>div{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}
.rk-row{justify-content:space-between}
.rk-row,.rk-accounts,.rk-name,.rk-line{overflow-wrap:anywhere}
.rk-accounts,.rk-box,.rk-total,.rk-manage,.rk-periods button,.rk-line,.rk-bar{background:var(--wash);color:var(--ink);border:1px solid var(--line);border-radius:9px;padding:12px;min-width:0}
.rk-accounts{padding:8px 10px}
.draw-ledger .rk-accounts button{border-radius:24px;display:flex;align-items:center;gap:7px;background:var(--paper)!important;max-width:100%;min-width:0;flex-wrap:wrap}
.draw-ledger .rk-accounts button[aria-pressed=true],.draw-ledger .rk-accounts button[aria-pressed=true] small,.rk-seal{background:var(--seal)!important;color:#fffaf0!important;border-color:var(--seal)!important;font-weight:bold}
.rk-accounts small,.rk-tag{padding:1px 6px;border-radius:4px;background:var(--base);font-size:11px}
.draw-ledger .rk-accounts [data-rank-new]{margin-left:auto;border:1px dashed var(--gold)!important;color:var(--accent)!important;background:transparent!important}
.rk-page{grid-template-columns:minmax(175px,23%) minmax(0,1fr);gap:16px;align-items:start}
.rk-nav,.rk-main{min-width:0}
.rk-nav .rk-row,.rk-sub,.rk-meta{color:var(--muted);font-size:12px}
.rk-nav svg{width:100%;height:46px;display:block;margin:6px 0 0}
.draw-ledger .rk-periods button{display:flex;align-items:center;justify-content:space-between;text-align:left;gap:6px;padding:10px;overflow-wrap:anywhere}
.draw-ledger .rk-periods button[aria-pressed=true]{border-color:var(--gold)!important;box-shadow:inset 4px 0 var(--seal);background:var(--paper)!important}
.rk-periods strong{display:block;font:700 14px/1.55 var(--serif);color:var(--ink)}
.rk-up{color:var(--early);font-weight:700}
.rk-down,.rk-problem,.draw-ledger .rk-manage [data-rank-clear]{color:var(--late)!important}
.rk-total{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;padding:16px 19px;border:1px solid var(--gold);background:var(--paper);box-shadow:inset 0 0 0 4px var(--base),inset 0 0 0 5px var(--line);overflow-wrap:anywhere}
.rk-name strong{font:700 20px/1.4 var(--serif)}
.rk-scores{margin-top:13px;gap:16px}
.rk-scores b,.rk-seal b{display:block;font:700 26px/1.35 var(--serif)}
.rk-scores span:last-child b{color:var(--accent);font-size:32px}
.rk-scores i{color:var(--gold);font-size:20px}
.rk-stamp{text-align:center}
.rk-seal{border:3px double #fff9f09c!important;border-radius:8px;padding:9px 16px;min-width:116px;margin-bottom:3px}
.rk-box h4,.rk-manage h4{margin:0;color:var(--ink);font:700 16px/1.25 var(--serif);padding-left:8px;border-left:4px solid var(--seal)}
.rk-bars{grid-template-columns:repeat(2,minmax(0,1fr));margin-top:10px}
.rk-bar,.rk-line{background:var(--paper);padding:7px 10px;border-radius:6px}
.rk-track{height:7px;background:var(--base);border-radius:6px;overflow:hidden;margin-top:4px}
.rk-track i{height:100%;display:block;border-radius:6px}
.rk-list{margin-top:10px;gap:6px}
.rk-line time{color:var(--muted);font-size:12px;min-width:102px}
.rk-line b{font-size:15px}
.rk-line em{font-style:normal;border-radius:18px;padding:1px 9px;background:var(--base)}
.rk-line .rk-tag:first-of-type{margin-left:auto}
.rk-manage{width:min(475px,92vw);max-height:90vh;background:var(--paper);padding:18px;box-shadow:0 14px 54px #0005;font:14px/1.6 "Microsoft YaHei",sans-serif;overflow-wrap:anywhere}
.rk-manage::backdrop{background:#170e08aa}
.rk-manage label{display:block;margin:14px 0 6px;color:var(--muted)}
.rk-manage input,.rk-row select{padding:7px;border:1px solid var(--line);border-radius:6px;max-width:100%}
.rk-manage .rk-row>*{flex:1}
.rk-manage .rk-row input{flex:3;min-width:0}
.rk-manage [data-rank-clear]{margin-top:9px;width:100%}
@container(max-width:680px){
.rk-page{grid-template-columns:minmax(0,1fr)}
.rk-nav .rk-periods{grid-template-columns:repeat(auto-fit,minmax(min(136px,100%),1fr));max-height:157px;overflow:auto}
.rk-nav,.rk-periods,.rk-accounts{gap:5px}
.rk-nav svg{height:32px}
.rk-nav .rk-box{padding:6px 10px}
.rk-total{padding:12px;gap:6px}
.rk-bars{grid-template-columns:minmax(0,1fr)}
.rk-scores{gap:5px}
.rk-scores b,.rk-seal b,.rk-scores span:last-child b{font-size:20px}
.rk-name strong{font-size:16px}
.rk-seal{padding:7px;min-width:82px}
.rk-line time{min-width:0}
}
@container(max-width:375px){.rk-total{grid-template-columns:1fr}.rk-stamp{display:flex;gap:8px;align-items:center}.rk-seal{padding:3px 8px;display:flex;gap:8px;align-items:center}.rk-scores{margin-top:6px;gap:12px}}
`;

const number = (value) => (value == null ? "—" : value.toLocaleString("en-US"));
const delta = (value) => (value == null ? "—" : signedScore(value));
const tone = (value) =>
  value < 0 ? "rk-down" : value > 0 ? "rk-up" : "rk-sub";
const displayName = (p) =>
  p?.pending
    ? "未认领"
    : (p?.name || "账号").replace(/^档案 (\d+)$/, "账号 $1");
const empty = "登录游戏后自动记录各期帅点变化";

export function createRankView({
  root,
  document,
  rankLedger,
  download,
  formatDrawTime,
}) {
  const body = root.querySelector("[data-rank-body]");
  const header = root.querySelector(".draw-status");
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  function add(parent, tag, cls, text) {
    const el = node(tag, cls, text);
    parent.append(el);
    return el;
  }
  function button(parent, label, action, cls) {
    const el = add(parent, "button", cls, label);
    el.type = "button";
    el.onclick = action;
    return el;
  }
  let state = rankLedger.getState(),
    shown = false,
    key,
    all = false,
    generation = 0,
    dialog,
    notice = "";
  let previous = { ...state },
    waitingForProfile = !!state.switching;
  const badge = node("span", "draw-capture rk-badge");
  badge.dataset.rankBadge = "";
  header.querySelector(".draw-title").after(badge);
  const manage = button(header.querySelector(".draw-actions"), "管理账号", () =>
    openDialog(false),
  );
  manage.dataset.rankManage = "";
  header.querySelector(".draw-actions").prepend(manage);
  badge.hidden = manage.hidden = true;

  function closeDialog() {
    if (!dialog) return;
    const old = dialog;
    dialog = null;
    old.close?.();
    old.remove();
  }
  async function perform(job, done) {
    const epoch = state.accountEpoch;
    notice = "";
    try {
      const ok = await job();
      if (!shown || state.accountEpoch !== epoch) return;
      if (ok === false) throw Error();
      done?.(ok);
    } catch {
      if (!shown || state.accountEpoch !== epoch) return;
      notice = "操作未完成，请重试";
      if (dialog) dialog.querySelector("output").textContent = notice;
      else render();
    }
  }
  function openDialog(create) {
    closeDialog();
    const id = state.selectedProfileId;
    const p = state.profiles.find((row) => row.id === id);
    const box = (dialog = add(root, "dialog", "rk-manage"));
    box.setAttribute("aria-label", "管理账号");
    box.onkeydown = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        closeDialog();
      }
    };
    box.onclick = (e) => {
      if (e.target !== box) return;
      const r = box.getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        closeDialog();
    };
    box.oncancel = (e) => {
      e.preventDefault();
      closeDialog();
    };
    const head = add(box, "div", "rk-row");
    add(head, "h4", "", "管理账号");
    button(head, "关闭", closeDialog);
    function field(title, label, action) {
      const caption = add(box, "label", "", title);
      const row = add(box, "div", "rk-row");
      const input = add(row, "input");
      input.maxLength = 32;
      input.placeholder = "输入账号名";
      input.setAttribute("aria-label", title);
      const save = button(
        row,
        label,
        () => {
          const name = input.value.trim();
          if (!name) {
            input.focus();
            return;
          }
          save.disabled = true;
          void perform(
            () => action(name),
            () => {
              if (box === dialog) closeDialog();
            },
          ).finally(() => {
            save.disabled = false;
          });
        },
        label === "保存改名" ? "draw-primary" : "",
      );
      caption.onclick = () => input.focus();
      return input;
    }
    if (p && !p.pending)
      field(
        "修改当前账号备注（当前：" + displayName(p) + "）",
        "保存改名",
        (name) => rankLedger.renameProfile(id, name),
      ).dataset.rankName = "";
    const input = field("新建独立账号账本", "新建账号", async (name) => {
      const created = await rankLedger.createProfile(name);
      if (dialog === box && created?.id)
        return rankLedger.selectProfile(created.id);
      return !!created;
    });
    input.dataset.rankCreate = "";
    if (p) {
      add(box, "label", "", "数据备份与清理（" + displayName(p) + "）");
      const row = add(box, "div", "rk-row");
      for (const format of ["json", "csv"]) {
        button(row, "导出 " + format.toUpperCase(), () =>
          perform(
            () => rankLedger.exportRecords(format, id),
            (data) => {
              if (dialog === box)
                download?.(
                  "观星问计-帅点记录-" +
                    formatDrawTime(Date.now()).slice(0, 10) +
                    "." +
                    format,
                  data,
                  format === "json"
                    ? "application/json"
                    : "text/csv;charset=utf-8",
                );
            },
          ),
        ).dataset.rankExport = format;
      }
      const clear = button(box, "清空该账号帅点记录", () => {
        clear.textContent = "确认清空？无法恢复";
        clear.onclick = () => {
          clear.disabled = true;
          void perform(
            () => rankLedger.clear(id),
            () => {
              if (dialog === box) closeDialog();
            },
          ).finally(() => {
            clear.disabled = false;
          });
        };
      });
      clear.dataset.rankClear = "";
    }
    add(box, "output", "rk-problem");
    if (box.showModal) box.showModal();
    else box.open = true;
    if (create) input.focus();
  }

  function claimBar(profiles, pending) {
    if (!pending.length) return;
    const row = add(body, "div", "rk-row rk-claim");
    const from = add(row, "select");
    from.dataset.rankFrom = "";
    from.setAttribute("aria-label", "未认领记录");
    pending.forEach(
      (p, i) => (add(from, "option", "", "未认领记录 " + (i + 1)).value = p.id),
    );
    if (pending.some((p) => p.id === state.activeProfileId))
      from.value = state.activeProfileId;
    if (pending.length < 2) from.hidden = true;
    add(row, "span", "", "有 " + pending.length + " 份未认领记录");
    const view = button(
      row,
      "查看",
      () => void perform(() => rankLedger.selectProfile(from.value)),
    );
    view.disabled = from.value === state.selectedProfileId;
    from.onchange = () => {
      view.disabled = from.value === state.selectedProfileId;
    };
    if (!profiles.length) {
      button(row, "新建账号", () => openDialog(true));
      return;
    }
    const to = add(row, "select");
    to.dataset.rankTo = "";
    to.setAttribute("aria-label", "归入账号");
    add(to, "option", "", "请选择账号").value = "";
    for (const p of profiles)
      add(to, "option", "", displayName(p)).value = p.id;
    const claim = button(
      row,
      "归入",
      () => {
        if (!to.value || !from.value) {
          to.focus();
          return;
        }
        claim.disabled = true;
        void perform(() =>
          from.value === state.activeProfileId &&
          state.identityStatus === "pending"
            ? rankLedger.confirmProfile(to.value)
            : rankLedger.assignPending(from.value, to.value),
        ).finally(() => {
          claim.disabled = false;
        });
      },
      "draw-primary",
    );
  }
  function trend(nav, periods) {
    const series = periods
      .filter((p) => Number.isFinite(p.latestScore))
      .slice(0, 8)
      .reverse();
    if (!series.length) return;
    const card = add(nav, "div", "rk-box");
    const line = add(card, "div", "rk-row");
    add(line, "span", "", "近 " + series.length + " 期累计");
    const nets = series.filter((p) => p.net != null);
    const sum = nets.reduce((v, p) => v + p.net, 0);
    add(line, "b", tone(sum), nets.length ? delta(sum) : "—");
    const scores = series.map((p) => p.latestScore);
    const min = Math.min(...scores),
      range = Math.max(...scores) - min;
    const points = scores.map((v, i) => [
      scores.length === 1 ? 108 : 8 + (200 * i) / (scores.length - 1),
      range ? 42 - (36 * (v - min)) / range : 24,
    ]);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 216 48");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "各期最新帅点 " + scores.join("、"));
    function shape(tag, attrs) {
      const el = document.createElementNS(svg.namespaceURI, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      svg.append(el);
    }
    shape("polyline", {
      points: points.join(" "),
      fill: "none",
      stroke: "var(--early)",
      "stroke-width": 2.5,
    });
    points.forEach(([cx, cy], i) =>
      shape("circle", {
        cx,
        cy,
        r: i === points.length - 1 ? 4 : 3,
        fill: i === points.length - 1 ? "var(--seal)" : "var(--paper)",
        stroke: i === points.length - 1 ? "var(--seal)" : "var(--early)",
        "stroke-width": 2,
      }),
    );
    card.append(svg);
  }
  function sources(main, p) {
    const box = add(main, "div", "rk-box");
    const heading = add(box, "div", "rk-row");
    add(heading, "h4", "", "帅点来源变化");
    const toggle = add(heading, "div");
    const changes = new Map(p.categories.map((c) => [c.type, c.change]));
    const count = p.categories.filter((c) => c.change !== 0).length;
    const max = Math.max(1, ...p.categories.map((c) => Math.abs(c.change)));
    const list = add(box, "div", "rk-bars");
    function bars() {
      list.replaceChildren();
      for (const el of toggle.children) {
        const selected = all === (el.dataset.rankFilter === "all");
        el.className = selected ? "draw-primary" : "";
        el.setAttribute("aria-pressed", String(selected));
      }
      RANK_CATEGORIES.forEach((name, i) => {
        const v = changes.get(i + 1);
        if (!all && !v) return;
        const card = add(list, "div", "rk-bar"),
          row = add(card, "div", "rk-row");
        add(row, "span", "", name);
        add(row, "b", tone(v), delta(v));
        const fill = add(add(card, "div", "rk-track"), "i");
        fill.style.width = (Math.abs(v || 0) * 100) / max + "%";
        fill.style.background =
          v < 0 ? "var(--seal)" : i < 5 ? "var(--early)" : "var(--mid)";
      });
      if (!list.childElementCount)
        add(
          list,
          "span",
          "rk-sub",
          p.net == null
            ? "暂无变化"
            : p.categories.length
              ? "暂无来源变化"
              : "暂无分类数据",
        );
    }
    for (const [k, label] of [
      ["changed", "仅看变动 (" + count + ")"],
      ["all", "全部 10 项"],
    ])
      button(toggle, label, () => {
        all = k === "all";
        bars();
      }).dataset.rankFilter = k;
    bars();
  }
  async function timeline(main, p, id, token) {
    const box = add(main, "div", "rk-box"),
      head = add(box, "div", "rk-row");
    add(head, "h4", "", "变动明细");
    add(head, "span", "rk-sub", "按时间倒序");
    const list = add(box, "div", "rk-list", "正在读取…");
    list.dataset.rankSamples = "";
    const count = main.querySelector(".rk-count");
    try {
      const rows = await rankLedger.listSamples(p.key, id);
      if (generation !== token) return;
      // Unassigned spans can straddle known periods. Never label those gaps as gains.
      const separate = p.key == null && p.net == null && rows.length > 1;
      const entries = [];
      for (let i = rows.length - 1; i >= 0; i--) {
        const r = rows[i],
          prev = separate ? null : rows[i - 1];
        const tags = [];
        if (prev)
          RANK_CATEGORIES.forEach((name, j) => {
            const a = prev.breakdown?.[j + 1],
              b = r.breakdown?.[j + 1];
            if (Number.isFinite(a) && Number.isFinite(b) && a !== b)
              tags.push(name + " " + delta(b - a));
          });
        if (prev && r.score === prev.score && !tags.length) continue;
        const row = node("div", "rk-line"),
          change = prev ? r.score - prev.score : null;
        const time = add(row, "time", "", formatDrawTime(r.at).slice(5));
        time.title = formatDrawTime(r.at);
        add(row, "b", "", number(r.score));
        add(
          row,
          "em",
          tone(change),
          prev ? delta(change) : separate ? "记录" : "起点",
        );
        for (const tag of tags) add(row, "span", "rk-tag", tag);
        entries.push(row);
      }
      list.replaceChildren(...entries);
      if (!entries.length) list.textContent = "暂无变化";
      count.textContent =
        entries.length > 1 && !separate
          ? "共 " + (entries.length - 1) + " 条变动"
          : separate
            ? "未归期"
            : "暂无变化";
    } catch {
      if (generation === token) list.textContent = "明细读取失败，请重试";
    }
  }
  function detail(main, p, profile, token) {
    const current = p.key != null && p.key === state.current?.key;
    const total = add(main, "div", "rk-total");
    const data = add(total, "div"),
      name = add(data, "div", "rk-name");
    add(name, "strong", "", p.title || "未归期");
    add(name, "span", "rk-tag", displayName(profile));
    if (current) add(name, "span", "rk-tag draw-primary", "进行中");
    add(
      data,
      "div",
      "rk-sub",
      p.start
        ? formatDrawTime(p.start).slice(0, 10) +
            " — " +
            formatDrawTime(p.end).slice(0, 10)
        : "等待活动日期",
    );
    const scores = add(data, "div", "rk-scores");
    add(add(scores, "span", "", "期初帅点"), "b", "", number(p.firstScore));
    add(scores, "i", "", "→");
    add(
      add(scores, "span", "", current ? "当前帅点" : "期末帅点"),
      "b",
      "",
      number(p.latestScore),
    );
    const stamp = add(total, "div", "rk-stamp");
    add(add(stamp, "div", "rk-seal", "本期净变化"), "b", "", delta(p.net));
    add(stamp, "div", "rk-sub rk-count", p.observed > 1 ? "" : "暂无变化");
    if (Number.isFinite(p.crossPeriod?.change) && p.crossPeriod.change !== 0)
      add(data, "span", "rk-sub", "期前变动 " + delta(p.crossPeriod.change));
    sources(main, p);
    if (p.observed && profile) void timeline(main, p, profile.id, token);
    else add(main, "div", "rk-box", "本期还没有帅点记录");
  }

  function render() {
    if (!shown) return;
    const { profiles, selectedProfileId: id, current, unassigned } = state;
    const selected = profiles.find((p) => p.id === id);
    const active = state.activeProfileId;
    manage.disabled = waitingForProfile;
    badge.textContent = state.storageError
      ? "保存失败"
      : active
        ? "记录中"
        : "未登录";
    const scroll = body.querySelector(".rk-periods")?.scrollTop;
    const source = body.querySelector("[data-rank-from]")?.value;
    const destination = body.querySelector("[data-rank-to]")?.value;
    body.replaceChildren();
    if (waitingForProfile) {
      add(
        body,
        "div",
        "rk-box",
        state.storageError ? "账号读取失败" : "正在切换账号…",
      );
      return;
    }
    const accounts = add(body, "div", "rk-accounts");
    const confirmed = profiles.filter((p) => !p.pending);
    for (const p of confirmed) {
      const chip = button(accounts, "", () => {
        if (id !== p.id) void perform(() => rankLedger.selectProfile(p.id));
      });
      add(chip, "span", "", displayName(p));
      chip.dataset.rankProfile = "";
      chip.setAttribute("aria-pressed", String(id === p.id));
      if (p.id === active) add(chip, "small", "", "当前登录");
      add(
        chip,
        "b",
        "",
        number(p.latestScore ?? (p.id === id ? state.latest?.score : null)),
      );
    }
    button(accounts, "＋ 新建账号", () => openDialog(true)).dataset.rankNew =
      "";
    claimBar(
      confirmed,
      profiles.filter((p) => p.pending),
    );
    // A background score must not reset the source to a different pending session mid-claim.
    if (profiles.some((p) => p.pending && p.id === source)) {
      const from = body.querySelector("[data-rank-from]");
      from.value = source;
      from.onchange();
      if (confirmed.some((p) => p.id === destination))
        body.querySelector("[data-rank-to]").value = destination;
    }
    if (state.storageError || notice)
      add(
        body,
        "div",
        "rk-problem",
        state.storageError ? "帅点保存失败，请检查存储权限" : notice,
      );
    const token = ++generation;
    const periods = (state.periods || []).filter(
      (p) => p.observed || p.key === current?.key,
    );
    if (current && !periods.some((p) => p.key === current.key))
      periods.unshift(current);
    if (
      !selected ||
      (!periods.some((p) => p.observed) && !unassigned?.observed)
    ) {
      key = undefined;
      add(body, "div", "rk-box", empty);
      return;
    }
    const page = add(body, "div", "rk-page");
    const nav = add(page, "div", "rk-nav");
    const heading = add(nav, "div", "rk-row");
    add(heading, "span", "", "各期活动");
    add(heading, "span", "", "共 " + periods.length + " 期");
    trend(nav, periods);
    const list = add(nav, "div", "rk-periods");
    const choices = unassigned?.observed ? [...periods, unassigned] : periods;
    const period =
      choices.find((p) => p.key === key) ||
      (current?.observed && current) ||
      choices.find((p) => p.observed);
    key = period.key;
    for (const p of choices) {
      const el = button(list, "", () => {
        if (p.key === key) return;
        key = p.key;
        render();
        body
          .querySelector(".rk-periods [aria-pressed=true]")
          ?.focus({ preventScroll: true });
      });
      el.dataset.rankPeriod = p.key ?? "pending";
      el.setAttribute("aria-pressed", String(key === p.key));
      const info = add(el, "div");
      add(info, "strong", "", p.title || "未归期");
      const range = p.start
        ? formatDrawTime(p.start).slice(5, 10) +
          " — " +
          formatDrawTime(p.end).slice(5, 10)
        : "等待活动日期";
      add(
        info,
        "span",
        "rk-sub",
        (p.key != null && p.key === current?.key ? "本期 · " : "") + range,
      );
      add(el, "b", tone(p.net), delta(p.net));
    }
    if (scroll) list.scrollTop = scroll;
    detail(add(page, "div", "rk-main"), period, selected, token);
  }
  return {
    show() {
      badge.hidden = manage.hidden = false;
      if (!shown) {
        shown = true;
        state = rankLedger.getState();
        waitingForProfile = !!state.switching;
        previous = { ...state };
        render();
      }
    },
    update(next) {
      const loginChanged = previous.accountEpoch !== next.accountEpoch;
      if (next.switching != null) waitingForProfile = next.switching;
      else if (loginChanged) waitingForProfile = true;
      else if (previous.revision !== next.revision) waitingForProfile = false;
      const reset =
        loginChanged || previous.selectedProfileId !== next.selectedProfileId;
      const changed =
        reset ||
        ["revision", "storageError", "activeProfileId", "identityStatus"].some(
          (k) => previous[k] !== next[k],
        );
      previous = { ...next };
      if (reset) {
        closeDialog();
        key = undefined;
        all = false;
        notice = "";
      }
      state = next;
      if (changed) render();
    },
    hide() {
      badge.hidden = manage.hidden = true;
      if (!shown) return;
      shown = false;
      generation++;
      notice = "";
      closeDialog();
      body.replaceChildren();
    },
  };
}
