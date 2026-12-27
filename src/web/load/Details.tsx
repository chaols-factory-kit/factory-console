import { UnstyledButton } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import type { LoadKey } from "../../shared/model.ts";
import { Collapsed, Done, Failed, LoadRun, LoadWait, type IconComponent } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { BLOCKING, type LoadLine } from "./useLoad.ts";

// 名稱與說明是廠主的話，寫死在畫面。照 specs/console-loading-lazy/ui/loading.html。
export const TEXT: Record<LoadKey, { name: string; sub: string }> = {
  console: { name: "控制台設定", sub: "看哪個 repo、有沒有 GitHub 權杖" },
  tasks: { name: "任務清單", sub: "GitHub 上的每一筆任務" },
  pulls: { name: "PR 與 CI 狀態", sub: "每個 PR 的審查、留言、CI" },
  specs: { name: "規格檔案", sub: "specs/ 底下的每一份文件" },
  traces: { name: "動作紀錄", sub: "筆電上的動作紀錄檔" },
  timeline: { name: "每筆任務走過的路", sub: "每一筆任務的標籤與留言" },
  queue: { name: "合併佇列", sub: "預設分支上排隊中的 PR" },
  relations: { name: "任務之間的關係", sub: "拆分、先後、衍生" },
  gates: { name: "關卡設定", sub: "預設分支上的 .factory/gates.json" },
  factory: { name: "工廠設定", sub: "預設分支上的 .factory/factory.json" },
  weekly: { name: "每週三題", sub: "升級、有沒有變好、下週看哪一站" },
};

export const fmt = (n: number): string => n.toLocaleString("en-US");
const secs = (ms: number): string => `${(Math.max(0, ms) / 1000).toFixed(1)}s`;

export function meta(l: LoadLine, failed: boolean, now: number): string {
  const t = l.runAt === null ? "" : secs((l.endAt ?? now) - l.runAt);
  const withTotal = l.total !== null;
  if (l.state === "run") return withTotal ? `${fmt(l.done ?? 0)}／${fmt(l.total!)}　${t}` : t;
  if (l.state === "done") return `${withTotal ? `${fmt(l.total!)} 筆　` : ""}${t}`;
  if (l.state === "fail") return `${withTotal ? `失敗於 ${fmt(l.done ?? 0)}／${fmt(l.total!)}` : "失敗"}　${t}`;
  return failed ? "沒有讀" : "等待";
}

export const ICON: Record<LoadLine["state"], IconComponent> = { wait: LoadWait, run: LoadRun, done: Done, fail: Failed };

function Row(props: { line: LoadLine; failed: boolean; now: number; flat?: boolean }): ReactNode {
  const { line, failed, now, flat } = props;
  const text = TEXT[line.key];
  return (
    <div className={`load-row ${line.state}`} role="listitem" data-key={line.key}>
      <span className={`ic${line.state === "run" ? " spin" : ""}`}><Icon of={ICON[line.state]} /></span>
      <span className="name">
        {text.name}
        {flat || BLOCKING.has(line.key) ? null : <span className="tag">不擋進入</span>}
        <span className="sub">{text.sub}</span>
      </span>
      <span className="meta">{meta(line, failed, now)}</span>
      {line.state === "fail" && line.reason !== null ? <div className="why">{line.reason}</div> : null}
    </div>
  );
}

function Group(props: { id: string; title: string; lines: LoadLine[]; failed: boolean; now: number }): ReactNode {
  if (props.lines.length === 0) return null;
  return (
    <div data-group={props.id}>
      <div className="grp">{props.title}</div>
      <div role="list">
        {props.lines.map((l) => (
          <Row key={l.key} line={l} failed={props.failed} now={props.now} />
        ))}
      </div>
    </div>
  );
}

// 詳細列表。展開狀態只在這個元件裡，不進網址、不存任何地方，按它不送出任何請求。
// flat：不分「擋住進入／進去之後」兩組，一個清單列出每一項（LoadingScreen compact 用）。
export function Details(props: { lines: LoadLine[]; failed: boolean; now: number; flat?: boolean }): ReactNode {
  const { lines, failed, now, flat } = props;
  // 畫面因為失敗停住時展開：擋住進入的一類失敗，或換頁後那一頁要的一類失敗（App 傳 failed）。
  // 合併佇列失敗也展開：它不擋進入，但要看得到原因。之後廠主可以再收。
  const autoOpen = lines.some((l) => l.state === "fail" && (failed || BLOCKING.has(l.key) || l.key === "queue"));
  const [open, setOpen] = useState(autoOpen);
  useEffect(() => {
    if (autoOpen) setOpen(true);
  }, [autoOpen]);
  const doneCount = lines.filter((l) => l.state === "done").length;
  return (
    <div className="details">
      <UnstyledButton type="button" className="details-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="chev" data-open={open}>
          <Icon of={Collapsed} size={14} />
        </span>
        {`詳細　${doneCount}／${lines.length}`}
      </UnstyledButton>
      {open ? (
        <div className="load-list">
          {flat ? (
            <div role="list" data-group="all">
              {lines.map((l) => (
                <Row key={l.key} line={l} failed={failed} now={now} flat />
              ))}
            </div>
          ) : (
            <>
              <Group id="blocking" title="擋住進入" lines={lines.filter((l) => BLOCKING.has(l.key))} failed={failed} now={now} />
              <Group id="later" title="進去之後再讀" lines={lines.filter((l) => !BLOCKING.has(l.key))} failed={failed} now={now} />
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
