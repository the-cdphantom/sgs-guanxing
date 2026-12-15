import { optional } from "../browser-access.mjs";

// A manual, non-modal popover sits above ordinary page stacking contexts.
export function installPageLayer(host) {
  let native = optional(() => typeof host.showPopover === "function");
  if (native) {
    host.setAttribute("popover", "manual");
    Object.assign(host.style, {
      margin: "0",
      padding: "0",
      border: "0",
      background: "transparent",
      overflow: "visible",
      color: "inherit",
    });
  }
  const layer = {
    show() {
      host.ownerDocument.addEventListener("fullscreenchange", refresh);
      host.hidden = false;
      // Chromium makes nodes outside the fullscreen subtree inert.
      const doc = host.ownerDocument;
      const full = optional(() => doc.fullscreenElement);
      const parent = full && full !== doc.documentElement && !host.contains(full) &&
        !full.matches("iframe,video,img,svg") && (native || full.localName !== "canvas") ? full : doc.body;
      if (parent && host.parentNode !== parent) parent.append(host);
      if (!native) return;
      try {
        host.setAttribute("popover", "manual");
        if (!host.matches(":popover-open")) host.showPopover();
        if (!host.matches(":popover-open")) throw new Error();
      } catch {
        native = false;
        host.removeAttribute("popover");
      }
    },
    hide() {
      layer.destroy();
      try {
        if (native && host.matches(":popover-open")) host.hidePopover();
      } catch {
        native = false;
        host.removeAttribute("popover");
      }
      host.hidden = true;
    },
    destroy() {
      host.ownerDocument.removeEventListener("fullscreenchange", refresh);
    },
  };
  function refresh() {
    if (!host.isConnected || host.hidden) return;
    if (native) optional(() => host.hidePopover());
    layer.show();
  }
  return layer;
}
