import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Decision, Task } from "../../../shared/model.ts";
import { DecidedBlock } from "./DecidedBlock.tsx";

const mk = (decisions: Decision[] | undefined): Task => ({ number: 1, decisions }) as unknown as Task;
const d = (over: Partial<Decision>): Decision => ({ station: "spec", at: "2026-12-20T00:19:00", what: "q", result: "核准了", who: "auto", ...over });
const html = (task: Task) =>
  renderToStaticMarkup(
    <MantineProvider>
      <DecidedBlock task={task} station="spec" />
    </MantineProvider>,
  );

describe("DecidedBlock", () => {
  it("沒有這一站的決定回 null", () => {
    expect(html(mk([d({ station: "review" })]))).not.toContain("決定過的");
  });
  it("decisions 是 undefined 不丟錯", () => {
    expect(html(mk(undefined))).not.toContain("決定過的");
  });
  it("新到舊，每筆帶 data-decision-key，全文", () => {
    const old = d({ at: "2026-12-19T00:00:00", result: "舊的" });
    const long = "新的很長很長很長很長很長很長很長很長很長很長很長很長";
    const nw = d({ at: "2026-12-20T00:00:00", result: long });
    const out = html(mk([old, nw]));
    expect(out).toContain("決定過的");
    expect(out).toContain(long);
    const k1 = out.indexOf('data-decision-key="d-1"');
    const k0 = out.indexOf('data-decision-key="d-0"');
    expect(k1).toBeGreaterThan(-1);
    expect(k0).toBeGreaterThan(k1);
  });
  it("判不出誰決定，不寫你也不寫自動", () => {
    const out = html(mk([d({ who: "unknown" })]));
    expect(out).not.toContain("你");
    expect(out).not.toContain("自動");
  });
  it("自動與親自", () => {
    const out = html(mk([d({ who: "auto" }), d({ who: "owner", at: "2026-12-21T00:00:00" })]));
    expect(out).toContain("自動");
    expect(out).toContain("你");
  });
});
