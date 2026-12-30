import { UnstyledButton } from "@mantine/core";
import { Fragment, type MouseEvent, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { Icon } from "../icons/Icon.tsx";
import { Collapsed, Expanded } from "../icons/index.ts";
import { SeverityBadge } from "../severity/SeverityBadge.tsx";
import { useDrawerLinks } from "../taskDrawer/drawerLink.ts";
import { useIsMobile } from "../useIsMobile.ts";
import { clockText, type DoneTask, type Mode } from "./model.ts";
import classes from "./DonePage.module.css";

// 已完成頁的清單：一天一組，一筆一行。畫法照 docs/design/done-page/mock.html 的 list() 與 row()。

export const KIND_TEXT: Record<string, string> = {
  "fac-kind-feature": "功能",
  "fac-kind-bug": "修錯",
  "fac-kind-copy": "文案",
  "fac-kind-chore": "雜務",
};

const WEEKDAYS = "日一二三四五六";

const dayKey = (ms: number): string => new Date(ms).toDateString();
function dayLabel(ms: number): string {
  const d = new Date(ms);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日（${WEEKDAYS[d.getDay()]}）`;
}
const timeText = (t: DoneTask): string => (t.closedAt === null ? "" : clockText(t.closedAt));

export interface DoneListProps {
  // 選中那一種，由新到舊，含還沒列出的
  rows: DoneTask[];
  // 列到第幾筆
  cap: number;
  mode: Mode;
  // 主任務編號對到它的子任務
  children: ReadonlyMap<number, DoneTask[]>;
  // 有搜尋字時，只命中子任務的主任務直接列命中的那幾筆
  hit: ((t: DoneTask) => boolean) | null;
  open: ReadonlySet<number>;
  onToggle: (number: number) => void;
  // 原本的任務：「屬於」那一行讀主任務的標題與狀態
  tasks: ReadonlyMap<number, Task>;
  repo: string;
  // 更新日誌裡有的任務編號，對到那一則的標題
  logged: ReadonlyMap<number, string>;
  // 寬 700 以下
  narrow: boolean;
}

// 清單上開抽屜的連結。href 照外殼；一般左鍵點由抽屜攔下。
interface Links {
  task: (n: number) => { href: string; onClick: (e: MouseEvent<HTMLElement>) => void };
  log: (n: number, title: string) => { href: string; onClick: (e: MouseEvent<HTMLElement>) => void };
}

function Pulls({ prs, repo }: { prs: number[]; repo: string }): ReactNode {
  return prs.map((n, i) => (
    <Fragment key={n}>
      {i > 0 && " "}
      <a href={`https://github.com/${repo}/pull/${n}`} target="_blank" rel="noreferrer noopener">
        PR #{n}
      </a>
    </Fragment>
  ));
}

function WontDo({ task }: { task: DoneTask }): ReactNode {
  return task.wontDo ? <span className={classes.tag}>不做</span> : null;
}

// 「屬於 #N 標題」，整句是一個連結。那一筆不在任務清單裡就只寫編號。
function Of({ root, tasks, links }: { root: number; tasks: ReadonlyMap<number, Task>; links: Links }): ReactNode {
  const main = tasks.get(root);
  return (
    <div className={classes.of} data-part="of">
      <a className={classes.ofLink} {...links.task(root)}>
        <span className={classes.ofText}>
          屬於 <b>#{root}</b>
          {main !== undefined && ` ${main.title}`}
          {main?.state === "open" && "（還在做）"}
        </span>
      </a>
    </div>
  );
}

interface RowProps {
  task: DoneTask;
  // main：主任務的行。kid：展開在主任務下面的。sub：子任務清單的行。
  variant: "main" | "kid" | "sub";
  subtasks?: number;
  expanded?: boolean;
  onToggle?: () => void;
  props: DoneListProps;
  links: Links;
}

