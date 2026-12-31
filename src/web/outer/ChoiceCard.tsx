import { Button } from "@mantine/core";
import type { ReactNode } from "react";
import { outerSharedReason, outerSharedWith, type OuterChoice, type OuterPick, type OuterPickChoice, type OuterView } from "../../shared/outer-loop.ts";
import { Text } from "../Text.tsx";
import { CardTop, Decided, SendError } from "./CardParts.tsx";
import styles from "./OuterLoopPage.module.css";
import type { Sent } from "./sent.ts";
import { External, NONE, problemsOf } from "./StationPanels.tsx";
import { useOuterSend } from "./useOuterSend.ts";

// 改的跟建議不一樣、改的工人停下來了。按了只記下決定，改檔案與合併由派工做。兩種畫法：
// 內容跟核准的不一樣：一個建議一張卡（照改的留下、這一個不改），另有整次的都不改。
//   不給「只留核准的」：派工會把改歪的內容一起合併。
//   跟另一個核准的建議改同一個檔案時，「這一個不改」不能按（outerSharedWith）。
// 只有多出檔案或沒有記帳：整次一張卡、三顆按鈕。

const NAMES: Record<OuterChoice, string> = { "keep-approved": "只留核准的", "keep-all": "都留下", drop: "都不改" };
const PICKED: Record<OuterPick, string> = { keep: "照改的留下", drop: "這一個不改" };
const NOTE = "已經送出，派工接手";

interface Props {
  view: OuterView;
  repo: string;
  remember: (s: Sent) => void;
}

// 送一個選擇。head 是廠主現在看到的那個 commit；改的工人停下來沒有分支。
function useChoose(view: OuterView, remember: (s: Sent) => void, key: string) {
  const { pending, error, post } = useOuterSend(view.issue, key);
  const head = view.apply?.head ?? "";
  const choose = (choice: OuterChoice | OuterPickChoice, label: string): void =>
    post(`/api/outer-loop/${view.issue}/choice`, { head, choice }, label, () => remember({ kind: "choice", head, choice }));
  return { pending, error, choose };
}

const stationOf = (view: OuterView, k: number): string | null => {
  const problem = view.suggestions[k - 1]?.problem ?? null;
  return (problem === null ? null : problemsOf(view)[problem]?.station) ?? null;
};

// 比較頁：分支相對預設分支改了什麼。這時候還沒有 PR。
function Changes({ view, repo }: { view: OuterView; repo: string }): ReactNode {
  const head = view.apply?.head ?? null;
  return head === null ? null : (
    <details className={styles.details}>
      <summary>看改了什麼</summary>
      <div>
        <External href={`https://github.com/${repo}/compare/${head}`}>在 GitHub 比較 ›</External>
      </div>
    </details>
  );
}

function PickCard({ view, repo, remember, k }: Props & { k: number }): ReactNode {
  const suggestion = view.suggestions[k - 1]!;
  const { pending, error, choose } = useChoose(view, remember, `outer-pick-${k}`);
  const picked = view.picks[k];
  const done = view.choice !== null ? NAMES[view.choice] : picked !== undefined ? PICKED[picked] : null;
  const shared = outerSharedWith(view.suggestions, k);
  return (
    <article className={styles.card} data-choice={k}>
      <CardTop of={[{ k, station: stationOf(view, k) }]} />
      <h2 className={styles.heading}>{suggestion.title ?? NONE}</h2>
      <p className={styles.lead}>工人改 {suggestion.files.join("、") || NONE} 的內容，跟你核准的不一樣。</p>
      <div className={styles.compare} data-compare="" data-tone="different">
        <span>你核准的</span>
        <span>{suggestion.after ?? NONE}</span>
        <span>哪裡不一樣</span>
        <span>{suggestion.check?.why ?? NONE}</span>
      </div>
      <Changes view={view} repo={repo} />
      <SendError error={error} />
      {done !== null ? (
        <Decided label={done} note={NOTE} />
      ) : (
        <div className={styles.buttons}>
          <Button color="violet" disabled={pending} onClick={() => choose(`keep-${k as 1 | 2}`, `建議 ${k} ${PICKED.keep}`)}>
            {PICKED.keep}
          </Button>
          <Button variant="default" disabled={pending || shared !== null} onClick={() => choose(`drop-${k as 1 | 2}`, `建議 ${k} ${PICKED.drop}`)}>
            {PICKED.drop}
          </Button>
          {shared === null ? null : (
            <span className={styles.hint} data-hint="">
              {outerSharedReason(shared)}
            </span>
          )}
        </div>
      )}
    </article>
  );
}

