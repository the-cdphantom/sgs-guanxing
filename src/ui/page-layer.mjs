// A manual, non-modal popover sits above ordinary page stacking contexts.
export function installPageLayer(host) {
  let native = typeof host.showPopover === "function";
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
  return {
    show() {
      host.hidden = false;
      if (!native || host.matches(":popover-open")) return;
      try {
        host.showPopover();
      } catch {
        native = false;
        host.removeAttribute("popover");
      }
    },
    hide() {
      if (native && host.matches(":popover-open")) host.hidePopover();
      host.hidden = true;
    },
  };
}