function Row({ task, variant, subtasks = 0, expanded = false, onToggle, props, links }: RowProps): ReactNode {
  const main = variant === "main";
  const has = main && subtasks > 0;
  const level = task.severity.level;
  const logTitle = main && !task.wontDo && !task.kind.includes("fac-kind-chore") ? props.logged.get(task.number) : undefined;
  const of = variant === "sub" && task.root !== null ? <Of root={task.root} tasks={props.tasks} links={links} /> : null;
  // 連結以外的地方切換展開。箭頭的點擊也冒到這裡，鍵盤按它一樣。
  const click = (e: MouseEvent): void => {
    if ((e.target as Element).closest("a") === null) onToggle?.();
  };
  return (
    <div
      className={classes.row}
      data-part="row"
      data-number={task.number}
      {...(variant === "kid" ? { "data-kid": "" } : {})}
      {...(variant === "sub" ? { "data-sub": "" } : {})}
      {...(has ? { "data-has": "" } : {})}
      {...(task.wontDo ? { "data-wont": "" } : {})}
      onClick={has ? click : undefined}
    >
      <span className={classes.arrowCell}>
        {has && (
          <UnstyledButton className={classes.arrow} aria-label="子任務" aria-expanded={expanded}>
            <Icon of={expanded ? Expanded : Collapsed} size={16} />
          </UnstyledButton>
        )}
      </span>
      <span className={classes.time}>{timeText(task)}</span>
      {props.narrow ? (
        // 手機的編號只是字：標題已經開同一個抽屜。
        <span className={classes.cell}>#{task.number}</span>
      ) : (
        <a className={`${classes.num} text-link`} {...links.task(task.number)}>
          #{task.number}
        </a>
      )}
      <div className={classes.title} data-part="title">
        <a className={classes.titleLink} {...links.task(task.number)}>
          {task.title}
          {main && (level === "major" || level === "important") && (
            <span className={classes.badge}>
              <SeverityBadge severity={task.severity} />
            </span>
          )}
          <WontDo task={task} />
        </a>
        {!props.narrow && of}
      </div>
      <span className={classes.cell}>{variant === "kid" ? null : task.kind.flatMap((k) => KIND_TEXT[k] ?? []).join("、")}</span>
      <span className={classes.cell}>{has ? `${subtasks} 筆子任務` : null}</span>
      <span className={classes.back}>{task.back > 0 ? `退回 ${task.back} 次` : null}</span>
      <span className={`${classes.cell} ${classes.pulls}`}>{has ? null : <Pulls prs={task.prs} repo={props.repo} />}</span>
      <span className={classes.cell}>{logTitle === undefined ? null : <a {...links.log(task.number, logTitle)}>更新日誌</a>}</span>
      {props.narrow && of}
    </div>
  );
}

export function DoneList(props: DoneListProps): ReactNode {
  const { rows, cap, mode, children, hit, open } = props;
  const mobile = useIsMobile();
  const drawer = useDrawerLinks();
  const links: Links = {
    task: (n) => ({ href: mobile ? `#/m/task/${n}` : `#/task/${n}`, onClick: drawer.task(n) }),
    log: (n, title) => {
      const href = `#/update-log/${n}`;
      return { href, onClick: drawer.log(n, { href, title }) };
    },
  };
  const perDay = new Map<string, number>();
  for (const r of rows) perDay.set(dayKey(r.closedAt!), (perDay.get(dayKey(r.closedAt!)) ?? 0) + 1);
  const shown = rows.slice(0, cap);
  return shown.map((task, i) => {
    const key = dayKey(task.closedAt!);
    const newDay = i === 0 || dayKey(shown[i - 1]!.closedAt!) !== key;
    const kids = mode === "main" ? (children.get(task.number) ?? []) : [];
    const onlyKids = hit !== null && !hit(task);
    const listed = onlyKids ? kids.filter(hit) : open.has(task.number) ? kids : [];
    return (
      <Fragment key={task.number}>
        {newDay && (
          <h2 className={classes.day} data-part="day">
            {dayLabel(task.closedAt!)}　{perDay.get(key)} 筆{mode === "sub" && "子任務"}
          </h2>
        )}
        {mode === "sub" ? (
          <Row task={task} variant="sub" props={props} links={links} />
        ) : (
          <Row task={task} variant="main" subtasks={kids.length} expanded={listed.length > 0} onToggle={() => props.onToggle(task.number)} props={props} links={links} />
        )}
        {listed.map((kid) => (
          <Row key={kid.number} task={kid} variant="kid" props={props} links={links} />
        ))}
      </Fragment>
    );
  });
}
