// 產生 systemd user 服務檔。見 specs/console-release/design.md 6.4。
// 不寫 User=、不寫密鑰。在家目錄底下的路徑寫成 %h，檔案裡不出現家目錄與使用者名稱。

export function unitName(id) {
  return `factory-console-${id}.service`;
}

function portable(path, home) {
  if (home && (path === home || path.startsWith(`${home}/`))) return `%h${path.slice(home.length)}`;
  return path;
}

export function renderUnit({ id, root, nodePath, home }) {
  const r = portable(root, home);
  const node = portable(nodePath, home);
  return [
    "[Unit]",
    `Description=factory-console (${id})`,
    "",
    "[Service]",
    `WorkingDirectory=${r}/current`,
    `Environment=CONSOLE_CONFIG=${r}/console.config.json`,
    `ExecStart=${node} dist/server/main.js`,
    "Restart=on-failure",
    "",
    "[Install]",
    "WantedBy=default.target",
    "",
  ].join("\n");
}