// 內容不一樣的那幾張下面：多出來的東西，與整次的「都不改」。
function RestCard({ view, remember }: Props): ReactNode {
  const { pending, error, choose } = useChoose(view, remember, "outer-drop");
  const extra = view.apply?.extra ?? [];
  const noLedger = view.apply?.no_ledger === true;
  const open = view.choice === null && view.different.some((k) => view.picks[k] === undefined);
  if (!open && extra.length === 0 && !noLedger) return null;
  return (
    <section className={styles.card} data-choice="rest">
      {extra.length === 0 ? null : <p className={styles.lead}>多改了 {extra.join("、")}，會拿掉</p>}
      {noLedger ? <p className={styles.lead}>沒有記帳：工人沒有在外迴圈紀錄記一列</p> : null}
      <SendError error={error} />
      {open ? (
        <div className={styles.buttons}>
          <Button variant="default" disabled={pending} onClick={() => choose("drop", NAMES.drop)}>
            {NAMES.drop}
          </Button>
          <span className={styles.hint} data-hint="">
            整次的建議都不改
          </span>
        </div>
      ) : null}
    </section>
  );
}

function WholeCard({ view, repo, remember }: Props): ReactNode {
  const { pending, error, choose } = useChoose(view, remember, "outer-whole");
  const approved = view.suggestions.map((s, i) => ({ s, k: i + 1 })).filter((x) => x.s.decision === "approved");
  const files = [...new Set(approved.flatMap((x) => x.s.files))].join("、") || NONE;
  const extra = view.apply?.extra ?? [];
  const noLedger = view.apply?.no_ledger === true;
  const heading =
    extra.length === 1 ? "工人多改了一個檔案" : extra.length > 1 ? `工人多改了 ${extra.length} 個檔案` : noLedger ? "工人沒有記帳" : "工人改的跟建議不一樣";
  const lead =
    extra.length > 0
      ? `你核准的只有 ${files}，工人連 ${extra.join("、")} 也改了。${noLedger ? "也沒有記帳。" : ""}`
      : noLedger
        ? "工人沒有在外迴圈紀錄記一列。"
        : null;
  return (
    <article className={styles.card} data-choice="all">
      <CardTop of={approved.map((x) => ({ k: x.k, station: stationOf(view, x.k) }))} />
      <h2 className={`${styles.heading} ${styles.alertTitle}`}>{heading}</h2>
      {lead === null ? null : <p className={styles.lead}>{lead}</p>}
      <div className={styles.compare} data-compare="" data-tone="different">
        <span>你核准的</span>
        <span>{files}</span>
        <span>多出來的</span>
        <span>
          {extra.map((f) => (
            <span key={f} className={styles.block}>
              {f}
            </span>
          ))}
          {noLedger ? <span className={styles.block}>沒有記帳</span> : null}
          {extra.length === 0 && !noLedger ? NONE : null}
        </span>
      </div>
      <Changes view={view} repo={repo} />
      <SendError error={error} />
      {view.choice !== null ? (
        <Decided label={NAMES[view.choice]} note={NOTE} />
      ) : (
        <div className={styles.buttons}>
          {(["keep-approved", "keep-all", "drop"] as const).map((choice, i) => (
            <Button key={choice} {...(i === 0 ? { color: "violet" } : { variant: "default" })} disabled={pending} onClick={() => choose(choice, NAMES[choice])}>
              {NAMES[choice]}
            </Button>
          ))}
          <span className={styles.hint} data-hint="">
            這三個選擇管這一次全部核准的建議
          </span>
        </div>
      )}
    </article>
  );
}

export function DifferentPanel(props: Props): ReactNode {
  const { view } = props;
  const different = view.different.filter((k) => view.suggestions[k - 1] !== undefined);
  return (
    <div data-panel="different">
      {view.different.length === 0 ? (
        <WholeCard {...props} />
      ) : (
        <>
          {different.map((k) => (
            <PickCard key={k} {...props} k={k} />
          ))}
          <RestCard {...props} />
        </>
      )}
    </div>
  );
}

// 改的工人停下來了。原因是工人寫的整段，照任務頁顯示留言的方式畫：內容裡的 HTML 只當字顯示。只有「都不改」。
export function BlockedPanel({ view, remember }: Omit<Props, "repo">): ReactNode {
  const { pending, error, choose } = useChoose(view, remember, "outer-drop");
  const asked = view.apply?.asked ?? null;
  return (
    <section className={styles.card} data-panel="blocked" data-choice="blocked">
      <div className={styles.asked}>{asked === null ? <p className={styles.dim}>沒有寫原因</p> : <Text taskLinks>{asked}</Text>}</div>
      <SendError error={error} />
      {view.choice === "drop" ? (
        <Decided label={NAMES.drop} note={NOTE} />
      ) : (
        <div className={styles.buttons}>
          <Button variant="default" disabled={pending} onClick={() => choose("drop", NAMES.drop)}>
            {NAMES.drop}
          </Button>
        </div>
      )}
    </section>
  );
}
