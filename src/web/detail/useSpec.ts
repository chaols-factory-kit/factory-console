import { useEffect, useRef, useState } from "react";
import type { SpecFeature, Task } from "../../shared/model.ts";
import { useSpecDecision, useSpecWrites } from "../actions/decidedSpec.ts";
import { specStationActive } from "../task/specStep.ts";
import type { SpecState } from "./Now.tsx";

class NotFound extends Error {}
class NoSpec extends Error {}

// 任何有編號的任務都讀規格：先從列表找來源任務是這一筆的功能，再讀那一個功能的全文。
// 規格站在跑或待派工：跟規格關卡一樣跟輪詢重讀，但列表找不到是 none（還沒寫出來）。
// 在規格關卡：stamp（首頁輪詢最後一次成功的時間戳）換了就重讀，列表找不到是 failed。
// 不在規格關卡：只讀打開那一次，列表找不到是 none。
// 這一筆的規格在這個分頁寫成功一次就馬上重讀；手上這一版有成功的決定紀錄時跟著輪詢重讀，直到讀到新版。
// 重讀不回 loading、失敗不蓋掉舊的、舊回應不蓋新的、內容相同不換物件。
// seedQuery 是預覽用的模擬參數，GitHub 模式是空字串。它不是 effect 的依賴：它跟 stamp 一起換。
export function useSpec(task: Task | undefined, stamp: string | null = null, seedQuery = ""): SpecState {
  const wanted = task ? task.number : null;
  const inGate = task?.place?.box === "規格關卡";
  // 規格站在跑或待派工：規格正在被寫，也跟輪詢重讀。
  const active = task !== undefined && specStationActive(task);
  const [state, setState] = useState<SpecState>({ phase: "idle" });
  const writes = useSpecWrites(wanted);
  // 決定成功了、手上還是決定前的那一版。讀到新版（sha 換了）紀錄就對不上。
  const loaded = state.phase === "loaded" && state.feature.issue === wanted ? state.feature : null;
  const behind = useSpecDecision(loaded)?.phase === "ok";
  const follows = inGate || active || behind;
  // 不跟輪詢：依賴裡的 stamp 換成固定值。
  const stampDep = follows ? stamp : null;
  const seenWrites = useRef(writes);
  const name = useRef<string | null>(null);
  const seq = useRef(0);
  const lastWanted = useRef<number | null>(null);
  const query = useRef(seedQuery);
  query.current = seedQuery;

  useEffect(() => {
    if (wanted === null) {
      lastWanted.current = null;
      name.current = null;
      setState({ phase: "idle" });
      return;
    }
    const wrote = seenWrites.current !== writes;
    seenWrites.current = writes;
    // 不跟輪詢（離開規格關卡與規格站）、沒有剛寫過、這一筆已經讀過：不重讀。
    if (!follows && !wrote && lastWanted.current === wanted) return;
    if (lastWanted.current !== wanted) {
      lastWanted.current = wanted;
      name.current = null;
      setState({ phase: "loading" });
    }
    let alive = true;
    const mine = ++seq.current;
    const suffix = query.current === "" ? "" : `?${query.current}`;

    const readOne = async (feature: string): Promise<SpecFeature> => {
      const res = await fetch(`/api/specs/${encodeURIComponent(feature)}${suffix}`);
      if (res.status === 404) throw new NotFound();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as SpecFeature;
    };
    const readViaList = async (): Promise<SpecFeature> => {
      const list = await fetch(`/api/specs${suffix}`);
      if (!list.ok) throw new Error(`HTTP ${list.status}`);
      const specs = ((await list.json()) as { specs: { name: string; issue: number | null }[] }).specs;
      const hit = specs.find((s) => s.issue === wanted);
      if (!hit) {
        if (!inGate || active) throw new NoSpec();
        throw new Error(`找不到 #${wanted} 的規格`);
      }
      name.current = hit.name;
      return readOne(hit.name);
    };

    void (async () => {
      try {
        let feature: SpecFeature;
        if (name.current === null) {
          feature = await readViaList();
        } else {
          try {
            feature = await readOne(name.current);
          } catch (e) {
            if (!(e instanceof NotFound)) throw e;
            name.current = null;
            feature = await readViaList();
          }
        }
        if (!alive || mine !== seq.current) return;
        setState((prev) =>
          prev.phase === "loaded" && JSON.stringify(prev.feature) === JSON.stringify(feature) ? prev : { phase: "loaded", feature },
        );
      } catch (e) {
        if (!alive || mine !== seq.current) return;
        if (e instanceof NoSpec) {
          setState((prev) => (prev.phase === "loaded" ? prev : { phase: "none" }));
          return;
        }
        const reason = e instanceof NotFound ? `找不到 #${wanted} 的規格` : e instanceof Error ? e.message : String(e);
        setState((prev) => (prev.phase === "loaded" ? prev : { phase: "failed", reason }));
      }
    })();
    return () => {
      alive = false;
    };
  }, [wanted, inGate, active, stampDep, writes]);
  return state;
}
