import { Badge, Box, Card, Group, Text as MText, Title, useComputedColorScheme } from "@mantine/core";
import {
  Handle,
  Position,
  ReactFlow,
  getBezierPath,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { useMemo, useState, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { graph, type BoxLook, type EdgeLook, type Side } from "./graph.ts";
import { Blocked } from "../relations/Blocked.tsx";
import { Children } from "../relations/Children.tsx";
import { MentionedBy } from "../relations/MentionedBy.tsx";
import { ParentLink } from "../relations/ParentLink.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { StationBox, StopBox } from "./StationBox.tsx";
import { StationPanel } from "./StationPanel.tsx";

const POSITION: Record<Side, Position> = {
  left: Position.Left,
  right: Position.Right,
  top: Position.Top,
  bottom: Position.Bottom,
};
const SIDES: Side[] = ["left", "right", "top", "bottom"];

type BoxData = {
  kind: "station" | "stop";
  label: string;
  look: BoxLook;
  selected: boolean;
  onToggle: () => void;
};
type BoxNode = Node<BoxData, "box">;

type PathData = {
  look: EdgeLook;
  count: number;
  offTable: boolean;
  countLabel: string | null;
  offTableLabel: string | null;
  from: string;
  to: string;
};
type PathFlowEdge = Edge<PathData, "path">;

function BoxView({ data }: NodeProps<BoxNode>): ReactNode {
  return (
    <>
      {SIDES.map((s) => (
        <Handle key={`t-${s}`} id={s} type="target" position={POSITION[s]} isConnectable={false} />
      ))}
      {SIDES.map((s) => (
        <Handle key={`s-${s}`} id={s} type="source" position={POSITION[s]} isConnectable={false} />
      ))}
      {data.kind === "station" ? (
        <StationBox station={data.label} look={data.look} selected={data.selected} onToggle={data.onToggle} />
      ) : (
        <StopBox id={data.label} look={data.look} />
      )}
    </>
  );
}

// 箭頭頭：接進去的那一邊決定它朝哪裡。
const HEAD_ROTATE: Record<Position, number> = {
  [Position.Left]: 0,
  [Position.Top]: 90,
  [Position.Right]: 180,
  [Position.Bottom]: 270,
};

function PathEdgeView(props: EdgeProps<PathFlowEdge>): ReactNode {
  const data = props.data!;
  const [d, labelX, labelY] = getBezierPath({
    sourceX: props.sourceX,
    sourceY: props.sourceY,
    sourcePosition: props.sourcePosition,
    targetX: props.targetX,
    targetY: props.targetY,
    targetPosition: props.targetPosition,
  });
  const head = `translate(${props.targetX} ${props.targetY}) rotate(${HEAD_ROTATE[props.targetPosition]})`;
  return (
    <g
      className={`edge ${data.look}${data.offTable ? " off-table" : ""}`}
      data-from={data.from}
      data-to={data.to}
      data-count={data.count}
    >
      <path className="edge-line" d={d} />
      <path className="edge-head" d="M 0 0 L -9 -5 L -9 5 z" transform={head} />
      {data.countLabel !== null ? (
        <text className="edge-count" x={labelX} y={labelY - 4} textAnchor="middle">
          {data.countLabel}
        </text>
      ) : null}
      {data.offTableLabel !== null ? (
        <text className="edge-off-table" x={labelX} y={labelY + 10} textAnchor="middle">
          {data.offTableLabel}
        </text>
      ) : null}
    </g>
  );
}

// 定義在元件外面，React Flow 才不會每次重畫都當成新型別。
const nodeTypes = { box: BoxView };
const edgeTypes = { path: PathEdgeView };

export function LineView({
  task,
  initialSelected = null,
  relation,
  relations,
  tasks = [],
}: {
  task: Task;
  initialSelected?: string | null;
  relation?: RelationView;
  // 全部任務的關係。「在等」每個 #N 的狀態用它判。沒給就是關聯未知。
  relations?: RelationsState;
  tasks?: Task[];
}): ReactNode {
  const [selected, setSelected] = useState<string | null>(initialSelected);
  const scheme = useComputedColorScheme("light");
  const line = task.line;
  const g = useMemo(() => graph(line), [line]);
  const chosen = line.stations.find((s) => s.station === selected) ?? null;

  const nodes = useMemo<BoxNode[]>(
    () =>
      g.nodes.map((n) => ({
        id: n.id,
        type: "box",
        position: { x: n.x, y: n.y },
        width: n.width,
        height: n.height,
        draggable: false,
        connectable: false,
        selectable: false,
        focusable: false,
        data: {
          kind: n.kind,
          label: n.label,
          look: n.look,
          selected: selected === n.id,
          onToggle: () => setSelected((cur) => (cur === n.id ? null : n.id)),
        },
      })),
    [g, selected],
  );
  const edges = useMemo<PathFlowEdge[]>(
    () =>
      g.edges.map((e) => ({
        id: e.id,
        type: "path",
        source: e.from,
        target: e.to,
        sourceHandle: e.sourceSide,
        targetHandle: e.targetSide,
        selectable: false,
        focusable: false,
        data: {
          look: e.look,
          count: e.count,
          offTable: e.offTable,
          countLabel: e.countLabel,
          offTableLabel: e.offTableLabel,
          from: e.from,
          to: e.to,
        },
      })),
    [g],
  );

  return (
    <Card
      component="article"
      withBorder
      id={`task-${task.number}`}
      className={`task${line.anomaly ? " anomaly" : ""}`}
      data-task={task.number}
    >
      <Box component="header">
        <Title order={2} size="h4">
          #{task.number}　{task.title}
        </Title>
        <Group gap="xs" my="xs" className="labels">
          {task.status_labels.map((l) => (
            <Badge key={l} className="label status" variant="light" color="blue" tt="none">{l}</Badge>
          ))}
          {task.kind_labels.map((l) => (
            <Badge key={l} className="label kind" variant="outline" color="grape" tt="none">{l}</Badge>
          ))}
          {task.state === "closed" ? <Badge className="label closed" variant="default" tt="none">已關掉</Badge> : null}
          {line.anomaly ? <Badge className="label anomaly-flag" variant="filled" color="red" tt="none">異常</Badge> : null}
          {line.unknown_labels.map((l) => (
            <Badge key={l} className="label unknown" variant="dot" color="orange" tt="none">表外的標籤：{l}</Badge>
          ))}
        </Group>
        {line.anomaly ? <MText className="anomaly-reasons">{line.anomaly_reasons.join("；")}</MText> : null}
        {line.waiting.length > 0 ? <MText className="waiting-note">待決定：{line.waiting.join("；")}</MText> : null}
      </Box>

      {relation === undefined ? null : (
        <Box className="relations" data-relations={relation.status}>
          {relation.status === "ok" ? (
            <>
              <ParentLink parent={relation.parent} />
              <Blocked blockedBy={relation.blocked_by} tasks={tasks} {...(relations ? { relations } : {})} />
              <Children children={relation.children} tasks={tasks} />
              <MentionedBy mentionedBy={relation.mentioned_by} />
            </>
          ) : null}
        </Box>
      )}

      <div className="line-flow" role="group" aria-label={`#${task.number} 的產品產線`}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          forceColorMode={scheme}
          width={g.width}
          height={280}
          fitView
          fitViewOptions={{ padding: 0.05 }}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          panOnDrag={false}
          panOnScroll={false}
          zoomOnScroll={false}
          zoomOnPinch={false}
          zoomOnDoubleClick={false}
          preventScrolling={false}
        />
      </div>

      {chosen ? <StationPanel station={chosen} pulls={task.pulls} task={task} /> : null}
    </Card>
  );
}
