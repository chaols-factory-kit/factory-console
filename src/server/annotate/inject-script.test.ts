import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { buildInjectScript, injectScript } from "./inject-script.ts";

const ORIGIN = "http://127.0.0.1:4870";

describe("injectScript：位置", () => {
  it("有 </head> 時在它前面", () => {
    const out = injectScript("<html><head><title>x</title></head><body>b</body></html>", ORIGIN);
    expect(out.indexOf("<script>")).toBeGreaterThan(out.indexOf("</title>"));
    expect(out.indexOf("<script>")).toBeLessThan(out.indexOf("</head>"));
    expect(out.endsWith("<body>b</body></html>")).toBe(true);
  });
  it("</HEAD> 大小寫不拘", () => {
    const out = injectScript("<HEAD></HEAD><BODY></BODY>", ORIGIN);
    expect(out.indexOf("<script>")).toBeLessThan(out.indexOf("</HEAD>"));
  });
  it("沒有 </head> 時在 <body> 前", () => {
    const out = injectScript('<h1>t</h1><body class="a"><p>x</p></body>', ORIGIN);
    expect(out.indexOf("<script>")).toBeGreaterThan(out.indexOf("</h1>"));
    expect(out.indexOf("<script>")).toBeLessThan(out.indexOf("<body"));
  });
  it("兩個都沒有時在最前面", () => {
    const out = injectScript("<p>x</p>", ORIGIN);
    expect(out.startsWith("<script>")).toBe(true);
    expect(out.endsWith("<p>x</p>")).toBe(true);
  });
  it("script 裡不會出現提早結束的 </script", () => {
    const s = buildInjectScript('http://a"</script><b>');
    expect(s.toLowerCase()).not.toContain("</script");
  });
  it("postMessage 的目標 origin 是寫死的字串，不是 *", () => {
    const s = buildInjectScript(ORIGIN);
    expect(s).toContain(`var ORIGIN = ${JSON.stringify(ORIGIN)}`);
    expect(s).not.toMatch(/postMessage\([^)]*["']\*["']/);
  });
});

// 在 jsdom 的 iframe 裡跑 script。父視窗收訊息，iframe 是方案頁。
function setup(html: string, scriptOrigin = ORIGIN) {
  const parent = new JSDOM("<!doctype html><iframe id=f></iframe>", { url: ORIGIN + "/", runScripts: "dangerously" });
  const pw = parent.window;
  const frame = pw.document.getElementById("f") as HTMLIFrameElement;
  const fw = frame.contentWindow as unknown as Window & typeof globalThis;
  fw.document.open();
  fw.document.write(html);
  fw.document.close();
  const received: unknown[] = [];
  pw.addEventListener("message", (e: MessageEvent) => received.push(e.data));
  (fw as unknown as { eval(s: string): void }).eval(buildInjectScript(scriptOrigin));
  const toFrame = (data: unknown) =>
    fw.dispatchEvent(new (fw as unknown as { MessageEvent: typeof MessageEvent }).MessageEvent("message", { data, source: pw as unknown as MessageEventSource }));
  const flush = () => new Promise((r) => setTimeout(r, 20));
  const mouse = (type: string, target: EventTarget, x = 0, y = 0) =>
    target.dispatchEvent(
      new (fw as unknown as { MouseEvent: typeof MouseEvent }).MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }),
    );
  // 照真瀏覽器的順序：先 pointer 事件；pointer 事件被 preventDefault，後面的 mouse 事件就不發。
  const press = (kind: "down" | "up", target: EventTarget, x = 0, y = 0) => {
    const ev = new (fw as unknown as { Event: typeof Event }).Event(`pointer${kind}`, { bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
    if (!ev.defaultPrevented) mouse(`mouse${kind}`, target, x, y);
  };
  return { fw, pw, received, toFrame, flush, mouse, press };
}

const PAGE =
  '<!doctype html><html><head></head><body><div id="box"><p>first</p><p class="x">second <b>bold</b></p></div></body></html>';

describe("注入的標註 script（jsdom）", () => {
  it("element 模式點一個元素送 annotate:pick", async () => {
    const t = setup(PAGE);
    t.toFrame({ type: "annotate:mode", mode: "element" });
    const target = t.fw.document.querySelectorAll("p")[1] as Element;
    t.mouse("click", target);
    await t.flush();
    expect(t.received).toHaveLength(1);
    const m = t.received[0] as Record<string, unknown>;
    expect(m.type).toBe("annotate:pick");
    expect(m.selector).toBe("#box > p:nth-of-type(2)");
    expect(m.text).toBe("second bold");
    expect(m.rect).toEqual(expect.objectContaining({ x: expect.any(Number), w: expect.any(Number) }));
    expect(m.viewport).toEqual({ w: expect.any(Number), h: expect.any(Number) });
  });
  it("沒有 id 的祖先用 body > tag:nth-of-type 接到 body", async () => {
    const t = setup("<html><body><section><div>a</div><div><span>b</span></div></section></body></html>");
    t.toFrame({ type: "annotate:mode", mode: "element" });
    t.mouse("click", t.fw.document.querySelector("span") as Element);
    await t.flush();
    expect((t.received[0] as { selector: string }).selector).toBe("body > section:nth-of-type(1) > div:nth-of-type(2) > span:nth-of-type(1)");
  });
  it("文字截到 200 字", async () => {
    const t = setup(`<html><body><p id="p">${"字".repeat(500)}</p></body></html>`);
    t.toFrame({ type: "annotate:mode", mode: "element" });
    t.mouse("click", t.fw.document.getElementById("p") as Element);
    await t.flush();
    expect([...(t.received[0] as { text: string }).text]).toHaveLength(200);
  });
  it("空白頁點到的是 body", async () => {
    const t = setup("<!doctype html><html><head></head><body></body></html>");
    t.toFrame({ type: "annotate:mode", mode: "element" });
    t.mouse("click", t.fw.document.body);
    await t.flush();
    expect((t.received[0] as { selector: string }).selector).toBe("body");
    t.mouse("click", t.fw.document.documentElement);
    await t.flush();
    expect((t.received[1] as { selector: string }).selector).toBe("body");
  });
  it("region 模式拖出夠大的框送 annotate:region", async () => {
    const t = setup(PAGE);
    t.toFrame({ type: "annotate:mode", mode: "region" });
    const body = t.fw.document.body;
    t.mouse("mousedown", body, 10, 20);
    t.mouse("mousemove", body, 60, 70);
    t.mouse("mouseup", body, 60, 70);
    await t.flush();
    expect(t.received).toEqual([
      { type: "annotate:region", rect: { x: 10, y: 20, w: 50, h: 50 }, viewport: expect.any(Object) },
    ]);
  });
  it("region 模式在真瀏覽器的事件順序下也拖得出框（pointerdown 不能被取消）", async () => {
    const t = setup(PAGE);
    t.toFrame({ type: "annotate:mode", mode: "region" });
    const body = t.fw.document.body;
    t.press("down", body, 10, 20);
    t.mouse("mousemove", body, 60, 70);
    t.press("up", body, 60, 70);
    await t.flush();
    expect(t.received).toEqual([
      { type: "annotate:region", rect: { x: 10, y: 20, w: 50, h: 50 }, viewport: expect.any(Object) },
    ]);
  });
  it("region 模式拖出小於 8 × 8 的框不送訊息", async () => {
    const t = setup(PAGE);
    t.toFrame({ type: "annotate:mode", mode: "region" });
    const body = t.fw.document.body;
    t.mouse("mousedown", body, 10, 10);
    t.mouse("mouseup", body, 17, 40);
    t.mouse("mousedown", body, 10, 10);
    t.mouse("mouseup", body, 40, 17);
    t.mouse("mousedown", body, 10, 10);
    t.mouse("mouseup", body, 12, 12);
    await t.flush();
    expect(t.received).toEqual([]);
    expect(t.fw.document.querySelector("[data-annotate-ui=band]")).toBeNull();
  });
  it("off 模式什麼都不送，方案自己的處理照跑", async () => {
    const t = setup(PAGE);
    let own = 0;
    t.fw.document.getElementById("box")?.addEventListener("click", () => own++);
    t.mouse("click", t.fw.document.querySelector("p") as Element);
    await t.flush();
    expect(t.received).toEqual([]);
    expect(own).toBe(1);
  });
  it("標註模式開著時方案自己的 click、mousedown 處理不被觸發", async () => {
    const t = setup(PAGE);
    const own: string[] = [];
    const box = t.fw.document.getElementById("box") as Element;
    for (const type of ["click", "mousedown", "mouseup"]) {
      box.addEventListener(type, () => own.push(type));
      t.fw.document.addEventListener(type, () => own.push("doc-" + type), true);
      t.fw.addEventListener(type, () => own.push("win-" + type));
    }
    for (const mode of ["element", "region"]) {
      t.toFrame({ type: "annotate:mode", mode });
      const p = t.fw.document.querySelector("p") as Element;
      t.mouse("mousedown", p, 5, 5);
      t.mouse("mouseup", p, 5, 5);
      t.mouse("click", p, 5, 5);
    }
    expect(own).toEqual([]);
  });
  it("收到 annotate:pins 後畫出同編號的釘與框，再收一次會換掉", async () => {
    const t = setup(PAGE);
    t.toFrame({
      type: "annotate:pins",
      pins: [
        { n: 1, rect: { x: 5, y: 6, w: 70, h: 80 } },
        { n: 2, rect: { x: 100, y: 120, w: 30, h: 40 } },
      ],
    });
    const pins = [...t.fw.document.querySelectorAll("[data-annotate-ui=pin]")] as HTMLElement[];
    expect(pins.map((p) => p.getAttribute("data-n"))).toEqual(["1", "2"]);
    expect(pins.map((p) => p.querySelector("[data-annotate-ui=badge]")?.textContent)).toEqual(["1", "2"]);
    expect(pins[0]?.style.left).toBe("5px");
    expect(pins[0]?.style.width).toBe("70px");
    t.toFrame({ type: "annotate:pins", pins: [{ n: 1, rect: { x: 1, y: 1, w: 9, h: 9 } }] });
    expect(t.fw.document.querySelectorAll("[data-annotate-ui=pin]")).toHaveLength(1);
    t.toFrame({ type: "annotate:pins", pins: [] });
    expect(t.fw.document.querySelectorAll("[data-annotate-ui=pin]")).toHaveLength(0);
  });
  it("壞的 pins 不畫", () => {
    const t = setup(PAGE);
    t.toFrame({ type: "annotate:pins", pins: [{ n: 1, rect: { x: NaN, y: 0, w: 1, h: 1 } }] });
    t.toFrame({ type: "annotate:pins", pins: "x" });
    expect(t.fw.document.querySelectorAll("[data-annotate-ui=pin]")).toHaveLength(0);
  });
  it("source 不是 parent 的訊息不理（模式不會被切開）", async () => {
    const t = setup(PAGE);
    t.fw.dispatchEvent(
      new (t.fw as unknown as { MessageEvent: typeof MessageEvent }).MessageEvent("message", {
        data: { type: "annotate:mode", mode: "element" },
        source: t.fw as unknown as MessageEventSource,
      }),
    );
    t.mouse("click", t.fw.document.querySelector("p") as Element);
    await t.flush();
    expect(t.received).toEqual([]);
  });
  it("釘與框本身點不到：點到 UI 不送訊息", async () => {
    const t = setup(PAGE);
    t.toFrame({ type: "annotate:pins", pins: [{ n: 1, rect: { x: 5, y: 6, w: 70, h: 80 } }] });
    t.toFrame({ type: "annotate:mode", mode: "element" });
    t.mouse("click", t.fw.document.querySelector("[data-annotate-ui=badge]") as Element);
    await t.flush();
    expect(t.received).toEqual([]);
  });
  it("目標 origin 不是控制台時，父視窗收不到任何東西", async () => {
    const t = setup(PAGE, "http://evil.example");
    t.toFrame({ type: "annotate:mode", mode: "element" });
    t.mouse("click", t.fw.document.querySelector("p") as Element);
    await t.flush();
    expect(t.received).toEqual([]);
  });
});
