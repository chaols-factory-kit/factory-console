// 「工廠外迴圈」頁的三條 POST：啟動、對一個建議做決定、改的不一樣時選一個。
// 事件與拒絕的情況見 specs/outer-loop-page/design.md 第 6 節「送出動作」。送之前都重讀一次任務與狀態檔。
// 標籤名稱照派工：決定的標籤帶建議的版本（outerDecisionLabel）。
import type { Hono } from "hono";
import type { EventResult } from "../../shared/model.ts";
import {
  OUTER_ACTION_LABEL,
  OUTER_CHOICES,
  OUTER_DECISION_WORDS,
  OUTER_LABEL,
  OUTER_PICK_CHOICE,
  outerChoiceLabel,
  outerDecisionLabel,
  outerLabelChoice,
  outerLabelDecision,
  outerLabelPicks,
  outerSharedReason,
  outerSharedWith,
  parseOuterState,
  type OuterChoice,
  type OuterDecision,
  type OuterPick,
  type OuterPickChoice,
  type OuterState,
} from "../../shared/outer-loop.ts";
import type { EventContext } from "../events/context.ts";
import * as writer from "../events/writer.ts";
import type { StartedOuter } from "../outer/started.ts";
import { readOuterStates } from "../outer/state.ts";
import { postAction, type ActionDeps } from "./actions.ts";

export const OUTER_ACTION_ROUTES = ["/api/outer-loop/start", "/api/outer-loop/:issue/decision", "/api/outer-loop/:issue/choice"];

export interface OuterActionDeps extends Pick<ActionDeps, "events" | "hasCredential" | "noCredential"> {
  // 狀態檔目錄，跟 GET /api/outer-loop 同一個。
  dir: string | undefined;
  now: () => string;
  // 剛啟動的那一筆，跟 GET /api/outer-loop 同一個。
  started: StartedOuter;
}

const DECIDED: Record<OuterDecision, string> = { approved: "核准", declined: "不改", returned: "退回" };
const CHOSEN: Record<OuterChoice, string> = { "keep-approved": "只留核准的", "keep-all": "都留下", drop: "都不改" };
const PICKED: Record<OuterPick, string> = { keep: "照改的留下", drop: "這一個不改" };

const fail = (error: string): EventResult => ({ ok: false, error });

interface Target {
  state: OuterState;
  labels: string[];
}

