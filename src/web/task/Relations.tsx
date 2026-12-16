import { Card, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { Heading } from "../heading/Heading.tsx";
import { Blocked } from "../relations/Blocked.tsx";
import { Children } from "../relations/Children.tsx";
import { MentionedBy } from "../relations/MentionedBy.tsx";
import { ParentLink } from "../relations/ParentLink.tsx";
import { RelationNotice } from "../relations/RelationNotice.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";

// 相關任務：父子關係、先後關係與被提到。沒有按鈕。
export function Relations({
  relation,
  relations,
  tasks,
}: {
  relation: RelationView | undefined;
  relations: RelationsState | undefined;
  tasks: Task[];
}): ReactNode {
  return (
    <section data-block="relations" aria-label="相關">
      <Heading title="相關" sub="父子關係、先後關係與被提到" help="相關" />
      <Card withBorder className="relations">
        {relation === undefined ? (
          <MText>關係還沒讀</MText>
        ) : (
          <>
            <RelationNotice relation={relation} />
            {relation.status === "ok" ? (
              <>
                <ParentLink parent={relation.parent} />
                <Blocked blockedBy={relation.blocked_by} tasks={tasks} {...(relations ? { relations } : {})} />
                <Children children={relation.children} tasks={tasks} />
                <MentionedBy mentionedBy={relation.mentioned_by} />
              </>
            ) : null}
          </>
        )}
      </Card>
    </section>
  );
}
