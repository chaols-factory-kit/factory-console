import { List } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import type { BlockHelpResponse, Lesson } from "../../shared/model.ts";
import { InlineText } from "../detail/inline-text.tsx";
import { useReadyNow } from "../ready/ReadyRegistry.tsx";
import { Skel } from "../skeleton/Skel.tsx";

type State = { phase: "loading" } | { phase: "error"; reason: string } | { phase: "ok"; lessons: Lesson[] };

const lessonId = (order: number): string => `lesson-${order}`;

function scrollToLesson(order: number): void {
  document.getElementById(lessonId(order))?.scrollIntoView({ behavior: "smooth", block: "start" });
}

// 前情知識頁。內容全由 /api/block-help 來，前端不放課文。
// 課文以 InlineText 當文字節點顯示，不當 HTML。
export function LearnPage({ lesson }: { lesson: string | null }): ReactNode {
  const [state, setState] = useState<State>({ phase: "loading" });
  // 這一頁一進來就算完成（design 6.3）。
  useReadyNow();
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/block-help");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as BlockHelpResponse;
        if (!alive) return;
        setState(body.status === "ok" ? { phase: "ok", lessons: body.lessons } : { phase: "error", reason: body.reason });
      } catch (e) {
        if (alive) setState({ phase: "error", reason: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // 載入完成，或 lesson 變了，就捲到那一課。
  useEffect(() => {
    if (state.phase !== "ok" || lesson === null) return;
    const hit = state.lessons.find((l) => l.name === lesson);
    if (hit) scrollToLesson(hit.order);
  }, [state, lesson]);

  if (state.phase === "loading")
    return (
      <div role="status" aria-label="讀取中">
        <Skel h={16} w="60%" />
      </div>
    );
  if (state.phase === "error") return <p role="alert">讀不到說明：{state.reason}</p>;
  const { lessons } = state;
  if (lessons.length === 0) return <p>沒有前情知識</p>;
  return (
    <div className="learn-page">
      <h2>前情知識</h2>
      <nav aria-label="目錄">
        <List type="ordered" listStyleType="none" className="learn-toc">
          {lessons.map((l) => (
            <List.Item key={l.order}>
              <a
                href={`#${lessonId(l.order)}`}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToLesson(l.order);
                }}
              >
                {l.order}. {l.name}
              </a>
            </List.Item>
          ))}
        </List>
      </nav>
      {lessons.map((l, i) => {
        const next = lessons[i + 1];
        return (
          <section key={l.order} id={lessonId(l.order)} className="learn-lesson">
            <h2>
              {l.order}. {l.name}
            </h2>
            {l.body === null ? (
              <p>
                <InlineText text="`CONTEXT.md` 找不到這個名詞" />
              </p>
            ) : (
              l.body.split(/\n{2,}/).map((para, n) => (
                <p key={n}>
                  <InlineText text={para} />
                </p>
              ))
            )}
            {next === undefined ? null : (
              <p>
                <a
                  href={`#${lessonId(next.order)}`}
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToLesson(next.order);
                  }}
                >
                  下一課：{next.name}
                </a>
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
