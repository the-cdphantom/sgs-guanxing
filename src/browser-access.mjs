// Some extension worlds expose a property but throw as soon as it is read.
export function optional(read) {
  try {
    return read();
  } catch {
    return undefined;
  }
}

export function database(win) {
  return optional(() => win.indexedDB) ?? {
    open() {
      throw new DOMException("请允许游戏网站保存本地数据后刷新页面", "SecurityError");
    },
  };
}

export function observeDOM(win, callback, target, options) {
  const observer = optional(() => new win.MutationObserver(callback));
  if (!observer) return;
  try {
    observer.observe(target, options);
    return observer;
  } catch {
    optional(() => observer.disconnect());
  }
}
