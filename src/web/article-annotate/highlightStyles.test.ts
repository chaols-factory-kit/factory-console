// @vitest-environment node
import { resolve } from "node:path";
import { build } from "vite";
import { beforeAll, describe, expect, it } from "vitest";

// 看的是打包後的樣式，不是原始檔：壓縮器會改寫顏色寫法，原始檔看起來對、打包後可能是透明的。
const DARK = ':root[data-mantine-color-scheme=dark]';
let css = "";

beforeAll(async () => {
  const result = await build({
    configFile: resolve(process.cwd(), "vite.config.ts"),
    logLevel: "silent",
    build: { write: false, rolldownOptions: { input: resolve(process.cwd(), "src/web/styles.css") } },
  });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) => ("output" in r ? r.output : []));
  css = outputs
    .flatMap((o) => (o.type === "asset" && o.fileName.endsWith(".css") ? [String(o.source)] : []))
    .join("");
}, 60_000);

/** 打包後某個選擇器的底色。引號拿掉再比，壓縮器留不留引號都一樣。 */
function backgrounds(selector: string): string[] {
  const found: string[] = [];
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selectors!.replaceAll('"', "").split(",").includes(selector)) continue;
    const value = /(?:^|;)background(?:-color)?:([^;]+)/.exec(body!)?.[1];
    if (value) found.push(value);
  }
  return found;
}

describe("打包後的標註底色", () => {
  it.each([
    ["notes", "#ffec99", "#5c4a00"],
    ["pick", "#a5d8ff", "#1c5a8c"],
    ["active", "#ffd43b", "#8a6d00"],
  ])("%s 的亮色與暗色都是看得到的顏色，暗色跟控制台的外觀設定走", (name, light, dark) => {
    expect(backgrounds(`::highlight(${name})`)).toEqual([light]);
    expect(backgrounds(`${DARK} ::highlight(${name})`)).toEqual([dark]);
  });
});
