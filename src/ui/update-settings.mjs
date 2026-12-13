import { chinaTime } from "../core.mjs";
import { updateChoices, updateChoice } from "../updates/channels.mjs";

export const UPDATE_CSS = `.update-panel{display:grid;gap:9px;padding:12px 14px;border:1px solid var(--yjcm-stargazer-border);border-radius:9px;background:var(--yjcm-stargazer-card)}.update-panel h4{margin:0;font-size:14px;color:var(--yjcm-stargazer-accent)}.update-meta{font-size:11px;color:var(--yjcm-stargazer-muted);line-height:1.7}.update-panel label{display:flex;align-items:center;gap:6px;font-size:12px}.update-actions{display:flex;gap:8px;flex-wrap:wrap}.update-actions button{font-size:11px;padding:4px 9px}.update-status{font-size:12px;line-height:1.6;color:var(--yjcm-stargazer-muted);margin:0;min-height:18px}.update-status.error{color:var(--yjcm-stargazer-bad)}.update-links{display:flex;gap:8px;flex-wrap:wrap}.update-links button{font-size:11px;padding:4px 9px}.update-manual{font-size:11px;color:var(--yjcm-stargazer-muted);display:flex;gap:8px;flex-wrap:wrap}.update-panel [hidden]{display:none!important}.update-online{display:grid;gap:8px}.update-panel select{font:inherit;max-width:100%;padding:4px}.update-drive{display:flex;gap:8px;flex-wrap:wrap;font-size:12px}.update-drive a,.update-manual a{color:var(--yjcm-stargazer-link)}@media(max-width:600px){.update-panel{padding:10px}.update-actions,.update-links{flex-direction:column;align-items:stretch}.update-actions button,.update-links button{width:100%}}`;

const statusText = {
  unconfigured: "还没接入更新地址",
  insecure: "当前游戏页面无法验证新版，可打开官方发布页",
  idle: "还没检查更新",
  checking: "正在检查更新…",
  current: "你用的已经是最新版",
  "partially-current": "可连上的渠道没有新版",
  available: "发现新版，可选一个渠道安装",
  lagging: "更新源还没同步，过会儿再试",
  conflict: "更新文件不一致，请稍后再试",
  unavailable: "暂时查不到更新",
};

