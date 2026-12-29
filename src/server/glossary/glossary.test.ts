import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseClaude, parseContext, readGlossary } from "./glossary.ts";

const CONTEXT = `# CONTEXT.md

<!-- fac:shared:start -->

## 工廠運作

### 站 (station)

站是產品產線上的一道工序。每一站有一份 skill。

_避免_：階段、步驟

### 關卡 (gate)

關卡是一站裡「人說對不對」的那個點。

第二段不要。

_避免_：審查

## 這個產品
`;

const CLAUDE = `# CLAUDE.md

| 狀態標籤 | 意思 |
|---|---|
| \`fac-triage\` | 待分辨 |
| \`fac-review-clean\` ／ \`fac-review-flagged\` | 審查站的產出 |
| 入口 | 不是詞 |
| \`fac-ready\` 加字 | 第一格不純 |
| \`fac-gate\` | CLAUDE 的說法 |
`;

describe("parseContext", () => {
  it("### 站 (station) 解析成兩個詞，同一條定義", () => {
    const e = parseContext(CONTEXT).filter((x) => x.definition.startsWith("站是"));
    expect(e.map((x) => x.term)).toEqual(["站", "station"]);
    expect(e[0]!.definition).toBe(e[1]!.definition);
    expect(e[0]!.source).toBe("CONTEXT.md");
  });

  it("_避免_ 那一行不在定義裡；只拿第一段", () => {
    const all = parseContext(CONTEXT);
    expect(all.some((x) => x.definition.includes("_避免_"))).toBe(false);
    expect(all.find((x) => x.term === "gate")!.definition).toBe("關卡是一站裡「人說對不對」的那個點。");
  });

  it("_避免_ 緊接在定義下一行時也不進定義", () => {
    const e = parseContext("### 站 (station)\n\n站是工序。\n_避免_：階段\n");
    expect(e[0]!.definition).toBe("站是工序。");
  });
});

describe("parseClaude", () => {
  it("／ 拆成兩個詞，定義是第二格", () => {
    const e = parseClaude(CLAUDE);
    expect(e.map((x) => x.term)).toEqual(["fac-triage", "fac-review-clean", "fac-review-flagged", "fac-gate"]);
    expect(e[1]!.definition).toBe("審查站的產出");
    expect(e[2]!.definition).toBe("審查站的產出");
    expect(e[0]!.source).toBe("CLAUDE.md");
  });
});

describe("讀進來的字換名", () => {
  it("parseContext：詞與定義的「風險說明」都換成「程式檢查結果」", () => {
    const e = parseContext("### 風險說明 (risk note)\n\n風險說明是審查站的產出。\n");
    expect(e.map((x) => x.term)).toEqual(["程式檢查結果", "risk note"]);
    expect(e[0]!.definition).toBe("程式檢查結果是審查站的產出。");
  });

  it("parseClaude：定義也換", () => {
    const e = parseClaude("| `fac-gate-reviewed` | 看過風險說明了 |\n");
    expect(e[0]!.definition).toBe("看過程式檢查結果了");
  });
});

describe("readGlossary", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });
  function dir(files: Record<string, string>): string {
    const d = mkdtempSync(join(tmpdir(), "glossary-"));
    dirs.push(d);
    for (const [n, c] of Object.entries(files)) writeFileSync(join(d, n), c);
    return d;
  }

  it("同一個詞兩份都有時用 CONTEXT.md 的", async () => {
    const r = await readGlossary(
      dir({ "CONTEXT.md": "### 關卡 (fac-gate)\n\n來自 CONTEXT。\n", "CLAUDE.md": CLAUDE }),
    );
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    const hits = r.entries.filter((x) => x.term === "fac-gate");
    expect(hits).toHaveLength(1);
    expect(hits[0]!.source).toBe("CONTEXT.md");
    expect(r.entries.some((x) => x.term === "fac-triage" && x.source === "CLAUDE.md")).toBe(true);
    expect(r.missing).toEqual([]);
  });

  it("一份讀不到回 missing", async () => {
    const r = await readGlossary(dir({ "CONTEXT.md": CONTEXT }));
    expect(r.status).toBe("ok");
    if (r.status === "ok") expect(r.missing).toEqual(["CLAUDE.md"]);
  });

  it("兩份都讀不到回 unreadable", async () => {
    const r = await readGlossary(dir({}));
    expect(r.status).toBe("unreadable");
    if (r.status === "unreadable") expect(r.reason).toContain("CONTEXT.md");
  });
});
