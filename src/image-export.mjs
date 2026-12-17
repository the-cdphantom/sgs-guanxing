import { zipSync } from "fflate";
import { chinaTime, plain } from "./core.mjs";
import { groupEvents, rewardGroups } from "./events.mjs";

const WIDTH = 1400,
  MARGIN = 32,
  LINE = 27,
  MAX_HEIGHT = 2200;
const COLUMNS = [180, 285, 410, 225, 236];
const HEADINGS = [
  "任务 / 档位",
  "条件 / 门槛",
  "奖励 / 涉及内容",
  "时段 / 次数",
  "官网核对",
];
const FONT = '18px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
const safeName = (s) =>
  String(s)
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/[. ]+$/g, "") || "未分类";

// Export the entire category from the latest report, independently of UI search and pagination.
export function imageCategories(report, scope, category = "") {
  if (!["ongoing", "upcoming"].includes(scope))
    throw new Error("请选择当期活动或下期即将来临");
  const groups =
    report.activityGroups?.[scope] ?? groupEvents(report[scope] || []);
  const categories = new Map();
  for (const group of groups) {
    if (category && group.category !== category) continue;
    const name = group.category || "其他活动";
    if (!categories.has(name)) categories.set(name, []);
    categories.get(name).push(group);
  }
  return [...categories].map(([category, groups]) => ({ category, groups }));
}

