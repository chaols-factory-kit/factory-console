import { UnstyledButton } from "@mantine/core";
import { type CSSProperties, type MouseEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { designKind, isDesignPath, parseDesignPaths } from "../../../shared/design-paths.ts";
import type { DesignDirEntry, DesignDirResponse, DesignOriginResponse } from "../../../shared/model.ts";
import { ArticleMedia, ArticleMediaScope } from "../../article-lightbox/ArticleMedia.tsx";
import { ArticlePullSource } from "../../article-lightbox/pullSource.tsx";
import { Icon } from "../../icons/Icon.tsx";
import { Collapsed, Expanded } from "../../icons/index.ts";
import { Text } from "../../Text.tsx";
import { measureStuck, restoreRow, type StuckAnchor } from "./collapseStuck.ts";
import { useDesignClosed } from "./designClosed.ts";
import css from "./DesignPreview.module.css";

// 任務內文下面的設計稿區。打開才讀，一列一次。
// （specs/task-design-preview/design.md 6.5）
// 第一個資料夾與它的 README.md 進頁面就打開。（specs/design-preview-open/design.md 6.2）

type Origin = { status: "idle" } | { status: "ok"; origin: string } | { status: "none" };
type Load =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ok"; text: string }
  | { status: "missing" }
  | { status: "failed" };

const KIND_LABEL = { html: "網頁", image: "圖片", md: "文件", link: "連結", folder: "資料夾", unsupported: "其他" } as const;

const fileUrl = (path: string): string => `/api/design-file?path=${encodeURIComponent(path)}`;

export function DesignPreview({ body }: { body: string }): ReactNode {
  const paths = useMemo(() => parseDesignPaths(body), [body]);
  const originRef = useRef<Promise<Origin> | null>(null);
  const getOrigin = useCallback((): Promise<Origin> => {
    originRef.current ??= (async (): Promise<Origin> => {
      try {
        const res = await fetch("/api/design-origin");
        if (!res.ok) return { status: "none" };
        const data = (await res.json()) as DesignOriginResponse;
        return typeof data.origin === "string" ? { status: "ok", origin: data.origin } : { status: "none" };
      } catch {
        return { status: "none" };
      }
    })();
    return originRef.current;
  }, []);
  const closed = useDesignClosed();
  if (paths.length === 0) return null;
  const autoFolder = paths.find((p) => designKind(p) === "folder" && isDesignPath(p));
  return (
    <section data-block="design-preview" className={css.section} aria-label="廠主附的設計稿">
      <h3 className={css.heading}>廠主附的設計稿</h3>
      {paths.map((p) => (
        <Row key={p} path={p} getOrigin={getOrigin} closed={closed} auto={p === autoFolder} />
      ))}
    </section>
  );
}

type DirLoad =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ok"; entries: DesignDirEntry[] }
  | { status: "missing" }
  | { status: "failed" };

const dirUrl = (path: string): string => `/api/design-dir?path=${encodeURIComponent(path)}`;

function Row({
  path,
  getOrigin,
  closed,
  auto = false,
  depth = 0,
  name,
}: {
  path: string;
  getOrigin: () => Promise<Origin>;
  closed: Set<string>;
  // 這一列本來就該打開（廠主沒收起來過的話）。
  auto?: boolean;
  depth?: number;
  name?: string;
}): ReactNode {
  const kind = designKind(path);
  const outside = !isDesignPath(path);
  const unsupported = kind === "unsupported";
  const expandable = kind !== "link" && !outside && !unsupported;
  // 只看掛上那一刻：輪詢帶來新內文，已經掛上的列不重設。
  const [open, setOpen] = useState(() => auto && !closed.has(path));
  const [load, setLoad] = useState<Load>({ status: "idle" });
  const [dir, setDir] = useState<DirLoad>({ status: "idle" });
  const [origin, setOrigin] = useState<Origin>({ status: "idle" });
  const started = useRef(false);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const anchorRef = useRef<StuckAnchor | null>(null);

  // 貼住時收合：內容收掉、畫面還沒更新之前捲回原位。
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    anchorRef.current = null;
    if (anchor !== null && !open && rowRef.current !== null) restoreRow(rowRef.current, anchor);
  }, [open]);

  // 資料夾：只讀這一層。內層資料夾自己的列展開時才讀。
  const readDir = useCallback(async (): Promise<void> => {
    setDir({ status: "loading" });
    try {
      const res = await fetch(dirUrl(path));
      if (res.status === 404) setDir({ status: "missing" });
      else if (!res.ok) setDir({ status: "failed" });
      else setDir({ status: "ok", entries: ((await res.json()) as DesignDirResponse).entries });
    } catch {
      setDir({ status: "failed" });
    }
  }, [path]);

  const readText = useCallback(async (): Promise<void> => {
    setLoad({ status: "loading" });
    try {
      const res = await fetch(fileUrl(path));
      if (res.status === 404) setLoad({ status: "missing" });
      else if (!res.ok) setLoad({ status: "failed" });
      else setLoad({ status: "ok", text: await res.text() });
    } catch {
      setLoad({ status: "failed" });
    }
  }, [path]);

  // 圖片由 <img> 自己讀；它出錯才再問一次，看是 404 還是別的。
  const probeImage = useCallback(async (): Promise<void> => {
    try {
      const res = await fetch(fileUrl(path));
      setLoad(res.status === 404 ? { status: "missing" } : { status: "failed" });
    } catch {
      setLoad({ status: "failed" });
    }
  }, [path]);

  // 打開就開始讀，一列一次。自動打開的也走這裡；不登記「這一欄還在讀」，任務頁其他內容不等它。
  useEffect(() => {
    if (!open || !expandable || started.current) return;
    started.current = true;
    if (kind === "md") void readText();
    else if (kind === "folder") void readDir();
    else if (kind === "html") void getOrigin().then(setOrigin);
  }, [open, expandable, kind, readText, readDir, getOrigin]);

  if (kind === "link") {
    return (
      <div data-design-row className={css.row}>
        <a className={`${css.path} text-link`} data-design-path title={path} href={path} target="_blank" rel="noreferrer noopener">
          {path}
        </a>
        <span className={css.tag}>{KIND_LABEL.link}</span>
      </div>
    );
  }

  const onToggle = (e: MouseEvent<HTMLButtonElement>): void => {
    const next = !open;
    anchorRef.current = !next && rowRef.current !== null ? measureStuck(rowRef.current, e.currentTarget) : null;
    setOpen(next);
    if (!auto) return;
    if (next) closed.delete(path);
    else closed.add(path);
  };

  const retry = (): void => {
    if (kind === "md") void readText();
    else setLoad({ status: "idle" });
  };

  const tag =
    kind === "folder"
      ? dir.status === "ok"
        ? `資料夾 · ${dir.entries.filter((e) => e.type === "file").length} 個檔案`
        : "資料夾"
      : KIND_LABEL[kind];

  const label = name ?? path;
  const line = (
    <>
      <span className={css.path} data-design-path title={path}>
        {label}
      </span>
      <span className={css.tag} data-design-tag>
        {tag}
      </span>
      {outside ? <span className={css.warn}>路徑不在設計稿資料夾</span> : unsupported ? <span className={css.dim}>不支援預覽</span> : null}
    </>
  );

  return (
    <div
      ref={rowRef}
      data-design-row
      data-depth={depth}
      className={depth > 0 ? `${css.row} ${css.nested}` : css.row}
      style={{ "--depth": depth } as CSSProperties}
    >
      {expandable ? (
        <UnstyledButton
          type="button"
          data-design-toggle
          className={`${css.head} ${css.toggle}`}
          aria-expanded={open}
          aria-label={`${open ? "收合" : "展開"} ${label}`}
          onClick={onToggle}
        >
          <Icon of={open ? Expanded : Collapsed} size={16} />
          {line}
        </UnstyledButton>
      ) : (
        <div className={css.head}>{line}</div>
      )}
      {expandable && open ? (
        <div data-design-body className={css.body}>          {kind === "folder" ? (
            dir.status === "ok" ? (
              <div className={css.children}>
                {dir.entries.map((e) => (
                  <Row
                    key={e.name}
                    path={`${path}${e.name}${e.type === "dir" ? "/" : ""}`}
                    name={e.name}
                    depth={depth + 1}
                    getOrigin={getOrigin}
                    closed={closed}
                    // 只認自動打開的資料夾第一層、檔名完全相同的那一個。
                    auto={auto && e.type === "file" && e.name === "README.md"}
                  />
                ))}
              </div>
            ) : (
              <DirStatus load={dir} onRetry={() => void readDir()} />
            )
          ) : null}
          {kind === "html" ? <HtmlBody path={path} origin={origin} /> : null}
          {kind === "image" ? <ImageBody path={path} load={load} onError={() => void probeImage()} onRetry={retry} /> : null}
          {kind === "md" ? <MdBody load={load} onRetry={retry} /> : null}
        </div>
      ) : null}
    </div>
  );
}

