import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MAX_IMAGE_BYTES, type Annotation, type AttachedImage } from "../../shared/annotate.ts";
import { createEventContext, type EventRequester } from "../events/context.ts";
import { STALE } from "../events/labels.ts";
import type { ReadSource, SpecFile } from "../source/types.ts";
import type { Screenshotter, ShootInput, ShootResult } from "./screenshot.ts";
import { checkSubmit, submitAnnotations } from "./submit.ts";

const sha = (s: string) => createHash("sha1").update(s).digest("hex");
const NOW = new Date("2026-12-15T10:15:00.000Z");
const ORIGIN = "http://127.0.0.1:4879";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("png-body")]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("jpg-body")]);
const GIF = Buffer.from("GIF89a-body");
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([1, 2, 3, 4]), Buffer.from("WEBPVP8 ")]);

const img = (buf: Buffer, mime = "image/png", name = "原圖.png"): AttachedImage => ({ name, mime, data: buf.toString("base64") });

const SJ =
  JSON.stringify(
    {
      feature_name: "console",
      issue: 2,
      phase: "requirements-generated",
      updated_at: "2026-12-02T16:11:46Z",
      approvals: {
        requirements: { generated: true, approved: false },
        design: { generated: false, approved: false },
        tasks: { generated: false, approved: false },
      },
    },
    null,
    2,
  ) + "\n";
const REQ = "# req\n";

function ann(over: Partial<Annotation> = {}): Annotation {
  return {
    n: 1,
    plan: "a.html",
    kind: "element",
    selector: "body > div:nth-of-type(1)",
    text: "標題文字",
    rect: { x: 10, y: 20, w: 100, h: 40 },
    viewport: { w: 800, h: 600 },
    note: "這裡要改大",
    images: [],
    ...over,
  };
}

function bodyOf(over: Record<string, unknown> = {}): Record<string, unknown> {
  return { picked: null, annotations: [ann()], sha: sha(SJ), doc_sha: sha(REQ), ...over };
}

interface WorldOpts {
  specJson?: string;
  commentFails?: boolean;
  refFails?: boolean;
  branch?: "merged" | "unmerged";
  shoot?: (a: ShootInput) => ShootResult;
}

function world(opts: WorldOpts = {}) {
  const store = new Map<string, string>([
    ["specs/console/spec.json", opts.specJson ?? SJ],
    ["specs/console/requirements.md", REQ],
    ["specs/console/design.md", "# design\n"],
    ["specs/console/ui/a.html", "<html><body>a</body></html>"],
    ["specs/console/ui/b.html", "<html><body>b</body></html>"],
    ["specs/console/ui/ref/x.html", "x"],
  ]);
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const comments: string[] = [];
  const treeEntries: { path: string }[] = [];
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      if (route === "GET /repos/{owner}/{repo}") return { data: { default_branch: "main" } };
      if (route === "GET /repos/{owner}/{repo}/branches/main") return { data: { commit: { sha: "d1" } } };
      if (route.startsWith("GET /repos/{owner}/{repo}/branches/spec/")) return { data: { commit: { sha: "b1" } } };
      if (route === "GET /repos/{owner}/{repo}/compare/{basehead}") return { data: { ahead_by: opts.branch === "merged" ? 0 : 1 } };
      if (route === "GET /repos/{owner}/{repo}/git/commits/{commit_sha}") return { data: { tree: { sha: "t0" } } };
      if (route === "POST /repos/{owner}/{repo}/git/blobs") return { data: { sha: `blob${calls.length}` } };
      if (route === "POST /repos/{owner}/{repo}/git/trees") {
        treeEntries.push(...(params.tree as { path: string }[]));
        return { data: { sha: "t1" } };
      }
      if (route === "POST /repos/{owner}/{repo}/git/commits") return { data: { sha: "c1", html_url: "https://example.test/c/c1" } };
      if (route === "PATCH /repos/{owner}/{repo}/git/refs/{ref}") {
        if (opts.refFails) throw Object.assign(new Error("ref 更新被拒：not a fast forward"), { status: 422 });
        return { data: {} };
      }
      if (route === "GET /repos/{owner}/{repo}/contents/{path}") {
        const c = store.get(String(params.path));
        if (c === undefined) throw Object.assign(new Error("Not Found"), { status: 404 });
        return { data: { sha: sha(c) } };
      }
      if (route === "PUT /repos/{owner}/{repo}/contents/{path}") {
        store.set(String(params.path), Buffer.from(String(params.content), "base64").toString("utf8"));
        return { data: { commit: { html_url: "https://example.test/c/spec" } } };
      }
      if (route === "POST /repos/{owner}/{repo}/issues/{issue_number}/comments") {
        if (opts.commentFails) throw Object.assign(new Error("comment 原文 boom"), { status: 502 });
        comments.push(String(params.body));
        return { data: { html_url: "https://example.test/i/2#c" } };
      }
      throw new Error(`沒有假的 ${route}`);
    },
  };
  let listed = 0;
  const reader = {
    listSpecFiles: async (): Promise<SpecFile[]> => {
      listed += 1;
      return [...store.entries()].map(([path, content]) => ({ path, content, sha: sha(content) }));
    },
  } as unknown as ReadSource;
  const ctx = createEventContext({ octokit, owner: "o", repo: "r", reader, account: "a" });
  const shots: ShootInput[] = [];
  const screenshotter: Screenshotter = {
    async shoot(a) {
      shots.push(a);
      return opts.shoot ? opts.shoot(a) : { ok: true, png: PNG };
    },
  };
  return {
    deps: { ctx, screenshotter, planOrigin: ORIGIN, now: NOW },
    calls,
    comments,
    shots,
    store,
    treeEntries,
    listed: () => listed,
    writes: () => calls.filter((c) => !c.route.startsWith("GET ")),
  };
}

