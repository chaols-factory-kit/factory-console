import { Children, type CSSProperties, createContext, isValidElement, type ReactElement, type ReactNode, useContext, useId, useMemo, useState } from "react";
import Markdown, { type Components, type Options } from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArticleMedia, ArticleMediaScope } from "./article-lightbox/ArticleMedia.tsx";
import { ArticleVideo } from "./article-lightbox/ArticleVideo.tsx";
import mediaCss from "./article-lightbox/media.module.css";
import { useArticlePull } from "./article-lightbox/pullSource.tsx";
import criteriaCss from "./docs/criteria.module.css";
import { MermaidBlock } from "./docs/MermaidBlock.tsx";
import { rehypeEvidenceChapters } from "./docs/rehypeEvidenceChapters.ts";
import { remarkOwnerQuote } from "./docs/remarkOwnerQuote.ts";
import { remarkSpecCriteria } from "./docs/remarkSpecCriteria.ts";
import { remarkSpecDisplay } from "./docs/remarkSpecDisplay.ts";
import { SourceNote } from "./docs/SourceNote.tsx";
import { remarkTaskLinks } from "./docs/remarkTaskLinks.ts";
import { remarkTasksDoc } from "./docs/remarkTasksDoc.ts";
import { headingId } from "./docs/titles.ts";
import { useTaskDrawer } from "./taskDrawer/TaskDrawerContext.tsx";
import { positionLinkOfHref, taskNumberOfHref } from "./taskDrawer/taskLink.ts";

type PluggableList = NonNullable<Options["remarkPlugins"]>;

// 任務內文、留言、風險說明、證據都經這裡畫。
// react-markdown 只轉排版，不開原始 HTML，所以 <script> 不會進 DOM。
// 圖片與錄影的位址一律改寫成 /api/pulls/:number/evidence/*，其他外部圖片不載入。

const EVIDENCE_PREFIX = (pull: number): string => `/api/pulls/${pull}/evidence/`;

function safeRest(rest: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rest);
  } catch {
    return null;
  }
  if (decoded === "" || decoded.includes("\\") || decoded.includes("\0")) return null;
  if (decoded.split("/").some((s) => s === ".." || s === "" || s === ".")) return null;
  return rest;
}

