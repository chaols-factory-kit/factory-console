import { Modal } from "@mantine/core";
import type { ReactNode } from "react";
import { blockHelp } from "virtual:block-help";
import type { BlockHelp } from "../../shared/model.ts";
import { InlineText } from "../detail/inline-text.tsx";
import { useIsMobile } from "../useIsMobile.ts";

// 說明文字的結構：空行分段，`- ` 是項目，`1. ` 是有序項目。其他一律當一般字，
// 一律走 InlineText 當文字節點，不當 HTML。
function Body({ text }: { text: string }): ReactNode {
  const out: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let para: string[] = [];
  const flushPara = (): void => {
    if (para.length > 0) {
      out.push(
        <p key={out.length}>
          <InlineText text={para.join(" ")} />
        </p>,
      );
    }
    para = [];
  };
  const flushList = (): void => {
    if (list) {
      const L = list.ordered ? "ol" : "ul";
      out.push(
        <L key={out.length}>
          {list.items.map((it, n) => (
            <li key={n}>
              <InlineText text={it} />
            </li>
          ))}
        </L>,
      );
    }
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const bullet = /^- (.*)$/.exec(line);
    const num = /^\d+\. (.*)$/.exec(line);
    if (bullet || num) {
      flushPara();
      const ordered = num !== null;
      if (list && list.ordered !== ordered) flushList();
      list ??= { ordered, items: [] };
      list.items.push((bullet ?? num)![1] ?? "");
    } else if (line === "") {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return <>{out}</>;
}

function Section({ title, text }: { title: string; text: string }): ReactNode {
  return (
    <section className="help-section">
      <h3>{title}</h3>
      <Body text={text} />
    </section>
  );
}

// 說明視窗。內容在建置時打包進來（virtual:block-help），執行時不發任何請求。
export function HelpDialog({ block, onClose }: { block: string; onClose: () => void }): ReactNode {
  const mobile = useIsMobile();
  const help: BlockHelp | null = blockHelp.blocks.find((b) => b.name === block) ?? null;

  let content: ReactNode;
  if (help === null) content = <p>這一區還沒有說明</p>;
  else if (help.plain !== undefined) content = <Body text={help.plain} />;
  else {
    const h = help;
    const learnBase = mobile ? "#/m/learn/" : "#/learn/";
    content = (
      <>
        <Section title="這一區是什麼" text={h.what} />
        <Section title="名詞與筆數" text={h.terms} />
        {h.todo === undefined ? null : <Section title="你該怎麼做" text={h.todo} />}
        {h.learn === undefined ? null : (
          <p className="help-learn">
            <a href={`${learnBase}${encodeURIComponent(h.learn)}`} onClick={onClose}>
              想了解更多：{h.learn}
            </a>
          </p>
        )}
      </>
    );
  }

  return (
    <Modal
      opened
      onClose={onClose}
      title={block}
      centered
      fullScreen={mobile}
      returnFocus={false}
      transitionProps={{ duration: 0 }}
      closeButtonProps={{ "aria-label": "關閉" }}
    >
      {content}
    </Modal>
  );
}
