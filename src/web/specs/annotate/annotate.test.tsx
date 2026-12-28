// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MAX_IMAGE_BYTES, MAX_IMAGES, type PlansResponse, type SubmitBody } from "../../../shared/annotate.ts";
import type { EventResult, SpecFeature } from "../../../shared/model.ts";
import { clearSpecDecisions } from "../../actions/decidedSpec.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { AnnotateEntry, AnnotatePage } from "./AnnotatePage.tsx";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  clearSpecDecisions();
});

type Approvals = Record<"requirements" | "design" | "tasks", { generated: boolean; approved: boolean }>;
const WAITING: Approvals = {
  requirements: { generated: true, approved: false },
  design: { generated: false, approved: false },
  tasks: { generated: false, approved: false },
};
const feature = (approvals: Approvals = WAITING): SpecFeature => ({
  name: "plan-demo",
  issue: 7,
  spec_json: { content: JSON.stringify({ feature_name: "plan-demo", issue: 7, phase: "requirements-generated", approvals }), sha: "sj" },
  files: { "requirements.md": { content: "# r", sha: "rs" } },
});

const PLANS: PlansResponse = {
  origin: "http://127.0.0.1:4871",
  plans: [
    { name: "A.html", ok: true },
    { name: "B.html", ok: false, error: "這個方案檔是空的" },
    { name: "C.html", ok: true },
  ],
};

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<MantineProvider>{node}</MantineProvider>);
  });
  return host;
}

const rect = { x: 10, y: 20, w: 100, h: 50 };
const viewport = { w: 800, h: 600 };
const frame = (host: HTMLElement): HTMLIFrameElement => host.querySelector("iframe") as HTMLIFrameElement;

async function fromFrame(f: HTMLIFrameElement, data: unknown, source: unknown = f.contentWindow): Promise<void> {
  await act(async () => {
    window.dispatchEvent(new MessageEvent("message", { data, source: source as MessageEventSource }));
  });
}
const pick = (selector = "main > .card", text = "待決定 3 筆") => ({ type: "annotate:pick", selector, text, rect, viewport });
const region = { type: "annotate:region", rect, viewport };

async function click(el: Element): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}
const button = (host: HTMLElement, text: string): HTMLButtonElement => {
  const b = [...host.querySelectorAll("button")].find((x) => x.textContent?.trim() === text);
  if (!b) throw new Error(`找不到按鈕 ${text}`);
  return b;
};
const hasButton = (host: HTMLElement, text: string): boolean => [...host.querySelectorAll("button")].some((x) => x.textContent?.trim() === text);

