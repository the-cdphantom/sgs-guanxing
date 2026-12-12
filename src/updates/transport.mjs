import { approvedUrl, RELEASE_LIMIT } from "./release.mjs";

export async function fetchRelease(win, address, { signal }) {
  const url = approvedUrl(address, "/release.json").href;
  const response = await win.fetch(url, {
    credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
    cache: "no-store", signal,
  });
  if (response.status !== 200 || response.redirected || response.url !== url || !response.body)
    throw new Error("更新渠道没有返回版本消息");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "", size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > RELEASE_LIMIT) throw new Error("更新消息过大");
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}
