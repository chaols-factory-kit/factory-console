#!/usr/bin/env bash
# container 裡起工人之前的兩件事：讓 git 用 GH_TOKEN 推，然後起工人。
# 工人的輸出經過 stream-view，docker logs 看得到每一步，動作存進 FAC_RUN_LOG。
set -euo pipefail
[[ -n ${GH_TOKEN:-} ]] || { echo "container：沒有 GH_TOKEN" >&2; exit 1; }
[[ -n ${CLAUDE_CODE_OAUTH_TOKEN:-} ]] || { echo "container：沒有 CLAUDE_CODE_OAUTH_TOKEN" >&2; exit 1; }
gh auth setup-git >/dev/null
# setup-git 寫的是真的 gh 的路徑。改成 gh-shim，git 推的時候才拿得到換新的權杖（腳手架 #261）。
git config --global --replace-all credential.https://github.com.helper '!/usr/local/bin/gh auth git-credential' '^!'
"$@" | python3 /usr/local/bin/fac-stream-view "${FAC_RUN_LOG:-}"
