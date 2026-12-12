export const MATCH_AUDIO_CSS = `.match-audio-host{padding:4px 2px 12px;max-width:900px}.audio-panel{display:grid;gap:12px;min-width:0;padding:2px;font-size:12px}.audio-panel h3{margin:0;font-size:18px;color:var(--yjcm-stargazer-accent)}.audio-note{font-size:12px;color:var(--yjcm-stargazer-muted);line-height:1.75;margin:0}.audio-head{display:flex;align-items:center;gap:16px;flex-wrap:wrap;color:var(--yjcm-stargazer-muted)}.audio-head label{display:flex;align-items:center;gap:6px}.audio-tracks{display:flex;flex-direction:column;gap:9px}.audio-row{display:grid;grid-template-columns:minmax(130px,1fr) minmax(210px,1.4fr);gap:10px 16px;padding:11px 13px;border:1px solid var(--yjcm-stargazer-border);border-radius:9px;background:var(--yjcm-stargazer-card)}.audio-info{display:flex;flex-direction:column;gap:3px;min-width:0}.audio-info b{font-size:13px;color:var(--yjcm-stargazer-text)}.audio-info span{font-size:11px;color:var(--yjcm-stargazer-muted);overflow-wrap:anywhere}.audio-info small{font-size:10px;color:var(--yjcm-stargazer-accent)}.audio-controls{display:flex;flex-direction:column;gap:7px;min-width:0}.audio-picker{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.audio-picker select{min-width:100px;flex:1}.audio-volume{display:flex;align-items:center;gap:7px;font-size:11px;color:var(--yjcm-stargazer-muted)}.audio-volume input[type="range"]{width:120px;flex:0 1 160px}.audio-file{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.audio-file input[type="file"]{max-width:210px;font-size:10px;color:var(--yjcm-stargazer-muted)}.audio-picker button,.audio-file button{padding:3px 7px;font-size:11px}.audio-actions{display:flex;gap:8px;flex-wrap:wrap}.audio-actions button{font-size:11px;padding:4px 8px}.audio-status{font-size:11px;color:var(--yjcm-stargazer-muted);line-height:1.6;margin:0;min-height:18px}.audio-status.error{color:var(--yjcm-stargazer-bad)}@media(max-width:760px){.audio-row{grid-template-columns:1fr}.audio-volume input[type="range"]{flex:1;width:auto}.audio-file input[type="file"]{max-width:100%}}`;

const slots = [
  ["friendly", "我方开场"],
  ["enemy", "敌方开场"],
  ["loop", "局内循环"],
];
const phaseText = {
  idle: "等待冥赵云对局",
  friendly: "正在播放我方开场",
  enemy: "正在播放敌方开场",
  loop: "正在循环局内音效",
  preview: "正在试听",
  blocked: "浏览器拦住了自动发声，点一下游戏画面就会开始播",
};

