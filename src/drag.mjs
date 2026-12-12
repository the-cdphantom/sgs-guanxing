// Pointer capture keeps dragging stable outside the button; only a real drag suppresses click.
export function installDrag(host, button, { load, save, win = window }) {
  let drag = null,
    suppress = false,
    position = null,
    interacted = false;
  function place(pos) {
    const rect = button.getBoundingClientRect();
    position = {
      x: Math.max(0, Math.min(pos.x, Math.max(0, win.innerWidth - rect.width))),
      y: Math.max(
        0,
        Math.min(pos.y, Math.max(0, win.innerHeight - rect.height)),
      ),
    };
    Object.assign(host.style, {
      left: position.x + "px",
      top: position.y + "px",
      right: "auto",
      bottom: "auto",
    });
  }
  button.style.touchAction = "none";
  button.style.userSelect = "none";
  button.style.cursor = "grab";
  button.title = "点击打开；拖动调整位置（自动保存）";
  button.addEventListener("pointerdown", (ev) => {
    // 句柄内的按钮、链接和表单控件保留自己的点击，不进入拖动与指针捕获。
    if (
      ev.target !== button &&
      ev.target.closest?.("button, a, input, select, label, summary")
    )
      return;
    if (ev.button !== 0 || ev.isPrimary === false) return;
    interacted = true;
    suppress = false;
    const rect = button.getBoundingClientRect();
    drag = {
      id: ev.pointerId,
      x: ev.clientX,
      y: ev.clientY,
      left: rect.left,
      top: rect.top,
      moved: false,
    };
    button.setPointerCapture?.(ev.pointerId);
  });
  button.addEventListener("pointermove", (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const dx = ev.clientX - drag.x,
      dy = ev.clientY - drag.y;
    if (Math.hypot(dx, dy) > 5) drag.moved = true;
    if (drag.moved) {
      ev.preventDefault();
      button.style.cursor = "grabbing";
      place({ x: drag.left + dx, y: drag.top + dy });
    }
  });
  function finish(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    const moved = drag.moved;
    drag = null;
    button.style.cursor = "grab";
    if (moved) {
      suppress = true;
      Promise.resolve(save(position)).catch(() => {});
    }
    if (button.hasPointerCapture?.(ev.pointerId))
      button.releasePointerCapture(ev.pointerId);
  }
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
    button.addEventListener(type, finish);
  button.addEventListener(
    "click",
    (ev) => {
      if (suppress && ev.detail !== 0) {
        suppress = false;
        ev.preventDefault();
        ev.stopImmediatePropagation();
      }
    },
    true,
  );
  const resize = () => {
    if (position) place(position);
  };
  win.addEventListener("resize", resize);
  Promise.resolve(load())
    .then((pos) => {
      if (!interacted && Number.isFinite(pos?.x) && Number.isFinite(pos?.y))
        place(pos);
    })
    .catch(() => {});
  return () => {
    interacted = true;
    win.removeEventListener("resize", resize);
  };
}
