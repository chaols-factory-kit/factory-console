// CI 檢查 .factory/contract.json 的情境有沒有寫明要哪幾筆任務。由 scenario-tasks.test.ts 跑。
// 規則見 specs/preview-task-seed/design.md 第 6 節 B3。訊息要寫明怎麼改：停著的 PR 會第一次遇到它。
import { parseSeedTasks } from "./source/seed-scope.ts";

type Scenario = { name: string; how: string; tasks?: unknown };

// how 是一段白話，網址是裡面一串不含中文的字。抓到 #/ 為止，? 之後就是網頁會看到的查詢參數。
const HASH_URL = /[A-Za-z0-9._~:/?&=%,+-]*#\//g;

const missing = (name: string): string =>
  [
    `情境「${name}」沒寫要哪幾筆任務。`,
    "在 .factory/contract.json 這一條加一欄：",
    '  "tasks": [9701]   只看這幾筆；how 的網址寫成 /?seed-tasks=9701#/task/9701',
    '  "tasks": "all"    要整包；how 不用改',
    "不要把名稱加進 scenario-legacy.json。",
  ].join("\n");

const isNumberList = (v: unknown): v is number[] =>
  Array.isArray(v) && v.length > 0 && v.every((n) => Number.isSafeInteger(n) && (n as number) > 0);

// 每一個 #/ 網址帶的清單都要跟 want 同一組。用 server 認參數的同一套讀法。
function onlyListed(how: string, want: string): boolean {
  const urls = how.match(HASH_URL) ?? [];
  return (
    urls.length > 0 &&
    urls.every((url) => {
      const query = /\?(.*)#\/$/.exec(url)?.[1];
      return parseSeedTasks(new URLSearchParams(query).get("seed-tasks"))?.join(",") === want;
    })
  );
}

// 空陣列是通過；每一項是一個問題。legacy 是舊情境的名稱，同名幾條就列幾次。
export function checkScenarios(scenarios: Scenario[], legacy: string[], seedNumbers: ReadonlySet<number>): string[] {
  const left = new Map<string, number>();
  for (const name of legacy) left.set(name, (left.get(name) ?? 0) + 1);

  const out: string[] = [];
  for (const { name, how, tasks } of scenarios) {
    if (tasks === undefined) {
      const room = left.get(name) ?? 0;
      left.set(name, room - 1);
      if (room <= 0) {
        out.push(missing(name));
        continue;
      }
    }

    if (tasks === undefined || tasks === "all") {
      if (how.includes("seed-tasks=")) {
        out.push(
          `情境「${name}」要讀整包，how 卻有 seed-tasks=。\n把 how 的 seed-tasks= 拿掉；只要幾筆的話，"tasks" 改寫成那幾個編號。`,
        );
      }
      continue;
    }

    if (!isNumberList(tasks)) {
      out.push(`情境「${name}」的 "tasks" 寫法不對。\n寫成任務編號的陣列（例如 [9701]），要整包寫 "all"。`);
      continue;
    }

    const listed = [...new Set(tasks)].sort((a, b) => a - b);
    const want = listed.join(",");

    const unknown = listed.filter((n) => !seedNumbers.has(n));
    if (unknown.length > 0) {
      out.push(`情境「${name}」寫的任務 ${unknown.join("、")} 在 seed/issues/ 沒有。\n改成有的編號，或把那幾筆加進初始資料。`);
    }
    if (!onlyListed(how, want)) {
      out.push(
        `情境「${name}」寫了只要 ${want}，但 how 的網址沒有只帶這幾筆。\n` +
          `每一個 #/ 網址前面要有 ?seed-tasks=${want}，例如 /?seed-tasks=${want}#/task/${listed[0]}。`,
      );
    }
    if (how.includes("/showcase")) {
      out.push(`情境「${name}」寫了清單，how 卻含 /showcase。\n展示版讀快照，挑不了；拿掉那個網址，或 "tasks" 改寫 "all"。`);
    }
  }
  return out;
}
