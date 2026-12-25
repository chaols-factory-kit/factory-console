// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { HistoryEntry } from "../../../shared/history.ts";
import type { Task } from "../../../shared/model.ts";
import type { StoppedKind } from "../../../shared/stoppedKind.ts";
import { stoppedKind } from "../../../shared/stoppedKind.ts";
import { taskSteps } from "../steps.ts";
import { WithFeed } from "../../feedback/WithFeed.tsx";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { DraftProvider } from "../DraftStore.tsx";
import type { HistoryState } from "../history/useTaskHistory.ts";
import { StoppedScene } from "./StoppedScene.tsx";

const NOTE = "<!-- fac-station: dispatch -->";
const NOW = "2026-12-24T10:29:00Z";
const CODE: Record<string, string> = { failed: "worker-failed", stopped: "worker-stopped", stuck: "advanced-stuck" };

function task(kind: StoppedKind, opts: { comment?: boolean; output?: boolean } = {}): Task {
  const withComment = opts.comment !== false;
  const body =
    kind === "cut"
      ? [NOTE, "派工：實作站的工人連續 3 次跑到一半被砍掉，不再重派。"]
      : [NOTE, "派工：工人結束，結束碼 1。", ...(opts.output === false ? [] : ["", "~~~~text", "Error: 無法讀取", "~~~~"])];
  return {
    number: 7,
    title: "t",
    body: "內文",
    state: "open",
    status_labels: [kind === "cut" ? "fac-needs-decision" : "fac-ready"],
    kind_labels: [],
    severity: { level: null, labels: [], conflict: false },
    line: {
      current: "實作",
      anomaly: false,
      stations: [
        {
          station: "實作",
          visited: true,
          current: true,
          label_events: [],
          trace: null,
          comments: withComment ? [{ body: body.join("\n"), at: "2026-12-24T09:12:00Z", station: "實作", presumed: false, impersonated: false }] : [],
        },
      ],
      edges: [],
      waiting: [],
      waiting_items: [],
      unknown_labels: [],
    },
    place: { box: kind === "cut" ? "待裁決" : "實作", state: "waiting", since: null },
    waiting_note: kind === "cut" ? { code: "needs-decision", reason: "待裁決" } : { code: CODE[kind], reason: "工人結束" },
    pulls: [],
  } as unknown as Task;
}

const entry = (text: string, at: string): HistoryEntry =>
  ({ at, source: "status", text, parts: [{ at, text, ref: { kind: "none" } }] }) as unknown as HistoryEntry;

const loaded: HistoryState = {
  phase: "loaded",
  response: { entries: [entry("工人失敗，派工不再派", "2026-12-24T09:12:00Z"), entry("派工起了工人", "2026-12-24T09:03:00Z")], failed: [] },
};

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  cleanupTestRoots();
  document.body.innerHTML = "";
});

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <WithFeed>
          <DraftProvider>{node}</DraftProvider>
        </WithFeed>
      </Providers>,
    );
  });
  return host;
}

const KINDS: StoppedKind[] = ["failed", "stopped", "stuck", "cut"];