export function imageCells(row) {
  if (row.commerce)
    return [
      row.name,
      row.commerce.price +
        (row.commerce.originalPrice
          ? `\n原价：${row.commerce.originalPrice}`
          : ""),
      row.commerce.content,
      [
        row.startRaw,
        "至 " + row.endRaw,
        row.limit,
        row.commerce.requirements,
        row.status,
      ]
        .filter(Boolean)
        .join("\n"),
      [row.verification?.status || "公告记录", row.verification?.detail]
        .filter(Boolean)
        .join("\n"),
    ];
  return [
    row.name.split(/[，,]/)[0],
    [
      row.condition || "配置未提供条件",
      !row.catalogRewards &&
      row.description &&
      row.description !== row.condition
        ? `描述：${plain(row.description)}`
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
    [
      ...rewardGroups(row).map((g) => `${g.label}：${g.text}`),
      ...(row.rewardPools || []).map(
        (p) =>
          `奖池 ${p.id} 预览（非概率推算）：${p.items.map((i) => `${i.name} × ${i.min ?? "?"}${i.max !== i.min ? "–" + (i.max ?? "?") : ""}`).join("、")}`,
      ),
    ].join("\n"),
    [
      row.startRaw || "开始时间未提供",
      "至 " + (row.endRaw || "结束时间未提供"),
      row.limit,
      row.status,
    ]
      .filter(Boolean)
      .join("\n"),
    [
      row.verification?.status || "未核实",
      row.verification?.detail || "暂无公告核对依据",
    ].join("\n"),
  ];
}

export function wrapImageText(text, width, measure) {
  const lines = [];
  for (const paragraph of String(text ?? "").split(/\r?\n/)) {
    let line = "";
    for (const char of paragraph) {
      if (line && measure(line + char) > width) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
    lines.push(line);
  }
  return lines;
}

export function imageNotes(report, scope) {
  const p = report.period;
  const period =
    scope === "ongoing"
      ? p?.current
        ? `活动周期：${p.current.startRaw} → ${p.current.endRaw}（北京时间）`
        : "当期按游戏配置显示"
      : p?.nextStart && p?.nextEnd
        ? `下期检索：${chinaTime(p.nextStart)} → ${chinaTime(p.nextEnd)}（北京时间）；下期候选，以正式公告为准`
        : "下期检索周期待更新；下期候选，以正式公告为准";
  return [
    period,
    report.configFallback ? "本次使用官网保底配置" : "",
    p?.message,
    report.officialWarning,
    `检测：${chinaTime(Date.parse(report.generatedAt))} · 公告采集：${report.officialFetchedAt ? chinaTime(Date.parse(report.officialFetchedAt)) : "未取得"}`,
    "依据公开客户端配置与官网公告；未核实内容请对照官网，奖池预览不代表概率或保底。",
    p?.current?.url ? `当期公告：${p.current.url}` : "",
    p?.next?.url ? `下期公告：${p.next.url}` : "",
  ].filter(Boolean);
}

// Row boundaries are preserved unless a single row exceeds a page. Oversize rows
// continue on numbered pages with the same group title and column headings.
export function layoutImagePages(groups, measure, headerHeight) {
  const pages = [];
  let page;
  const startPage = () => {
    page = { blocks: [], bottom: headerHeight };
    pages.push(page);
  };
  const finish = () => {
    page.height = page.bottom + 74;
  };
  startPage();
  for (const group of groups) {
    let first = true;
    for (const row of group.entries) {
      const cells = imageCells(row).map((text, i) =>
        wrapImageText(text, COLUMNS[i] - 24, measure),
      );
      const total = Math.max(...cells.map((c) => c.length));
      let offset = 0;
      while (offset < total) {
        const title = wrapImageText(
          `${group.name}${!first || offset ? "（续）" : ""}`,
          WIDTH - MARGIN * 2 - 24,
          measure,
        );
        const headingHeight = title.length * LINE + 18 + 44;
        const needsHeading = first || offset > 0 || page.blocks.length === 0;
        const rowHeight = (total - offset) * LINE + 24;
        const remaining =
          MAX_HEIGHT - 74 - page.bottom - (needsHeading ? headingHeight : 0);
        const freshCapacity = MAX_HEIGHT - 74 - headerHeight - headingHeight;
        if (
          page.blocks.length &&
          (remaining < LINE + 24 ||
            (rowHeight > remaining && rowHeight <= freshCapacity))
        ) {
          finish();
          startPage();
          continue;
        }
        if (needsHeading) {
          page.blocks.push({
            type: "heading",
            title,
            y: page.bottom,
            height: headingHeight,
          });
          page.bottom += headingHeight;
        }
        const count = Math.min(
          total - offset,
          Math.floor((MAX_HEIGHT - 74 - page.bottom - 24) / LINE),
        );
        if (count < 1) throw new Error("图片页眉过长，无法容纳活动表格");
        const height = count * LINE + 24;
        page.blocks.push({
          type: "row",
          cells: cells.map((c) => c.slice(offset, offset + count)),
          y: page.bottom,
          height,
          warning: row.verification?.status?.includes("差异"),
        });
        page.bottom += height;
        offset += count;
        first = false;
        if (offset < total) {
          finish();
          startPage();
        }
      }
    }
    page.bottom = Math.min(page.bottom + 18, MAX_HEIGHT - 74);
  }
  finish();
  return pages;
}

function drawPage(
  canvas,
  page,
  { category, scope, notes, index, total, dark },
) {
  const scale = 1.5;
  canvas.width = WIDTH * scale;
  canvas.height = page.height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器不支持图片导出");
  ctx.scale(scale, scale);
  ctx.font = FONT;
  ctx.textBaseline = "top";
  const color = dark
    ? {
        bg: "#161c25",
        text: "#eee8d8",
        muted: "#a6a8ac",
        accent: "#f0d594",
        border: "#454b55",
        head: "#2a3543",
        row: "#1b222c",
        stripe: "#222b37",
        bad: "#ffb19f",
      }
    : {
        bg: "#f6f7f9",
        text: "#263141",
        muted: "#596678",
        accent: "#76521b",
        border: "#ccd2db",
        head: "#e5eaf1",
        row: "#ffffff",
        stripe: "#f1f4f8",
        bad: "#a13229",
      };
  ctx.fillStyle = color.bg;
  ctx.fillRect(0, 0, WIDTH, page.height);
  const text = (lines, x, y, fill = color.text) => {
    ctx.fillStyle = fill;
    lines.forEach((line, n) => ctx.fillText(line, x, y + n * LINE));
  };
  ctx.font = 'bold 30px "Microsoft YaHei", sans-serif';
  text(
    [
      `观星问计 · ${scope === "ongoing" ? "当期活动" : "下期候选"} · ${category}`,
    ],
    MARGIN,
    28,
    color.accent,
  );
  ctx.font = FONT;
  text(notes, MARGIN, 80, color.muted);
  let rowIndex = 0;
  for (const block of page.blocks) {
    if (block.type === "heading") {
      ctx.fillStyle = color.head;
      ctx.fillRect(MARGIN, block.y, WIDTH - MARGIN * 2, block.height);
      text(block.title, MARGIN + 12, block.y + 9, color.accent);
      let x = MARGIN;
      (category === "活动商店"
        ? [
            "商品 / 档位",
            "售价 / 购买条件",
            "商品内容 / 奖励",
            "时间 / 限购",
            "依据",
          ]
        : HEADINGS
      ).forEach((h, i) => {
        text([h], x + 12, block.y + block.height - 34);
        x += COLUMNS[i];
      });
    } else {
      let x = MARGIN;
      ctx.fillStyle = rowIndex++ % 2 ? color.stripe : color.row;
      ctx.fillRect(x, block.y, WIDTH - MARGIN * 2, block.height);
      block.cells.forEach((lines, i) => {
        ctx.strokeStyle = color.border;
        ctx.strokeRect(x, block.y, COLUMNS[i], block.height);
        text(
          lines,
          x + 12,
          block.y + 12,
          i === 4 && block.warning ? color.bad : color.text,
        );
        x += COLUMNS[i];
      });
    }
  }
  text(
    [
      `观星问计 · ${category} · 第 ${index + 1} / ${total} 页 · 长表续页请按编号查看`,
    ],
    MARGIN,
    page.height - 46,
    color.muted,
  );
}

const pngBytes = (canvas) =>
  new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        reject(new Error("生成 PNG 失败"));
        return;
      }
      try {
        resolve(new Uint8Array(await blob.arrayBuffer()));
      } catch (err) {
        reject(err);
      }
    }, "image/png");
  });