function DirStatus({ load, onRetry }: { load: DirLoad; onRetry: () => void }): ReactNode {
  if (load.status === "ok" || load.status === "idle") return null;
  return <Status load={load} onRetry={onRetry} />;
}

function Status({ load, onRetry }: { load: Load; onRetry: () => void }): ReactNode {
  if (load.status === "loading") return <div className={css.skeleton} aria-busy="true" />;
  if (load.status === "missing") return <p className={css.missing}>尚未合併，看不到</p>;
  if (load.status === "failed") {
    return (
      <p className={css.failed}>
        讀取失敗{" "}
        <UnstyledButton type="button" className={css.retry} onClick={onRetry}>
          重試
        </UnstyledButton>
      </p>
    );
  }
  return null;
}

const DESIGN_ROOT = "docs/design/";

function HtmlBody({ path, origin }: { path: string; origin: Origin }): ReactNode {
  const [attempt, setAttempt] = useState(0);
  if (origin.status === "idle") return <div className={css.skeleton} aria-busy="true" />;
  if (origin.status === "none") return <p className={css.dim}>這個環境沒有設計稿預覽</p>;
  // 方案 port 的 /design/ 會自己補 docs/design/，所以這裡只帶它後面那段。
  const rest = path.startsWith(DESIGN_ROOT) ? path.slice(DESIGN_ROOT.length) : path;
  return (
    <div className={css.paper}>
      <iframe key={attempt} className={css.frame} title={path} sandbox="allow-scripts" src={`${origin.origin}/design/${rest}`} />
      <p className={css.dim}>
        在隔離的框裡跑，碰不到控制台本身。框裡寫讀取失敗的話：{" "}
        <UnstyledButton type="button" className={css.retry} onClick={() => setAttempt((n) => n + 1)}>
          重試
        </UnstyledButton>
      </p>
    </div>
  );
}

function ImageBody({ path, load, onError, onRetry }: { path: string; load: Load; onError: () => void; onRetry: () => void }): ReactNode {
  if (load.status === "missing" || load.status === "failed" || load.status === "loading") return <Status load={load} onRetry={onRetry} />;
  const url = fileUrl(path);
  return (
    <div className={css.paper}>
      <ArticleMediaScope>
        <ArticleMedia media={{ kind: "picture", url, name: path.split("/").pop() ?? path }}>
          {(fail) => (
            <img
              className={css.image}
              src={url}
              alt={path}
              onError={() => {
                fail();
                onError();
              }}
            />
          )}
        </ArticleMedia>
      </ArticleMediaScope>
    </div>
  );
}

function MdBody({ load, onRetry }: { load: Load; onRetry: () => void }): ReactNode {
  // 設計稿不是任務文字：它的相對路徑指設計稿資料夾，不能拿任務 PR 的證據圖頂替。
  if (load.status === "ok")
    return (
      <div className={css.paper}>
        <ArticlePullSource pulls={undefined}>
          <Text>{load.text}</Text>
        </ArticlePullSource>
      </div>
    );
  return <Status load={load} onRetry={onRetry} />;
}
