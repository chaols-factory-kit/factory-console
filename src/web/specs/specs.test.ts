import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DOC_STALE, type SpecFeature } from "../../shared/model.ts";
import { TestShell } from "../testing.tsx";
import { ApprovalBar, GATES, GATE_LABEL, approvableGate, gateRequest, gateStates, isDocStale } from "./ApprovalBar.tsx";

type Approvals = Record<"requirements" | "design" | "tasks", { generated: boolean; approved: boolean }>;

function feature(opts: { issue?: number | null; approvals?: Approvals; files?: SpecFeature["files"] } = {}): SpecFeature {
  const approvals: Approvals = opts.approvals ?? {
    requirements: { generated: true, approved: true },
    design: { generated: true, approved: false },
    tasks: { generated: false, approved: false },
  };
  const issue = opts.issue === undefined ? 2 : opts.issue;
  return {
    name: "console",
    issue,
    spec_json: {
      content: JSON.stringify({ feature_name: "console", ...(issue === null ? {} : { issue }), phase: "design-generated", approvals }),
      sha: "sj",
    },
    files: opts.files ?? {
      "requirements.md": { content: "REQ-TEXT", sha: "s1" },
      "design.md": { content: "DESIGN-FULL-TEXT", sha: "s2" },
      "tasks.md": { content: "TASKS-TEXT", sha: "s3" },
    },
  };
}

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(createElement(TestShell, null, el));

describe("approvableGate", () => {
  it("generated true、approved false，而且前一道 approved 的那一道", () => {
    expect(approvableGate(feature())).toBe("design");
  });

  it("前一道沒核准，這一道不算", () => {
    const f = feature({
      approvals: {
        requirements: { generated: true, approved: false },
        design: { generated: true, approved: false },
        tasks: { generated: false, approved: false },
      },
    });
    expect(approvableGate(f)).toBe("requirements");
    const g = feature({
      approvals: {
        requirements: { generated: false, approved: false },
        design: { generated: true, approved: false },
        tasks: { generated: false, approved: false },
      },
    });
    expect(approvableGate(g)).toBeNull();
  });

  it("三道都核准了就沒有", () => {
    const t = { generated: true, approved: true };
    expect(approvableGate(feature({ approvals: { requirements: t, design: t, tasks: t } }))).toBeNull();
  });

  it("spec.json 讀不懂就沒有", () => {
    const f = feature();
    f.spec_json.content = "{壞掉";
    expect(approvableGate(f)).toBeNull();
  });
});

describe("核准與退回的請求", () => {
  it("帶 spec.json 的 sha，也帶畫面上那一道文件的 sha", () => {
    expect(gateRequest(feature(), "design", "approve", "")).toEqual({ gate: "design", sha: "sj", doc_sha: "s2" });
    expect(gateRequest(feature(), "design", "return", "不夠")).toEqual({
      gate: "design",
      sha: "sj",
      doc_sha: "s2",
      reason: "不夠",
    });
  });

  it("文件已經改過的失敗要重新載入，其他失敗不用", () => {
    expect(isDocStale({ ok: false, error: DOC_STALE })).toBe(true);
    expect(isDocStale({ ok: false, error: "別的錯" })).toBe(false);
    expect(isDocStale({ ok: true, url: "u" })).toBe(false);
  });
});

describe("ApprovalBar", () => {
  it("按鈕旁顯示那一道的全文，核准與退回都在", () => {
    const out = html(createElement(ApprovalBar, { feature: feature(), onDone: () => {} }));
    expect(out).toContain("DESIGN-FULL-TEXT");
    expect(out).toContain("核准");
    expect(out).toContain("退回");
  });

  it("全文載入失敗不顯示任何按鈕", () => {
    const out = html(
      createElement(ApprovalBar, {
        feature: feature({ files: { "requirements.md": { content: "r", sha: "x" } } }),
        onDone: () => {},
      }),
    );
    expect(out).toContain("全文載入失敗");
    expect(out.replace(/<button[^>]*help-button[^>]*>[\s\S]*?<\/button>/g, "")).not.toContain("<button");
  });

  it("退回原因是空的時，退回按鈕是關的；核准按鈕不受影響", () => {
    const out = html(createElement(ApprovalBar, { feature: feature(), onDone: () => {} }));
    const buttons = out.match(/<button[^>]*>.*?<\/button>/g) ?? [];
    const ret = buttons.find((b) => b.includes("退回"));
    const app = buttons.find((b) => b.includes("核准"));
    expect(ret).toContain("disabled");
    expect(app).not.toContain("disabled");
  });

  it("沒有來源任務不顯示退回，核准照樣顯示", () => {
    const out = html(createElement(ApprovalBar, { feature: feature({ issue: null }), onDone: () => {} }));
    expect(out).not.toContain("退回");
    expect(out).toContain("核准");
  });

  it("沒有等核准的那一道就什麼都不畫", () => {
    const t = { generated: true, approved: true };
    const out = html(
      createElement(ApprovalBar, { feature: feature({ approvals: { requirements: t, design: t, tasks: t } }), onDone: () => {} }),
    );
    expect(out).toBe("");
  });

  it("全文用純文字畫，不開 HTML", () => {
    const f = feature();
    f.files["design.md"] = { content: "<script>alert(1)</script>", sha: "s2" };
    const out = html(createElement(ApprovalBar, { feature: f, onDone: () => {} }));
    expect(out).not.toContain("<script>");
    expect(out).toContain("&lt;script&gt;");
  });
});

describe("三道的詞", () => {
  it("畫面用新詞，送出的請求與 spec.json 欄位仍是原值", () => {
    expect(GATES).toEqual(["requirements", "design", "tasks"]);
    expect(GATE_LABEL).toEqual({ requirements: "需求", design: "設計", tasks: "拆單" });
    expect(gateRequest(feature(), "tasks", "approve", "").gate).toBe("tasks");
    expect(gateStates(feature())).toHaveProperty("requirements.generated", true);
  });
});