// 回改寫後的證據位址。不是證據、或不安全，回 null（不載入）。
export function rewriteEvidenceSrc(src: string, pull: number | undefined): string | null {
  if (pull === undefined) return null;
  const prefix = EVIDENCE_PREFIX(pull);
  if (src.startsWith(prefix)) {
    const rest = safeRest(src.slice(prefix.length));
    return rest === null ? null : prefix + rest;
  }
  // 有協定、有網域（//host）、或以 / 開頭的別的路徑，都不是證據檔名。
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(src) || src.startsWith("/")) return null;
  const rest = safeRest(src.replace(/^\.\//, ""));
  return rest === null ? null : prefix + rest;
}

const VIDEO = /\.(webm|mp4)$/i;

const SPEC_PLUGINS = [remarkGfm, remarkSpecDisplay, remarkOwnerQuote];
const PLAIN_PLUGINS = [remarkGfm, remarkOwnerQuote];
const SPEC_LINK_PLUGINS = [remarkGfm, remarkSpecDisplay, remarkTaskLinks, remarkOwnerQuote];
// remarkSpecCriteria 要在 remarkSpecDisplay 前面：它讀英文標題，做過的清單不讓後者再編號。
const CRITERIA_PLUGINS = [remarkGfm, remarkSpecCriteria, remarkSpecDisplay, remarkOwnerQuote];
const CRITERIA_LINK_PLUGINS = [remarkGfm, remarkSpecCriteria, remarkSpecDisplay, remarkTaskLinks, remarkOwnerQuote];
const PLAIN_LINK_PLUGINS = [remarkGfm, remarkTaskLinks, remarkOwnerQuote];
const TASKS_DOC_PLUGINS = [remarkGfm, remarkTasksDoc, remarkSpecDisplay, remarkOwnerQuote];
const tasksDocPlugins = (reqHref: string | undefined): PluggableList =>
  reqHref === undefined ? TASKS_DOC_PLUGINS : [remarkGfm, [remarkTasksDoc, { links: { href: reqHref } }], remarkSpecDisplay, remarkOwnerQuote];
const CHAPTER_PLUGINS = [rehypeEvidenceChapters];
const NO_PLUGINS: [] = [];

const isMermaid = (el: unknown): el is ReactElement<{ className?: string; children?: ReactNode }> =>
  isValidElement(el) && /\blanguage-mermaid\b/.test((el.props as { className?: string }).className ?? "");

// 原文行標記：lineMarks 開著時，區塊元素帶 data-src="起行-迄行"（1 起算、含頭含尾）。
interface HastNode {
  type?: string;
  tagName?: string;
  properties?: { src?: unknown };
  position?: { start: { line: number }; end: { line: number } };
  children?: HastNode[];
}
type Marked = { "data-src"?: string };

// 這個節點是、或裡面有載得進來的圖片與錄影。被擋下的外部圖片不算。
function hasMedia(node: HastNode | undefined, pull: number | undefined): boolean {
  if (node === undefined) return false;
  if (node.tagName === "img") {
    const src = node.properties?.src;
    return typeof src === "string" && rewriteEvidenceSrc(src, pull) !== null;
  }
  return node.children?.some((c) => hasMedia(c, pull)) ?? false;
}

// 有圖的段落：圖以外的每一段連續內容包一層 data-read，任務頁中間欄放寬段落、只限文字（article-wide-blocks）。
// 沒有圖回 null，段落照原樣。
function wrapAroundMedia(kids: ReactNode, pull: number | undefined): ReactNode[] | null {
  const out: ReactNode[] = [];
  let run: ReactNode[] = [];
  let found = false;
  const flush = (): void => {
    if (run.length === 0) return;
    out.push(
      <span key={out.length} data-read="">
        {run}
      </span>,
    );
    run = [];
  };
  for (const k of Children.toArray(kids)) {
    if (isValidElement(k) && hasMedia((k.props as { node?: HastNode }).node, pull)) {
      flush();
      out.push(k);
      found = true;
    } else run.push(k);
  }
  flush();
  return found ? out : null;
}

function srcAttr(node: HastNode | undefined, on: boolean, ownOnly = false, off = 0): Marked {
  const pos = node?.position;
  if (!on || !pos) return {};
  let end = pos.end.line;
  if (ownOnly) {
    // 清單項：巢狀清單另有自己的標記，這一項只算到巢狀清單之前
    const nested = node?.children?.find((c) => c.type === "element" && (c.tagName === "ul" || c.tagName === "ol"));
    if (nested?.position) end = Math.max(pos.start.line, Math.min(end, nested.position.start.line - 1));
  }
  return { "data-src": `${pos.start.line + off}-${end + off}` };
}

// ownId：外掛已經算好 id（拆單全文），用它的。
function heading(level: 1 | 2 | 3 | 4 | 5 | 6, marks: boolean, off = 0, ownId = false) {
  const Tag = `h${level}` as const;
  return ({ children: kids, node, id }: { children?: ReactNode; node?: HastNode; id?: string }): ReactNode => {
    const text = Children.toArray(kids)
      .filter((k) => typeof k === "string")
      .join("");
    return (
      <Tag id={ownId && id !== undefined ? id : text === "" ? undefined : headingId(text)} {...srcAttr(node, marks, false, off)}>
        {kids}
      </Tag>
    );
  };
}

// 表格儲存格裡：shortPaths 為真時，像路徑的行內程式碼只顯示檔名。
const InShortCell = createContext(false);

function CellCode({ className, children: kids }: { className?: string; children?: ReactNode }): ReactNode {
  const short = useContext(InShortCell);
  const raw = typeof kids === "string" ? kids : null;
  if (short && raw !== null && className === undefined && raw.includes("/") && !/\s/.test(raw)) {
    const name = raw.split("/").filter((s) => s !== "").pop() ?? raw;
    return <code title={raw}>{name}</code>;
  }
  return <code className={className}>{kids}</code>;
}

// spec：規格文件才傳。範本英文標題換中文、驗收條件編號；任務內文、留言不傳，不被改字。
// shortPaths：表格儲存格裡的路徑只顯示檔名，title 放完整路徑。預設不改。
// taskLinks：純文字裡的 #123 變成 #/task/123 的連結。預設不開。
export function Text({
  children,
  pull: ownPull,
  spec,
  shortPaths = false,
  taskLinks = false,
  lineMarks = false,
  lineOffset = 0,
  annotate,
  chapters = false,
  tasksDoc = false,
  reqHref,
  criteria = false,
}: {
  children: string;
  pull?: number;
  spec?: boolean;
  /** 需求那一份才傳，跟 spec 一起傳：驗收條件畫成左右對照，使用者故事畫成「想要」「為了」。預設不開，輸出不變。 */
  criteria?: boolean;
  /** 拆單全文：編號的勾選項目畫成標題，沒有勾選方塊。跟 spec 一起傳。預設不開。 */
  tasksDoc?: boolean;
  /** 跟 tasksDoc 一起傳：「對應需求」那一行做成連到這個網址的連結。預設不做。 */
  reqHref?: string;
  shortPaths?: boolean;
  taskLinks?: boolean;
  /** 區塊元素帶 data-src（原文起訖行），給選字標註用。預設不開，輸出不變。 */
  lineMarks?: boolean;
  /** 這一段文字在整份文章的第幾行之後。文章分段畫的時候，行號才對得到整份。預設 0。 */
  lineOffset?: number;
  /** 選填：傳了，從文章點開的截圖與錄影可以加標註。沒傳就不標註。 */
  annotate?: { task: number };
  /** 證據全文才傳：「待確認」整章加框，「驗證紀錄」整章收合。預設不開，輸出不變。 */
  chapters?: boolean;
}): ReactNode {
  const clobberPrefix = `${useId()}-`;
  // 自己帶編號的（證據、風險說明、PR 內文）用自己的，沒帶的才問外層的來源。
  const sourcePull = useArticlePull();
  const pull = ownPull ?? sourcePull;
  // components 的函式每次 render 都換新的，React 會當成不同元件、把 DOM 拆掉重放，使用者選的字就沒了。
  // 所以只在它真的吃到的參數變了才重造。
  const components = useMemo((): Components => {
  const marks = lineMarks
    ? {
        tr: ({ children: kids, node }: { children?: ReactNode; node?: HastNode }) => (
          <tr {...srcAttr(node, true, false, lineOffset)}>{kids}</tr>
        ),
        ...(spec
          ? {}
          : {
              h1: heading(1, true, lineOffset),
              h3: heading(3, true, lineOffset),
              h4: heading(4, true, lineOffset),
              h5: heading(5, true, lineOffset),
              h6: heading(6, true, lineOffset),
            }),
      }
    : {};
  return {
          ...marks,
          ...(criteria
            ? {
                // 帶 data-src 的只有一項的那一列、使用者故事的框、欄位名那一列。
                div: ({ children: kids, node, ...rest }: { children?: ReactNode; node?: HastNode }) => {
                  const marked = "data-criteria-row" in rest || "data-criteria-story" in rest || "data-criteria-head" in rest;
                  return (
                    <div {...rest} {...(marked ? srcAttr(node, lineMarks, false, lineOffset) : {})}>
                      {kids}
                    </div>
                  );
                },
                span: ({ children: kids, node: _node, ...rest }: { children?: ReactNode; node?: HastNode; "data-criteria-source"?: string }) => {
                  const files = rest["data-criteria-source"];
                  return typeof files === "string" ? <SourceNote files={files} /> : <span {...rest}>{kids}</span>;
                },
              }
            : {}),
          p: ({ children: kids, node, ...rest }: { children?: ReactNode; node?: HastNode }) => {
            const wrapped = wrapAroundMedia(kids, pull);
            return (
              <p {...rest} {...srcAttr(node, lineMarks, false, lineOffset)} {...(wrapped === null ? {} : { "data-has-media": "" })}>
                {wrapped ?? kids}
              </p>
            );
          },
          // 廠主的引用（外掛記了 data-owner）畫名牌列；其他引用照舊。出處當純文字放進去。
          blockquote: ({ children: kids, node, ...rest }: { children?: ReactNode; node?: HastNode; "data-owner"?: string }) => {
            const who = rest["data-owner"];
            const src = srcAttr(node, lineMarks, false, lineOffset);
            if (typeof who !== "string" || who === "") return <blockquote {...src}>{kids}</blockquote>;
            return (
              <blockquote className="owner-quote" data-owner={who} {...src}>
                <div className="owner-quote-who">
                  <span className="owner-quote-name">廠主</span> · {who}
                </div>
                {kids}
              </blockquote>
            );
          },
          ...(spec
            ? {
                h1: heading(1, lineMarks, lineOffset, tasksDoc),
                h2: heading(2, lineMarks, lineOffset, tasksDoc),
                h3: heading(3, lineMarks, lineOffset, tasksDoc),
                h4: heading(4, lineMarks, lineOffset, tasksDoc),
                ...(lineMarks ? { h5: heading(5, true, lineOffset), h6: heading(6, true, lineOffset) } : {}),
              }
            : {
                // 註腳標題的 id 是固定的 footnote-label，不吃 clobberPrefix。加前綴才不會在同一頁撞。
                h2: ({ id, children: kids, node }: { id?: string; children?: ReactNode; node?: HastNode }) => (
                  <h2 id={id === "footnote-label" ? `${clobberPrefix}footnote-label` : id} {...srcAttr(node, lineMarks, false, lineOffset)}>
                    {kids}
                  </h2>
                ),
              }),
          section: ({ children: kids, node: _node, ...attrs }) => {
            const labelled = attrs["aria-labelledby"];
            return (
              <section {...attrs} aria-labelledby={labelled === "footnote-label" ? `${clobberPrefix}footnote-label` : labelled}>
                {kids}
              </section>
            );
          },
          table: ({ children: kids }) => (
            <div className="text-scroll">
              <table>{kids}</table>
            </div>
          ),
          ...(shortPaths
            ? {
                td: ({ children: kids, style }: { children?: ReactNode; style?: CSSProperties }) => (
                  <td style={style}>
                    <InShortCell.Provider value={true}>{kids}</InShortCell.Provider>
                  </td>
                ),
              }
            : {}),
          li: ({ className, children: kids, node, ...rest }) => {
            const attrs = { ...rest, ...srcAttr(node as HastNode | undefined, lineMarks, true, lineOffset) };
            const all = Children.toArray(kids);
            const isTask = /\btask-list-item\b/.test(className ?? "");
            const input = all.find((k) => isValidElement(k) && k.type === "input") as ReactElement<{ checked?: boolean }> | undefined;
            if (!isTask || input === undefined) return <li {...attrs} className={className}>{kids}</li>;
            const nested = all.filter((k) => isValidElement(k) && (k.type === "ul" || k.type === "ol"));
            const text = all
              .filter((k) => k !== input && !nested.includes(k))
              .map((k, i) => (i === 0 && typeof k === "string" ? k.trimStart() : k));
            const done = input.props.checked === true;
            return (
              <li {...attrs} className={done ? `${className} task-done` : className}>
                {input}
                <span className="task-text">{text}</span>
                {nested}
              </li>
            );
          },
          pre: ({ children: kids }) => {
            const only = Children.toArray(kids)[0];
            return isMermaid(only) ? <>{kids}</> : <pre>{kids}</pre>;
          },
          code: ({ className, children: kids }) => {
            if (/\blanguage-mermaid\b/.test(className ?? "")) return <MermaidBlock source={String(kids).replace(/\n$/, "")} />;
            return <CellCode className={className}>{kids}</CellCode>;
          },
          img: ({ src, alt }) => {
            const url = typeof src === "string" ? rewriteEvidenceSrc(src, pull) : null;
            if (url === null) return <span className="blocked-img">［圖片未載入：{alt ?? ""}］</span>;
            return <FramedMedia kind={VIDEO.test(url) ? "video" : "image"} url={url} alt={alt ?? ""} />;
          },
          a: ({ href, children: kids, ...rest }) => {
            const url = typeof href === "string" ? href : "";
            if (taskLinks) return <TaskAwareLink url={url} attrs={rest}>{kids}</TaskAwareLink>;
            return plainLink(url, rest, kids);
          },
  };
  }, [lineMarks, lineOffset, spec, shortPaths, pull, clobberPrefix, taskLinks, tasksDoc, criteria]);
  return (
    <ArticleMediaScope {...(annotate === undefined ? {} : { annotate })}>
      <div className={criteria ? `text ${criteriaCss.criteria}` : "text"} data-article-root="">
        <Markdown
          remarkRehypeOptions={{ clobberPrefix }}
          remarkPlugins={
            tasksDoc
              ? tasksDocPlugins(reqHref)
              : criteria
                ? taskLinks
                  ? CRITERIA_LINK_PLUGINS
                  : CRITERIA_PLUGINS
                : taskLinks
                  ? spec
                    ? SPEC_LINK_PLUGINS
                    : PLAIN_LINK_PLUGINS
                  : spec
                    ? SPEC_PLUGINS
                    : PLAIN_PLUGINS
          }
          rehypePlugins={chapters ? CHAPTER_PLUGINS : NO_PLUGINS}
          components={components}
        >
          {typeof children === "string" ? children.replace(STATION_NOTE_LINE, "") : children}
        </Markdown>
      </div>
    </ArticleMediaScope>
  );
}

// 圖片與錄影外圍的灰底。讀不到的拿掉灰底；span 本身留著，裡面的元件才不會重掛一次。
function FramedMedia({ kind, url, alt }: { kind: "image" | "video"; url: string; alt: string }): ReactNode {
  const [broken, setBroken] = useState<string | null>(null);
  return (
    <span {...(broken === url ? {} : { className: mediaCss.frame, "data-media-frame": "" })}>
      <ArticleMedia media={{ kind, url }}>
        {(fail) => {
          const onError = (): void => {
            setBroken(url);
            fail();
          };
          return kind === "video" ? <ArticleVideo src={url} broken={broken === url} onError={onError} /> : <img src={url} alt={alt} onError={onError} />;
        }}
      </ArticleMedia>
    </span>
  );
}

// 留言第一行的站名註記（腳手架 #311）。在 GitHub 上看不到，這裡也不顯示。
const STATION_NOTE_LINE = /^\s*<!--\s*fac-station:\s*\S+?\s*-->[ \t]*\r?\n?/;

// 認得出任務連結（且有抽屜）才攔截；沒有修飾鍵、滑鼠左鍵才開抽屜，其餘放行照舊。
function TaskAwareLink({ url, attrs, children: kids }: { url: string; attrs: Record<string, unknown>; children?: ReactNode }): ReactNode {
  const drawer = useTaskDrawer();
  const n = drawer === null ? null : taskNumberOfHref(url, drawer.repo);
  if (drawer === null || n === null) return plainLink(url, attrs, kids);
  const { node: _node, ...rest } = attrs;
  return (
    <a
      {...rest}
      href={url}
      {...(url.startsWith("#") ? {} : { rel: "noreferrer noopener", target: "_blank" })}
      onClick={(e) => {
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.defaultPrevented) return;
        e.preventDefault();
        drawer.open(n, e.currentTarget, positionLinkOfHref(url)?.at);
      }}
    >
      {kids}
    </a>
  );
}

function plainLink(url: string, rest: Record<string, unknown>, kids: ReactNode): ReactNode {
  if (url.startsWith("#")) {
    const { node: _node, ...attrs } = rest;
    return (
      <a {...attrs} href={url}>
        {kids}
      </a>
    );
  }
  const internal = url.startsWith("/api/pulls/");
  return (
    <a href={url} rel="noreferrer noopener" {...(internal ? {} : { target: "_blank" })}>
      {kids}
    </a>
  );
}
