const rounded = (value) => Math.round(value * 10) / 10;
const positive = (value) => Number.isFinite(value) && value > 0;

function box(x, y, width, height) {
  if (![x, y, width, height].every(Number.isFinite) || width < 1 || height < 1)
    return null;
  return {
    x: rounded(x),
    y: rounded(y),
    width: rounded(width),
    height: rounded(height),
  };
}

function mainCanvas(laya, document) {
  const candidates = [
    laya.Render?.canvas,
    laya.Render?._mainCanvas?.source,
    laya.Browser?.mainCanvas?.source,
  ];
  const byEngine = candidates.find(
    (node) =>
      node?.localName === "canvas" &&
      node.ownerDocument === document &&
      node.isConnected,
  );
  if (byEngine) return byEngine;
  const named = document.querySelectorAll("canvas#layaCanvas");
  return named.length === 1 ? named[0] : null;
}

function canvasContent(canvas, style) {
  const rect = canvas.getBoundingClientRect();
  if (!positive(rect.width) || !positive(rect.height)) return null;
  const inset = (side) => Number.parseFloat(style?.[side]) || 0;
  const left = inset("borderLeftWidth") + inset("paddingLeft");
  const right = inset("borderRightWidth") + inset("paddingRight");
  const top = inset("borderTopWidth") + inset("paddingTop");
  const bottom = inset("borderBottomWidth") + inset("paddingBottom");
  const scaleX = left || right ? rect.width / canvas.offsetWidth : 1;
  const scaleY = top || bottom ? rect.height / canvas.offsetHeight : 1;
  let x = rect.left + left * scaleX,
    y = rect.top + top * scaleY;
  let width = rect.width - (left + right) * scaleX;
  let height = rect.height - (top + bottom) * scaleY;
  if (style?.objectFit && style.objectFit !== "fill") {
    if (
      style.objectFit !== "contain" ||
      !["", "50% 50%"].includes(style.objectPosition || "")
    )
      return null;
    const scale = Math.min(width / canvas.width, height / canvas.height);
    x += (width - canvas.width * scale) / 2;
    y += (height - canvas.height * scale) / 2;
    width = canvas.width * scale;
    height = canvas.height * scale;
  }
  return box(x, y, width, height);
}

export function createAvatarProjection(laya, document) {
  const stage = laya.stage;
  const canvas = mainCanvas(laya, document);
  if (
    !canvas ||
    typeof laya.Point !== "function" ||
    stage.canvasRotation ||
    !positive(canvas.width) ||
    !positive(canvas.height)
  )
    return null;
  const win = document.defaultView;
  const style = win.getComputedStyle(canvas);
  if (
    style.visibility === "hidden" ||
    style.display === "none" ||
    style.opacity === "0"
  )
    return null;
  // The bounding box already includes CSS scale and canvas alignment. A rotated/skewed
  // canvas cannot be mapped from an axis-aligned bounding box alone.
  if (style.transform && style.transform !== "none") {
    const matrix = new win.DOMMatrixReadOnly(style.transform);
    if (
      !matrix.is2D ||
      !positive(matrix.a) ||
      !positive(matrix.d) ||
      matrix.b ||
      matrix.c
    )
      return null;
  }
  const rect = canvasContent(canvas, style);
  if (!rect) return null;
  const { a, b, c, d, tx, ty } = stage.transform ?? {
    a: stage.clientScaleX,
    b: 0,
    c: 0,
    d: stage.clientScaleY,
    tx: 0,
    ty: 0,
  };
  if (!positive(a) || !positive(d) || ![b, c, tx, ty].every(Number.isFinite))
    return null;
  const scaleX = rect.width / canvas.width;
  const scaleY = rect.height / canvas.height;
  return {
    canvas: { width: canvas.width, height: canvas.height, rect },
    project(node, { text = false, fixedSize = false, slot = false, image = false } = {}) {
      if (
        !node ||
        node.destroyed === true ||
        (!slot && (node.visible === false || node.drawed === false || node.alpha === 0))
      )
        return null;
      // Flat game renderers are drawn into an actual Sprite, and their render
      // coordinates already include the flat parent offset and scale.
      const sprite =
        typeof node.localToGlobal === "function" ? node : node.render;
      if (
        sprite?.displayedInStage === false ||
        (!slot && sprite?.visible === false) ||
        sprite?.destroyed === true ||
        typeof sprite?.localToGlobal !== "function"
      )
        return null;
      let local =
        sprite === node
          ? positive(node.width) && positive(node.height)
            ? { x: 0, y: 0, width: node.width, height: node.height }
            : !image && (fixedSize || slot) ? null : node.getSelfBounds?.()
          : {
              x: node.renderX,
              y: node.renderY,
              width: node.width * node.renderScaleX,
              height: node.height * node.renderScaleY,
            };
      if (
        !local ||
        ![local.x, local.y].every(Number.isFinite) ||
        !positive(local.width) ||
        !positive(local.height)
      )
        return null;
      if (text) {
        // Laya can draw a centered player name wider than its layout box.
        const { textWidth, textHeight, align, valign } = node;
        const scaleX = sprite === node ? 1 : node.renderScaleX;
        const scaleY = sprite === node ? 1 : node.renderScaleY;
        const extraWidth = Math.max(
          0, (positive(textWidth) ? textWidth * scaleX : 0) - local.width,
        );
        const extraHeight = Math.max(
          0, (positive(textHeight) ? textHeight * scaleY : 0) - local.height,
        );
        local = {
          x: local.x - extraWidth * (align === "right" ? 1 : align === "center" ? 0.5 : 0),
          y: local.y - extraHeight * (valign === "bottom" ? 1 : valign === "middle" ? 0.5 : 0),
          width: local.width + extraWidth,
          height: local.height + extraHeight,
        };
      }
      const x = [],
        y = [];
      for (const u of [local.x, local.x + local.width]) {
        for (const v of [local.y, local.y + local.height]) {
          const point = sprite.localToGlobal(new laya.Point(u, v));
          if (!point || ![point.x, point.y].every(Number.isFinite)) return null;
          x.push(rect.x + (a * point.x + c * point.y + tx) * scaleX);
          y.push(rect.y + (b * point.x + d * point.y + ty) * scaleY);
        }
      }
      const left = Math.max(rect.x, Math.min(...x)),
        top = Math.max(rect.y, Math.min(...y));
      return box(
        left,
        top,
        Math.min(rect.x + rect.width, Math.max(...x)) - left,
        Math.min(rect.y + rect.height, Math.max(...y)) - top,
      );
    },
  };
}
