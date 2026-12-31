import { Button, List, UnstyledButton } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import type { ScaffoldReleased, ScaffoldVersion } from "../../shared/scaffold-diff.ts";
import { Icon } from "../icons/Icon.tsx";
import { Done, Failed } from "../icons/index.ts";
import { Breadcrumb } from "../nav/NavBar.tsx";
import type { Crumb } from "../nav/navModel.ts";
import { SendError } from "../outer/CardParts.tsx";
import { useOuterSend } from "../outer/useOuterSend.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { scaffoldUrl } from "./api.ts";
import { ChangeDetail } from "./ChangeDetail.tsx";
import { ConfirmDialog } from "./ConfirmDialog.tsx";
import styles from "./ScaffoldDiffPage.module.css";
import { useScaffoldDiff, type OpenView } from "./useScaffoldDiff.ts";
import { releasedText, UNKNOWN_GATES, WAIT_CONFIRM } from "./words.ts";

// 「與腳手架差異」。畫面照 docs/design/factory-outer-loop 的 upgrade.png、latest.png、phone-upgrade.png。
// 各狀態畫什麼照 specs/scaffold-diff/design.md 6.3。腳手架給的字一律當純文字畫。

// 手機外殼沒有麵包屑，頁面自己畫。電腦版的在 navModel。
const MOBILE_CRUMBS: Crumb[] = [
  { label: "產線", href: "#/m/line" },
  { label: "外迴圈紀錄", href: "#/m/outer-loop-log" },
  { label: "與腳手架差異", href: null },
];

const pad = (n: number): string => String(n).padStart(2, "0");