export async function exportActivityImages(
  report,
  {
    scope,
    category = "",
    dark = false,
    document: doc = document,
    onProgress = () => {},
  } = {},
) {
  const categories = imageCategories(report, scope, category);
  if (!categories.length)
    throw new Error(
      scope === "upcoming"
        ? "下期暂无对应活动配置可导出；请等待更新"
        : "当期暂无对应活动配置可导出",
    );
  await doc.fonts?.ready;
  const canvas = doc.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("当前浏览器不支持图片导出");
  ctx.font = FONT;
  const measure = (s) => ctx.measureText(s).width;
  const notes = imageNotes(report, scope).flatMap((n) =>
    wrapImageText(n, WIDTH - MARGIN * 2, measure),
  );
  const headerHeight = 80 + notes.length * LINE + 24;
  const files = {};
  let imageCount = 0;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(report.generatedAt));
  const date = ["year", "month", "day"]
    .map((type) => parts.find((p) => p.type === type).value)
    .join("-");
  const prefix = `观星问计-${scope === "ongoing" ? "当期" : "下期候选"}-${date}`;
  try {
    for (let c = 0; c < categories.length; c++) {
      const item = categories[c];
      // drawPage resets the canvas and context; restore the measuring font each time.
      ctx.font = FONT;
      const pages = layoutImagePages(item.groups, measure, headerHeight);
      for (let i = 0; i < pages.length; i++) {
        onProgress(
          `正在生成图片：${item.category} ${i + 1}/${pages.length} 页 · 类别 ${c + 1}/${categories.length}`,
        );
        drawPage(canvas, pages[i], {
          category: item.category,
          scope,
          notes,
          index: i,
          total: pages.length,
          dark,
        });
        const name = `${prefix}-${String(c + 1).padStart(2, "0")}-${safeName(item.category)}-${String(i + 1).padStart(2, "0")}.png`;
        files[name] = await pngBytes(canvas);
        imageCount++;
        // Yield between pages so the game and progress text can continue painting.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    const names = Object.keys(files);
    if (category && names.length === 1)
      return {
        name: names[0],
        bytes: files[names[0]],
        type: "image/png",
        imageCount,
        categoryCount: categories.length,
      };
    onProgress(`正在打包 ${imageCount} 张活动图片…`);
    // PNG is already compressed; storing it avoids expensive redundant compression.
    return {
      name: `${prefix}-${category ? safeName(category) : "全部活动图片"}.zip`,
      bytes: zipSync(files, { level: 0 }),
      type: "application/zip",
      imageCount,
      categoryCount: categories.length,
    };
  } finally {
    canvas.width = canvas.height = 0;
  }
}
