import { UnstyledButton, useMantineColorScheme, type MantineColorScheme } from "@mantine/core";
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { ThemeAuto, ThemeDark, ThemeLight, type IconComponent } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";

const OPTIONS: { value: MantineColorScheme; label: string; icon: IconComponent }[] = [
  { value: "light", label: "亮", icon: ThemeLight },
  { value: "dark", label: "暗", icon: ThemeDark },
  { value: "auto", label: "跟著系統", icon: ThemeAuto },
];

// 亮、暗、跟著系統三選項 switch：radiogroup 包三個 radio，只畫 icon。
// 選了立刻改色彩（經 Providers 的 colorSchemeManager 寫 localStorage），不送事件。
export function ThemeSwitch(): ReactNode {
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const group = useRef<HTMLDivElement>(null);

  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    const at = Math.max(
      0,
      OPTIONS.findIndex((o) => o.value === colorScheme),
    );
    const next = OPTIONS[(at + step + OPTIONS.length) % OPTIONS.length]!;
    setColorScheme(next.value);
    group.current?.querySelectorAll<HTMLElement>('[role="radio"]')[OPTIONS.indexOf(next)]?.focus();
  };

  return (
    <div className="theme-switch" role="radiogroup" aria-label="外觀" ref={group} onKeyDown={onKey}>
      {OPTIONS.map((o) => (
        <UnstyledButton
          key={o.value}
          type="button"
          className="theme-switch-item"
          role="radio"
          aria-checked={colorScheme === o.value}
          aria-label={o.label}
          tabIndex={colorScheme === o.value ? 0 : -1}
          onClick={() => setColorScheme(o.value)}
        >
          <Icon of={o.icon} size={18} />
        </UnstyledButton>
      ))}
    </div>
  );
}
