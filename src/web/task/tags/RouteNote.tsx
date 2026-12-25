import type { ReactNode } from "react";
import { SEVERITY } from "../../../shared/severity.ts";
import { BoxIcon } from "../../icons/index.ts";
import { Text } from "../../Text.tsx";
import { Chip } from "../Chip.tsx";
import { chipKind } from "../chipKind.ts";
import { KindTag } from "./KindTag.tsx";
import { RouteTag } from "./RouteTag.tsx";
import { SeverityTag } from "./SeverityTag.tsx";
import { splitRouteNote, type NoteRow } from "./routeNote.ts";

// 分辨站的路線說明：第一行等級與類型，第二行路線與理由。其他的字照原樣交給 Text。
// 等級那一組、類型那一組各自不拆行；放不下時類型整組換到下一行。
function Row({ row }: { row: NoteRow }): ReactNode {
  if (row.type === "text") return <Text taskLinks>{row.text}</Text>;
  if (row.type === "route") {
    return (
      <div className="route-note-row" data-part="route-line">
        <span className="tag-group">
          路線：<RouteTag tag={row.tag} />
        </span>
        {row.waiting ? (
          <span className="tag-group">
            <Chip icon={BoxIcon.待裁決} kind={chipKind("待裁決")}>待裁決</Chip>
          </span>
        ) : null}
        {row.rest === "" ? null : <span>{row.rest}</span>}
      </div>
    );
  }
  return (
    <div className="route-note-row" data-part="tags-line">
      {row.level === null ? null : (
        <span className="tag-group" data-part="level-group">
          等級：
          {"level" in row.level ? (
            <SeverityTag severity={{ level: row.level.level, labels: [SEVERITY[row.level.level].label], conflict: false }} />
          ) : (
            row.level.raw
          )}
        </span>
      )}
      {row.kind === null ? null : (
        <span className="tag-group" data-part="kind-group">
          類型：
          {"tag" in row.kind ? <KindTag tag={row.kind.tag} note={row.kind.note} /> : row.kind.raw}
        </span>
      )}
      {row.extra.map((e, i) => (
        <span key={i}>{e}</span>
      ))}
    </div>
  );
}

export function RouteNote({ body }: { body: string }): ReactNode {
  return (
    <>
      {splitRouteNote(body).map((row, i) => (
        <Row key={i} row={row} />
      ))}
    </>
  );
}
