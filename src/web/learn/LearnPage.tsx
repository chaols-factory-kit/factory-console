import { List } from "@mantine/core";
import { useEffect, type ReactNode } from "react";
import { blockHelp } from "virtual:block-help";
import type { Lesson } from "../../shared/model.ts";
import { InlineText } from "../detail/inline-text.tsx";
import { useReadyNow } from "../ready/ReadyRegistry.tsx";

const lessonId = (order: number): string => `lesson-${order}`;

function scrollToLesson(order: number): void {
  document.getElementById(lessonId(order))?.scrollIntoView({ behavior: "smooth", block: "start" });
}

// 前情知識頁。課文在建置時打包進來（virtual:block-help），執行時不發任何請求。
// 課文以 InlineText 當文字節點顯示，不當 HTML。
export function LearnPage({ lesson }: { lesson: string | null }): ReactNode {
  const lessons: Lesson[] = blockHelp.lessons;
  // 這一頁一進來就算完成（design 6.3）。
  useReadyNow();

  // 進來，或 lesson 變了，就捲到那一課。
  useEffect(() => {
    if (lesson === null) return;
    const hit = lessons.find((l) => l.name === lesson);
    if (hit) scrollToLesson(hit.order);
  }, [lessons, lesson]);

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
