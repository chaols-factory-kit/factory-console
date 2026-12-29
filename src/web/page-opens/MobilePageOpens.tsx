import { Text } from "@mantine/core";
import type { ReactNode } from "react";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import { fullTime } from "../usage/weekly/format.ts";
import { PAGE_OPENS_NOTE, pageOpensView } from "./model.ts";
import css from "./PageOpens.module.css";
import { PageOpensTable } from "./PageOpensTable.tsx";
import { usePageOpens, type fetchPageOpens } from "./usePageOpens.ts";

// 手機的次數頁：表直接攤開，沒有長條、沒有收起鈕、不另列沒打開過的頁名。
// 打開時讀一次，不重讀，所以沒有「重讀失敗」那一行。展示版到不了這一頁（App 換成「更多」）。
export function MobilePageOpens({ fetcher }: { fetcher?: typeof fetchPageOpens }): ReactNode {
  const { data } = usePageOpens(false, null, fetcher);
  useReadyWhen("page-opens", data !== null);
  const view = data === null ? null : pageOpensView(data);

  return (
    <section aria-labelledby="po-title" className={css.page}>
      <div>
        <h2 className={css.title} id="po-title">
          每一頁被打開幾次
        </h2>
        <Text fz={12} c="dimmed">
          過去 7 天
        </Text>
      </div>
      {view === null ? (
        <div role="status" aria-label="讀取中">
          <Skel shape="pill" w={280} h={14} />
        </div>
      ) : view.state === "failed" ? (
        <Text fz="sm" c="red.6">
          次數讀取失敗
        </Text>
      ) : (
        <>
          {view.state === "none" ? (
            <Text fz="sm">還沒有紀錄</Text>
          ) : (
            <>
              <div className={css.pageConcl}>{view.conclusion}</div>
              <PageOpensTable rows={view.rows} />
              {view.since === null ? null : (
                <Text fz={12} c="dimmed">
                  {fullTime(view.since)} 開始記，還不滿 7 天
                </Text>
              )}
            </>
          )}
          <Text fz={12} c="dimmed">
            {PAGE_OPENS_NOTE}
          </Text>
        </>
      )}
    </section>
  );
}
