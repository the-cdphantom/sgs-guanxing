export const DEFAULT_SETTINGS = {
  auto: false,
  scanOnOpen: false,
  minutes: 30,
  url: "",
};
export function createScanSchedule(w, run) {
  let interval, startup, onLoad, onVisible;
  function cancelStartup() {
    w.clearTimeout(startup);
    if (onLoad) w.removeEventListener("load", onLoad);
    if (onVisible)
      w.document.removeEventListener("visibilitychange", onVisible);
    onLoad = onVisible = null;
  }
  function update(settings) {
    w.clearInterval(interval);
    if (!settings.scanOnOpen) cancelStartup();
    if (settings.auto)
      interval = w.setInterval(() => {
        if (!w.document.hidden) {
          cancelStartup();
          void run("scheduled");
        }
      }, settings.minutes * 60000);
  }
  function start(settings) {
    update(settings);
    if (!settings.scanOnOpen) return;
    onVisible = () => {
      if (w.document.hidden) return;
      cancelStartup();
      void run("startup");
    };
    onLoad = () => {
      startup = w.setTimeout(() => {
        if (w.document.hidden)
          w.document.addEventListener("visibilitychange", onVisible);
        else onVisible();
      }, 30000);
    };
    if (w.document.readyState === "complete") onLoad();
    else w.addEventListener("load", onLoad, { once: true });
  }
  return {
    start,
    update,
    cancelStartup,
    dispose() {
      cancelStartup();
      w.clearInterval(interval);
    },
  };
}
