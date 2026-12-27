import { chmod, mkdir, mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createMergedStore, mergedPath } from "./merged-store.ts";

const REPO = "acme/widgets";
const HEADS = ["a".repeat(40), "b".repeat(40)];

async function tmp(): Promise<string> {
  return mkdtemp(join(tmpdir(), "merged-store-"));
}

function store(file: string) {
  return createMergedStore({ file, repo: REPO });
}

describe("mergedPath", () => {
  it("落在 <home>/.local/share/factory-console/cache/<owner>__<repo>.merged-branches.json", () => {
    expect(mergedPath("/home/u", "acme", "widgets")).toBe(
      "/home/u/.local/share/factory-console/cache/acme__widgets.merged-branches.json",
    );
  });

  it("兩個 repo 的路徑不同", () => {
    expect(mergedPath("/home/u", "acme", "widgets")).not.toBe(mergedPath("/home/u", "acme", "gadgets"));
    expect(mergedPath("/home/u", "acme", "widgets")).not.toBe(mergedPath("/home/u", "other", "widgets"));
  });
});

describe("createMergedStore.save / load", () => {
  it("save 之後 load 回同樣的內容，另一個存放也讀得回", async () => {
    const dir = await tmp();
    const file = join(dir, "cache", "a.json");
    await store(file).save(HEADS);
    expect(await store(file).load()).toEqual(HEADS);
  });

  it("空清單讀回來還是空清單", async () => {
    const dir = await tmp();
    const s = store(join(dir, "a.json"));
    await s.save([]);
    expect(await s.load()).toEqual([]);
  });

  it("檔案內容只有 version、repo、heads", async () => {
    const dir = await tmp();
    const file = join(dir, "a.json");
    await store(file).save(HEADS);
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ version: 1, repo: REPO, heads: HEADS });
  });

  it("目錄 0700、檔案 0600，沒有留下暫存檔", async () => {
    const dir = await tmp();
    const sub = join(dir, "cache");
    const file = join(sub, "a.json");
    await store(file).save(HEADS);
    expect((await stat(sub)).mode & 0o777).toBe(0o700);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect(await readdir(sub)).toEqual(["a.json"]);
  });

  it("再存一次整份覆蓋", async () => {
    const dir = await tmp();
    const s = store(join(dir, "a.json"));
    await s.save(HEADS);
    await s.save(["c".repeat(40)]);
    expect(await s.load()).toEqual(["c".repeat(40)]);
  });

  it("寫不了時 save reject（要建目錄的地方是一個檔案）", async () => {
    const dir = await tmp();
    await writeFile(join(dir, "cache"), "不是目錄");
    await expect(store(join(dir, "cache", "a.json")).save(HEADS)).rejects.toThrow();
  });

  it("寫不了時 save reject（目錄唯讀）", async () => {
    const dir = await tmp();
    await chmod(dir, 0o500);
    try {
      if (process.getuid?.() === 0) return; // root 不受唯讀限制
      await expect(store(join(dir, "a.json")).save(HEADS)).rejects.toThrow();
    } finally {
      await chmod(dir, 0o700);
    }
  });
});

describe("createMergedStore.load 壞檔回空清單，不丟例外、不刪檔", () => {
  async function bad(content: string | undefined) {
    const dir = await tmp();
    const file = join(dir, "a.json");
    if (content !== undefined) await writeFile(file, content);
    expect(await store(file).load()).toEqual([]);
    if (content !== undefined) expect(await readFile(file, "utf8")).toBe(content);
  }
  const good = { version: 1, repo: REPO, heads: HEADS };
  const mod = (patch: Record<string, unknown>) => JSON.stringify({ ...good, ...patch });

  it("檔案不存在", () => bad(undefined));
  it("不是 JSON", () => bad("{not json"));
  it("被截斷", () => bad(JSON.stringify(good).slice(0, 40)));
  it("JSON 但不是物件", () => bad("[1,2]"));
  it("JSON 是 null", () => bad("null"));
  it("version 不是 1", () => bad(mod({ version: 2 })));
  it("repo 不符", () => bad(mod({ repo: "acme/other" })));
  it("沒有 heads", () => bad(mod({ heads: undefined })));
  it("heads 不是陣列", () => bad(mod({ heads: "abc" })));
  it("heads 裡有不是字串的", () => bad(mod({ heads: ["abc", 1] })));

  it("讀不了（路徑是目錄）", async () => {
    const dir = await tmp();
    const file = join(dir, "a.json");
    await mkdir(file);
    expect(await store(file).load()).toEqual([]);
  });
});
