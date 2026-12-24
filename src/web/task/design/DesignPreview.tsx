import { UnstyledButton } from "@mantine/core";
import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { designKind, isDesignPath, parseDesignPaths } from "../../../shared/design-paths.ts";
import type { DesignOriginResponse } from "../../../shared/model.ts";
import { Icon } from "../../icons/Icon.tsx";
import { Collapsed, Expanded } from "../../icons/index.ts";
import { Text } from "../../Text.tsx";
import css from "./DesignPreview.module.css";

// 任務內文下面的設計稿區。展開才讀，一列一次。
// （specs/task-design-preview/design.md 6.5）

type Origin = { status: "idle" } | { status: "ok"; origin: string } | { status: "none" };
type Load =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ok"; text: string }
  | { status: "missing" }
  | { status: "failed" };

const KIND_LABEL = { html: "網頁", image: "圖片", md: "文件", link: "連結", folder: "其他", unsupported: "其他" } as const;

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
  if (paths.length === 0) return null;
  return (
    <section data-block="design-preview" className={css.section} aria-label="廠主附的設計稿">
      <h3 className={css.heading}>廠主附的設計稿</h3>
      {paths.map((p) => (
        <Row key={p} path={p} getOrigin={getOrigin} />
      ))}
    </section>
  );
}

function Row({ path, getOrigin }: { path: string; getOrigin: () => Promise<Origin> }): ReactNode {
  const kind = designKind(path);
  const [open, setOpen] = useState(false);
  const [load, setLoad] = useState<Load>({ status: "idle" });
  const [origin, setOrigin] = useState<Origin>({ status: "idle" });
  const started = useRef(false);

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

  if (kind === "link") {
    return (
      <div data-design-row className={css.row}>
        <a className={css.path} data-design-path title={path} href={path} target="_blank" rel="noreferrer noopener">
          {path}
        </a>
        <span className={css.tag}>{KIND_LABEL.link}</span>
      </div>
    );
  }

  const outside = !isDesignPath(path);
  // 資料夾列的畫面是第 2 塊。在那之前資料夾照舊寫「不支援預覽」。
  const unsupported = kind === "unsupported" || kind === "folder";
  const expandable = !outside && !unsupported;

  const onToggle = (): void => {
    const next = !open;
    setOpen(next);
    if (!next || started.current) return;
    started.current = true;
    if (kind === "md") void readText();
    else if (kind === "html") void getOrigin().then(setOrigin);
  };

  const retry = (): void => {
    if (kind === "md") void readText();
    else setLoad({ status: "idle" });
  };

  return (
    <div data-design-row className={css.row}>
      <div className={css.head}>
        {expandable ? (
          <UnstyledButton
            type="button"
            data-design-toggle
            className={css.toggle}
            aria-expanded={open}
            aria-label={open ? "收合" : "展開"}
            onClick={onToggle}
          >
            <Icon of={open ? Expanded : Collapsed} size={16} />
          </UnstyledButton>
        ) : null}
        <span className={css.path} data-design-path title={path}>
          {path}
        </span>
        <span className={css.tag}>{KIND_LABEL[kind]}</span>
        {outside ? <span className={css.warn}>路徑不在設計稿資料夾</span> : unsupported ? <span className={css.dim}>不支援預覽</span> : null}
      </div>
      {expandable && open ? (
        <div data-design-body className={css.body}>
          {kind === "html" ? <HtmlBody path={path} origin={origin} /> : null}
          {kind === "image" ? <ImageBody path={path} load={load} onError={() => void probeImage()} onRetry={retry} /> : null}
          {kind === "md" ? <MdBody load={load} onRetry={retry} /> : null}
        </div>
      ) : null}
    </div>
  );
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
    <>
      <iframe key={attempt} className={css.frame} title={path} sandbox="allow-scripts" src={`${origin.origin}/design/${rest}`} />
      <p className={css.dim}>
        在隔離的框裡跑，碰不到控制台本身。框裡寫讀取失敗的話：{" "}
        <UnstyledButton type="button" className={css.retry} onClick={() => setAttempt((n) => n + 1)}>
          重試
        </UnstyledButton>
      </p>
    </>
  );
}

function ImageBody({ path, load, onError, onRetry }: { path: string; load: Load; onError: () => void; onRetry: () => void }): ReactNode {
  if (load.status === "missing" || load.status === "failed" || load.status === "loading") return <Status load={load} onRetry={onRetry} />;
  return <img className={css.image} src={fileUrl(path)} alt={path} onError={onError} />;
}

function MdBody({ load, onRetry }: { load: Load; onRetry: () => void }): ReactNode {
  if (load.status === "ok") return <Text>{load.text}</Text>;
  return <Status load={load} onRetry={onRetry} />;
}
