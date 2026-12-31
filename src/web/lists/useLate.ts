import { useEffect, useState } from "react";

// 等超過 ms 才回真，不等了馬上回假。讀得快的時候畫面不閃占位塊。規則見 specs/list-loading/design.md 6.2。
export function useLate(waiting: boolean, ms = 300): boolean {
  const [late, setLate] = useState(false);

  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setLate(true), ms);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [waiting, ms]);

  // late 要到下一次重畫才清掉，這裡先擋住。
  return waiting && late;
}