// MM-DD，本地時間。只有日期的照原字取，不換時區。讀不懂的照原樣寫。
function monthDay(date: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return date.slice(5);
  const d = new Date(date);
  return Number.isNaN(d.getTime()) ? date : `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function clock(date: string): string | null {
  const d = new Date(date);
  return !date.includes("T") || Number.isNaN(d.getTime()) ? null : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const dayTime = (date: string): string => [monthDay(date), clock(date)].filter(Boolean).join(" ");

// 版本沒有日期就寫版本號。
const versionText = (v: ScaffoldVersion, withTime: boolean): string =>
  v.date === null ? v.commit.slice(0, 7) : withTime ? dayTime(v.date) : monthDay(v.date);

const sameDay = (a: ScaffoldVersion, b: ScaffoldVersion): boolean => a.date !== null && b.date !== null && monthDay(a.date) === monthDay(b.date);

const TAGS = { stricter: "會多停下來等你", looser: "會少停下來等你" } as const;

function Changes({ view }: { view: OpenView }): ReactNode {
  // 打開時第一項是展開的。各列自己開關。
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set([0]));
  const toggle = (i: number): void => {
    const next = new Set(open);
    if (!next.delete(i)) next.add(i);
    setOpen(next);
  };
  return (
    <section className={styles.card}>
      <h2 className={styles.heading}>升級後，工人會有什麼不一樣</h2>
      {view.changes.map((c, i) => (
        <div key={i}>
          <UnstyledButton type="button" className={styles.row} aria-expanded={open.has(i)} onClick={() => toggle(i)}>
            <span className={styles.mark} aria-hidden="true">
              ›
            </span>
            <span className={styles.head}>
              <b className={styles.name}>{c.title}</b>
              {c.stations === null ? null : <small className={styles.stations}>{c.stations}</small>}
            </span>
            {c.gates === "stricter" || c.gates === "looser" ? <span className={styles.tag}>{TAGS[c.gates]}</span> : null}
          </UnstyledButton>
          {open.has(i) ? <ChangeDetail change={c} /> : null}
        </div>
      ))}
    </section>
  );
}

function Check({ ok, pass, fail, items }: { ok: boolean; pass: string; fail: string; items: string[] }): ReactNode {
  return (
    <List.Item>
      <span className={styles.checkMark}>
        <Icon of={ok ? Done : Failed} size={14} label={ok ? "過" : "沒過"} />
      </span>
      {ok ? pass : fail}
      {ok || items.length === 0 ? null : (
        <List className={styles.reasons}>
          {items.map((item, i) => (
            <List.Item key={i}>{item}</List.Item>
          ))}
        </List>
      )}
    </List.Item>
  );
}

function Checks({
  view,
  pending,
  onUpgrade,
  onSkip,
}: {
  view: OpenView;
  pending: boolean;
  onUpgrade: () => void;
  onSkip: () => void;
}): ReactNode {
  const { untouched, gates, manual } = view.checks;
  // 共用檔案改過、有要手動改的檔案，升了會停住。只有關卡那一項沒過可以升，之後再確認。
  const blocked = !untouched.ok || !manual.ok;
  const upgrade = view.state !== "stopped";
  const skip = view.state !== "skipped";
  return (
    <section className={styles.card}>
      <h2 className={untouched.ok && gates.ok && manual.ok ? styles.heading : `${styles.heading} ${styles.alert}`}>
        {untouched.ok && gates.ok && manual.ok ? "可以直接升級" : "不能直接升級"}
      </h2>
      <List className={styles.checks} listStyleType="none">
        <Check ok={untouched.ok} pass="這座工廠沒有改過腳手架的檔案，不會蓋掉東西" fail="這座工廠改過腳手架的檔案，升級會蓋掉：" items={untouched.files} />
        <Check
          ok={gates.ok}
          pass="你設定要停的關卡不變"
          fail={gates.looser.length === 0 ? "分不出你設定要停的關卡會不會變：" : "升級後關卡會變鬆："}
          items={[...gates.looser.map((l) => `${l.title}：${releasedText(l)}`), ...gates.unknown.map((t) => `${t}：${UNKNOWN_GATES}`)]}
        />
        <Check ok={manual.ok} pass="沒有要另外手動改的檔案" fail="有要另外手動改的檔案：" items={manual.files} />
      </List>
      {view.changes.length > 1 ? <p className={styles.sub}>{view.changes.length} 項要一起裝，不能只挑一項。</p> : null}
      <div className={styles.buttons}>
        {upgrade ? (
          <Button color="violet" disabled={pending || blocked} onClick={onUpgrade}>
            升級
          </Button>
        ) : null}
        {skip ? (
          <Button variant="default" disabled={pending} onClick={onSkip}>
            略過
          </Button>
        ) : null}
      </div>
    </section>
  );
}

// 停下來的原因。派工沒寫字的照狀態寫一句。
function whyText(view: OpenView): string | null {
  if (view.state === "waiting-owner") return view.why ?? WAIT_CONFIRM;
  if (view.state === "stopped") return view.why ?? "升級停下來了";
  return null;
}

function Open({ view, mobile, search, markSent, reload }: { view: OpenView; mobile: boolean; search: string } & Pick<ReturnType<typeof useScaffoldDiff>, "markSent" | "reload">): ReactNode {
  const { pending, error, post } = useOuterSend(null, "scaffold");
  // 開著確認視窗的那一次畫面。送的就是視窗上寫的那一版。
  const [asking, setAsking] = useState<OpenView | null>(null);
  // 送不出去多半是內容換了：重讀，讓廠主看到新的。
  useEffect(() => {
    if (error !== null) reload();
  }, [error, reload]);

  const send = (action: "upgrade" | "skip" | "confirm", body: unknown, label: string, on: OpenView): void =>
    post(scaffoldUrl(`/api/scaffold-diff/${action}`, search), body, label, () => markSent(action === "skip" ? "skipped" : "upgrading", on));
  const target = view.latest.commit;
  const upgrade = (): void => {
    if (view.confirmIssue === null) send("upgrade", { target }, "升級腳手架", view);
    else setAsking(view);
  };
  const confirm = (on: OpenView): void => {
    setAsking(null);
    const released: ScaffoldReleased = [...on.checks.gates.looser, ...on.checks.gates.unknown];
    send("confirm", { target: on.latest.commit, issue: on.confirmIssue, released }, "確認升級腳手架", on);
  };

  const upgrading = view.state === "upgrading";
  const why = whyText(view);
  const withTime = sameDay(view.current, view.latest);
  return (
    <>
      <h1 className={styles.title}>{upgrading ? "正在升級" : `可以升級，有 ${view.changes.length} 項改動`}</h1>
      <p className={styles.sub}>
        這座工廠裝的是 {versionText(view.current, withTime)} 的版本，最新是 {versionText(view.latest, withTime)}。
      </p>
      {view.state === "skipped" ? <p className={styles.note}>這一版已略過</p> : null}
      {why === null ? null : <p className={styles.note}>停下來的原因：{why}</p>}
      {upgrading ? (
        <section className={`${styles.card} ${styles.empty}`}>
          <b className={styles.emptyTitle}>正在換檔案、跑測試</b>
          <p className={styles.sub}>全過就自動生效，並記進外迴圈紀錄。測試沒過或要你看，會停在待決定。</p>
        </section>
      ) : null}
      <Changes view={view} />
      <SendError error={error} />
      {upgrading ? null : <Checks view={view} pending={pending} onUpgrade={upgrade} onSkip={() => send("skip", { target }, "略過這一版", view)} />}
      {asking === null ? null : (
        <ConfirmDialog checks={asking.checks.gates} changes={asking.changes} mobile={mobile} onConfirm={() => confirm(asking)} onCancel={() => setAsking(null)} />
      )}
    </>
  );
}

export function ScaffoldDiffPage({ mobile = false }: { mobile?: boolean } = {}): ReactNode {
  const [search] = useState(() => window.location.search);
  const { view, markSent, reload } = useScaffoldDiff(search);
  useReadyWhen("scaffold-diff", view !== null);
  const body = (): ReactNode => {
    if (view === null) return <h1 className={styles.title}>讀取中</h1>;
    if (!view.ok) {
      return (
        <>
          <h1 className={`${styles.title} ${styles.alert}`}>查不到</h1>
          <p>{view.reason}</p>
          {view.checkedAt === null ? null : <p className={styles.sub}>{dayTime(view.checkedAt)} 查的。</p>}
        </>
      );
    }
    if (view.state === "latest") {
      return (
        <>
          <h1 className={styles.title}>已經是最新的</h1>
          <p className={styles.sub}>
            {monthDay(view.checkedAt)} 查的。這座工廠裝的是 {versionText(view.installed, false)} 的版本。
          </p>
          <section className={`${styles.card} ${styles.empty}`}>
            <b className={styles.emptyTitle}>工人的做法跟腳手架一樣</b>
            <p className={styles.sub}>
              {view.newerExists ? "腳手架之後只改了自己的說明，不影響這座工廠。" : ""}有新的會出現在「外迴圈紀錄」最上面。
            </p>
            <div className={styles.buttons}>
              <Button component="a" variant="default" href={mobile ? "#/m/outer-loop-log" : "#/outer-loop-log"}>
                看外迴圈紀錄
              </Button>
            </div>
          </section>
        </>
      );
    }
    return <Open view={view} mobile={mobile} search={search} markSent={markSent} reload={reload} />;
  };
  return (
    <div className={styles.page}>
      {mobile ? <Breadcrumb crumbs={MOBILE_CRUMBS} /> : null}
      {body()}
    </div>
  );
}
