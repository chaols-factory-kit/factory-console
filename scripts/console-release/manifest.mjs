// 寫那座工廠 .factory/manifest.json 的 console.version。見 specs/console-release/design.md 6.2。
// 只動這一欄。原本就有 console.version 時直接換掉那一段文字，其餘位元組不變。
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const VERSION_RE = /^\d+\.\d+\.\d+$/;

// 回 { start, end }：text 裡 key 這個字串對應的 `{...}` 的範圍（含大括號）。只找最上層。
function topLevelObjectRange(text, key) {
  let depth = 0;
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (c === "\\") i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      if (depth === 1) {
        const m = new RegExp(`^"${key}"\\s*:\\s*\\{`).exec(text.slice(i));
        if (m) {
          const start = i + m[0].length - 1;
          let d = 0;
          let s = false;
          for (let j = start; j < text.length; j++) {
            const ch = text[j];
            if (s) {
              if (ch === "\\") j++;
              else if (ch === '"') s = false;
            } else if (ch === '"') s = true;
            else if (ch === "{") d++;
            else if (ch === "}" && --d === 0) return { start, end: j + 1 };
          }
        }
      }
      inStr = true;
    } else if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") depth--;
  }
  return null;
}

export function writeManifestVersion(factoryPath, version) {
  if (!VERSION_RE.test(String(version))) throw new Error(`版本格式不對：${version}`);
  const file = join(factoryPath, ".factory", "manifest.json");
  if (!existsSync(file)) throw new Error(`沒有 .factory/manifest.json：${file}。不替那座工廠建。`);
  const text = readFileSync(file, "utf8");
  const data = JSON.parse(text); // 壞的就丟錯，不改檔

  const range = data.console && typeof data.console === "object" ? topLevelObjectRange(text, "console") : null;
  if (range && typeof data.console.version === "string") {
    const body = text.slice(range.start, range.end);
    const replaced = body.replace(/("version"\s*:\s*)"[^"]*"/, `$1${JSON.stringify(version)}`);
    if (replaced !== body) {
      writeFileSync(file, text.slice(0, range.start) + replaced + text.slice(range.end));
      return;
    }
  }
  // 沒有 console.version：重新輸出。其餘欄位的值原樣保留。
  data.console = { ...(typeof data.console === "object" && data.console ? data.console : {}), version };
  writeFileSync(file, JSON.stringify(data, null, 2) + (text.endsWith("\n") ? "\n" : ""));
}