const errOf = (r: { result: unknown }) => (r.result as { error: string }).error;

describe("請求驗證（步驟 0）：擋下的請求零個 GitHub 請求、零次截圖", () => {
  const PLANS = ["a.html", "b.html"];

  const bad: [string, Record<string, unknown>, RegExp][] = [
    ["不在清單的方案檔名", bodyOf({ annotations: [ann({ plan: "nope.html" })] }), /方案/],
    ["ui/ref 底下的檔名", bodyOf({ annotations: [ann({ plan: "ref/x.html" })] }), /方案/],
    ["picked 不在清單", bodyOf({ picked: "nope.html" }), /選/],
    ["沒標註又沒選", bodyOf({ annotations: [] }), /標註|選/],
    ["第六張圖", bodyOf({ annotations: [ann({ images: Array.from({ length: 6 }, () => img(PNG)) })] }), /5/],
    [
      "5 MB 加一位元組",
      bodyOf({ annotations: [ann({ images: [img(Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE_BYTES + 1 - PNG.length)]))] })] }),
      /5 MB/,
    ],
    ["SVG", bodyOf({ annotations: [ann({ images: [img(Buffer.from("<svg/>"), "image/svg+xml", "a.svg")] })] }), /mime|類型|SVG/i],
    ["mime 是 png 檔頭是 jpg", bodyOf({ annotations: [ann({ images: [img(JPG, "image/png")] })] }), /檔頭/],
    ["mime 是 jpeg 檔頭是 png", bodyOf({ annotations: [ann({ images: [img(PNG, "image/jpeg")] })] }), /檔頭/],
    ["不是 base64", bodyOf({ annotations: [ann({ images: [{ name: "x.png", mime: "image/png", data: "!!!不是" }] })] }), /base64|圖/],
    ["rect 有 NaN", bodyOf({ annotations: [ann({ rect: { x: Number.NaN, y: 0, w: 1, h: 1 } })] }), /rect|框/],
    ["kind 不認得", bodyOf({ annotations: [ann({ kind: "other" as never })] }), /kind|類型/],
    ["note 不是字串", bodyOf({ annotations: [ann({ note: 5 as never })] }), /意見/],
    ["缺 sha", bodyOf({ sha: undefined }), /sha/],
    ["annotations 不是陣列", bodyOf({ annotations: "x" }), /標註/],
  ];

  it.each(bad)("%s：400", async (_why, body, msg) => {
    const w = world();
    const r = await submitAnnotations(w.deps, "console", body);
    expect(r.status).toBe(400);
    expect(errOf(r)).toMatch(msg);
    expect(w.calls).toHaveLength(0);
    expect(w.shots).toHaveLength(0);
  });

  it("body 不是物件：400", async () => {
    const w = world();
    for (const b of [null, 5, "x", []]) expect((await submitAnnotations(w.deps, "console", b)).status).toBe(400);
    expect(w.calls).toHaveLength(0);
  });

  it("功能名稱不合法：400", async () => {
    const w = world();
    expect((await submitAnnotations(w.deps, "../x", bodyOf())).status).toBe(400);
    expect(w.calls).toHaveLength(0);
  });

  it("剛好 5 MB 的圖、剛好 5 張、四種 mime 都過", () => {
    const exact = Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE_BYTES - PNG.length)]);
    const five = [img(PNG), img(JPG, "image/jpeg"), img(GIF, "image/gif"), img(WEBP, "image/webp"), img(exact)];
    const r = checkSubmit(bodyOf({ annotations: [ann({ images: five })] }), PLANS);
    expect(r.ok).toBe(true);
  });

  it("只選方案、沒有標註：過", () => {
    expect(checkSubmit(bodyOf({ picked: "a.html", annotations: [] }), PLANS).ok).toBe(true);
  });
});

