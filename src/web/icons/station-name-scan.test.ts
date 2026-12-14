import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// 掃 src/web/ 底下非測試的 .tsx：站名要配圖示（docs/design-system.md「站名」）。
// 靠文字比對，沒有型別幫忙：寧可多報，讓例外名單把原因寫下來。

export type Finding = { file: string; line: number; text: string };

const WEB = join(import.meta.dirname, "..");
const ICON_IN_ELEMENT = /<StationName\b|<Icon\s+of=|\bBoxIcon\b|\bCardBoxIcon\b/;
// (a) 直接印框名或站名的運算式：{x.box}、{s.station}、{station.station}
const PRINTS_BOX = /^\s*[\w$.?!]*\.(box|station)\s*$/;
// (b) JSX 文字裡寫死的站名加「站」
const HARD_STATION = /(入口|分辨|規格|實作|審查|驗證|上線|監控)站/;

type Pending = Finding & { hops: number };
type Ctx = { kind: "el"; start: number; flagged: Pending[] } | { kind: "brace" };

const isIdent = (c: string | undefined): boolean => c !== undefined && /[\w$]/.test(c);

// 跳過一段字串；i 指向開頭的引號，回傳結尾引號之後。
function skipString(src: string, i: number): number {
  const q = src[i];
  let j = i + 1;
  while (j < src.length && src[j] !== q) {
    if (src[j] === "\\") j++;
    else if (q === "`" && src[j] === "$" && src[j + 1] === "{") j = skipBraces(src, j + 1) - 1;
    j++;
  }
  return j + 1;
}

