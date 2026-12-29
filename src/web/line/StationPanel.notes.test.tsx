// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { stubMatchMedia } from "../settings/gateTestKit.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Notes } from "./StationPanel.tsx";

beforeAll(stubMatchMedia);
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const pull = {
  number: 90,
  risk_note: null,
  evidence: null,
  evidence_valid: false,
  impersonated_notes: [{ kind: "程式檢查結果", actor: "stranger", at: "2026-12-17T01:00:00Z" }],
} as unknown as PullRequest;

describe("審查站的區塊", () => {
  it("名稱是「程式檢查結果」，冒充的那一則照舊標得出來", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers>
          <Notes station="審查" pulls={[pull]} />
        </Providers>,
      );
    });
    expect(host.querySelector("summary")?.textContent).toBe("PR #90 的程式檢查結果");
    expect(host.querySelector(".impersonated")?.textContent).toContain("有一則標題像程式檢查結果的留言，但寫的人是 stranger");
  });
});
