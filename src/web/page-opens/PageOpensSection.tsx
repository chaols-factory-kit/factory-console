import { Anchor, Text } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { PAGES } from "../../shared/page-opens.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { Skel } from "../skeleton/Skel.tsx";
import { fullTime } from "../usage/weekly/format.ts";
import { PAGE_OPENS_NOTE, pageOpensView } from "./model.ts";
import css from "./PageOpens.module.css";
import { PageOpensTable } from "./PageOpensTable.tsx";
import { usePageOpens, type fetchPageOpens } from "./usePageOpens.ts";

interface Props {
  active: boolean;
  tick: unknown;
  fetcher?: typeof fetchPageOpens;
}

// 用量頁「每週結論」三題下面的那一區。自己讀、自己失敗。展示版整區不畫、不發請求。
export function PageOpensSection(props: Props): ReactNode {
  return SHOWCASE ? null : <Block {...props} />;
}

// 展開狀態由這裡持有，重讀不收起。
function Block({ active, tick, fetcher }: Props): ReactNode {
  const { data, stale } = usePageOpens(active, tick, fetcher);
  useReadyWhen("page-opens", data !== null);
  const [open, setOpen] = useState(false);
  const view = data === null ? null : pageOpensView(data);

  return (
    <section aria-labelledby="po-title" className={css.block}>
      <div className="wk-qlbl" id="po-title">
        每一頁被打開幾次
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
              <div className={css.head}>
                <div className={`wk-concl ${css.concl}`}>{view.conclusion}</div>
                <Anchor component="button" type="button" underline="always" fz={12} c="inherit" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
                  {open ? "收起" : `看全部 ${PAGES.length} 種`}
                </Anchor>
              </div>
              {view.unopened === "" ? null : <Text fz="sm">{view.unopened}</Text>}
              {open ? <PageOpensTable rows={view.rows} bar /> : null}
              {view.since === null ? null : (
                <Text fz={12} c="dimmed">
                  {fullTime(view.since)} 開始記，還不滿 7 天
                </Text>
              )}
            </>
          )}
          {stale ? (
            <Text fz={13} c="dimmed">
              重讀失敗，顯示的是上一次的結果
            </Text>
          ) : null}
          <Text fz={12} c="dimmed">
            {PAGE_OPENS_NOTE}
          </Text>
        </>
      )}
    </section>
  );
}