export function registerOuterActionRoutes(app: Hono, deps: OuterActionDeps): void {
  // 「看一下再送」要一個接一個做，不然連按兩次兩邊都看到還沒送過。
  let tail: Promise<unknown> = Promise.resolve();
  const oneByOne = <T>(job: () => Promise<T>): Promise<T> => {
    const next = tail.then(job);
    tail = next.catch(() => undefined);
    return next;
  };

  // 重讀任務與狀態檔。任務直接問 GitHub，不讀暫存。
  async function target(events: EventContext, raw: string): Promise<Target | EventResult> {
    if (!/^[1-9]\d*$/.test(raw)) return fail("任務編號不合法");
    const issue = Number(raw);
    const data = (await events.request("GET /repos/{owner}/{repo}/issues/{issue_number}", { issue_number: issue })).data as {
      state?: string;
      labels?: (string | { name?: string })[];
    };
    const labels = (data.labels ?? []).map((l) => (typeof l === "string" ? l : String(l.name)));
    if (data.state !== "open" || !labels.includes(OUTER_LABEL)) return fail(`任務 #${issue} 不是開著的外迴圈任務`);
    const files = deps.dir === undefined ? { ok: true as const, states: [] } : readOuterStates(deps.dir);
    if (!files.ok) return fail(files.reason);
    const file = files.states.find((s) => s.issue === issue);
    const state = file ? parseOuterState(issue, file.raw) : null;
    if (!state) return fail(`讀不到任務 #${issue} 的外迴圈狀態檔，不送`);
    return { state, labels };
  }

  // 啟動同一時間只處理一個。
  let starting = false;
  postAction(
    app,
    deps,
    "/api/outer-loop/start",
    async (_c, _body, events) => {
      if (starting) return fail("已經在跑");
      starting = true;
      try {
        const { data } = await events.request("GET /repos/{owner}/{repo}/issues", { labels: OUTER_LABEL, state: "open", per_page: 1 });
        if (!Array.isArray(data)) return fail("任務清單讀不懂，不送");
        // 清單空的也可能是還沒更新，再問剛啟動的那一筆。
        if (data.length > 0 || (await deps.started.missing([]))) return fail("已經在跑");
        const created = await writer.createOuterTask(events, { date: deps.now().slice(0, 10) });
        if (created.ok) deps.started.remember(created.url);
        return created;
      } finally {
        starting = false;
      }
    },
    { emptyBody: true },
  );

  postAction(app, deps, "/api/outer-loop/:issue/decision", async (c, body, events) => {
    const { k, version, note } = body;
    const word = OUTER_DECISION_WORDS.find((w) => w === body.decision);
    if (k !== 1 && k !== 2) return fail("建議編號要是 1 或 2");
    if (typeof version !== "string" || version === "") return fail("缺少畫面上的建議版本");
    if (!word) return fail("不認得的決定");
    const said = typeof note === "string" ? note.trim() : "";
    if (word === "return" && said === "") return fail("哪裡要改不能空白");

    return oneByOne(async () => {
      const found = await target(events, c.req.param("issue") ?? "");
      if ("ok" in found) return found;
      const { state, labels } = found;
      const issue = state.issue;
      // 重寫一個建議的時候 stage 是 find。
      if (state.stage !== "decide" && !(state.stage === "find" && state.rewrite !== null)) return fail("現在不是決定的時候");
      const suggestion = state.suggestions[k - 1];
      if (!suggestion) return fail(`沒有建議 ${k}`);
      // 第 n 個建議現在的決定：狀態檔的、正在重寫的、任務上貼了派工還沒處理的。n 從 1 算。
      const decided = (n: number): OuterDecision | null => {
        const s = state.suggestions[n - 1]!;
        return s.decision ?? (state.rewrite === n ? "returned" : outerLabelDecision(labels, n, s.version));
      };
      const now = decided(k);
      if (now) return fail(`建議 ${k} 已經決定了：${DECIDED[now]}。不送第二個`);
      if (suggestion.version !== version) return fail("建議改過了，看過新的再決定");
      const label = outerDecisionLabel(word, k, version);
      // 留言之前先驗，標籤貼不上的話不要留下一則沒人處理的留言。
      if (!OUTER_ACTION_LABEL.test(label)) return fail("這個建議的版本派工認不得，不送");
      if (word !== "return") return writer.addOuterLabel(events, { issue, label });

      // 派工一次只重寫一個，另一個的退回會不見。
      const other = state.suggestions.findIndex((_s, i) => i + 1 !== k && decided(i + 1) === "returned");
      if (other !== -1) return fail(`建議 ${other + 1} 正在重寫，回來再退回`);
      // 先留言再貼標籤，派工看到標籤就抄留言。留言不加站名註記，派工靠這一點認出廠主的留言。
      const commented = await writer.postComment(events, { issue, body: `建議 ${k} 退回：${said}` });
      if (!commented.ok) return commented;
      const added = await writer.addOuterLabel(events, { issue, label });
      return added.ok ? added : { ...added, error: `留言已經送出，標籤沒貼上。${added.error}` };
    });
  });

  postAction(app, deps, "/api/outer-loop/:issue/choice", async (c, body, events) => {
    const { head } = body;
    // 整次一起選的三個，或 keep-<k>、drop-<k> 一個建議選一個。
    const whole = OUTER_CHOICES.find((x) => x === body.choice);
    const one = typeof body.choice === "string" ? OUTER_PICK_CHOICE.exec(body.choice) : null;
    const choice = whole ?? (one?.[0] as OuterPickChoice | undefined);
    if (!choice) return fail("不認得的選擇");

    return oneByOne(async () => {
      const found = await target(events, c.req.param("issue") ?? "");
      if ("ok" in found) return found;
      const { state, labels } = found;
      const send = () => writer.addOuterLabel(events, { issue: state.issue, label: outerChoiceLabel(choice) });
      const chosen = (done: OuterChoice) => fail(`已經選過了：${CHOSEN[done]}。不送第二個`);
      const done = outerLabelChoice(labels);

      // 改的工人停下來：派工只認「都不改」。沒有分支，不比 head。
      if (state.stage === "blocked") {
        if (choice !== "drop") return fail("改的工人停下來了，只能選都不改");
        return done === "drop" ? chosen(done) : send();
      }
      if (state.stage !== "different") return fail("現在沒有要選的");
      if (done) return chosen(done);
      if (typeof head !== "string" || head === "") return fail("缺少畫面上的 head");
      if (state.apply?.head !== head) return fail("分支又動了，重新看一次");
      if (one) {
        if (state.different.length === 0) return fail("現在不能一個一個選");
        const k = Number(one[2]);
        if (!state.different.includes(k)) return fail(`建議 ${k} 沒有不一樣，不用選`);
        const picked = outerLabelPicks(labels)[k] ?? state.picks[k];
        if (picked) return fail(`建議 ${k} 已經選過了：${PICKED[picked]}。不送第二個`);
        const shared = one[1] === "drop" ? outerSharedWith(state.suggestions, k) : null;
        if (shared !== null) return fail(outerSharedReason(shared));
      } else if (choice !== "drop" && state.different.length > 0) {
        // 整次的「只留核准的」會把改歪的照樣合併。
        return fail("內容跟核准的不一樣，要一個一個選");
      }
      return send();
    });
  });
}
