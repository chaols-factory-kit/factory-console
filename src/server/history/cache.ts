import type { CiJob, CiRun, ReadSource } from "../source/types.ts";

export interface CiRunWithJobs extends CiRun {
  jobs: CiJob[];
}

export interface CiCache {
  // 一個分支的 CI 執行與 job。清單每次讀一次；跑完的 run 的 job 只讀一次，之後讀快取。
  runsFor(reader: ReadSource, branch: string): Promise<CiRunWithJobs[]>;
  // 一個 job 失敗的那幾行。同一個 job 讀到過就不再讀。
  failureFor(jobId: number, read: () => Promise<string[]>): Promise<string[]>;
}

// 只存在記憶體。不寫檔，不存憑證，不存 log 全文（只存挑出來的幾行）。
export function createCiCache(): CiCache {
  const done = new Map<number, CiRunWithJobs>();
  const failures = new Map<number, string[]>();
  return {
    async runsFor(reader, branch) {
      if (!reader.listCiRuns || !reader.listCiJobs) return [];
      const runs = await reader.listCiRuns(branch);
      return Promise.all(
        runs.map(async (run): Promise<CiRunWithJobs> => {
          const hit = done.get(run.id);
          if (hit) return hit;
          const withJobs = { ...run, jobs: await reader.listCiJobs!(run.id) };
          if (run.status === "completed") done.set(run.id, withJobs);
          return withJobs;
        }),
      );
    },
    async failureFor(jobId, read) {
      const hit = failures.get(jobId);
      if (hit) return hit;
      const lines = await read();
      // 空的不存：job 可能還在跑，等一下再讀就有。
      if (lines.length > 0) failures.set(jobId, lines);
      return lines;
    },
  };
}
