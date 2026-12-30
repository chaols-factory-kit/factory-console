import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { maskSecrets } from "./mask.ts";

// stream-view.py 的 mask 要跟 mask.ts 的 maskSecrets 一致。改任何一邊，這裡會紅。
const VIEW = resolve(process.cwd(), ".factory/worker/stream-view.py");
const MASK_TS = resolve(process.cwd(), "src/server/docker/mask.ts");
const KNOWN_PATTERNS = 5; // mask.ts 裡 `_RE =` 的個數。加了新樣式，這裡與輸入集都要補

const LOAD = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("sv", sys.argv[1])
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
op = sys.argv[2]
data = json.load(sys.stdin)
if op == "mask":
    out = [m.mask(s) for s in data]
else:
    out = [m.short(s, m.ERR_MAX if op == "err" else m.MAX) for s in data]
json.dump(out, sys.stdout, ensure_ascii=False)
`;

function py(op: "mask" | "err" | "desc", inputs: string[]): string[] {
  const out = execFileSync("python3", ["-I", "-c", LOAD, VIEW, op], {
    input: JSON.stringify(inputs),
    encoding: "utf-8",
  });
  return JSON.parse(out) as string[];
}

const body = "Ab1Cd2Ef3Gh4Ij5Kl6Mn7"; // 21 個英數字元
const inputs = [
  ...["ghp_", "gho_", "ghu_", "ghs_", "ghr_", "github_pat_"].map((p) => `x ${p}${body} y`),
  `key sk-ant-api03-${body}-_ end`,
  ...["GH_TOKEN", "GITHUB_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN"].map((n) => `${n}=short-value next`),
  "Authorization: Bearer abc",
  "authorization: token abc",
  "Authorization: Basic dXNlcjpwYXNz",
  `curl -H 'x' Bearer ${body}`,
  "Bearer short",
  "ghp_Ab1Cd2Ef3Gh4\nIj5Kl6Mn7Op8 tail", // 被換行切開
  "ghp_Ab1Cd2Ef3Gh4\r\nIj5Kl6Mn7Op8 tail",
  "sk-ant-Ab1Cd2Ef3Gh4\nIj5Kl6Mn7Op8",
  "ghp_tooshort and sk-ant-short", // 不到 20 字元
  "github_pat_abc123",
  "沒有憑證的一行字 hello",
  "xGH_TOKEN=abc",
  `一行 ghp_${body} 與\nGH_TOKEN=zzz 與 Authorization: Bearer q\n結尾`,
  "",
];

describe("stream-view.py 的 mask 與 mask.ts 一致", () => {
  it("同一組輸入，輸出相同", () => {
    const got = py("mask", inputs);
    inputs.forEach((s, i) => expect(got[i], JSON.stringify(s)).toBe(maskSecrets(s)));
  });

  it("輸入集涵蓋 mask.ts 每一條樣式", () => {
    const src = readFileSync(MASK_TS, "utf-8");
    expect(src.match(/_RE =/g)?.length).toBe(KNOWN_PATTERNS);
  });
});

describe("先遮再截與兩個上限", () => {
  it("錯誤訊息：權杖卡在 2,000 字邊界，沒有殘片", () => {
    const token = `ghp_${body}`;
    const text = "a".repeat(2000 - 10) + " " + token + " tail";
    const [out] = py("err", [text]);
    expect(out).not.toMatch(/ghp_|Ab1Cd/);
    expect(out).toContain("[已遮]");
  });

  it("錯誤訊息上限約 2,000 字，並標明截斷", () => {
    const [out] = py("err", ["x".repeat(5000)]);
    expect(out.startsWith("x".repeat(2000))).toBe(true);
    expect(out.endsWith("…（已截斷）")).toBe(true);
    expect(out.length).toBeLessThan(2020);
  });

  it("描述行維持 160 字", () => {
    const [out] = py("desc", ["y".repeat(500)]);
    expect(out.length).toBe(160);
    expect(out.endsWith("…")).toBe(true);
  });

  it("描述行也先遮再截", () => {
    const [out] = py("desc", ["z".repeat(150) + ` ghp_${body}`]);
    expect(out).not.toMatch(/ghp_|Ab1Cd/);
  });
});

function events(isError: boolean): string {
  const lines = [
    { type: "system", subtype: "init", model: "m" },
    {
      type: "assistant",
      message: {
        id: "a",
        content: [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "ls" } }],
      },
    },
    {
      type: "user",
      message: {
        content: [
          {
            type: "tool_result",
            tool_use_id: "t1",
            is_error: true,
            content: `permission denied GH_TOKEN=ghp_${body} ${"q".repeat(3000)}`,
          },
        ],
      },
    },
    {
      type: "result",
      subtype: isError ? "error" : "success",
      is_error: isError,
      num_turns: 1,
      duration_ms: 1000,
      result: `完成 ghp_${body}`,
    },
  ];
  return lines.map((l) => JSON.stringify(l)).join("\n") + "\n";
}

describe("存 .jsonl", () => {
  const token = `ghp_${body}`;

  function run(lines: unknown[]) {
    const jsonl = join(mkdtempSync(join(tmpdir(), "runlog-")), "x.jsonl");
    const input = lines.map((l) => JSON.stringify(l)).join("\n") + "\n";
    const r = spawnSync("python3", ["-I", VIEW, jsonl], { input, encoding: "utf-8" });
    expect(r.status).toBe(0);
    const text = readFileSync(jsonl, "utf-8");
    const events = text
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as Record<string, unknown>);
    return { text, events };
  }

  const toolUse = (input: unknown) => ({
    type: "assistant",
    message: { id: "a", content: [{ type: "tool_use", id: "t1", name: "Bash", input }] },
  });
  const result = (text: string) => ({ type: "result", subtype: "success", is_error: false, num_turns: 1, result: text });

  it("指令與最後的報告：權杖遮掉，欄位與其他值不變", () => {
    const { text, events } = run([
      toolUse({ command: `curl -H "Authorization: Bearer ${token}" x`, timeout: 5, run_in_background: true }),
      result(`完成 ${token}`),
    ]);
    expect(text).not.toMatch(/ghp_|Ab1Cd/);
    expect(events[0].input).toEqual({
      command: 'curl -H "Authorization: Bearer [已遮] x',
      timeout: 5,
      run_in_background: true,
    });
    expect(Object.keys(events[0])).toEqual(["type", "t", "id", "name", "input"]);
    expect(events[1].result).toBe("完成 [已遮]");
    expect(events[1].num_turns).toBe(1);
  });

  it("輸入裡一層一層包著的值也遮，被換行切開的也遮", () => {
    const { text, events } = run([
      toolUse({ edits: [{ new_string: `GH_TOKEN=${token}\n下一行`, replace_all: false, note: null }] }),
      toolUse({ command: "echo ghp_Ab1Cd2Ef3Gh4\nIj5Kl6Mn7Op8" }),
      result("好"),
    ]);
    expect(text).not.toMatch(/ghp_|Ab1Cd|Ij5Kl/);
    expect(events[0].input).toEqual({ edits: [{ new_string: "GH_TOKEN=[已遮]\n下一行", replace_all: false, note: null }] });
    expect(events[1].input).toEqual({ command: "echo [已遮]" });
  });
});

describe("存 .log", () => {
  it(".log 與 stdout 相同，含結果與 fac-blocked，權杖兩邊都被遮", () => {
    const dir = mkdtempSync(join(tmpdir(), "runlog-"));
    const jsonl = join(dir, "x.jsonl");
    const r = spawnSync("python3", ["-I", VIEW, jsonl], { input: events(false), encoding: "utf-8" });
    expect(r.status).toBe(0);
    const log = readFileSync(join(dir, "x.log"), "utf-8");
    expect(log).toBe(r.stdout);
    expect(log).toContain("完成 [已遮]");
    expect(log).toContain("fac-blocked: 跑  ls");
    expect(log).toContain("…（已截斷）");
    expect(log + r.stdout).not.toMatch(/ghp_|Ab1Cd/);
  });

  it("沒有 .jsonl 路徑就不存", () => {
    const r = spawnSync("python3", ["-I", VIEW], { input: events(false), encoding: "utf-8" });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("完成 [已遮]");
  });

  it(".log 寫不進去：警告一次，畫面與結束碼不變", () => {
    const dir = mkdtempSync(join(tmpdir(), "runlog-"));
    const jsonl = join(dir, "x.jsonl");
    // 讓 x.log 是目錄，打不開
    execFileSync("python3", ["-I", "-c", "import os,sys; os.mkdir(sys.argv[1])", join(dir, "x.log")]);
    const ok = spawnSync("python3", ["-I", VIEW, jsonl], { input: events(false), encoding: "utf-8" });
    const bad = spawnSync("python3", ["-I", VIEW, jsonl], { input: events(true), encoding: "utf-8" });
    expect(ok.status).toBe(0);
    expect(bad.status).toBe(1);
    expect(ok.stderr.match(/無法寫/g)?.length).toBe(1);
    expect(ok.stdout).toContain("完成 [已遮]");
    expect(existsSync(join(dir, "x.jsonl"))).toBe(true);
  });
});
