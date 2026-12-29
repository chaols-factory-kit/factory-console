import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { attributeComments as attribute, PERIOD_GRACE_MS, type StationPeriod } from "./comments.ts";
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

describe("id 與 url", () => {
  const base = { body: "x", at: "2026-03-01T09:30:00Z", source: "issue" as const, actor: "o" };

  it("原始留言有 id、url 就帶出去；舊資料沒有就缺值", () => {
    const url = "https://github.com/a/b/issues/7#issuecomment-99";
    const [withId, old] = attribute([{ ...base, id: 99, url }, base], states, table, "o");
    expect(withId).toMatchObject({ id: 99, url });
    expect(old).not.toHaveProperty("id");
    expect(old).not.toHaveProperty("url");
  });

  it("標題規則命中的 PR 留言也帶 id", () => {
    const [c] = attribute([{ ...base, source: "pull", body: "## 證據 — abc", id: 5 }], states, table, "o");
    expect(c).toMatchObject({ station: "驗證", id: 5 });
  });
});

describe("新標題「程式檢查結果」", () => {
  const TAG = "<!-- fac-station: fac-review -->\n";
  const BODY = "## 程式檢查結果 — abc1234\n\n等級：一般（好撤銷，影響少數人）";

  it.each([
    ["沒有站名註記", BODY],
    ["有站名註記", `${TAG}${BODY}`],
  ])("設定帳號寫的（%s）歸審查，不標推定", (_name, body) => {
    const [c] = attributeComments([{ body, at: "2026-03-01T09:30:00Z", source: "pull" }], states, table);
    expect(c).toMatchObject({ station: "審查", presumed: false, impersonated: false, body });
  });

  it("別人寫的標成冒充，不歸審查", () => {
    const [c] = attribute([{ body: BODY, at: "2026-03-01T10:30:00Z", source: "pull", actor: "stranger" }], states, table, "o");
    expect(c).toMatchObject({ station: "實作", presumed: true, impersonated: true });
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

  it("第一個狀態之前的留言歸分辨", () => {
    const [c] = attributeComments([{ body: "x", at: "2026-03-01T08:00:00Z", source: "issue" }], states, table);
    expect(c?.station).toBe("分辨");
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

describe("三層歸站", () => {
  // states 裡 10:00 起是實作、11:00 起是審查（fac-in-pr）。留言標籤時間都落在審查。
  const AT = "2026-03-01T11:30:00Z";
  const t = (iso: string) => Date.parse(iso);
  const one = (body: string, opts: { actor?: string; at?: string; source?: "issue" | "pull" } = {}, periods: StationPeriod[] = [], account: string | null = "o") =>
    attribute([{ body, at: opts.at ?? AT, source: opts.source ?? "issue", actor: opts.actor ?? "o" }], states, table, account, periods)[0]!;
  const period = (station: StationPeriod["station"], start: string, endPlusGrace: number): StationPeriod => ({
    station,
    start: t(start),
    end: endPlusGrace,
  });

  describe("第 1 層：註記", () => {
    it("R1.1 第一行的註記歸那一站，不標推定", () => {
      expect(one("<!-- fac-station: fac-triage -->\n路線說明")).toMatchObject({ station: "分辨", presumed: false });
    });
    it("R1.1 前後空白容許", () => {
      expect(one("  <!--  fac-station:  fac-spec  -->  \nx")).toMatchObject({ station: "規格", presumed: false });
    });
    it("R1.2 不是設定帳號寫的就忽略，走標籤時間", () => {
      expect(one("<!-- fac-station: fac-triage -->", { actor: "stranger" })).toMatchObject({ station: "審查", presumed: true });
    });
    it("R1.2 認不出設定帳號（null）就忽略", () => {
      expect(one("<!-- fac-station: fac-triage -->", {}, [], null)).toMatchObject({ station: "審查", presumed: true });
    });
    it("R1.3 值是 dispatch 不算", () => {
      expect(one("<!-- fac-station: dispatch -->")).toMatchObject({ station: "審查", presumed: true });
    });
    it("R1.3 認不得的名字、approve-spec 不算", () => {
      expect(one("<!-- fac-station: nope -->").presumed).toBe(true);
      expect(one("<!-- fac-station: approve-spec -->").presumed).toBe(true);
    });
    it("R1.4 註記不在第一行不算", () => {
      // 用 fac-intake：內文比對不認它，只有註記規則會讓它歸分辨。
      expect(one("前言\n<!-- fac-station: fac-intake -->")).toMatchObject({ station: "審查", presumed: true });
    });
    it("R1.4 第一行除了註記還有別的字不算", () => {
      expect(one("<!-- fac-station: fac-intake --> 後面還有字")).toMatchObject({ station: "審查", presumed: true });
    });
    it("R1.5 fac-intake 歸分辨", () => {
      expect(one("<!-- fac-station: fac-intake -->")).toMatchObject({ station: "分辨", presumed: false });
    });
    it("註記優先於期間", () => {
      const p = [period("實作", "2026-03-01T11:00:00Z", t("2026-03-01T12:00:00Z"))];
      expect(one("<!-- fac-station: fac-spec -->", {}, p)).toMatchObject({ station: "規格", presumed: false });
    });
  });

  describe("第 2 層：期間", () => {
    const start = "2026-03-01T09:00:00Z";
    const end = t("2026-03-01T09:10:00Z") + PERIOD_GRACE_MS;

    it("PERIOD_GRACE_MS 是 30 秒", () => {
      expect(PERIOD_GRACE_MS).toBe(30_000);
    });
    it("R2.1 落在期間內歸那一站，不標推定", () => {
      expect(one("x", { at: "2026-03-01T09:05:00Z" }, [period("規格", start, end)])).toMatchObject({ station: "規格", presumed: false });
    });
    it("R2.1 結束後 30 秒剛好歸入", () => {
      expect(one("x", { at: "2026-03-01T09:10:30.000Z" }, [period("規格", start, end)])).toMatchObject({ station: "規格", presumed: false });
    });
    it("R2.1 多 1 毫秒不歸入", () => {
      expect(one("x", { at: "2026-03-01T09:10:30.001Z" }, [period("規格", start, end)])).toMatchObject({ station: "分辨", presumed: true });
    });
    it("R2.1 開始之前不歸入，開始那一刻歸入", () => {
      expect(one("x", { at: "2026-03-01T08:59:59.999Z" }, [period("規格", start, end)]).presumed).toBe(true);
      expect(one("x", { at: start }, [period("規格", start, end)])).toMatchObject({ station: "規格", presumed: false });
    });
    it("R2.2 兩站期間重疊就放棄，回推定", () => {
      const p = [period("規格", start, end), period("實作", "2026-03-01T09:04:00Z", end)];
      expect(one("x", { at: "2026-03-01T09:05:00Z" }, p)).toMatchObject({ station: "分辨", presumed: true });
    });
    it("R2.2 同一站的重疊期間算同一站", () => {
      const p = [period("規格", start, end), period("規格", "2026-03-01T09:04:00Z", end)];
      expect(one("x", { at: "2026-03-01T09:05:00Z" }, p)).toMatchObject({ station: "規格", presumed: false });
    });
    it("R2.4 不是設定帳號寫的不用期間", () => {
      expect(one("x", { at: "2026-03-01T09:05:00Z", actor: "stranger" }, [period("規格", start, end)]).presumed).toBe(true);
    });
    it("R2.4 account 是 null 不用期間", () => {
      expect(one("x", { at: "2026-03-01T09:05:00Z" }, [period("規格", start, end)], null).presumed).toBe(true);
    });
    it("時間字串壞掉時跳過這一層", () => {
      expect(one("x", { at: "not-a-date" }, [period("規格", start, end)]).presumed).toBe(true);
    });
  });

  describe("第 2 層：內文 skill 名", () => {
    it("R2.5 沒落進期間、內文恰好寫到一個站的 skill 名就歸它", () => {
      expect(one("派工：fac-triage 已結束")).toMatchObject({ station: "分辨", presumed: false });
    });
    it("R2.5 落進期間的，期間優先", () => {
      const p = [period("規格", "2026-03-01T11:00:00Z", t("2026-03-01T12:00:00Z"))];
      expect(one("fac-triage", {}, p)).toMatchObject({ station: "規格", presumed: false });
    });
    it("R2.6 兩個以上不同站就放棄", () => {
      expect(one("fac-triage 之後是 fac-spec")).toMatchObject({ station: "審查", presumed: true });
    });
    it("R2.6 同一站寫兩次算一個", () => {
      expect(one("fac-triage 與 fac-triage")).toMatchObject({ station: "分辨", presumed: false });
    });
    it("R2.7 fac-review-clean 不算 fac-review", () => {
      expect(one("貼了 fac-review-clean", {}, [])).toMatchObject({ station: "審查", presumed: true });
      expect(one("貼了 fac-review-clean", { at: "2026-03-01T09:30:00Z" })).toMatchObject({ station: "分辨", presumed: true });
    });
    it("R2.7 前後是字母、數字、連字號就不算", () => {
      expect(one("xfac-spec fac-spec2 fac-spec-x", { at: "2026-03-01T09:30:00Z" }).presumed).toBe(true);
    });
    it("R2.7 標點、空白、換行、括號相鄰算", () => {
      expect(one("（fac-spec）")).toMatchObject({ station: "規格", presumed: false });
      expect(one("`fac-verify`.")).toMatchObject({ station: "驗證", presumed: false });
    });
    it("R2.7 只認站的 skill 名，不認 fac-intake 與其他 fac- 標籤", () => {
      expect(one("fac-intake").presumed).toBe(true);
      expect(one("fac-ready fac-in-pr fac-needs-spec").presumed).toBe(true);
    });
    it("R2.4 不是設定帳號寫的不用內文", () => {
      expect(one("fac-triage", { actor: "stranger" }).presumed).toBe(true);
    });
    it("account 是 null 不用內文", () => {
      expect(one("fac-triage", {}, [], null).presumed).toBe(true);
    });
  });

  describe("第 3 層與 PR 標題規則", () => {
    it("R3.1 前兩層都歸不到，用標籤時間並標推定", () => {
      expect(one("沒有線索")).toMatchObject({ station: "審查", presumed: true });
    });
    it("R3.2 PR 上標題對、帳號對，優先於註記與期間", () => {
      const p = [period("實作", "2026-03-01T11:00:00Z", t("2026-03-01T12:00:00Z"))];
      expect(one("## 風險說明 — abc\n<!-- fac-station: fac-spec -->", { source: "pull" }, p)).toMatchObject({ station: "審查", presumed: false });
    });
    it("R3.3 標題對但帳號不對仍標冒充", () => {
      const c = one("## 證據 — abc", { source: "pull", actor: "stranger" }, [period("規格", "2026-03-01T11:00:00Z", t("2026-03-01T12:00:00Z"))]);
      expect(c).toMatchObject({ station: "審查", presumed: true, impersonated: true });
    });
    it("傳 [] 時結果與不傳（改動前）相同", () => {
      const raws = [
        { body: "a", at: "2026-03-01T09:30:00Z", source: "issue" as const, actor: "o" },
        { body: "<!-- fac-station: fac-triage -->", at: "2026-03-01T11:30:00Z", source: "issue" as const, actor: "o" },
        { body: "## 證據 — x", at: "2026-03-01T10:30:00Z", source: "pull" as const, actor: "stranger" },
      ];
      const before = raws.map((r) => ({ ...r }));
      const withEmpty = attribute(raws, states, table, "o", []);
      expect(withEmpty).toEqual(attribute(raws, states, table, "o"));
      expect(raws).toEqual(before);
    });
  });
});
