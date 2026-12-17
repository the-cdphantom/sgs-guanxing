import { trustedAnnouncement, trustedConfig } from "./platform.mjs";

const CONFIG_LIMIT = 40 * 1024 * 1024;
const NEWS_LIMIT = 8 * 1024 * 1024;

async function publicFetch(
  url,
  { fetcher, gm, origin, signal, allows, type, limit, timeout },
) {
  if (!allows(url)) throw new Error("公开资源地址不受支持");
  if (signal?.aborted) throw new Error("公开资源下载已取消");
  const validResponse = (value) => !value || (allows(value) &&
    (type !== "arraybuffer" || trustedConfig(value) === trustedConfig(url)));
  if (!gm || new URL(url).origin === origin) {
    let response;
    try {
      response = await fetcher(url, {
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        signal,
      });
    } catch {
      if (signal?.aborted) throw new Error("公开资源下载已取消或超时");
      if (!gm || type !== "arraybuffer") throw new Error("无法连接公开资源");
      // No origin here: retry once via the anonymous extension transport.
      return publicFetch(url, { gm, signal, allows, type, limit, timeout });
    }
    if (response.redirected || !validResponse(response.url))
      throw new Error("公开资源响应地址不受支持");
    if (response.ok && !response.body)
      throw new Error("公开资源未返回内容（HTTP " + response.status + "）");
    return response;
  }

  return new Promise((resolve, reject) => {
    let request,
      done = false;
    function finish(error, response) {
      if (done) return;
      done = true;
      signal?.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve(response);
    }
    function abort() {
      finish(new Error("公开资源下载已取消或超时"));
      request?.abort();
    }
    if (signal?.aborted) return abort();
    signal?.addEventListener("abort", abort, { once: true });
    try {
      request = gm({
        method: "GET",
        url,
        anonymous: true,
        redirect: "error",
        responseType: type,
        timeout,
        onload(response) {
          try {
            if (!validResponse(response.finalUrl))
              throw new Error("公开资源响应地址不受支持");
            if (response.status < 200 || response.status >= 300)
              throw new Error("公开资源 HTTP " + response.status);
            const body =
              type === "text" ? response.responseText : response.response;
            const size = body?.byteLength ?? body?.length ?? 0;
            if (response.status === 204 || response.status === 205 || !size)
              throw new Error(
                "公开资源未返回内容（HTTP " + response.status + "）",
              );
            if (size > limit) throw new Error("公开资源超过大小限制");
            finish(null, new Response(body, { status: response.status }));
          } catch (error) {
            finish(error);
          }
        },
        onprogress({ loaded, total }) {
          if (loaded <= limit && (!total || total <= limit)) return;
          finish(new Error("公开资源超过大小限制"));
          request?.abort();
        },
        onerror: () => finish(new Error("无法连接公开资源")),
        ontimeout: () => finish(new Error("公开资源连接超时")),
        onabort: () => finish(new Error("公开资源下载已取消")),
      });
    } catch (error) {
      finish(error);
    }
  });
}

export function configFetcher({ fetcher, gm, origin }) {
  return (url, { signal } = {}) =>
    publicFetch(url, {
      fetcher,
      gm,
      origin,
      signal,
      allows: trustedConfig,
      type: "arraybuffer",
      limit: CONFIG_LIMIT,
      timeout: 60000,
    });
}

export async function fetchAnnouncementText(
  url,
  { fetcher, gm, origin, signal },
) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  else signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, 15000);
  try {
    const response = await publicFetch(url, {
      fetcher,
      gm,
      origin,
      signal: controller.signal,
      allows: trustedAnnouncement,
      type: "text",
      limit: NEWS_LIMIT,
      timeout: 15000,
    });
    if (!response.ok) throw new Error("官网 HTTP " + response.status);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = "",
      size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > NEWS_LIMIT) {
        await reader.cancel();
        throw new Error("公告超过大小限制");
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}