describe("步驟順序：重查 → 截圖 → commitFeedback → returnGate", () => {
  it("sha 對不上：STALE，不截圖、不寫", async () => {
    const w = world();
    const r = await submitAnnotations(w.deps, "console", bodyOf({ sha: "old" }));
    expect(errOf(r)).toBe(STALE);
    expect(w.shots).toHaveLength(0);
    expect(w.writes()).toHaveLength(0);
  });

  it("doc_sha 對不上：不截圖、不寫", async () => {
    const w = world();
    const r = await submitAnnotations(w.deps, "console", bodyOf({ doc_sha: "old" }));
    expect(r.result.ok).toBe(false);
    expect(w.shots).toHaveLength(0);
    expect(w.writes()).toHaveLength(0);
  });

  it("requirements 不在等核准：不截圖、不寫", async () => {
    const parsed = JSON.parse(SJ);
    parsed.approvals.requirements.approved = true;
    const sj = JSON.stringify(parsed, null, 2) + "\n";
    const w = world({ specJson: sj });
    const r = await submitAnnotations(w.deps, "console", bodyOf({ sha: sha(sj) }));
    expect(r.result.ok).toBe(false);
    expect(w.shots).toHaveLength(0);
    expect(w.calls).toHaveLength(0);
  });

  it("截圖失敗：假的 ctx.request 一個請求都沒收到，錯誤原文照回", async () => {
    const w = world({ shoot: () => ({ ok: false, error: "未安裝 Chromium，請執行 npx playwright install chromium" }) });
    const r = await submitAnnotations(w.deps, "console", bodyOf());
    expect(r.result.ok).toBe(false);
    expect(errOf(r)).toContain("npx playwright install chromium");
    expect(w.calls).toHaveLength(0);
  });

  it("兩個方案，第二張截圖失敗：整個停，一個請求都沒有", async () => {
    const w = world({ shoot: (a) => (a.url.endsWith("/b.html") ? { ok: false, error: "逾時" } : { ok: true, png: PNG }) });
    const r = await submitAnnotations(
      w.deps,
      "console",
      bodyOf({ annotations: [ann(), ann({ n: 2, plan: "b.html" })] }),
    );
    expect(r.result.ok).toBe(false);
    expect(w.shots).toHaveLength(2);
    expect(w.calls).toHaveLength(0);
  });

  it("commit 失敗：沒有留言、spec.json 沒動，回 GitHub 原文", async () => {
    const w = world({ refFails: true });
    const r = await submitAnnotations(w.deps, "console", bodyOf());
    expect(r.result).toMatchObject({ ok: false, status: 422, error: "ref 更新被拒：not a fast forward" });
    expect(w.comments).toHaveLength(0);
    expect(w.store.get("specs/console/spec.json")).toBe(SJ);
    expect(w.writes().some((c) => c.route.startsWith("PUT "))).toBe(false);
  });

  it("分支已合併：不留言、不退回", async () => {
    const w = world({ branch: "merged" });
    const r = await submitAnnotations(w.deps, "console", bodyOf());
    expect(r.result.ok).toBe(false);
    expect(w.comments).toHaveLength(0);
  });

  it("退回失敗：訊息含「圖已 commit，退回沒成」與原文", async () => {
    const w = world({ commentFails: true });
    const r = await submitAnnotations(w.deps, "console", bodyOf());
    expect(r.result.ok).toBe(false);
    expect(errOf(r)).toContain("圖已 commit，退回沒成");
    expect(errOf(r)).toContain("comment 原文 boom");
    // 圖確實已經送出去了。
    expect(w.calls.some((c) => c.route === "POST /repos/{owner}/{repo}/git/commits")).toBe(true);
  });
});

