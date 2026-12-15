import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { attributeComments as attribute } from "./comments.ts";
import { loadDispatchTable } from "./table.ts";

type A = Parameters<typeof attribute>;
const attributeComments = (c: Omit<A[0][number], "actor">[], s: A[1], t: A[2]) =>
  attribute(c.map((x) => ({ ...x, actor: "o" })), s, t, "o");

const table = loadDispatchTable(resolve(import.meta.dirname, "..", "..", ".."));

const states = [
  { label: "fac-triage", at: "2026-03-01T09:00:00Z" },
  { label: "fac-ready", at: "2026-03-01T10:00:00Z" },
  { label: "fac-in-pr", at: "2026-03-01T11:00:00Z" },
];

describe("from_account", () => {
  const raw = (actor: string, source: "issue" | "pull" = "issue") => ({ body: "x", at: "2026-03-01T09:30:00Z", source, actor });

  it("派工帳號的留言是 true、別人的是 false", () => {
    const out = attribute([raw("o"), raw("someone")], states, table, "o");
    expect(out.map((c) => c.from_account)).toEqual([true, false]);
  });

  it("標題正確的 PR 留言（派工帳號寫的）也是 true", () => {
    const [c] = attribute([{ ...raw("o", "pull"), body: "## 證據 — abc" }], states, table, "o");
    expect(c!.from_account).toBe(true);
  });

  it("認不出設定帳號時一律 false", () => {
    expect(attribute([raw("o")], states, table, null)[0]!.from_account).toBe(false);
  });
});

describe("留言歸屬", () => {
  it("第一行是 `## 風險說明 — ` 的歸審查，不標推定（就算時間落在別的狀態）", () => {
    const [c] = attributeComments(
      [{ body: "## 風險說明 — abc1234\n\n內容", at: "2026-03-01T09:30:00Z", source: "pull" }],
      states,
      table,
    );
    expect(c).toMatchObject({ station: "審查", presumed: false });
  });

  it("第一行是 `## 證據 — ` 的歸驗證，不標推定", () => {
    const [c] = attributeComments(
      [{ body: "## 證據 — abc1234\n", at: "2026-03-01T09:30:00Z", source: "pull" }],
      states,
      table,
    );
    expect(c).toMatchObject({ station: "驗證", presumed: false });
  });

  it("標題不在第一行就不算", () => {
    const [c] = attributeComments(
      [{ body: "前言\n## 風險說明 — abc1234", at: "2026-03-01T10:30:00Z", source: "pull" }],
      states,
      table,
    );
    expect(c).toMatchObject({ station: "實作", presumed: true });
  });

  it("任務上的留言就算第一行是風險說明標題也不算（只有 PR 上的才算）", () => {
    const [c] = attributeComments(
      [{ body: "## 風險說明 — abc1234", at: "2026-03-01T10:30:00Z", source: "issue" }],
      states,
      table,
    );
    expect(c).toMatchObject({ station: "實作", presumed: true });
  });

  it("其他留言照時間落在哪個狀態的期間，標推定", () => {
    const out = attributeComments(
      [
        { body: "a", at: "2026-03-01T09:30:00Z", source: "issue" },
        { body: "b", at: "2026-03-01T10:00:00Z", source: "issue" },
        { body: "c", at: "2026-03-01T12:00:00Z", source: "issue" },
      ],
      states,
      table,
    );
    expect(out.map((c) => [c.station, c.presumed])).toEqual([["分辨", true], ["實作", true], ["審查", true]]);
  });

  it("第一個狀態之前的留言歸入口", () => {
    const [c] = attributeComments([{ body: "x", at: "2026-03-01T08:00:00Z", source: "issue" }], states, table);
    expect(c?.station).toBe("入口");
  });

  it("停在分辨站後面的停靠點，歸分辨；表外的標籤歸不到站", () => {
    const [a, b] = attributeComments(
      [
        { body: "x", at: "2026-03-01T09:30:00Z", source: "issue" },
        { body: "y", at: "2026-03-01T10:30:00Z", source: "issue" },
      ],
      [
        { label: "fac-needs-info", at: "2026-03-01T09:00:00Z" },
        { label: "fac-mystery", at: "2026-03-01T10:00:00Z" },
      ],
      { ...table, nodeOf: (l) => (l === "fac-mystery" ? { kind: "stop", label: l, in_table: false } : table.nodeOf(l)) },
    );
    expect(a?.station).toBe("分辨");
    expect(b?.station).toBeNull();
  });

  it("帳號不對的留言，第一行長得一樣也不歸審查或驗證，而且標成冒充", () => {
    const out = attribute(
      [
        { body: "## 風險說明 — abc1234", at: "2026-03-01T10:30:00Z", source: "pull", actor: "stranger" },
        { body: "## 證據 — abc1234", at: "2026-03-01T10:30:00Z", source: "pull", actor: "stranger" },
        { body: "## 證據 — abc1234", at: "2026-03-01T10:30:00Z", source: "pull", actor: "o" },
      ],
      states,
      table,
      "o",
    );
    expect(out[0]).toMatchObject({ station: "實作", presumed: true, impersonated: true });
    expect(out[1]).toMatchObject({ station: "實作", presumed: true, impersonated: true });
    expect(out[2]).toMatchObject({ station: "驗證", presumed: false, impersonated: false });
  });

  it("認不出設定帳號（null）就沒有人算數", () => {
    const [c] = attribute(
      [{ body: "## 證據 — abc1234", at: "2026-03-01T10:30:00Z", source: "pull", actor: "o" }],
      states,
      table,
      null,
    );
    expect(c).toMatchObject({ presumed: true, impersonated: true });
  });

  it("留言全文與時間原樣保留", () => {
    const [c] = attributeComments([{ body: "<script>x</script>", at: "2026-03-01T09:30:00Z", source: "issue" }], states, table);
    expect(c).toMatchObject({ body: "<script>x</script>", at: "2026-03-01T09:30:00Z" });
  });
});
