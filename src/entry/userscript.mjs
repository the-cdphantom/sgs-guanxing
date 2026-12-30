import { isGamePage } from "../platform.mjs";
import { optional, observeDOM } from "../browser-access.mjs";
import { createApp } from "../app/controller.mjs";
import { createDrawLedger } from "../draw-ledger/service.mjs";
import { createRankLedger } from "../rank-ledger/service.mjs";
import { createGameEvents } from "../game-events.mjs";
import { createMatchAudio } from "../match-audio/service.mjs";
import { mount, ROOT_ID } from "../ui/panel.mjs";
import { createTwoVTwoService } from "../two-v-two/service.mjs";
import { createUpdates } from "../updates/service.mjs";
import bundledAudio from "stargazer-match-audio";
import bundledUpdates from "stargazer-updates";

const defaultMatchAudio = JSON.parse(bundledAudio);
const updateOptions = JSON.parse(bundledUpdates);

// Only fixed messages cross the userscript boundary. No game data or URL.
function trace(message, failed = false) {
  optional(() => console[failed ? "error" : "info"]("[观星问计] " + message));
}

function sameOriginFrames(win) {
  const frames = [];
  let current = win;
  while (true) {
    try {
      const parent = current.parent;
      if (!parent || parent === current) break;
      const frame = current.frameElement;
      if (!frame || frame.ownerDocument !== parent.document) break;
      frames.push({ document: current.document, frame });
      current = parent;
    } catch {
      break;
    }
  }
  return frames;
}