describe("成功", () => {
  it("requirements 變 generated:false、phase 退回；留言有選的方案、selector、文字、截圖路徑、意見、參考圖路徑", async () => {
    const w = world();
    const note = "這裡要改大，不要用「紅色」";
    const r = await submitAnnotations(
      w.deps,
      "console",
      bodyOf({
        picked: "b.html",
        annotations: [ann({ note, images: [img(PNG, "image/png", "我的截圖.png"), img(JPG, "image/jpeg", "p.jpg")] })],
      }),
    );
    expect(r.status).toBe(200);
    expect(r.result.ok).toBe(true);

    const sj = JSON.parse(w.store.get("specs/console/spec.json") as string);
    expect(sj.approvals.requirements.generated).toBe(false);
    expect(sj.phase).toBe("initialized");

    const dir = "specs/console/feedback/20261215-101500";
    expect(w.treeEntries.map((t) => t.path).sort()).toEqual([`${dir}/1-ref-1.png`, `${dir}/1-ref-2.jpg`, `${dir}/shot-a.png`]);

    expect(w.comments).toHaveLength(1);
    const c = w.comments[0] as string;
    expect(c).toContain("選：b.html");
    expect(c).toContain("### a.html");
    expect(c).toContain(`截圖：${dir}/shot-a.png`);
    expect(c).toContain("**1.**");
    expect(c).toContain("body > div:nth-of-type(1)");
    expect(c).toContain("標題文字");
    expect(c).toContain(note);
    expect(c).toContain(`${dir}/1-ref-1.png`);
    expect(c).toContain(`${dir}/1-ref-2.jpg`);
    // 廠主的原檔名只在留言裡，不在路徑裡。
    expect(c).toContain("我的截圖.png");
    expect(w.treeEntries.some((t) => t.path.includes("我的截圖"))).toBe(false);
  });

  it("沒選方案：留言寫「都不對，照標註重畫」", async () => {
    const w = world();
    await submitAnnotations(w.deps, "console", bodyOf());
    expect(w.comments[0]).toContain("選：都不對，照標註重畫");
  });

  it("框區域：留言寫座標，不寫 selector", async () => {
    const w = world();
    await submitAnnotations(
      w.deps,
      "console",
      bodyOf({ annotations: [ann({ kind: "region", rect: { x: 1, y: 2, w: 30, h: 40 }, note: "框" })].map(({ selector, text, ...rest }) => rest) }),
    );
    expect(w.comments[0]).toContain("框區域 1,2,30,40");
    expect(w.comments[0]).not.toContain("selector");
  });

  it("多行意見：每一行都原樣出現", async () => {
    const w = world();
    await submitAnnotations(w.deps, "console", bodyOf({ annotations: [ann({ note: "第一行 **粗**\n第二行 <b>x</b>" })] }));
    expect(w.comments[0]).toContain("第一行 **粗**");
    expect(w.comments[0]).toContain("第二行 <b>x</b>");
  });

  it("只選方案、沒有標註：不截圖、不 commit 圖，直接退回", async () => {
    const w = world();
    const r = await submitAnnotations(w.deps, "console", bodyOf({ picked: "a.html", annotations: [] }));
    expect(r.result.ok).toBe(true);
    expect(w.shots).toHaveLength(0);
    expect(w.calls.some((c) => c.route === "POST /repos/{owner}/{repo}/git/commits")).toBe(false);
    expect(w.comments[0]).toContain("選：a.html");
  });

  it("兩個方案各截一張：網址是方案 port 的 /plan/<feature>/<name>，viewport 取最大，框帶全域編號", async () => {
    const w = world();
    await submitAnnotations(
      w.deps,
      "console",
      bodyOf({
        annotations: [
          ann({ viewport: { w: 800, h: 600 } }),
          ann({ n: 2, plan: "b.html", kind: "region", viewport: { w: 1000, h: 500 }, rect: { x: 5, y: 6, w: 70, h: 80 } }),
          ann({ n: 3, viewport: { w: 1200, h: 400 }, selector: "#x" }),
        ],
      }),
    );
    expect(w.shots.map((s) => s.url)).toEqual([`${ORIGIN}/plan/console/a.html`, `${ORIGIN}/plan/console/b.html`]);
    expect(w.shots[0]?.viewport).toEqual({ w: 1200, h: 600 });
    expect(w.shots[0]?.marks.map((m) => m.n)).toEqual([1, 3]);
    expect(w.shots[1]?.marks).toEqual([{ n: 2, rect: { x: 5, y: 6, w: 70, h: 80 } }]);
    const c = w.comments[0] as string;
    expect(c.indexOf("### a.html")).toBeLessThan(c.indexOf("### b.html"));
  });

  it("送出最多讀兩次 listSpecFiles", async () => {
    const w = world();
    await submitAnnotations(w.deps, "console", bodyOf({ annotations: [ann({ images: [img(PNG)] })] }));
    expect(w.listed()).toBeLessThanOrEqual(2);
  });

  it("寫入只有圖 commit 與 spec.json 退回：沒有 ui/ 底下的寫入", async () => {
    const w = world();
    await submitAnnotations(w.deps, "console", bodyOf());
    expect(w.treeEntries.every((t) => t.path.startsWith("specs/console/feedback/"))).toBe(true);
    for (const c of w.writes().filter((x) => x.route.startsWith("PUT "))) expect(c.params.path).toBe("specs/console/spec.json");
  });
});
