import { existsSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { launchChromium, type PairResult } from "./core/index.js";

// How each capture state is described after a page's language: as first seen, with its collapsed
// content opened, and on a phone
export const STATE_LABEL: Record<string, string> = { default: "", expanded: " with everything expanded", mobile: " on mobile" };

const SIDE_BY_SIDE_WIDTH = 1600;

// The pip | CaTH image for one page and language that differs: pip's capture from the baseline,
// CaTH's from the check that captured it
export function sideBySidePair(
  result: Pick<PairResult, "id" | "locale" | "state" | "sourceState" | "targetState">,
  pipDir: string,
  cathDir: string
): SideBySidePair {
  return {
    name: `${result.id}-${result.locale}${result.state === "default" ? "" : `-${result.state}`}.png`,
    label: `${result.id} (${result.locale === "cy" ? "Welsh" : "English"}${STATE_LABEL[result.state] ?? ` (${result.state})`})`,
    pip: path.join(pipDir, result.id, result.locale, result.sourceState ?? result.state, "page.png"),
    cath: path.join(cathDir, result.id, result.locale, result.targetState ?? result.state, "page.png")
  };
}

// Writes one image per pair into dir, small enough to attach to a comment, and returns their names
export async function renderSideBySide(dir: string, pairs: SideBySidePair[]): Promise<string[]> {
  if (!pairs.length) return [];
  const browser = await launchChromium();
  try {
    const page = await browser.newPage({ viewport: { width: SIDE_BY_SIDE_WIDTH, height: 800 } });
    for (const pair of pairs) {
      const side = (app: string, file: string) =>
        `<figure><figcaption>${app}</figcaption>${existsSync(file) ? `<img src="${pathToFileURL(file).href}">` : `<p>No ${app} screenshot in the baseline</p>`}</figure>`;
      const html = path.join(dir, ".side-by-side.html");
      await writeFile(
        html,
        `<!doctype html><style>body{margin:0;font:16px arial,sans-serif}h1{font-size:18px;margin:12px}main{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:0 12px 12px}figure{margin:0}figcaption{font-weight:700;margin-bottom:6px}img{width:100%;border:1px solid #b1b4b6}</style><h1>${pair.label}</h1><main>${side("pip", pair.pip)}${side("CaTH", pair.cath)}</main>`
      );
      await page.goto(pathToFileURL(html).href, { waitUntil: "load" });
      await page.screenshot({ path: path.join(dir, pair.name), fullPage: true });
      await rm(html);
    }
  } finally {
    await browser.close();
  }
  return pairs.map((pair) => pair.name);
}

export interface SideBySidePair {
  name: string;
  label: string;
  pip: string;
  cath: string;
}