export function mountUpdateSettings({ document, container, service }) {
  if (!service || !container) return null;
  const win = document.defaultView;
  const root = document.createElement("section");
  root.className = "update-panel";
  root.innerHTML =
    `<h4>插件更新</h4>
    <div class="update-meta"><span data-update-version></span> · <span data-update-checked></span></div>
    <label>更新渠道 <select data-update-channel></select></label>
    <div class="update-online">
      <label><input type="checkbox" data-update-auto> 自动检查更新</label>
      <div class="update-actions"><button type="button" data-update-check>立即检查更新</button></div>
    </div>
    <div class="update-drive" hidden>
      <a target="_blank" rel="noopener noreferrer"></a>
      <span></span>
    </div>
    <p class="update-status" role="status" aria-live="polite"></p>
    <div class="update-links"></div><div class="update-manual"></div>`;
  container.append(root);
  const version = root.querySelector("[data-update-version]");
  const checked = root.querySelector("[data-update-checked]");
  const auto = root.querySelector("[data-update-auto]");
  const checkButton = root.querySelector("[data-update-check]");
  const status = root.querySelector(".update-status");
  const links = root.querySelector(".update-links");
  const manual = root.querySelector(".update-manual");
  const online = root.querySelector(".update-online");
  const drive = root.querySelector(".update-drive");
  const channel = root.querySelector("[data-update-channel]");
  for (const choice of updateChoices) {
    const option = document.createElement("option");
    option.value = choice.id;
    option.textContent = choice.label + (choice.url ? "（手动）" : "（在线检查）");
    channel.append(option);
  }
  let state = service.getState?.() || {
    currentVersion: "",
    auto: true,
    checkedAt: null,
    candidate: null,
    links: [],
    manualLinks: [],
    status: "unconfigured",
  };
  let localError = "";
  function render() {
    version.textContent = "当前版本 " + (state.currentVersion || "未知");
    const choice = updateChoice(state.channel);
    channel.value = choice.id;
    online.hidden = Boolean(choice.url);
    drive.hidden = !choice.url;
    links.replaceChildren();
    manual.replaceChildren();
    status.classList.toggle("error", Boolean(localError));
    const anchor = drive.querySelector("a");
    if (choice.url) {
      checked.textContent = "手动更新";
      anchor.href = choice.url;
      anchor.textContent = "打开" + choice.label;
      drive.querySelector("span").textContent = "提取码 " + new URL(choice.url).searchParams.get("pwd");
      status.textContent = localError || "下载 .user.js 文件后，在油猴里覆盖安装。插件已暂停查版，油猴自身的更新设置不变。";
      return;
    }
    anchor.removeAttribute("href");
    checked.textContent = state.checkedAt
      ? "上次检查：" + chinaTime(state.checkedAt)
      : "还没检查过";
    auto.checked = Boolean(state.auto);
    checkButton.disabled = state.status === "checking";
    checkButton.textContent =
      state.status === "checking" ? "正在检查…" : "立即检查更新";
    status.textContent =
      localError ||
      (state.status === "available" && state.candidate
        ? (state.links || []).length
          ? "发现新版 " + state.candidate + "，可选一个渠道安装"
          : "发现新版 " +
            state.candidate +
            "，上次检查已超过 24 小时，请点「立即检查更新」"
        : statusText[state.status] || "暂时查不到更新");
    if (state.status === "available" && Array.isArray(state.links)) {
      for (const link of state.links) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = "从 " + (link.label || link.id) + " 安装";
        button.addEventListener("click", () => {
          const url = service.getInstallLink?.(link.id);
          if (!url) {
            localError = "更新信息已过期，请先重新检查。";
            render();
            return;
          }
          try {
            win.open(url, "_blank", "noopener,noreferrer");
            localError = "";
            render();
          } catch {
            localError = "打不开安装页，请从官方发布页手动下载。";
            render();
          }
        });
        links.append(button);
      }
    }
    const showManual =
      Array.isArray(state.manualLinks) &&
      state.manualLinks.length &&
      (state.status === "insecure" ||
        (!(state.links || []).length &&
          [
            "available",
            "unavailable",
            "lagging",
            "conflict",
            "unconfigured",
          ].includes(state.status)));
    if (showManual) {
      const hint = document.createElement("span");
      hint.textContent = "打不开时可以到发布页手动下载：";
      manual.append(hint);
      for (const link of state.manualLinks) {
        const anchor = document.createElement("a");
        anchor.href = link.url;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        anchor.textContent = link.label || link.id;
        manual.append(anchor);
      }
    }
  }
  channel.addEventListener("change", async () => {
    channel.disabled = true;
    localError = "";
    try {
      await service.setChannel(channel.value);
    } catch {
      localError = "渠道没保存成功，请再试一次。";
    } finally {
      channel.disabled = false;
      render();
    }
  });
  auto.addEventListener("change", async () => {
    const next = auto.checked;
    localError = "";
    try {
      await service.setAuto(next);
    } catch {
      auto.checked = Boolean(state.auto);
      localError = "没保存成功，请再试一次。";
    }
    render();
  });
  checkButton.addEventListener("click", async () => {
    localError = "";
    render();
    try {
      await service.check({ manual: true });
    } catch {
      localError = "检查失败，请稍后再试。";
      render();
    }
  });
  const unsubscribe = service.subscribe?.((next) => {
    if (
      next.status === "checking" ||
      next.checkedAt !== state.checkedAt
    )
      localError = "";
    state = next;
    render();
  });
  render();
  return {
    root,
    destroy() {
      unsubscribe?.();
      root.remove();
    },
  };
}
