import { describe, expect, it } from "vitest";
import { STATIONS, type Line, type PathEdge, type StationView } from "../../shared/model.ts";
import { graph } from "./graph.ts";

const view = (station: (typeof STATIONS)[number], visited: boolean, current = false): StationView => ({
  station,
  visited,
  current,
  skill: `fac-${station}`,
  label_events: [],
  comments: [],
  dispatch: null,
  trace: null,
});

const edge = (from: string, to: string, count: number, required = true): PathEdge => ({ from, to, count, required });

// 分辨、規格走過，現在在實作，其餘沒走過。
const line = (over: Partial<Line> = {}): Line => ({
  stations: STATIONS.map((s, i) => view(s, i <= 2, i === 2)),
  edges: [
    edge("分辨", "規格", 1),
    edge("規格", "實作", 1),
    edge("實作", "審查", 0),
    edge("分辨", "fac-needs-info", 0),
  ],
  current: "實作",
  previous_state: null,
  anomaly: false,
  anomaly_reasons: [],
  unknown_labels: [],
  waiting: [],
  waiting_items: [],
  ...over,
});

const node = (l: Line, id: string) => graph(l).nodes.find((n) => n.id === id)!;

describe("graph：框", () => {
  it("七站七個框，站名當標籤，橫排在同一列", () => {
    const stations = graph(line()).nodes.filter((n) => n.kind === "station");
    expect(stations.map((n) => n.label)).toEqual([...STATIONS]);
    expect(new Set(stations.map((n) => n.y)).size).toBe(1);
    const xs = stations.map((n) => n.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  it("三個停靠點一定有框，排在八站下面一列", () => {
    const g = graph(line());
    const stops = g.nodes.filter((n) => n.kind === "stop");
    expect(stops.map((n) => n.id)).toEqual(["fac-needs-info", "fac-needs-decision", "fac-wont-do"]);
    const stationY = g.nodes.find((n) => n.kind === "station")!.y;
    for (const s of stops) expect(s.y).toBeGreaterThan(stationY);
  });

  it("表外的標籤也有框，排在停靠點那一列，不重複", () => {
    const l = line({
      unknown_labels: ["fac-mystery"],
      edges: [edge("分辨", "fac-mystery", 1, false), edge("實作", "fac-mystery", 0, false)],
    });
    const stops = graph(l).nodes.filter((n) => n.kind === "stop");
    expect(stops.map((n) => n.id)).toEqual(["fac-needs-info", "fac-needs-decision", "fac-wont-do", "fac-mystery"]);
  });

  it("沒走過的站是「沒走」，走過的不是", () => {
    const l = line();
    for (const s of ["審查", "驗證", "上線", "監控"]) expect(node(l, s).look).toBe("unvisited");
    for (const s of ["分辨", "規格"]) {
      expect(node(l, s).look).toBe("visited");
      expect(node(l, s).look).not.toBe("unvisited");
    }
  });

  it("現在那一站與其他不同", () => {
    const l = line();
    expect(node(l, "實作").look).toBe("current");
    expect(node(l, "規格").look).not.toBe("current");
  });

  it("異常時走過的站是異常，沒走過的仍是沒走", () => {
    const l = line({ anomaly: true, anomaly_reasons: ["兩個狀態標籤"] });
    expect(node(l, "規格").look).toBe("anomaly");
    expect(node(l, "實作").look).toBe("anomaly");
    expect(node(l, "審查").look).toBe("unvisited");
  });

  it("停靠點：現在在那裡是現在，走進過是走過，其餘沒走", () => {
    const here = line({ current: "fac-needs-info", edges: [edge("分辨", "fac-needs-info", 1)] });
    expect(node(here, "fac-needs-info").look).toBe("current");
    const past = line({ current: "實作", edges: [edge("分辨", "fac-needs-info", 2)] });
    expect(node(past, "fac-needs-info").look).toBe("visited");
    expect(node(past, "fac-wont-do").look).toBe("unvisited");
  });

  it("沒有任何走過的路：全部沒走", () => {
    const l = line({ stations: STATIONS.map((s) => view(s, false)), edges: [], current: null });
    expect(graph(l).nodes.every((n) => n.look === "unvisited")).toBe(true);
  });
});

describe("graph：箭頭", () => {
  it("每一個 PathEdge 一條箭頭，不省略", () => {
    const l = line({
      unknown_labels: ["fac-mystery"],
      edges: [edge("分辨", "規格", 1), edge("分辨", "規格", 0, false), edge("分辨", "fac-mystery", 1, false), edge("x", "y", 0)],
    });
    expect(graph(l).edges).toHaveLength(l.edges.length);
  });

  it("走過幾次大於零是走過，否則是沒走", () => {
    const g = graph(line());
    expect(g.edges.find((e) => e.id === "分辨->規格")!.look).toBe("walked");
    expect(g.edges.find((e) => e.id === "實作->審查")!.look).toBe("unwalked");
    expect(g.edges.find((e) => e.id === "分辨->fac-needs-info")!.look).toBe("unwalked");
  });

  it("走過兩次以上標次數，一次與沒走不標", () => {
    const g = graph(line({ edges: [edge("分辨", "規格", 2), edge("規格", "實作", 1), edge("實作", "審查", 0)] }));
    expect(g.edges.map((e) => e.countLabel)).toEqual(["2", null, null]);
  });

  it("表外的路標「表外的路」，表內的不標", () => {
    const g = graph(line({ edges: [edge("實作", "分辨", 1, false), edge("分辨", "規格", 1)] }));
    expect(g.edges[0]!.offTable).toBe(true);
    expect(g.edges[0]!.offTableLabel).toBe("表外的路");
    expect(g.edges[1]!.offTable).toBe(false);
    expect(g.edges[1]!.offTableLabel).toBeNull();
  });

  it("箭頭的兩端都對得到一個框", () => {
    const g = graph(line());
    const ids = new Set(g.nodes.map((n) => n.id));
    for (const e of g.edges) {
      expect(ids.has(e.from)).toBe(true);
      expect(ids.has(e.to)).toBe(true);
    }
  });
});

describe("graph：箭頭接在哪一邊", () => {
  const sides = (from: string, to: string): [string, string] => {
    const g = graph(line({ edges: [edge(from, to, 1)] }));
    return [g.edges[0]!.sourceSide, g.edges[0]!.targetSide];
  };

  it("相鄰往前：右邊接左邊", () => {
    expect(sides("分辨", "規格")).toEqual(["right", "left"]);
  });
  it("往回或跳站：上面拱過去", () => {
    expect(sides("審查", "實作")).toEqual(["top", "top"]);
    expect(sides("規格", "審查")).toEqual(["top", "top"]);
  });
  it("八站到停靠點：下接上。反過來上接下", () => {
    expect(sides("分辨", "fac-needs-info")).toEqual(["bottom", "top"]);
    expect(sides("fac-needs-info", "分辨")).toEqual(["top", "bottom"]);
  });
});

describe("graph：不改輸入", () => {
  it("輸入的 Line 照舊", () => {
    const l = line();
    const before = JSON.stringify(l);
    graph(l);
    expect(JSON.stringify(l)).toBe(before);
  });
});
