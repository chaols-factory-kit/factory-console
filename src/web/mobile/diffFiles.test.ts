import { describe, expect, it } from "vitest";
import { parseDiff } from "./diffFiles.ts";

const MODIFY = [
  "diff --git a/src/a.ts b/src/a.ts",
  "index 111..222 100644",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -1,2 +1,2 @@",
  " keep",
  "-old",
  "+new",
].join("\n");

describe("parseDiff", () => {
  it("一般修改：路徑、各行 kind、readable", () => {
    const [f, ...rest] = parseDiff(MODIFY);
    expect(rest).toHaveLength(0);
    expect(f!.path).toBe("src/a.ts");
    expect(f!.readable).toBe(true);
    expect(f!.lines.map((l) => l.kind)).toEqual(["meta", "meta", "meta", "hunk", "ctx", "del", "add"]);
    expect(f!.lines.find((l) => l.kind === "add")!.text).toBe("+new");
  });

  it("+++ 與 --- 是 meta，不算新增刪除", () => {
    const f = parseDiff(MODIFY)[0]!;
    expect(f.lines.filter((l) => l.kind === "add" || l.kind === "del")).toHaveLength(2);
    expect(f.lines.find((l) => l.text.startsWith("+++"))!.kind).toBe("meta");
    expect(f.lines.find((l) => l.text.startsWith("---"))!.kind).toBe("meta");
  });

  it("新增檔案", () => {
    const f = parseDiff(["diff --git a/n.txt b/n.txt", "new file mode 100644", "--- /dev/null", "+++ b/n.txt", "@@ -0,0 +1 @@", "+hi"].join("\n"))[0]!;
    expect(f.path).toBe("n.txt");
    expect(f.readable).toBe(true);
    expect(f.lines.at(-1)).toEqual({ kind: "add", text: "+hi" });
  });

  it("刪除檔案", () => {
    const f = parseDiff(["diff --git a/d.txt b/d.txt", "deleted file mode 100644", "--- a/d.txt", "+++ /dev/null", "@@ -1 +0,0 @@", "-bye"].join("\n"))[0]!;
    expect(f.readable).toBe(true);
    expect(f.lines.at(-1)).toEqual({ kind: "del", text: "-bye" });
  });

  it("只改名：路徑取 b 側，不可讀", () => {
    const f = parseDiff(["diff --git a/old.ts b/new.ts", "similarity index 100%", "rename from old.ts", "rename to new.ts"].join("\n"))[0]!;
    expect(f.path).toBe("new.ts");
    expect(f.readable).toBe(false);
    expect(f.lines.every((l) => l.kind === "meta")).toBe(true);
  });

  it("二進位：不可讀", () => {
    const f = parseDiff(["diff --git a/i.png b/i.png", "index 1..2 100644", "Binary files a/i.png and b/i.png differ"].join("\n"))[0]!;
    expect(f.readable).toBe(false);
  });

  it("只改權限：不可讀", () => {
    const f = parseDiff(["diff --git a/run.sh b/run.sh", "old mode 100644", "new mode 100755"].join("\n"))[0]!;
    expect(f.readable).toBe(false);
  });

  it("多個檔案各自分開", () => {
    const out = parseDiff(`${MODIFY}\ndiff --git a/b.ts b/b.ts\n@@ -1 +1 @@\n-x\n+y`);
    expect(out.map((f) => f.path)).toEqual(["src/a.ts", "b.ts"]);
  });

  it("空字串回空陣列；沒有 diff --git 也回空陣列", () => {
    expect(parseDiff("")).toEqual([]);
    expect(parseDiff("hello\n+world")).toEqual([]);
  });

  it("diff --git 之前的字丟掉", () => {
    expect(parseDiff(`前言\n${MODIFY}`)[0]!.lines[0]!.text).toBe("index 111..222 100644");
  });

  it("含 <script> 的行原樣保留", () => {
    const f = parseDiff("diff --git a/x.html b/x.html\n@@ -0,0 +1 @@\n+<script>alert(1)</script>")[0]!;
    expect(f.lines.at(-1)!.text).toBe("+<script>alert(1)</script>");
  });

  it("CRLF：行尾沒有 \\r", () => {
    const f = parseDiff(MODIFY.replaceAll("\n", "\r\n"))[0]!;
    expect(f.path).toBe("src/a.ts");
    expect(f.lines.every((l) => !l.text.includes("\r"))).toBe(true);
  });
});
