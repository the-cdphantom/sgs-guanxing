import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { parseAnnouncement } from "../../src/official.mjs";

const dom = new JSDOM(readFileSync(new URL("./official-current.html", import.meta.url), "utf8"));
const article = parseAnnouncement(dom.window.document, "https://x.sanguosha.com/news/20260929_3980_1514.html");
dom.window.close();
export default { articles: [article] };
