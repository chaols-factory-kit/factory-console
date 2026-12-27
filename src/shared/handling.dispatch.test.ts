// 對照 .factory/dispatch.py（只讀）。沒有畫面的子任務：控制台認的字與紅的結果，兩邊要同一組。
// 不抄字：從派工原始碼取出來，丟進控制台的判法。派工改字，這一支要紅。取不出來也是紅。
// 見 specs/no-screen-auto-mark/design.md 第 9 節。

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SPEC_NO_SCREEN } from "../server/line/no-screen.ts";
import { createGithubSource, type OctokitLike } from "../server/source/github.ts";
import { taskHandling, type HandlingCtx } from "./handling.ts";
import type { GateSettings, Task } from "./model.ts";

const HINT = "派工的規則改了，要對照更新";

const real = readFileSync(resolve(import.meta.dirname, "..", "..", ".factory", "dispatch.py"), "utf8");

function pick(src: string, re: RegExp, what: string): string {
  const m = re.exec(src);
  if (!m) throw new Error(`取不出 ${what}。${HINT}`);
  return m[1]!;
}

// 派工寫進等待紀錄的理由：「不派工。」接 nothing_to_see 回的那一句。
function waitReason(src: string, sentence: string): string {
  const prefix = pick(src, /say\(number, label, code or LABEL_CODES\.get\(label, "held"\), f"([^"{]*)\{note\}", cause\)/, "理由的開頭");
  const joined = pick(src, /note = f"\{said\}([^"{]*)\{note\}"/, "兩句之間的字");
  return `${prefix}${sentence}${joined}待核准：看證據，然後合併或退回`;
}

export function ciWaitReason(src: string): string {
  return waitReason(src, pick(src, /return None, "([^"]*等 CI 全綠)"/, "在等 CI 的那一句"));
}

export function notSaidReason(src: string): string {
  return waitReason(src, pick(src, /return None, "([^"]*規格沒說這一筆沒有畫面)"/, "規格沒說沒有畫面的那一句"));
}

// 派工認任務內文那一行的寫法。多行比對（re.M）。
export function specNoScreen(src: string): string {
  return pick(src, /^SPEC_NO_SCREEN_RE = re\.compile\(r"([^"]*)", re\.M\)$/m, "SPEC_NO_SCREEN_RE");
}

export function ciRed(src: string): string[] {
  const body = pick(src, /^CI_RED\s*=\s*\{([^}]*)\}/m, "CI_RED");
  return [...body.matchAll(/"([A-Z_]+)"/g)].map((x) => x[1]!.toLowerCase()).sort();
}

const code = (src: string): string => pick(src, /^\s*code = "(evidence)"$/m, "停在證據那一格的代號");

const settings = {
  status: "ok",
  presets: [{ id: "pm", name: "PM", label: "fac-gate-pm", gates: { verify: "stop" } }],
  cells: { verify: "stop" },
} as unknown as GateSettings;
const ctx: HandlingCtx = { settings, parent: () => ({ gate_labels: ["fac-gate-pm"] }) };

const handlingFor = (src: string, reason: (s: string) => string = ciWaitReason): string =>
  taskHandling(
    {
      number: 1,
      state: "open",
      status_labels: ["fac-evidence"],
      gate_labels: [],
      severity: { level: null, labels: [], conflict: false },
      line: { waiting: [], waiting_items: [{ cell: "verify" }] },
      nothing_to_see: true,
      waiting_note: { code: code(src), human: true, reason: reason(src) },
    } as unknown as Task,
    ctx,
  );

// GitHub check run 跑完的結果全部。
const CONCLUSIONS = ["success", "neutral", "skipped", "failure", "cancelled", "timed_out", "action_required", "startup_failure", "stale"];

async function followupOf(conclusion: string): Promise<boolean> {
  const raw = { number: 7, state: "open", head: { ref: "task/6", sha: "abcdef1" } };
  const octokit: OctokitLike = {
    request: async (route) => {
      if (route.endsWith("/pulls")) return { data: [raw] };
      if (route.endsWith("/check-runs")) return { data: { check_runs: [{ status: "completed", conclusion }] } };
      if (route.endsWith("/status")) return { data: { statuses: [] } };
      return { data: [] };
    },
  };
  const [p] = await createGithubSource({ octokit, owner: "o", repo: "r" }).listPulls();
  return p?.ci_followup === true;
}

async function followups(): Promise<string[]> {
  const out: string[] = [];
  for (const c of CONCLUSIONS) if (await followupOf(c)) out.push(c);
  return out.sort();
}

describe("對照 .factory/dispatch.py：沒有畫面的子任務", () => {
  it("派工在等 CI 全綠時寫的理由，控制台認得，標自動", () => {
    expect(handlingFor(real)).toBe("auto");
  });

  it("認任務內文那一行的寫法，兩邊一個字不差", () => {
    expect(SPEC_NO_SCREEN.source).toBe(specNoScreen(real));
    expect(SPEC_NO_SCREEN.flags).toBe("m");
  });

  it("派工改了認那一行的寫法就紅", () => {
    const fake = real.replace('SPEC_NO_SCREEN_RE = re.compile(r"^[\\s>*_-]*驗證', 'SPEC_NO_SCREEN_RE = re.compile(r"^驗證');
    expect(fake).not.toBe(real);
    expect(specNoScreen(fake)).not.toBe(SPEC_NO_SCREEN.source);
  });

  it("派工在內文沒有那一行時寫的理由，內文補上之後控制台認得，標自動", () => {
    expect(handlingFor(real, notSaidReason)).toBe("auto");
  });

  it("派工改了「規格沒說」那一句就紅", () => {
    const fake = real.replace("但規格沒說這一筆沒有畫面\"", "但任務沒說這一筆沒有畫面，規格沒說這一筆沒有畫面\"");
    expect(fake).not.toBe(real);
    expect(handlingFor(fake, notSaidReason)).toBe("owner");
  });

  it("派工改了在等 CI 的那一句就紅", () => {
    const fake = real.replace('"沒有可操作的畫面，等 CI 全綠"', '"沒有畫面可看，等 CI 全綠"');
    expect(fake).not.toBe(real);
    expect(handlingFor(fake)).toBe("owner");
  });

  it("派工改了「不派工。」就紅", () => {
    const fake = real.replace('LABEL_CODES.get(label, "held"), f"不派工。{note}"', 'LABEL_CODES.get(label, "held"), f"先不派。{note}"');
    expect(fake).not.toBe(real);
    expect(handlingFor(fake)).toBe("owner");
  });

  it("紅的結果跟 CI_RED 同一組：只有它們讓控制台當派工還會接手", async () => {
    expect(await followups()).toEqual(ciRed(real));
  });

  it("派工的 CI_RED 多一種或少一種就紅", async () => {
    const line = 'CI_RED = {"FAILURE", "TIMED_OUT", "STARTUP_FAILURE"}';
    expect(real).toContain(line);
    expect(await followups()).not.toEqual(ciRed(real.replace(line, 'CI_RED = {"FAILURE", "TIMED_OUT"}')));
    expect(await followups()).not.toEqual(ciRed(real.replace(line, 'CI_RED = {"FAILURE", "TIMED_OUT", "STARTUP_FAILURE", "CANCELLED"}')));
  });

  it("取不出來就紅，並寫明要對照更新", () => {
    expect(() => ciRed(real.replace("CI_RED = {", "CI_BAD = {"))).toThrow(HINT);
    expect(() => ciWaitReason(real.replace("等 CI 全綠\"", "等 CI\""))).toThrow(HINT);
  });
});
