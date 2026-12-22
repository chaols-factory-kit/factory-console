import { describe, expect, it } from "vitest";
import { SPEC_VERSION_MAX, type SpecVersion } from "../../shared/model.ts";
import type { ReadSource, SpecFile } from "../source/types.ts";
import { loadSpecVersions } from "./versions.ts";

const v = (n: number): SpecVersion => ({ at: `2026-12-${String(n).padStart(2, "0")}T00:00:00Z`, sha: `s${n}`, content: `版本 ${n}` });

function reader(opts: { files?: SpecFile[]; versions?: SpecVersion[]; throws?: Error; noMethod?: boolean }) {
  const calls: { path: string; ref: string | undefined }[] = [];
  const r = {
    listSpecFiles: async () => opts.files ?? [{ path: "specs/f/design.md", content: "x", sha: "a" }],
    ...(opts.noMethod
      ? {}
      : {
          readSpecVersions: async (path: string, ref?: string) => {
            calls.push({ path, ref });
            if (opts.throws) throw opts.throws;
            return opts.versions ?? [];
          },
        }),
  } as unknown as ReadSource;
  return { r, calls };
}

describe("loadSpecVersions", () => {
  it("版本由舊到新，原樣回", async () => {
    const { r } = reader({ versions: [v(1), v(2), v(3)] });
    const res = await loadSpecVersions(r, "f", "design.md");
    expect(res.versions.map((x) => x.sha)).toEqual(["s1", "s2", "s3"]);
    expect(res.reason).toBeUndefined();
  });

  it("來源回得比上限多時只留最近的那些", async () => {
    const all = Array.from({ length: 25 }, (_, i) => v(i + 1));
    const { r } = reader({ versions: all });
    const res = await loadSpecVersions(r, "f", "design.md");
    expect(res.versions).toHaveLength(SPEC_VERSION_MAX);
    expect(res.versions[0]?.sha).toBe("s6");
    expect(res.versions.at(-1)?.sha).toBe("s25");
  });

  it("讀到的檔案在未合併的分支上，就帶那個分支去讀", async () => {
    const { r, calls } = reader({ files: [{ path: "specs/f/design.md", content: "x", sha: "a", ref: "spec/9" }], versions: [v(1)] });
    await loadSpecVersions(r, "f", "design.md");
    expect(calls).toEqual([{ path: "specs/f/design.md", ref: "spec/9" }]);
  });

  it("讀不到：回空清單與原因，不丟例外", async () => {
    const { r } = reader({ throws: new Error("GitHub 掛了") });
    const res = await loadSpecVersions(r, "f", "design.md");
    expect(res.versions).toEqual([]);
    expect(res.reason).toContain("GitHub 掛了");
  });

  it("來源沒有這個方法：空清單與原因", async () => {
    const { r } = reader({ noMethod: true });
    const res = await loadSpecVersions(r, "f", "design.md");
    expect(res.versions).toEqual([]);
    expect(res.reason).toBeTruthy();
  });

  it("這個功能沒有這份檔案：空清單與原因", async () => {
    const { r, calls } = reader({ files: [] });
    const res = await loadSpecVersions(r, "f", "tasks.md");
    expect(res.versions).toEqual([]);
    expect(res.reason).toBeTruthy();
    expect(calls).toHaveLength(0);
  });
});
