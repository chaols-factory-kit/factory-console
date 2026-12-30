// 查一個問題的來源：找那一輪、決定抽屜停哪裡、拿「跟平常比」要用的數字。
// 規則見 specs/outer-loop-page/design.md 第 6 節「來源與看紀錄」。只讀，不碰 Docker。
// 狀態檔的 run 只拿來跟列出來的檔名比對，不拿它拼路徑。
import { setImmediate as yieldToOthers } from "node:timers/promises";
import type { OuterProblem, OuterSource, ResolvedSource } from "../../shared/outer-loop.ts";
import type { Station } from "../../shared/model.ts";
import { runKeyOf, sentenceIdOf, type Position } from "../../shared/run-position.ts";
import type { RunCall, RunRecord } from "../../shared/run-record.ts";
import { tokenTotal } from "../../shared/run-text.ts";
import { rawTarget } from "../../web/task/run/callText.ts";
import { maskSecrets } from "../docker/mask.ts";
import type { TypicalStats } from "../local/typical-cache.ts";
import { roundAtResult } from "../runs/round-at.ts";
import { cleanText, startedAtOf, type FoundRound } from "../runs/run-record.ts";

// 執行紀錄從哪裡讀：github 模式是 .factory/runs/，預覽是初始資料。
export interface SourceRounds {
  // 這一筆任務有哪幾輪。讀不到回 null。
  list(task: number): { stem: string; station: Station }[] | null;
  load(task: number, stem: string): Promise<FoundRound>;
}

export interface SourceContext {
  rounds: SourceRounds;
  traceDir: string | null;
  // 各站平常。跟任務抽屜同一份快取。
  typical: (() => TypicalStats) | null;
}

// 至少要有「日期-時間」，不然半個時間會對到一整天。
const RUN_RE = /^\d{8}-\d{6}(?:-|$)/;

// run 可能是整個檔名（有沒有副檔名都算），也可能只有前面的時間。
function findStem(stems: readonly { stem: string; station: Station }[], run: string | null): { stem: string; station: Station } | null {
  const want = (run ?? "").replace(/\.(?:jsonl|log|json)$/, "");
  if (!RUN_RE.test(want)) return null;
  return stems.find((s) => s.stem === want || s.stem.startsWith(`${want}-`)) ?? null;
}

// 工人說的話裡跟引句同一行的那一行。抽屜只停得到最後說的全文（含工廠回饋）。
function saidId(record: RunRecord, quote: string | null): string | null {
  if (quote === null || quote.trim() === "") return null;
  const id = sentenceIdOf(cleanText(quote, quote.length));
  return (record.summary ?? "").split("\n").some((l) => l.trim() !== "" && !l.startsWith("#") && sentenceIdOf(l) === id) ? id : null;
}

// 「同類」：工具名相同，action 其餘的詞依序出現在指令裡。
function sameKind(call: RunCall, tool: string, words: readonly string[]): boolean {
  if (call.name !== tool) return false;
  const target = rawTarget(call);
  let from = 0;
  return words.every((w) => {
    const at = target.indexOf(w, from);
    from = at + w.length;
    return at >= 0;
  });
}

// 第一個同類而且沒過（失敗或被擋）的動作，沒有就第一個同類的。回第幾個動作（從 1 起）。
function actionIndex(record: RunRecord, action: string): number | null {
  const [tool, ...words] = cleanText(action, action.length).trim().split(/\s+/);
  if (!tool) return null;
  const calls = record.steps.flatMap((s) => s.calls);
  const same = calls.map((c, i) => ({ c, i })).filter(({ c }) => sameKind(c, tool, words));
  const hit = same.find(({ c }) => c.status === "failed" || c.status === "blocked") ?? same[0];
  return hit === undefined ? null : hit.i + 1;
}

function positionOf(kind: OuterProblem["kind"], source: OuterSource, record: RunRecord, cut: boolean): Position {
  const said = saidId(record, source.quote);
  if (said !== null) return { kind: "said", id: said };
  // 只讀了尾端的紀錄序號對不上，不指到動作。
  if (kind === "error" && !cut && source.action !== null) {
    const index = actionIndex(record, source.action);
    if (index !== null) return { kind: "action", index };
  }
  return { kind: "total" };
}

export async function resolveSources(problem: OuterProblem, sources: readonly OuterSource[], ctx: SourceContext): Promise<ResolvedSource[] | null> {
  const masked = (s: string | null): string | null => (s === null ? null : maskSecrets(s));
  // 好幾筆常指同一輪，一次請求只讀一次。
  const loaded = new Map<string, FoundRound>();
  // 算「平常」要列一次動作紀錄的資料夾，一次請求也只算一次。
  const { typical } = ctx;
  let stats: TypicalStats | undefined;
  const typicalOnce = typical === null ? null : () => (stats ??= typical());
  const out: ResolvedSource[] = [];
  for (const [i, source] of sources.entries()) {
    // 讀一輪是同步的。每一筆之間讓出一次，控制台才回應得了別的請求。
    if (i > 0) await yieldToOthers();
    const { task, run } = source;
    const stems = task === null ? [] : ctx.rounds.list(task);
    if (stems === null) return null;
    const hit = findStem(stems, run);
    const base: ResolvedSource = {
      task,
      station: hit === null ? masked(problem.station) : `${hit.station}站`,
      at: startedAtOf(hit?.stem ?? run ?? ""),
      kind: problem.kind,
      action: masked(source.action),
      quote: masked(source.quote),
      link: null,
      numbers: null,
    };
    const key = hit === null || task === null ? null : runKeyOf(hit.stem, task);
    if (hit === null || task === null || key === null) {
      out.push(base);
      continue;
    }
    let found = loaded.get(hit.stem);
    if (found === undefined) {
      found = await ctx.rounds.load(task, hit.stem);
      loaded.set(hit.stem, found);
    }
    // 跟任務抽屜同一支：它說不在的就是不在，數字也一樣。
    const result = roundAtResult({ station: hit.station, stem: hit.stem, found, traceDir: ctx.traceDir, typical: typicalOnce });
    if (result.status === "gone") {
      out.push(base);
      continue;
    }
    if (result.status === "unreadable") {
      // 抽屜打開會寫讀不到的原因。
      out.push({ ...base, link: { key, pos: { kind: "total" } } });
      continue;
    }
    const tokens = result.record.total?.tokens ?? null;
    out.push({
      ...base,
      link: { key, pos: positionOf(problem.kind, source, result.record, result.cut) },
      numbers:
        problem.kind === "slow" || problem.kind === "tokens"
          ? {
              duration_ms: result.duration_ms,
              typical_duration_ms: result.typical.duration_ms,
              tokens: tokens === null ? null : tokenTotal(tokens),
              typical_tokens: result.typical.tokens,
            }
          : null,
    });
  }
  return out;
}
