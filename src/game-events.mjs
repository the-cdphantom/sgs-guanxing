function isManager(target) {
  return (
    target?.constructor?.name === "WBMgr" &&
    typeof target.AddEventListener === "function" &&
    typeof target.RemoveEventListener === "function" &&
    typeof target.on === "function" &&
    typeof target.off === "function"
  );
}

const READY = "Bp_Loaded";

// One temporary discovery hook shared by all passive protocol consumers.
export function createGameEvents(win, page) {
  let stopped = false,
    started = false,
    manager,
    timer,
    restore = () => {};
  const caller = {},
    handlers = new Map(),
    subscriptions = new Set(),
    topics = new Map();
  const notify = (sub, status) => {
    try {
      sub.status(status);
    } catch {}
  };
  const receive = (topic, event, replay) => {
    if (stopped || replay) return;
    for (const sub of subscriptions) {
      if (!sub.keys.has(topic)) continue;
      try {
        sub.receive(topic, event);
      } catch {}
    }
  };
  function bind(topic) {
    if (handlers.has(topic) || !manager) return;
    const target = manager;
    const fn = (event, replay) => {
      if (manager === target && handlers.get(topic) === fn)
        receive(topic, event, replay);
    };
    handlers.set(topic, fn);
    try {
      target.on(topic, caller, fn);
    } catch {
      handlers.delete(topic);
      try {
        target.off(topic, caller, fn);
      } catch {}
    }
  }
  function unbind(topic) {
    const fn = handlers.get(topic);
    if (!fn) return;
    handlers.delete(topic);
    try {
      manager?.off(topic, caller, fn);
    } catch {}
  }
  function attach(target) {
    if (stopped || manager) return;
    manager = target;
    try {
      for (const sub of subscriptions)
        for (const topic of sub.keys) bind(topic);
      for (const sub of subscriptions)
        notify(
          sub,
          [...sub.keys].every((key) => handlers.has(key))
            ? "listening"
            : "unsupported",
        );
    } finally {
      try {
        restore();
      } catch {}
    }
  }
  function discover() {
    if (stopped) return;
    try {
      const proto = page.Laya?.EventDispatcher?.prototype;
      if (!proto) return;
      win.clearInterval(timer);
      const original = Object.getOwnPropertyDescriptor(proto, "event");
      if (typeof original?.value !== "function") throw new Error("unsupported");
      function observe(topic, args) {
        let discovered;
        if (!stopped && !manager && (topic === READY || topics.has(topic))) {
          try {
            if (isManager(this)) {
              discovered = this;
              if (topic !== READY) {
                if (Array.isArray(args)) receive(topic, args[0], args[1]);
                else receive(topic, args);
              }
            }
          } catch {}
        }
        try {
          return Reflect.apply(original.value, this, arguments);
        } finally {
          // The first native dispatch keeps its original listener list.
          if (discovered) {
            try {
              attach(discovered);
            } catch {}
          }
        }
      }
      Object.defineProperty(proto, "event", { ...original, value: observe });
      restore = () => {
        if (Object.getOwnPropertyDescriptor(proto, "event")?.value === observe)
          Object.defineProperty(proto, "event", original);
      };
      for (const sub of subscriptions) notify(sub, "waiting");
    } catch {
      win.clearInterval(timer);
      try {
        restore();
      } catch {}
      for (const sub of subscriptions) notify(sub, "unsupported");
    }
  }
  return {
    subscribe(keys, receive, status = () => {}) {
      const sub = { keys: new Set(keys), receive, status };
      if (stopped) return () => {};
      subscriptions.add(sub);
      for (const topic of sub.keys)
        topics.set(topic, (topics.get(topic) || 0) + 1);
      if (manager) {
        for (const topic of sub.keys) bind(topic);
        notify(
          sub,
          [...sub.keys].every((key) => handlers.has(key))
            ? "listening"
            : "unsupported",
        );
      }
      return () => {
        if (!subscriptions.delete(sub)) return;
        for (const topic of sub.keys) {
          const count = topics.get(topic) - 1;
          if (count) topics.set(topic, count);
          else {
            topics.delete(topic);
            unbind(topic);
          }
        }
      };
    },
    start() {
      if (started || stopped) return;
      started = true;
      timer = win.setInterval(discover, 250);
      discover();
    },
    destroy() {
      stopped = true;
      win.clearInterval(timer);
      try {
        restore();
      } catch {}
      subscriptions.clear();
      topics.clear();
      for (const topic of handlers.keys()) unbind(topic);
      manager = null;
    },
  };
}
