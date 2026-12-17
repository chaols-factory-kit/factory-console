import { realpathSync } from "node:fs";
import { STATIONS, type Station, type StandingRuns } from "../../shared/model.ts";
import { listDirCached } from "./fs-cache.ts";
import { typicalOf } from "./trace-stats.ts";
import { readTraceLite, type TraceLite } from "./traces.ts";

// 各站平常的記憶體快取。只在記憶體，不寫任何檔案。
// 簽名由 fs-cache 的 listDirCached 給：.json 檔的檔名、大小、mtimeNs，只用 lstat，不讀檔，也不跟符號連結。
// 簽名變了只重讀大小或 mtime 變了的檔；每檔只取站與耗時，合併規則與 readTraceIndex 一致。
export type Typical = StandingRuns["typical"];

// 讀單一檔。注入它，測試才數得到讀檔次數。
export type ReadLite = (realDir: string, name: string) => TraceLite | null;

// 簽名每一行是 `檔名:大小:mtimeNs`。檔名可能含冒號，所以從右邊切。
function parseSignature(signature: string): Map<string, string> {
  const out = new Map<string, string>();
  if (signature === "") return out;
  for (const line of signature.split("\n")) {
    const second = line.lastIndexOf(":", line.lastIndexOf(":") - 1);
    if (second < 0) continue;
    out.set(line.slice(0, second), line.slice(second + 1));
  }
  return out;
}

export function createTypicalCache(traceDir: string, readFile: ReadLite = readTraceLite): { get(): Typical } {
  let last: { signature: string; typical: Typical } | null = null;
  // 檔名 → 該檔的簽名（大小與 mtime）與讀出來的東西。null 是讀不了的檔，同樣記住，不重讀。
  const files = new Map<string, { sig: string; lite: TraceLite | null }>();

  return {
    get() {
      let realDir: string;
      let signature: string;
      let names: readonly string[];
      try {
        realDir = realpathSync(traceDir);
        const listing = listDirCached(realDir, { suffix: ".json" });
        signature = listing.signature;
        names = listing.names;
      } catch {
        // 目錄讀不到：回空物件，不快取失敗，下一次重試。
        return {};
      }
      if (last !== null && last.signature === signature) return last.typical;

      const sigs = parseSignature(signature);
      const present = new Set(names);
      for (const name of files.keys()) if (!present.has(name)) files.delete(name);

      // names 已排序。同一個 spanId 取先出現的，與 readTraceIndex 一樣。
      const seen = new Set<string>();
      const durations = new Map<Station, (number | null)[]>();
      for (const name of names) {
        const sig = sigs.get(name);
        // 簽名裡沒有它：掃到一半被刪，當作沒有。
        if (sig === undefined) continue;
        let entry = files.get(name);
        if (entry === undefined || entry.sig !== sig) {
          entry = { sig, lite: readFile(realDir, name) };
          files.set(name, entry);
        }
        const lite = entry.lite;
        if (lite === null) continue;
        for (const r of lite.roots) {
          if (seen.has(r.spanId)) continue;
          const list = durations.get(r.station) ?? [];
          list.push(r.duration_ms);
          durations.set(r.station, list);
        }
        for (const id of lite.spanIds) seen.add(id);
      }

      const typical: Typical = {};
      for (const station of STATIONS) {
        const t = typicalOf(durations.get(station) ?? []);
        if (t !== null) typical[station] = t;
      }
      last = { signature, typical };
      return typical;
    },
  };
}
