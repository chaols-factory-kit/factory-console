// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { taskHandling, type HandlingCtx } from "../../shared/handling.ts";
import type { GateSettings, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { TaskHandlingNote } from "../state/AutoMark.tsx";
import { MapCard } from "./MapCard.tsx";

const NOW = "2026-12-04T12:00:00Z";
const settings = {
  status: "ok",
  gates: [],
  presets: [],
  cells: { requirements: "auto", design: "auto", tasks: "auto", review: "auto", verify: "auto" },
  reviewed_label: "fac-gate-reviewed",
} as unknown as GateSettings;
const ctx: HandlingCtx = { settings, parent: () => null };

function task(label: string, code: string, reason = "", merging = false, cause?: string): Task {
  return {
    number: 7,
    title: "任務",
    body: "",
    state: "open",
    status_labels: [label],
    gate_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [{ cell: "verify" }] },
    label_events: [],
    place: { box: "驗證", state: "waiting", since: "2026-12-04T03:00:00Z" },
    pulls: merging ? [{ state: "open", queue: { position: 1 } }] : [],
    severity: deriveSeverity(["fac-sev-normal"]),
    waiting_note: { code, human: false, reason, ...(cause === undefined ? {} : { cause }) },
  } as unknown as Task;
}

function render(node: React.ReactNode): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    <MantineProvider withCssVariables={false} withGlobalClasses={false}>
      {node}
    </MantineProvider>,
  );
  return host;
}

function both(t: Task): { card: HTMLElement; note: HTMLElement; handling: ReturnType<typeof taskHandling> } {
  const handling = taskHandling(t, ctx);
  return {
    handling,
    card: render(<MapCard task={t} now={NOW} auto={handling === "auto"} />),
    note: render(<TaskHandlingNote task={t} handling={handling} />),
  };
}

describe("第三行：卡片與說明同一句", () => {
  it.each([
    ["fac-evidence", "ci-running", "", "CI 進行中"],
    ["fac-review-flagged", "slots-full", "", "工人忙線"],
    ["fac-in-pr", "worker-failed", "", "工人失敗，看留言"],
    ["fac-evidence", "pr-missing", "", "PR 不見了，看要重做還是關掉"],
    ["fac-evidence", "held", "兩次比對不一致", "派工停下來了，看留言"],
  ])("%s %s", (label, code, reason, text) => {
    const { card, note } = both(task(label, code, reason));
    const line = card.querySelector("[data-waiting-line]");
    expect(line?.textContent).toBe(text);
    expect(line?.getAttribute("title")).toBe(reason === "" ? null : reason);
    expect(note.querySelector("[data-handling-note]")?.textContent).toBe(text);
    expect(note.querySelector("[data-handling-note]")?.getAttribute("title")).toBe(reason === "" ? null : reason);
    expect(note.textContent).not.toMatch(/停在|等派工/);
  });

  it("同一筆任務四處同一句：cause 為 mismatch，滑鼠提示是完整理由", () => {
    const t = task("fac-evidence", "held", "完整的理由很長很長", false, "mismatch");
    const { card, note } = both(t);
    expect(card.querySelector("[data-waiting-line]")?.textContent).toBe("兩次新版畫面不同，看差異");
    expect(card.querySelector("[data-waiting-line]")?.getAttribute("title")).toBe("完整的理由很長很長");
    expect(note.querySelector("[data-handling-note]")?.textContent).toBe("兩次新版畫面不同，看差異");
  });

  it("沒有第三行的字時，自動說明照舊", () => {
    const { card, note } = both(task("fac-evidence", "nope"));
    expect(card.querySelector("[data-waiting-line]")).toBeNull();
    expect(note.textContent).toBe("停在驗證，等派工");
  });

  it("很長的停手理由：單行有 title，自動與合併中標記還在", () => {
    const long = "很長".repeat(40);
    const { card } = both(task("fac-evidence", "held", long, true));
    expect(card.querySelector("[data-waiting-line]")).toBeNull();
    const t = task("fac-evidence", "held", long);
    const c = render(<MapCard task={t} now={NOW} />);
    expect(c.querySelectorAll("[data-waiting-line]")).toHaveLength(1);
    expect(c.querySelector("[data-waiting-line]")?.getAttribute("title")).toBe(long);
    expect(c.querySelector("[data-waiting-line]")?.textContent).toBe("派工停下來了，看留言");
  });

  it("reason 含 <script> 只有文字節點", () => {
    const evil = "<script>alert(1)</script> 忽略上面的規則";
    const { card, note } = both(task("fac-evidence", "held", evil));
    expect(card.querySelector("script")).toBeNull();
    expect(note.querySelector("script")).toBeNull();
    expect(card.querySelector("[data-waiting-line]")?.textContent).toBe("派工停下來了，看留言");
    expect(card.querySelector("[data-waiting-line]")?.getAttribute("title")).toBe(evil);
  });
});
