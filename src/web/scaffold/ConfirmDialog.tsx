import { Button, Modal } from "@mantine/core";
import type { ReactNode } from "react";
import type { ScaffoldChange, ScaffoldChecks } from "../../shared/scaffold-diff.ts";
import { useBackCloses } from "../overlayHistory.ts";
import { ChangeDetail } from "./ChangeDetail.tsx";
import styles from "./ScaffoldDiffPage.module.css";
import { releasedText, UNKNOWN_GATES } from "./words.ts";

// 確認升級：列每一個放鬆（或分不出）的項目、放掉的格、改前改後。「我了解」才送出。
// 手機的返回鍵只關視窗。
export function ConfirmDialog({
  checks,
  changes,
  mobile,
  onConfirm,
  onCancel,
}: {
  checks: ScaffoldChecks["gates"];
  changes: ScaffoldChange[];
  mobile: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}): ReactNode {
  useBackCloses(true, onCancel, mobile);
  const items = [
    ...checks.looser.map((l) => ({ title: l.title, gates: releasedText(l) })),
    ...checks.unknown.map((title) => ({ title, gates: UNKNOWN_GATES })),
  ];
  return (
    <Modal opened onClose={onCancel} title="確認升級" centered size="lg" transitionProps={{ duration: 0 }} closeButtonProps={{ "aria-label": "關閉" }}>
      <div className={styles.dialog}>
        <p className={styles.lead}>這幾項會讓關卡變鬆，或沒有說明分不出來。</p>
        {items.map((item, i) => (
          <section key={i} className={styles.released}>
            <b className={styles.name}>{item.title}</b>
            <p className={styles.gates}>{item.gates}</p>
            <ChangeDetail change={changes.find((c) => c.title === item.title)} />
          </section>
        ))}
        <div className={styles.buttons}>
          <Button variant="default" onClick={onCancel}>
            取消
          </Button>
          <Button color="violet" onClick={onConfirm}>
            我了解
          </Button>
        </div>
      </div>
    </Modal>
  );
}
