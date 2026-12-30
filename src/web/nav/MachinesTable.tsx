import { Progress, Table } from "@mantine/core";
import type { ReactNode } from "react";
import { MachineName } from "../machines/MachineName.tsx";
import { addressText, useAddresses } from "../machines/useAddresses.ts";
import { Skel } from "../skeleton/Skel.tsx";
import styles from "./MachinesTable.module.css";
import { MACHINE_COLUMNS, type MachineCell, type MachineLine, type Tone } from "./usageMenuModel.ts";

export const TONE_COLOR: Record<Tone, string> = { normal: "blue", warn: "yellow", full: "red", stale: "orange" };

function Cell({ cell, label }: { cell: MachineCell; label: string }): ReactNode {
  if (cell.pending) return <Skel shape="pill" w="100%" h={12} />;
  const tone = cell.failed ? "usage-failed" : cell.tone === "stale" ? "usage-stale" : "";
  return (
    <>
      <div className={`${styles["value"] ?? ""} ${tone}`} title={cell.tip === "" ? undefined : cell.tip}>
        {cell.text}
      </div>
      {cell.pct === null ? null : <Progress size={4} value={cell.pct} color={TONE_COLOR[cell.tone]} aria-label={label} />}
    </>
  );
}

// 「機器」那一區的表：一台一列，欄是工人、CPU、記憶體。電腦與手機共用。
// 只在選單開著時掛載，所以位址是開一次讀一次。展示版沒有位址那一行。
export function MachinesTable({ lines }: { lines: MachineLine[] }): ReactNode {
  const addresses = useAddresses(true);
  const addressed = addresses === "withheld" ? "" : (styles["addressed"] ?? "");
  return (
    <Table className={`${styles["table"] ?? ""} ${addressed}`} layout="fixed" withRowBorders={false} fz={13} mt={4}>
      <Table.Thead>
        <Table.Tr>
          <Table.Th />
          {MACHINE_COLUMNS.map((c) => (
            <Table.Th key={c} scope="col">
              {c}
            </Table.Th>
          ))}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {lines.map((l) => (
          <Table.Tr key={l.key} data-machine={l.key}>
            <Table.Th scope="row">
              <MachineName label={l.label} address={addressText(addresses, l.key)} />
            </Table.Th>
            {l.whole ? (
              <Table.Td colSpan={MACHINE_COLUMNS.length} className={l.whole.kind === "loading" ? styles["wait"] : "usage-failed"}>
                {l.whole.text}
              </Table.Td>
            ) : (
              l.cells.map((cell, i) => (
                <Table.Td key={MACHINE_COLUMNS[i]}>
                  <Cell cell={cell} label={`${l.label} ${MACHINE_COLUMNS[i]} 已使用`} />
                </Table.Td>
              ))
            )}
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}
