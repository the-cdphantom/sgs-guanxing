export const normalizeTheme = (mode) =>
  ["auto", "light", "dark"].includes(mode) ? mode : "auto";
const dark = {
  bg: "#151a22",
  text: "#e9edf2",
  card: "#1d2430",
  input: "#171c23",
  muted: "#a6a8ac",
  border: "#343d4c",
  accent: "#ddc48a",
  button: "#342d22",
  hover: "#504329",
  goldBorder: "#71613e",
  notice: "#2b291f",
  noticeText: "#dfcca0",
  tag: "#343025",
  time: "#9abcc9",
  good: "#a5d4ad",
  bad: "#ffb19f",
  warning: "#ffbb8c",
  link: "#a9d7ed",
  table: "#1d2430",
  stripe: "#222b37",
  thead: "#242e3d",
  code: "#151a21",
  stat: "#222934",
};
const light = {
  bg: "#f7f8fa",
  text: "#27313d",
  card: "#ffffff",
  input: "#ffffff",
  muted: "#6e7885",
  border: "#e5e9ee",
  accent: "#765e30",
  button: "#fff8e9",
  hover: "#f1e2c1",
  goldBorder: "#bba579",
  notice: "#fff4d9",
  noticeText: "#684c1e",
  tag: "#f5efdf",
  time: "#336576",
  good: "#276238",
  bad: "#a13229",
  warning: "#8c4914",
  link: "#176092",
  table: "#ffffff",
  stripe: "#f1f4f8",
  thead: "#eef2f6",
  code: "#edf0f4",
  stat: "#e9edf3",
};
const vars = (palette, scheme) =>
  `--yjcm-stargazer-scheme:${scheme};color-scheme:${scheme};` +
  Object.entries(palette)
    .map(([k, v]) => `--yjcm-stargazer-${k}:${v}`)
    .join(";");
export const THEME_CSS = `:host,:root{${vars(dark, "dark")}}:host([data-theme="light"]),:root[data-theme="light"]{${vars(light, "light")}}@media(prefers-color-scheme:light){:root[data-theme="auto"]{${vars(light, "light")}}}`;

export function installTheme(
  host,
  select,
  { load, save, media, onError = () => {} },
) {
  let mode = "auto",
    changed = false,
    writes = Promise.resolve();
  function apply() {
    host.dataset.theme =
      mode === "auto" ? (media?.matches ? "dark" : "light") : mode;
    select.value = mode;
  }
  const systemChange = () => {
    if (mode === "auto") apply();
  };
  media?.addEventListener?.("change", systemChange);
  const change = () => {
    changed = true;
    mode = normalizeTheme(select.value);
    apply();
    const value = mode;
    writes = writes.then(() => save(value)).catch(onError);
  };
  select.addEventListener("change", change);
  apply();
  const ready = Promise.resolve()
    .then(load)
    .then((value) => {
      if (!changed) {
        mode = normalizeTheme(value);
        apply();
      }
    })
    .catch(onError);
  return {
    get mode() {
      return mode;
    },
    ready,
    destroy() {
      changed = true;
      select.removeEventListener("change", change);
      media?.removeEventListener?.("change", systemChange);
    },
  };
}
