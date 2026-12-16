import { Badge, Button } from "@mantine/core";
import { ReactFlow, type Edge, type Node } from "@xyflow/react";
import type { ReactNode } from "react";

// U1 的試跑頁，掛在 #trial。U3 換版面時拿掉。
// 目的：讓 Mantine 與 React Flow 的元件真的在頁面上執行，CSP 才驗得到。
const nodes: Node[] = [
  { id: "a", position: { x: 0, y: 0 }, data: { label: "分辨" } },
  { id: "b", position: { x: 160, y: 0 }, data: { label: "分辨" } },
];
const edges: Edge[] = [{ id: "a-b", source: "a", target: "b" }];

export function Trial(): ReactNode {
  return (
    <main>
      <div data-trial-mantine>
        <Badge>試跑</Badge> <Button type="button">Mantine 按鈕</Button>
      </div>
      <div className="trial-flow">
        <ReactFlow nodes={nodes} edges={edges} fitView />
      </div>
    </main>
  );
}