describe("StoppedScene：四種各畫一份，順序與畫面稿一致", () => {
  for (const kind of KINDS) {
    it(`${kind}：字頭、標題、副標、經過、要你做什麼、每一輪`, async () => {
      const t = task(kind);
      expect(stoppedKind(t)).toBe(kind);
      const host = await mount(
        <StoppedScene task={t} kind={kind} now={NOW} history={loaded}>
          <div data-test="rounds">第 1 輪</div>
        </StoppedScene>,
      );
      const sels = ["[data-part=stopped-head]", "[data-part=stopped-title]", "[data-part=stopped-subtitle]", "[data-block=decide-passage]", "[data-part=stopped-todo]", "[data-part=decide-rounds]"];
      const at = sels.map((s) => {
        const el = host.querySelector(s);
        expect(el, s).not.toBeNull();
        return [...host.querySelectorAll("*")].indexOf(el!);
      });
      expect([...at].sort((a, b) => a - b)).toEqual(at);
      expect(host.querySelector("[data-part=stopped-head]")!.textContent).toContain("等了 1 小時");
      expect(host.querySelector("[data-part=stopped-todo]")!.querySelectorAll("li").length).toBe(3);
    });

    it(`${kind}：沒有題目、回答框、按鈕（經過的紅的那一條也不畫）`, async () => {
      const host = await mount(<StoppedScene task={task(kind)} kind={kind} now={NOW} history={loaded} />);
      expect(host.querySelector(".decide-answer")).toBeNull();
      expect(host.querySelector("textarea")).toBeNull();
      expect(host.querySelector("[data-part=red-line]")).toBeNull();
      // 只有「最後的輸出」的收合開關與重新派工
      for (const b of host.querySelectorAll("button")) {
        expect(b.closest("[data-part=stopped-output]") !== null || b.closest("[data-part=rerun]") !== null).toBe(true);
      }
    });

    it(`${kind}：要你做什麼後面有一顆重新派工，標籤沒有被動`, async () => {
      const host = await mount(<StoppedScene task={task(kind)} kind={kind} now={NOW} history={loaded} />);
      const btns = host.querySelectorAll("[data-part=rerun] button");
      expect(btns.length).toBe(1);
      expect(btns[0]!.textContent).toContain("重新派工");
      const todo = host.querySelector("[data-part=stopped-todo]")!;
      const rerun = host.querySelector("[data-part=rerun]")!;
      expect(todo.compareDocumentPosition(rerun) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it(`${kind}：有工人在跑不畫按鈕`, async () => {
      const t = task(kind);
      (t as unknown as { place: { state: string } }).place.state = "running";
      const host = await mount(<StoppedScene task={t} kind={kind} now={NOW} history={loaded} />);
      expect(host.querySelector("[data-part=rerun]")).toBeNull();
    });
  }

  it("failed 與 cut 的標題標紅，另外兩種不標", async () => {
    const red = async (k: StoppedKind): Promise<boolean> => {
      const host = await mount(<StoppedScene task={task(k)} kind={k} now={NOW} history={loaded} />);
      const cls = host.querySelector("[data-part=stopped-title]")!.className.split(" ");
      const out = cls.length > 1;
      document.body.innerHTML = "";
      return out;
    };
    expect(await red("failed")).toBe(true);
    expect(await red("cut")).toBe(true);
    expect(await red("stopped")).toBe(false);
    expect(await red("stuck")).toBe(false);
  });

  it("有最後輸出時收合，點開才看全文", async () => {
    const host = await mount(<StoppedScene task={task("failed")} kind="failed" now={NOW} history={loaded} />);
    expect(host.querySelector("[data-part=stopped-output]")).not.toBeNull();
    expect(host.querySelector("[data-part=stopped-output-text]")).toBeNull();
    await act(async () => {
      host.querySelector<HTMLButtonElement>("[data-part=stopped-output] button")!.click();
    });
    expect(host.querySelector("[data-part=stopped-output-text]")!.textContent).toBe("Error: 無法讀取");
  });

  it("沒有最後輸出時整格不畫", async () => {
    const host = await mount(<StoppedScene task={task("failed", { output: false })} kind="failed" now={NOW} history={loaded} />);
    expect(host.querySelector("[data-part=stopped-output]")).toBeNull();
  });

  it("沒有派工留言時副標只有標籤那一句，不補字", async () => {
    const host = await mount(<StoppedScene task={task("stuck", { comment: false })} kind="stuck" now={NOW} history={loaded} />);
    expect(host.querySelector("[data-part=stopped-subtitle]")!.textContent).toBe("標籤現在是 fac-ready。");
  });

  it("經過等 /history 回來才畫，其餘先畫", async () => {
    const host = await mount(<StoppedScene task={task("failed")} kind="failed" now={NOW} history={{ phase: "loading" } as HistoryState} />);
    expect(host.querySelector("[data-part=stopped-title]")).not.toBeNull();
    expect(host.querySelector("[data-part=stopped-todo]")).not.toBeNull();
    expect(host.querySelector("[data-part=passage-loading]")).not.toBeNull();
    expect(host.querySelectorAll("[data-passage-row]").length).toBe(0);
  });
});

describe("左欄：照種類名寫，不寫待派工", () => {
  const names: Record<StoppedKind, string> = { failed: "工人失敗", stopped: "工人停了", stuck: "標籤沒變", cut: "連續被砍掉" };
  for (const kind of KINDS) {
    it(kind, () => {
      const steps = taskSteps(task(kind), null, [], "none", NOW);
      const impl = steps.find((s) => s.key === "implement")!;
      expect(impl.note).toContain(names[kind]);
      expect(impl.note).not.toContain("待派工");
    });
  }

  it("還在等派工的任務照現在畫", () => {
    const t = task("stuck");
    (t as unknown as { waiting_note: unknown }).waiting_note = { code: "slots-full", reason: "忙線" };
    expect(stoppedKind(t)).toBeNull();
    const impl = taskSteps(t, null, [], "none", NOW).find((s) => s.key === "implement")!;
    expect(impl.note).not.toContain("標籤沒變");
  });
});