async function type(el: HTMLTextAreaElement, value: string): Promise<void> {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const png = (size = 10, name = "a.png", type = "image/png"): File => new File([new Uint8Array(size)], name, { type });
async function paste(el: Element, files: File[]): Promise<void> {
  const ev = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(ev, "clipboardData", { value: { files, items: [] } });
  await act(async () => {
    el.dispatchEvent(ev);
  });
}
async function choose(input: HTMLInputElement, files: File[]): Promise<void> {
  Object.defineProperty(input, "files", { value: files, configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
const items = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("[data-annotation]")];
const noteBox = (host: HTMLElement, i: number): HTMLTextAreaElement => items(host)[i]!.querySelector("textarea") as HTMLTextAreaElement;
const fileInput = (host: HTMLElement, i: number): HTMLInputElement => items(host)[i]!.querySelector('input[type="file"]') as HTMLInputElement;

function page(over: { send?: (b: SubmitBody) => Promise<EventResult>; plans?: PlansResponse; onDone?: () => void } = {}): ReactNode {
  return (
    <AnnotatePage
      feature={feature()}
      plans={over.plans ?? PLANS}
      send={over.send ?? (async () => ({ ok: true }))}
      onClose={() => {}}
      onDone={over.onDone ?? (() => {})}
    />
  );
}

describe("入口（4.1）", () => {
  it("requirements 在等核准且 plans 非空時有按鈕", async () => {
    const host = await mount(<AnnotateEntry feature={feature()} fetchPlans={async () => PLANS} />);
    await settle();
    expect(hasButton(host, "標註畫面方案")).toBe(true);
  });

  it("方案還沒到：有占位、不是空的；到了換成按鈕", async () => {
    let release: (p: PlansResponse) => void = () => {};
    const host = await mount(<AnnotateEntry feature={feature()} fetchPlans={() => new Promise<PlansResponse>((r) => (release = r))} />);
    expect(host.querySelector('[role="status"][aria-label="讀取中"] .skel')).not.toBeNull();
    await act(async () => release(PLANS));
    await settle();
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(hasButton(host, "標註畫面方案")).toBe(true);
  });

  it("plans 為空時沒有按鈕", async () => {
    const host = await mount(<AnnotateEntry feature={feature()} fetchPlans={async () => ({ origin: PLANS.origin, plans: [] })} />);
    await settle();
    expect(hasButton(host, "標註畫面方案")).toBe(false);
  });

  it("requirements 不在等核准時不讀方案也沒有按鈕", async () => {
    const fetchPlans = vi.fn(async () => PLANS);
    const done: Approvals = { ...WAITING, requirements: { generated: true, approved: true } };
    const host = await mount(<AnnotateEntry feature={feature(done)} fetchPlans={fetchPlans} />);
    await settle();
    expect(hasButton(host, "標註畫面方案")).toBe(false);
    expect(fetchPlans).not.toHaveBeenCalled();
  });

  it("方案讀不到清單時寫出原因，不當成沒有方案", async () => {
    const host = await mount(
      <AnnotateEntry
        feature={feature()}
        fetchPlans={async () => {
          throw new Error("HTTP 502");
        }}
      />,
    );
    await settle();
    expect(host.textContent).toContain("HTTP 502");
    expect(hasButton(host, "標註畫面方案")).toBe(false);
  });

  it("按下按鈕打開標註畫面", async () => {
    const host = await mount(<AnnotateEntry feature={feature()} fetchPlans={async () => PLANS} />);
    await settle();
    await click(button(host, "標註畫面方案"));
    expect(host.querySelector("iframe")).not.toBeNull();
  });
});

describe("方案分頁與 iframe（4.1）", () => {
  it("每個方案一個分頁，讀不到的標紅並寫原因", async () => {
    const host = await mount(page());
    const tabs = [...host.querySelectorAll('[role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(expect.arrayContaining(["A.html", "B.html", "C.html"]));
    const bad = host.querySelector('[role="tab"][data-ok="false"]')!;
    expect(bad.textContent).toContain("B.html");
    expect(host.textContent).toContain("這個方案檔是空的");
  });

  it("iframe 的 sandbox 剛好是 allow-scripts，src 是方案 port 的網址", async () => {
    const host = await mount(page());
    expect(frame(host).getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame(host).getAttribute("src")).toBe("http://127.0.0.1:4871/plan/plan-demo/A.html");
  });

  it("讀不到的方案不渲染 iframe，寫出原因", async () => {
    const host = await mount(page());
    await click(host.querySelector('[role="tab"][data-ok="false"]')!);
    expect(host.querySelector("iframe")).toBeNull();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("這個方案檔是空的");
  });

  it("只收 source 是 iframe 且 parseMessage 通過的訊息", async () => {
    const host = await mount(page());
    const f = frame(host);
    await fromFrame(f, pick(), window);
    await fromFrame(f, pick(), null);
    await fromFrame(f, { type: "annotate:pick", selector: 1 });
    await fromFrame(f, { type: "annotate:region", rect: { x: NaN, y: 0, w: 9, h: 9 }, viewport });
    await fromFrame(f, "annotate:pick");
    expect(items(host)).toHaveLength(0);
    await fromFrame(f, pick());
    expect(items(host)).toHaveLength(1);
  });

  it("iframe 送來的 mode、pins 訊息不當成標註", async () => {
    const host = await mount(page());
    await fromFrame(frame(host), { type: "annotate:pins", pins: [] });
    await fromFrame(frame(host), { type: "annotate:mode", mode: "off" });
    expect(items(host)).toHaveLength(0);
  });
});

describe("標註清單（4.2）", () => {
  it("沒有標註時寫出沒有", async () => {
    const host = await mount(page());
    expect(host.textContent).toContain("還沒有標註");
  });

  it("pick 與 region 各多一個標註，並送 annotate:pins", async () => {
    const host = await mount(page());
    const f = frame(host);
    const post = vi.spyOn(f.contentWindow!, "postMessage");
    await fromFrame(f, pick());
    expect(items(host)).toHaveLength(1);
    expect(post).toHaveBeenLastCalledWith({ type: "annotate:pins", pins: [{ n: 1, rect }] }, "*");
    await fromFrame(f, region);
    expect(items(host)).toHaveLength(2);
    expect(post).toHaveBeenLastCalledWith({ type: "annotate:pins", pins: [{ n: 1, rect }, { n: 2, rect }] }, "*");
    expect(items(host)[0]!.textContent).toContain("main > .card");
    expect(items(host)[1]!.textContent).toContain("區域");
  });

  it("刪掉一個後編號重排並重送 annotate:pins", async () => {
    const host = await mount(page());
    const f = frame(host);
    await fromFrame(f, pick("#a"));
    await fromFrame(f, pick("#b"));
    await fromFrame(f, pick("#c"));
    const post = vi.spyOn(f.contentWindow!, "postMessage");
    await click(button(items(host)[0]!, "刪除"));
    expect(items(host)).toHaveLength(2);
    expect(items(host).map((i) => i.getAttribute("data-n"))).toEqual(["1", "2"]);
    expect(items(host)[0]!.textContent).toContain("#b");
    expect(post).toHaveBeenLastCalledWith({ type: "annotate:pins", pins: [{ n: 1, rect }, { n: 2, rect }] }, "*");
  });

  it("切換標註模式送 annotate:mode，同時只有一個", async () => {
    const host = await mount(page());
    const post = vi.spyOn(frame(host).contentWindow!, "postMessage");
    await click(button(host, "框區域"));
    expect(post).toHaveBeenLastCalledWith({ type: "annotate:mode", mode: "region" }, "*");
    expect(button(host, "框區域").getAttribute("aria-pressed")).toBe("true");
    expect(button(host, "點元素").getAttribute("aria-pressed")).toBe("false");
  });

  it("selector 與文字截斷，全文仍在畫面上可由 Tooltip 看到", async () => {
    const host = await mount(page());
    const long = "很長的字".repeat(50);
    await fromFrame(frame(host), pick(`html > body > ${"div > ".repeat(30)}span`, long.slice(0, 200)));
    const cut = items(host)[0]!.querySelectorAll("[data-truncate]");
    expect(cut.length).toBeGreaterThanOrEqual(2);
    await act(async () => {
      cut[0]!.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      cut[0]!.dispatchEvent(new MouseEvent("mouseenter"));
    });
    await settle();
    expect(document.body.querySelector('[role="tooltip"]')?.textContent).toContain("span");
  });

  it("很多筆也都列出，每筆各自的意見互不影響", async () => {
    const host = await mount(page());
    for (let i = 0; i < 5; i++) await fromFrame(frame(host), pick(`#e${i}`));
    expect(items(host)).toHaveLength(5);
    await type(noteBox(host, 3), "第四個的意見");
    expect(noteBox(host, 3).value).toBe("第四個的意見");
    expect(noteBox(host, 4).value).toBe("");
  });

  it("很長的意見原樣保留", async () => {
    const host = await mount(page());
    await fromFrame(frame(host), pick());
    const long = "很長的意見".repeat(200);
    await type(noteBox(host, 0), long);
    expect(noteBox(host, 0).value).toBe(long);
  });
});

describe("參考圖（4.2）", () => {
  it("貼上與選檔都能附上，已附的可移除", async () => {
    const host = await mount(page());
    await fromFrame(frame(host), pick());
    await paste(noteBox(host, 0), [png(10, "pasted.png")]);
    await settle();
    expect(items(host)[0]!.querySelectorAll("[data-image]")).toHaveLength(1);
    await choose(fileInput(host, 0), [png(10, "picked.webp", "image/webp")]);
    await settle();
    expect(items(host)[0]!.querySelectorAll("[data-image]")).toHaveLength(2);
    await click(button(items(host)[0]!, "移除 pasted.png"));
    expect(items(host)[0]!.querySelectorAll("[data-image]")).toHaveLength(1);
    expect(items(host)[0]!.textContent).toContain("picked.webp");
  });

  it("第六張被拒並在該標註下寫出原因", async () => {
    const host = await mount(page());
    await fromFrame(frame(host), pick());
    await fromFrame(frame(host), pick("#other"));
    await choose(fileInput(host, 0), Array.from({ length: MAX_IMAGES }, (_, i) => png(10, `${i}.png`)));
    await settle();
    await paste(noteBox(host, 0), [png(10, "six.png")]);
    await settle();
    expect(items(host)[0]!.querySelectorAll("[data-image]")).toHaveLength(MAX_IMAGES);
    expect(items(host)[0]!.querySelector('[role="alert"]')?.textContent).toContain("six.png");
    expect(items(host)[1]!.querySelector('[role="alert"]')).toBeNull();
  });

  it("超過 5 MB 被拒；剛好 5 MB 收", async () => {
    const host = await mount(page());
    await fromFrame(frame(host), pick());
    await choose(fileInput(host, 0), [png(MAX_IMAGE_BYTES + 1, "big.png")]);
    await settle();
    expect(items(host)[0]!.querySelectorAll("[data-image]")).toHaveLength(0);
    expect(items(host)[0]!.querySelector('[role="alert"]')?.textContent).toContain("big.png");
    await choose(fileInput(host, 0), [png(MAX_IMAGE_BYTES, "edge.png")]);
    await settle();
    expect(items(host)[0]!.querySelectorAll("[data-image]")).toHaveLength(1);
  });

  it("非圖片檔被拒並寫出原因", async () => {
    const host = await mount(page());
    await fromFrame(frame(host), pick());
    await paste(noteBox(host, 0), [new File(["x"], "a.txt", { type: "text/plain" })]);
    await settle();
    expect(items(host)[0]!.querySelectorAll("[data-image]")).toHaveLength(0);
    expect(items(host)[0]!.querySelector('[role="alert"]')?.textContent).toContain("a.txt");
  });
});

describe("選這個與送出（4.2）", () => {
  it("沒有標註且沒選時送出鈕停用並寫原因", async () => {
    const host = await mount(page());
    const send = button(host, "送出並退回 requirements");
    expect(send.disabled).toBe(true);
    expect(host.textContent).toContain("沒有標註也沒選方案");
  });

  it("選這個是單選，再按同一個取消", async () => {
    const host = await mount(page());
    await click(button(host, "選這個方案"));
    expect(host.textContent).toContain("已選 A.html");
    await click(host.querySelector('[role="tab"][data-name="C.html"]')!);
    await click(button(host, "選這個方案"));
    expect(host.textContent).toContain("已選 C.html");
    expect(host.textContent).not.toContain("已選 A.html");
    await click(button(host, "取消選這個"));
    expect(host.textContent).toContain("還沒選");
  });

  it("只選方案、沒有標註可以送，body 的 picked 是檔名", async () => {
    const send = vi.fn(async (_b: SubmitBody): Promise<EventResult> => ({ ok: true }));
    const host = await mount(page({ send }));
    await click(button(host, "選這個方案"));
    expect(button(host, "送出並退回 requirements").disabled).toBe(false);
    await click(button(host, "送出並退回 requirements"));
    await settle();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0]).toEqual({ picked: "A.html", annotations: [], sha: "sj", doc_sha: "rs" });
  });

  it("送出帶標註、意見、圖，編號依位置", async () => {
    const send = vi.fn(async (_b: SubmitBody): Promise<EventResult> => ({ ok: true }));
    const host = await mount(page({ send }));
    await fromFrame(frame(host), pick("#a", "文字"));
    await type(noteBox(host, 0), "太小");
    await paste(noteBox(host, 0), [png(3, "r.png")]);
    await settle();
    await click(button(host, "送出並退回 requirements"));
    await settle();
    const body = send.mock.calls[0]![0];
    expect(body.picked).toBeNull();
    expect(body.annotations).toHaveLength(1);
    expect(body.annotations[0]).toMatchObject({ n: 1, plan: "A.html", kind: "element", selector: "#a", text: "文字", note: "太小", rect, viewport });
    expect(body.annotations[0]!.images[0]).toMatchObject({ name: "r.png", mime: "image/png" });
    expect(body.annotations[0]!.images[0]!.data).toBe("AAAA");
  });

  it("送出中停用，成功顯示連結", async () => {
    let finish: (r: EventResult) => void = () => {};
    const send = vi.fn(() => new Promise<EventResult>((r) => (finish = r)));
    const host = await mount(page({ send }));
    await fromFrame(frame(host), pick());
    await click(button(host, "送出並退回 requirements"));
    expect(button(host, "送出並退回 requirements").disabled).toBe(true);
    expect(host.textContent).toContain("送出中");
    await act(async () => finish({ ok: true, url: "https://github.com/o/r/issues/7#issuecomment-1" }));
    expect(host.querySelector('a[href="https://github.com/o/r/issues/7#issuecomment-1"]')).not.toBeNull();
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it("失敗顯示 GitHub 原文，不顯示成功，畫面維持原樣", async () => {
    const send = async (): Promise<EventResult> => ({ ok: false, error: "圖已 commit，退回沒成：Validation Failed" });
    const host = await mount(page({ send }));
    await fromFrame(frame(host), pick());
    await click(button(host, "送出並退回 requirements"));
    await settle();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("圖已 commit，退回沒成：Validation Failed");
    expect(host.textContent).not.toContain("已送出");
    expect(items(host)).toHaveLength(1);
    expect(button(host, "送出並退回 requirements").disabled).toBe(false);
  });
});
