import { isGamePage } from "../platform.mjs";
import { createApp } from "../app/controller.mjs";
import { createDrawLedger } from "../draw-ledger/service.mjs";
import { createMatchAudio } from "../match-audio/service.mjs";
import { mount, ROOT_ID } from "../ui/panel.mjs";
import { createTwoVTwoService } from "../two-v-two/service.mjs";
import { createUpdates } from "../updates/service.mjs";
import bundledAudio from "stargazer-match-audio";
import bundledUpdates from "stargazer-updates";

const defaultMatchAudio = JSON.parse(bundledAudio);
const updateOptions = JSON.parse(bundledUpdates);

function sameOriginFrames(win) {
  const frames = [];
  let current = win;
  while (current.parent && current.parent !== current) {
    try {
      const parent = current.parent;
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
  if (!isGamePage(page.location.href)) return;
  const document = win.document;
  const root = document.documentElement;
  const lock = "data-yjcm-stargazer-active";
  if (root.hasAttribute(lock)) return;
  root.setAttribute(lock, "");
  const frames = sameOriginFrames(win);
  const uiDocument = frames[frames.length - 1]?.frame.ownerDocument ?? document;
  let active = null;
  function detach() {
    active?.panel.destroy();
    active?.updates.destroy();
    active?.matchAudio.destroy();
    active?.drawLedger.destroy();
    active?.twoVTwo.destroy();
    active?.app.destroy();
    active = null;
  }
  function reconcile() {
    const attached = frames.every(
      ({ document, frame }) =>
        frame.isConnected && frame.contentDocument === document,
    );
    const hasNestedGame = [...document.querySelectorAll("iframe[src]")].some(
      (frame) => isGamePage(frame.src),
    );
    if (!attached || hasNestedGame) {
      detach();
      return;
    }
    if (
      !document.body ||
      !uiDocument.body ||
      active ||
      uiDocument.getElementById(ROOT_ID)
    )
      return;
    const app = createApp({ win, page, gm });
    const twoVTwo = createTwoVTwoService(win, page);
    const drawLedger = createDrawLedger({
      win,
      page,
      loadCatalog: app.loadDrawCatalog,
    });
    const matchAudio = createMatchAudio({
      win,
      page,
      interactionDocument: uiDocument,
      defaults: defaultMatchAudio,
    });
    const updates = createUpdates({ ...updateOptions, win });
    try {
      active = {
        app,
        twoVTwo,
        drawLedger,
        matchAudio,
        updates,
        panel: mount({
          document: uiDocument,
          gameDocument: document,
          services: { ...app, twoVTwo, drawLedger, matchAudio, updates },
        }),
      };
    } catch (error) {
      updates.destroy();
      matchAudio.destroy();
      drawLedger.destroy();
      twoVTwo.destroy();
      app.destroy();
      throw error;
    }
  }
  const observer = new win.MutationObserver((mutations) => {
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
  });
  function resume() {
    reconcile();
    // Watch the outer game shell as well, so frame removal can retire its UI.
    for (const owner of [
      document,
      ...frames.map(({ frame }) => frame.ownerDocument),
    ])
      observer.observe(owner.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["src"],
      });
  }
  win.addEventListener("pagehide", () => {
    observer.disconnect();
    detach();
  });
  win.addEventListener("pageshow", resume);
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", resume, { once: true });
  else resume();
}

if (typeof window !== "undefined")
  startUserscript(
    window,
    typeof unsafeWindow === "undefined" ? window : unsafeWindow,
    typeof GM_xmlhttpRequest === "function" ? GM_xmlhttpRequest : null,
  );
