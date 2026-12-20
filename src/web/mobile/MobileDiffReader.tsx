import { Button } from "@mantine/core";
import type { ReactNode } from "react";
import type { PullRequest } from "../../shared/model.ts";
import { Skel } from "../skeleton/Skel.tsx";
import type { DiffFile } from "./diffFiles.ts";
import type { PullReads } from "./useDiffReads.ts";

// 一個 PR 的檔案清單與展開的 diff。純畫面：每一行都是文字節點，不當 HTML 解析。
const SIGN: Record<string, string> = { add: "+", del: "−" };

function FileRow({ file, reads }: { file: DiffFile; reads: PullReads }): ReactNode {
  const done = reads.read(file.path);
  return (
    <details className="m-diff-file">
      <summary>
        <span>{file.path}</span>
        <span className={`m-diff-state m-diff-state-${done ? "read" : "unread"}`}>{done ? "已讀" : "未讀"}</span>
      </summary>
      {file.readable ? (
        <pre className="m-diff-lines">
          {file.lines.map((l, i) => (
            <span key={i} className={`m-diff-line m-diff-line-${l.kind}`}>
              {l.kind === "add" || l.kind === "del" ? `${SIGN[l.kind]}${l.text.slice(1)}` : l.text}
            </span>
          ))}
        </pre>
      ) : (
        <p>這個檔案沒有可讀的文字</p>
      )}
      <Button type="button" variant="default" disabled={reads.headChanged} onClick={() => reads.toggle(file.path)}>
        {done ? "改回未讀" : "標成讀過"}
      </Button>
    </details>
  );
}

export function MobileDiffReader({ pull, reads, repo }: { pull: PullRequest; reads: PullReads; repo: string }): ReactNode {
  const { state } = reads;
  if (state.state === "idle" || state.state === "loading") {
    return (
      <div className="m-diff" role="status" aria-label="讀取中">
        <Skel shape="pill" w="100%" h="1em" />
        <Skel shape="pill" w="80%" h="1em" />
      </div>
    );
  }
  if (state.state === "fail") {
    return (
      <div className="m-diff" role="alert">
        <p>讀取失敗：{state.reason}</p>
        {repo === "" ? null : (
          <a href={`https://github.com/${repo}/pull/${pull.number}/files`} target="_blank" rel="noopener noreferrer">
            在 GitHub 看改動檔案
          </a>
        )}
      </div>
    );
  }
  const total = state.files.length;
  if (total === 0) {
    return (
      <div className="m-diff">
        <p>沒有改動的檔案</p>
      </div>
    );
  }
  return (
    <div className="m-diff">
      <p className="m-diff-progress">
        已讀 {total - (reads.unread ?? total)}／共 {total}
      </p>
      {reads.headChanged ? <p role="alert">PR 有新的 commit，要重讀。請重新整理</p> : null}
      {state.files.map((f) => (
        <FileRow key={f.path} file={f} reads={reads} />
      ))}
    </div>
  );
}
