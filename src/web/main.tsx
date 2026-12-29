import "@mantine/core/styles.css";
import "@xyflow/react/dist/style.css";
import "@fontsource/space-grotesk/latin-600.css";
import "./styles.css";
import "./mobile/mobile.css";
import "./updatelog/updatelog.css";
import "./hover.css";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { sendPageOpen } from "./page-opens/record.ts";
import { Providers } from "./Providers.tsx";
import { installSeedTasks } from "./seedTasks.ts";
import { Trial } from "./Trial.tsx";

// #trial 是 U1 試跑用的暫時入口，U3 換版面時拿掉。
const trial = window.location.hash === "#trial";

// 展示版：先裝 shim（fetch 只回快照），再渲染。旗標沒開時整段被樹搖掉，不進建置輸出。
async function start(): Promise<void> {
  // 這裡直接寫比較式，不用 SHOWCASE：建置時才能折成字面值，把動態載入的 shim 整段拿掉。
  if (import.meta.env.VITE_SHOWCASE === "1") {
    const { installShim } = await import("./showcase/shim.ts");
    await installShim();
  } else {
    // 展示版讀快照，挑不了，所以只在這一邊裝。
    installSeedTasks();
  }
  createRoot(document.getElementById("root")!).render(
    <Providers>{trial ? <Trial /> : <App recordOpen={sendPageOpen} />}</Providers>,
  );
}

void start();
