// 基础 HTML 转义：独立成无依赖模块，避免 report.mjs 与 intel-view.mjs 互相引用。
export const escapeHTML = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
