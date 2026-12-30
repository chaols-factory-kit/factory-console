import { TextInput } from "@mantine/core";
import type { ReactNode } from "react";
import classes from "./lists.module.css";

// 搜尋列：自己占一整列。框裡的字同時是它的名稱。
export function SearchBox({ value, placeholder, onChange }: { value: string; placeholder: string; onChange: (text: string) => void }): ReactNode {
  return (
    <TextInput
      type="search"
      classNames={{ root: classes.search, input: classes.field }}
      radius={8}
      aria-label={placeholder}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.currentTarget.value)}
    />
  );
}
