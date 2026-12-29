import { Table } from "@mantine/core";
import type { ReactNode } from "react";
import type { PageOpensRow } from "./model.ts";
import css from "./PageOpens.module.css";

// 那一種裝置沒有這一頁寫淡色的「—」，0 次照寫 0。
function Count({ value }: { value: number | null }): ReactNode {
  return <Table.Td className={value === null ? css.none : css.num}>{value ?? "—"}</Table.Td>;
}

// 每一種頁一列。用量頁那一區帶長條，手機次數頁不帶。
export function PageOpensTable({ rows, bar = false }: { rows: readonly PageOpensRow[]; bar?: boolean }): ReactNode {
  return (
    <Table className={css.table} fz={13} withRowBorders={false} horizontalSpacing={0}>
      <Table.Thead>
        <Table.Tr>
          <Table.Th scope="col">頁</Table.Th>
          {bar ? <Table.Th aria-hidden="true" /> : null}
          <Table.Th scope="col" className={css.num}>
            電腦
          </Table.Th>
          <Table.Th scope="col" className={css.num}>
            手機
          </Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows.map((r) => (
          <Table.Tr key={r.kind}>
            <Table.Td>{r.label}</Table.Td>
            {bar ? (
              <Table.Td className={css.barCell} aria-hidden="true">
                <div className={css.bar}>
                  <i style={{ width: `${r.bar * 100}%` }} />
                </div>
              </Table.Td>
            ) : null}
            <Count value={r.desktop} />
            <Count value={r.mobile} />
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}