export function startUserscript(win, page = win, gm) {
  const document = optional(() => win.document) ?? optional(() => page.document);
  if (!document) return trace("E02 无法访问页面", true);
  // Keep page-world game access separate from DOM methods requiring a real Window.
  win = optional(() => document.defaultView) ?? win;
  if (!isGamePage(optional(() => document.location.href) ?? document.URL))
    return trace("02 跳过非游戏页面");
  if (!document.documentElement) {
    document.addEventListener("DOMContentLoaded", () => startUserscript(win, page, gm), { once: true });
    return;
  }
  if (!optional(() => page.location.href)) page = win;
  const root = document.documentElement;
  const lock = "data-yjcm-stargazer-active";
  if (root.hasAttribute(lock) && root.getAttribute(lock) !== "failed")
    return trace("02 此页已启动");
  root.setAttribute(lock, "");
  const frames = sameOriginFrames(win);
  trace(frames.length ? "02 已进入同源游戏框" : "02 已匹配游戏页");
  let uiDocument = frames[frames.length - 1]?.frame.ownerDocument ?? document;
  function mountPanel({ app, twoVTwo, drawLedger, rankLedger, matchAudio, updates }) {
    return mount({
      document: uiDocument,
      gameDocument: document,
      services: { ...app, twoVTwo, drawLedger, rankLedger, matchAudio, updates },
    });
  }
  let active = null, poll;
  const observers = [];
  function detach() {
    active?.panel.destroy();
    active?.updates?.destroy();
    active?.matchAudio?.destroy();
    active?.drawLedger?.destroy();
    active?.rankLedger?.destroy();
    active?.events.destroy();
    active?.twoVTwo?.destroy();
    active?.app.destroy();
    active = null;
  }
  let failed = false;
  function reconcile() {
    if (failed) return;
    try {
      sync();
    } catch {
      // Do not leave a dead lock or a partially wired host on the page.
      failed = true;
      suspend();
      // Keep a failed child from retriggering the parent's automatic handoff.
      // A fresh injection in the child may still try again.
      if (frames.length) {
        root.setAttribute(lock, "failed");
        optional(() => frames[0].frame.dispatchEvent(new win.Event("yjcm-stargazer-ready")));
      } else root.removeAttribute(lock);
      win.removeEventListener("pageshow", resume);
      trace("E02 入口挂载失败", true);
    }
  }
  function sync() {
    const attached = frames.every(
      ({ document, frame }) =>
        frame.isConnected && frame.contentDocument === document,
    );
    if (!attached) {
      suspend();
      return;
    }
    // A matching src alone is not proof that the manager ran in this frame.
    // Hand off only to a loaded same-origin game, including top-only injection.
    for (const frame of document.querySelectorAll("iframe[src]")) {
      if (!isGamePage(frame.src)) continue;
      const child = optional(() => frame.contentDocument);
      if (!child?.body || !isGamePage(optional(() => child.location.href))) continue;
      // Give document-end scripts their own sandbox before falling back on load.
      const state = optional(() => child.readyState);
      if (state && state !== "complete" && !child.documentElement.hasAttribute(lock)) continue;
      if (child.documentElement.getAttribute(lock) === "failed") continue;
      detach();
      if (!child.documentElement.hasAttribute(lock)) {
        const inner = frame.contentWindow;
        const game = optional(() => Array.from(page.frames).find(w => optional(() => w.document) === child));
        startUserscript(inner, game || inner, gm);
        if (child.documentElement.getAttribute(lock) === "failed") continue;
      }
      return;
    }
    // A fullscreen iframe only paints its own document. Move the view, keeping
    // the same game services and ledger subscriptions across the transition.
    let target = frames[frames.length - 1]?.frame.ownerDocument ?? document;
    for (const { frame, document: inner } of frames) {
      if (optional(() => frame.ownerDocument.fullscreenElement) === frame) {
        target = inner;
        break;
      }
    }
    if (target !== uiDocument) {
      active?.panel.destroy();
      uiDocument = target;
      if (active) active.panel = mountPanel(active);
    }
    if (active && !uiDocument.getElementById(ROOT_ID)) detach();
    if (
      !document.body ||
      !uiDocument.body ||
      active ||
      uiDocument.getElementById(ROOT_ID)
    )
      return;
    const app = createApp({ win, page, gm });
    const twoVTwo = optional(() => createTwoVTwoService(win, page));
    const events = createGameEvents(win, page);
    const drawLedger = optional(() => createDrawLedger({
      win,
      page,
      loadCatalog: app.loadDrawCatalog,
      events,
    }));
    const rankLedger = optional(() => createRankLedger({ win, events, app }));
    events.start();
    const matchAudio = optional(() => createMatchAudio({
      win,
      page,
      interactionDocument: uiDocument,
      defaults: defaultMatchAudio,
    }));
    const updates = optional(() => createUpdates({ ...updateOptions, win }));
    try {
      active = {
        app,
        twoVTwo,
        drawLedger,
        rankLedger,
        events,
        matchAudio,
        updates,
        panel: mountPanel({ app, twoVTwo, drawLedger, rankLedger, matchAudio, updates }),
      };
      trace("03 入口已挂载");
      optional(() => win.requestAnimationFrame(() => {
        if (!active || uiDocument.hidden) return;
        const host = uiDocument.getElementById(ROOT_ID);
        const button = host?.shadowRoot?.querySelector(".launch");
        if (!button) return;
        const rect = button.getBoundingClientRect();
        const view = uiDocument.defaultView;
        if (!rect.width || !rect.height || rect.right <= 0 || rect.bottom <= 0 ||
            rect.left >= view.innerWidth || rect.top >= view.innerHeight ||
            view.getComputedStyle(host).visibility === "hidden")
          trace("E03 入口不可见", true);
      }));
    } catch (error) {
      uiDocument.getElementById(ROOT_ID)?.remove();
      updates?.destroy();
      matchAudio?.destroy();
      drawLedger?.destroy();
      rankLedger?.destroy();
      events.destroy();
      twoVTwo?.destroy();
      app.destroy();
      throw error;
    }
  }
  function onMutation(mutations) {
    const selector = `iframe, body, #${ROOT_ID}`;
    const hasMountChange = (node) =>
      node.matches?.(selector) || node.querySelector?.(selector);
    if (
      mutations.some((change) =>
        change.type === "attributes"
          ? change.target.localName === "iframe"
          : [...change.addedNodes, ...change.removedNodes].some(hasMountChange),
      )
    )
      reconcile();
  }
  function onLoad(event) {
    if (event.target.localName === "iframe") reconcile();
  }
  function resume() {
    if (failed || observers.length || poll != null) return;
    // An inner document may start before its load event reaches the shell.
    optional(() => frames[0]?.frame.dispatchEvent(new win.Event("yjcm-stargazer-ready")));
    document.addEventListener("load", onLoad, true);
    document.addEventListener("yjcm-stargazer-ready", onLoad, true);
    reconcile();
    if (failed) return;
    // Watch the outer game shell as well, so frame removal can retire its UI.
    for (const owner of [
      document,
      ...frames.map(({ frame }) => frame.ownerDocument),
    ]) {
      if (owner !== document) owner.addEventListener("fullscreenchange", reconcile);
      const observer = observeDOM(win, onMutation, owner.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["src"],
      });
      if (observer) observers.push(observer);
      else poll ??= win.setInterval(reconcile, 1000);
    }
  }
  function suspend() {
    document.removeEventListener("load", onLoad, true);
    document.removeEventListener("yjcm-stargazer-ready", onLoad, true);
    for (const { frame } of frames)
      frame.ownerDocument.removeEventListener("fullscreenchange", reconcile);
    for (const observer of observers.splice(0)) observer.disconnect();
    win.clearInterval(poll);
    poll = undefined;
    detach();
  }
  win.addEventListener("pagehide", suspend);
  win.addEventListener("pageshow", resume);
  // A manager may inject after DOMContentLoaded while its wrapper still says
  // "loading". Observing the live document also covers a delayed body.
  resume();
}

if (typeof window !== "undefined")
  startUserscript(
    window,
    optional(() => unsafeWindow) ?? window,
    optional(() => typeof GM_xmlhttpRequest === "function" ? GM_xmlhttpRequest : null),
  );
