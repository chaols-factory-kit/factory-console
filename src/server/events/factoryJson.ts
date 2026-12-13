// 只改 .factory/factory.json 的 dispatch.gates 與 dispatch.parallel。
// 在原文上做文字層級的替換，其他地方（排版、空行、dispatch.autopilot）一個字都不動。
// 換完之後重新解析、與「原檔只改這兩欄」深度比對，不相等就回失敗，不硬寫。
export type PatchResult = { ok: true; text: string } | { ok: false; error: string };

type Json = Record<string, unknown>;

interface Member {
  key: string;
  keyStart: number;
  valStart: number;
  valEnd: number;
}

const WS = /\s/;

function skipWs(t: string, i: number): number {
  while (i < t.length && WS.test(t[i] as string)) i++;
  return i;
}

// 字串從 i（引號）起，回傳結尾引號之後的位置。
function stringEnd(t: string, i: number): number {
  let j = i + 1;
  while (j < t.length) {
    if (t[j] === "\\") j += 2;
    else if (t[j] === '"') return j + 1;
    else j++;
  }
  throw new Error("字串沒有結尾");
}

// 值從 i 起，回傳值結尾之後的位置。原文已經過 JSON.parse，所以只需要配對括號與字串。
function valueEnd(t: string, i: number): number {
  const c = t[i];
  if (c === '"') return stringEnd(t, i);
  if (c === "{" || c === "[") {
    let depth = 0;
    let j = i;
    while (j < t.length) {
      const ch = t[j] as string;
      if (ch === '"') {
        j = stringEnd(t, j);
        continue;
      }
      if (ch === "{" || ch === "[") depth++;
      else if (ch === "}" || ch === "]") {
        depth--;
        if (depth === 0) return j + 1;
      }
      j++;
    }
    throw new Error("括號沒有配對");
  }
  let j = i;
  while (j < t.length && !/[\s,}\]]/.test(t[j] as string)) j++;
  return j;
}

// 物件從 open（大括號）起，列出每個成員。
function members(t: string, open: number): { list: Member[]; close: number } {
  const list: Member[] = [];
  let i = skipWs(t, open + 1);
  while (t[i] !== "}") {
    const keyStart = i;
    const keyEnd = stringEnd(t, i);
    const key = JSON.parse(t.slice(keyStart, keyEnd)) as string;
    i = skipWs(t, keyEnd);
    i = skipWs(t, i + 1); // 冒號
    const valStart = i;
    const valEnd = valueEnd(t, valStart);
    list.push({ key, keyStart, valStart, valEnd });
    i = skipWs(t, valEnd);
    if (t[i] === ",") i = skipWs(t, i + 1);
  }
  return { list, close: i };
}

function find(list: Member[], key: string, where: string): Member | undefined {
  const hits = list.filter((m) => m.key === key);
  if (hits.length > 1) throw new Error(`${where}有重複的 ${key}，無法無損改寫`);
  return hits[0];
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => k in b && same((a as Json)[k], (b as Json)[k]));
}

// cells 與 parallel 各自可省略，至少一個。沒送的欄位原文一字不動。
export function patch(text: string, cells: Record<string, string> | undefined, parallel: number | undefined): PatchResult {
  if (cells === undefined && parallel === undefined) return { ok: false, error: "缺少五格或工人數" };
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: `不是合法的 JSON，無法無損改寫：${e instanceof Error ? e.message : String(e)}` };
  }
  try {
    if (typeof doc !== "object" || doc === null || Array.isArray(doc)) throw new Error("最外層不是物件");
    const rootOpen = skipWs(text, 0);
    const root = members(text, rootOpen);
    const dispatch = find(root.list, "dispatch", "最外層");
    if (!dispatch || text[dispatch.valStart] !== "{") throw new Error("沒有 dispatch 物件");
    const inner = members(text, dispatch.valStart);
    const gates = find(inner.list, "gates", "dispatch ");
    const par = find(inner.list, "parallel", "dispatch ");

    // 從後面往前換，位置才不會錯。
    const edits: { start: number; end: number; with: string }[] = [];
    const added: string[] = [];
    if (cells !== undefined) {
      const gatesText = `{ ${Object.entries(cells).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ")} }`;
      if (gates) edits.push({ start: gates.valStart, end: gates.valEnd, with: gatesText });
      else added.push(`"gates": ${gatesText}`);
    }
    if (parallel !== undefined) {
      const parText = String(parallel);
      if (par) edits.push({ start: par.valStart, end: par.valEnd, with: parText });
      else added.push(`"parallel": ${parText}`);
    }

    if (added.length > 0) {
      const last = inner.list[inner.list.length - 1];
      if (!last) {
        edits.push({ start: dispatch.valStart, end: inner.close + 1, with: `{ ${added.join(", ")} }` });
      } else {
        const lineStart = text.lastIndexOf("\n", last.keyStart);
        const lead = lineStart >= dispatch.valStart ? text.slice(lineStart, last.keyStart) : " ";
        const sep = /^\s*$/.test(lead) ? lead : " ";
        edits.push({ start: last.valEnd, end: last.valEnd, with: added.map((a) => `,${sep.startsWith("\n") ? sep : " "}${a}`).join("") });
      }
    }

    let out = text;
    for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.with + out.slice(e.end);

    const expected = JSON.parse(text) as { dispatch: Json };
    if (cells !== undefined) expected.dispatch.gates = cells;
    if (parallel !== undefined) expected.dispatch.parallel = parallel;
    let reparsed: unknown;
    try {
      reparsed = JSON.parse(out);
    } catch (e) {
      throw new Error(`改完不是合法的 JSON：${e instanceof Error ? e.message : String(e)}`);
    }
    if (!same(reparsed, expected)) throw new Error("改完之後除了 dispatch.gates 與 dispatch.parallel 還有別的地方不一樣");
    return { ok: true, text: out };
  } catch (e) {
    return { ok: false, error: `無法無損改寫 factory.json：${e instanceof Error ? e.message : String(e)}` };
  }
}
