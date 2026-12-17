import metadata from "../package.json" with { type: "json" };
import { optional } from "./browser-access.mjs";
import { DEFAULT_URL, sourceKey } from "./core.mjs";

const gamePage = /^\/(10|x|10th)\/pc(?:\/(?:(?:[a-z0-9]+_)?index\.(?:php|html))?)?$/i;
const configPath = /\/res\/config\/Config\.sgs$/i;

function publicURL(value, base) {
  try {
    const url = new URL(value, base);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.port
    )
      return null;
    return url;
  } catch {
    return null;
  }
}

export function isGamePage(value) {
  const url = publicURL(value);
  return (
    !!url &&
    (url.hostname === "sanguosha.com" ||
      url.hostname.endsWith(".sanguosha.com")) &&
    gamePage.test(url.pathname)
  );
}

export function trustedConfig(value, base) {
  const url = publicURL(value, base);
  if (!url || !configPath.test(url.pathname)) return null;
  if (
    !url.hostname.endsWith(".sanguosha.com") &&
    url.hostname !== "game.4399iw2.com"
  )
    return null;
  url.hash = "";
  return url.href;
}

export function trustedAnnouncement(value) {
  const url = publicURL(value);
  return (
    !!url &&
    url.origin === "https://x.sanguosha.com" &&
    /^\/news(?:\/|$)/.test(url.pathname)
  );
}

export function discoverConfig(page) {
  const base = page.location?.href;
  const resources = optional(() => page.performance.getEntriesByType("resource")) || [];
  for (const entry of [...resources].reverse()) {
    const url = trustedConfig(entry.name, base);
    // Our own downloads also appear here. They must not pin the next scan
    // to a backup after the game's original source recovers.
    if (url && !new URL(url).searchParams.has("_yjcm_stargazer"))
      return { url, via: "resource" };
  }

  const roots = [optional(() => page.configCustomUrl), optional(() => page.staticRoot)];
  for (const root of roots) {
    if (typeof root !== "string" || !root.trim()) continue;
    const direct = trustedConfig(root, base);
    if (direct) return { url: direct, via: "client-root" };
    const directory = publicURL(root, base);
    if (!directory) continue;
    directory.pathname = directory.pathname.replace(/\/?$/, "/");
    const url = trustedConfig("res/config/Config.sgs", directory);
    if (url) return { url, via: "client-root" };
  }

  // The known official entry can also be loaded by WeGame without timing data.
  if (roots.every((root) => !root) && isGamePage(base)) {
    const url = new URL(base);
    const prefix = gamePage.exec(url.pathname)[1].toLowerCase();
    url.pathname = `/${prefix}/pc/res/config/Config.sgs`;
    return { url: url.origin + url.pathname, via: "official-entry" };
  }
  throw new Error(
    "尚未识别本端配置。请进入游戏后重试，或填写可信的公开 Config.sgs 地址。",
  );
}

export function discoverURL(page) {
  return discoverConfig(page).url;
}

export function configCandidates(page, manual) {
  if (manual) {
    const url = trustedConfig(manual);
    if (!url) throw new Error("请填写官方公开的数据地址（Config.sgs）");
    return [{ url, key: sourceKey(url), fallback: false }];
  }
  const detected = optional(() => discoverURL(page));
  const sources = [];
  // Never copy channel parameters or page credentials to a backup URL.
  for (const url of [detected, DEFAULT_URL, DEFAULT_URL.replace("/10/", "/x/")]) {
    if (!url) continue;
    const key = sourceKey(url);
    if (!sources.some(source => source.key === key))
      sources.push({ url, key, fallback: url !== detected });
  }
  return sources;
}

function redact(value) {
  const url = publicURL(value);
  return url && url.origin + url.pathname;
}

export function diagnostics(page) {
  let found, error;
  try {
    found = discoverConfig(page);
  } catch (failure) {
    error = failure.message;
  }
  const resources = optional(() => page.performance.getEntriesByType("resource")) || [];
  return {
    schema: 1,
    version: metadata.version,
    page: redact(page.location?.href),
    engine:
      (page.navigator?.userAgent || "").match(
        /(?:Chrome|Chromium|Electron)\/[\d.]+/g,
      ) || [],
    config: found ? redact(found.url) : null,
    via: found?.via ?? null,
    error: error ?? null,
    resourceConfigs: [
      ...new Set(
        resources
          .map(({ name }) => trustedConfig(name, page.location?.href))
          .filter(Boolean)
          .map(redact),
      ),
    ],
  };
}