// 跳過一組 {…}；i 指向 {，回傳 } 之後。
function skipBraces(src: string, i: number): number {
  let depth = 0;
  let j = i;
  while (j < src.length) {
    const c = src[j];
    if (c === "'" || c === '"' || c === "`") {
      j = skipString(src, j);
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return j + 1;
    j++;
  }
  return j;
}

// 一個 < 是不是 JSX 標籤的開頭（而不是泛型或比較）。
function opensTag(src: string, i: number, inChild: boolean): boolean {
  if (!/[A-Za-z/>]/.test(src[i + 1] ?? "")) return false;
  if (inChild) return true;
  if (isIdent(src[i - 1])) return false;
  let k = i - 1;
  while (k >= 0 && /\s/.test(src[k]!)) k--;
  if (k < 0) return true;
  if (isIdent(src[k])) return /\b(return|default)$/.test(src.slice(Math.max(0, k - 7), k + 1));
  return /[(,?:&|={}\[;>]/.test(src[k]!);
}

export function scanSource(file: string, src: string): Finding[] {
  const out: Finding[] = [];
  const lineOf = (i: number): number => src.slice(0, i).split("\n").length;
  const textOf = (i: number): string => src.split("\n")[lineOf(i) - 1]!.trim();
  const stack: Ctx[] = [];
  // 站名那一行的元素沒有圖示時，再看它外面那一層：圖示常放在隔壁的 span。只往外看一層。
  const closeEl = (el: Extract<Ctx, { kind: "el" }>, end: number): void => {
    if (ICON_IN_ELEMENT.test(src.slice(el.start, end))) return;
    const parent = [...stack].reverse().find((c) => c.kind === "el");
    for (const f of el.flagged) {
      if (f.hops === 0 && parent?.kind === "el") parent.flagged.push({ ...f, hops: 1 });
      else out.push({ file: f.file, line: f.line, text: f.text });
    }
  };
  const flag = (i: number): void => {
    const top = stack[stack.length - 1];
    const f: Pending = { file, line: lineOf(i), text: textOf(i), hops: 0 };
    if (top?.kind === "el") top.flagged.push(f);
  };

  let i = 0;
  while (i < src.length) {
    const top = stack[stack.length - 1];
    const inChild = top?.kind === "el";
    const c = src[i]!;

    if (!inChild) {
      if (c === "'" || c === '"' || c === "`") {
        i = skipString(src, i);
        continue;
      }
      if (c === "/" && src[i + 1] === "/") {
        while (i < src.length && src[i] !== "\n") i++;
        continue;
      }
      if (c === "/" && src[i + 1] === "*") {
        const end = src.indexOf("*/", i + 2);
        i = end < 0 ? src.length : end + 2;
        continue;
      }
      if (stack.length > 0 && c === "{") {
        stack.push({ kind: "brace" });
        i++;
        continue;
      }
      if (stack.length > 0 && c === "}") {
        stack.pop();
        i++;
        continue;
      }
      // 沒有任何元素開著時，{ } 是一般程式碼，不用記。
    }

    if (c === "{" && inChild) {
      const end = skipBraces(src, i);
      if (PRINTS_BOX.test(src.slice(i + 1, end - 1))) {
        flag(i);
        i = end;
        continue;
      }
      stack.push({ kind: "brace" });
      i++;
      continue;
    }

    if (c === "<" && opensTag(src, i, inChild)) {
      if (src[i + 1] === "/") {
        const end = src.indexOf(">", i);
        const el = stack.pop();
        if (el?.kind === "el") closeEl(el, end + 1);
        i = end + 1;
        continue;
      }
      // 開標籤：讀到 > 為止，屬性裡的 { } 與字串整段跳過。
      let j = i + 1;
      while (j < src.length && src[j] !== ">") {
        if (src[j] === "{") j = skipBraces(src, j);
        else if (src[j] === '"' || src[j] === "'") j = skipString(src, j);
        else j++;
      }
      const selfClosing = src[j - 1] === "/";
      if (!selfClosing) stack.push({ kind: "el", start: i, flagged: [] });
      i = j + 1;
      continue;
    }

    if (inChild) {
      let j = i;
      while (j < src.length && src[j] !== "<" && src[j] !== "{") j++;
      const m = HARD_STATION.exec(src.slice(i, j));
      if (m) flag(i + m.index);
      i = Math.max(j, i + 1);
      continue;
    }
    i++;
  }
  return out;
}

// 例外名單。原因只准兩種：純文字處、沒人用的元件。
export type Reason = "純文字處" | "沒人用的元件";
export type Exception = { file: string; has: string; reason: Reason };

export const EXCEPTIONS: Exception[] = [
  { file: "src/web/line/StationBox.tsx", has: "{props.station}", reason: "沒人用的元件" },
];

export function unmatchedExceptions(findings: Finding[], list: Exception[]): Exception[] {
  return list.filter((e) => !findings.some((f) => f.file === e.file && f.text.includes(e.has)));
}

export function unexplained(findings: Finding[], list: Exception[]): Finding[] {
  return findings.filter((f) => !list.some((e) => e.file === f.file && f.text.includes(e.has)));
}

export function describeFindings(findings: Finding[]): string {
  return findings.map((f) => `${f.file}:${f.line}  ${f.text}`).join("\n");
}

function webFiles(): string[] {
  return (readdirSync(WEB, { recursive: true }) as string[])
    .filter((p) => p.endsWith(".tsx") && !p.endsWith(".test.tsx"))
    .map((p) => relative(WEB, join(WEB, p)))
    .sort();
}

function scanWeb(): Finding[] {
  return webFiles().flatMap((p) => scanSource(`src/web/${p}`, readFileSync(join(WEB, p), "utf8")));
}

describe("站名一律圖示加站名", () => {
  it("src/web/ 沒有站名沒配圖示（例外名單以外）", () => {
    const bad = unexplained(scanWeb(), EXCEPTIONS);
    expect(bad.length, `站名沒配圖示：\n${describeFindings(bad)}`).toBe(0);
  });

  it("例外名單每一條都對得到一行", () => {
    const dead = unmatchedExceptions(scanWeb(), EXCEPTIONS);
    expect(dead, "名單裡這幾條對不到行，刪掉").toEqual([]);
  });

  it("例外名單每一條的原因是純文字處或沒人用的元件", () => {
    for (const e of EXCEPTIONS) expect(["純文字處", "沒人用的元件"], `${e.file}：${e.has}`).toContain(e.reason);
  });
});

describe("掃描本身", () => {
  const bad = [
    "export function A({ t }: { t: { place: { box: string } } }) {",
    "  return (",
    "    <div>",
    "      <span>{t.place.box}</span>",
    "      <p>分辨站的提問</p>",
    "    </div>",
    "  );",
    "}",
  ].join("\n");

  it("沒配圖示的原始碼會被抓到，訊息含檔案與行號", () => {
    const found = scanSource("src/web/Fake.tsx", bad);
    expect(found.map((f) => f.line)).toEqual([4, 5]);
    expect(describeFindings(found)).toContain("src/web/Fake.tsx:4");
    expect(describeFindings(found)).toContain("src/web/Fake.tsx:5");
  });

  it("同一個元素有 StationName、BoxIcon、CardBoxIcon 或 <Icon of= 就算配了", () => {
    for (const icon of [
      "<StationName box={x.box} />",
      "<Icon of={BoxIcon[x.box]} />",
      "<Icon of={CardBoxIcon[x.box]} />",
      "<Icon of={grp.icon} />",
    ]) {
      const ok = `const A = () => (<span>${icon}{x.box}</span>);`;
      expect(scanSource("a.tsx", ok), icon).toEqual([]);
    }
  });

  it("屬性、註解、字串裡的站名不算", () => {
    const ok = [
      "const A = () => (",
      "  <div title={`${x.box}`} aria-label=\"分辨站\">",
      "    {/* 分辨站 */}",
      "    {cond ? \"審查站\" : null}",
      "    <StationName box={x.box}>站</StationName>",
      "  </div>",
      ");",
    ].join("\n");
    expect(scanSource("a.tsx", ok)).toEqual([]);
  });

  it("名單裡對不到行的條目會被抓到", () => {
    const found = scanSource("src/web/Fake.tsx", bad);
    const list: Exception[] = [
      { file: "src/web/Fake.tsx", has: "{t.place.box}", reason: "純文字處" },
      { file: "src/web/Fake.tsx", has: "不存在的行", reason: "純文字處" },
    ];
    expect(unmatchedExceptions(found, list).map((e) => e.has)).toEqual(["不存在的行"]);
    expect(unexplained(found, list).map((f) => f.line)).toEqual([5]);
  });
});