export function mountMatchAudioSettings({ document, container, service }) {
  if (!service || !container) return null;
  const root = document.createElement("section");
  root.className = "audio-panel";
  root.innerHTML = `<h3>对局音效 · 冥赵云</h3><p class="audio-note">开局冥赵云登场特效一出来就自动播开场，播完接循环背景音，打完或退桌马上停。三段音量分开保存，不读账号。</p><div class="audio-head"><label><input type="checkbox" data-audio-enabled> 启用音效</label><span data-audio-phase></span></div><div class="audio-tracks">${slots
    .map(
      ([slot, label]) =>
        `<div class="audio-row" data-slot="${slot}"><div class="audio-info"><b>${label}</b><span data-audio-name></span><small data-audio-custom></small></div><div class="audio-controls"><div class="audio-picker"><select data-audio-preset aria-label="${label}曲目"></select><button type="button" data-audio-preview>试听</button><button type="button" data-audio-restore>恢复默认</button></div><label class="audio-volume">音量 <input type="range" data-audio-volume min="0" max="100" step="1"><output data-audio-output></output></label><div class="audio-file"><input type="file" accept=".wav,.mp3,.ogg,audio/wav,audio/mpeg,audio/ogg" aria-label="${label}自定义文件"></div></div></div>`,
    )
    .join(
      "",
    )}</div><div class="audio-actions"><button type="button" data-audio-stop>停止试听</button><button type="button" data-audio-restore-all>全部恢复默认</button></div><p class="audio-status"></p>`;
  container.append(root);
  const enabled = root.querySelector("[data-audio-enabled]");
  const phase = root.querySelector("[data-audio-phase]");
  const status = root.querySelector(".audio-status");
  let localError = "";
  let state = service.getState?.() || {
    enabled: true,
    phase: "idle",
    error: null,
    tracks: {},
  };
  const rows = new Map(
    [...root.querySelectorAll(".audio-row")].map((row) => [
      row.dataset.slot,
      row,
    ]),
  );
  function render() {
    enabled.checked = Boolean(state.enabled);
    phase.textContent = phaseText[state.phase] || "";
    for (const [slot] of slots) {
      const row = rows.get(slot);
      if (!row) continue;
      const track = state.tracks?.[slot] || {};
      const options = Array.isArray(track.options) ? track.options : [];
      const preset = row.querySelector("[data-audio-preset]");
      const signature = options
        .map((entry) => entry.value + ":" + entry.label)
        .join("|");
      if (preset.dataset.options !== signature) {
        preset.replaceChildren(
          ...options.map((entry) => {
            const option = document.createElement("option");
            option.value = entry.value;
            option.textContent = entry.label;
            return option;
          }),
        );
        preset.dataset.options = signature;
      }
      if (options.some((entry) => entry.value === track.preset))
        preset.value = track.preset;
      row.querySelector("[data-audio-name]").textContent =
        track.name || "默认";
      const isCustom = track.preset === "custom";
      row.querySelector("[data-audio-custom]").textContent = isCustom
        ? track.customName
          ? `自定义 · ${track.customName}`
          : "自定义 · 尚未选择文件"
        : "内置音效";
      const volume = Math.round(Number(track.volume ?? 0.5) * 100);
      row.querySelector("[data-audio-volume]").value = String(volume);
      row.querySelector("[data-audio-output]").textContent = volume + "%";
      row.querySelector("[data-audio-restore]").disabled =
        !isCustom && !track.customName;
    }
    status.textContent =
      localError ||
      state.error ||
      "三段音量各自保存，选完曲目可以直接点「试听」。";
    status.classList.toggle("error", Boolean(localError || state.error));
  }
  async function run(fn) {
    localError = "";
    try {
      await fn();
    } catch (error) {
      localError = error.message;
      render();
    }
  }
  enabled.addEventListener("change", () =>
    run(() => service.setEnabled(enabled.checked)),
  );
  root.addEventListener("click", (event) => {
    const row = event.target.closest(".audio-row");
    const slot = row?.dataset.slot;
    if (event.target.closest("[data-audio-preview]") && slot)
      run(() => service.preview(slot));
    else if (event.target.closest("[data-audio-restore]") && slot)
      run(() => service.restoreTrack(slot));
    else if (event.target.closest("[data-audio-stop]"))
      run(() => service.stopPreview());
    else if (event.target.closest("[data-audio-restore-all]"))
      run(async () => {
        for (const [key] of slots) await service.restoreTrack(key);
      });
  });
  root.addEventListener("change", (event) => {
    const preset = event.target.closest("[data-audio-preset]");
    const slot = preset?.closest(".audio-row")?.dataset.slot;
    if (preset && slot) run(() => service.setPreset(slot, preset.value));
  });
  for (const [slot] of slots) {
    const row = rows.get(slot);
    const volume = row.querySelector("[data-audio-volume]");
    const output = row.querySelector("[data-audio-output]");
    volume.addEventListener("input", () => {
      output.textContent = volume.value + "%";
      void service
        .setVolume(slot, Number(volume.value) / 100, { persist: false })
        .catch((error) => {
          localError = error.message;
          render();
        });
    });
    volume.addEventListener("change", () =>
      run(() => service.setVolume(slot, Number(volume.value) / 100)),
    );
    const file = row.querySelector('input[type="file"]');
    file.addEventListener("change", () => {
      const selected = file.files?.[0];
      if (!selected) return;
      run(async () => {
        try {
          await service.setTrack(slot, selected);
        } finally {
          file.value = "";
        }
      });
    });
  }
  const unsubscribe = service.subscribe?.((next) => {
    state = next;
    render();
  });
  render();
  return {
    root,
    destroy() {
      unsubscribe?.();
      service.stopPreview?.();
      root.remove();
    },
  };
}
