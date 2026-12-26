#!/usr/bin/env bash
#
# 起一個工人。**這一份是這座工廠自己的，腳手架不碰它。** 範本只是起始值。
#
# 它存在的理由是「怎麼起一個工人」綁 harness 與機器，而那是會變的東西。
# 派工只負責決定「哪一份 skill、哪一號任務」，怎麼起包在這裡。
#
# 工具權限不在這裡決定 —— 那是架構層的規則，共用的，住在 .factory/tools.json。
# 這支腳本只負責把那張表翻譯成這個 harness 吃得懂的旗標。
#
# 它跟派工之間只有兩個約定，見腳手架 docs/factory.md 5.5.5.6：
#   1. 結束碼：工人失敗就不是零。
#   2. 被擋的動作，一個一行印成「fac-blocked: <動作>」。派工收下來，不靠工人自述。
#
# 用法：.factory/run-worker.sh <skill 名> <任務編號>
# 派工從 .factory/factory.json 的 worker.command 叫它。

set -euo pipefail

[[ $# -eq 2 ]] || { echo "用法：$0 <skill 名> <任務編號>" >&2; exit 1; }
skill=$1
task=$2

here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
tools_file="$here/tools.json"
[[ -f $tools_file ]] || { echo "找不到 $tools_file。那張表定每一站拿得到哪些工具。" >&2; exit 1; }

# 允許清單沒列的就是沒有 —— 對寫入與外部動作成立。對讀取不一定：
# Claude Code 判定為唯讀的指令（例如 ls）不看清單就放行，而哪些算唯讀隨版本變。
# 見腳手架 docs/security.md 3.6.6。查不到那一站就停下來，不要給一個寬鬆的預設值。
#
# 一行一個模式，不要用空白分隔 —— 模式本身含空白與括號，
# 例如 Bash(gh issue:*)。用空白分隔會被 shell 切開，然後整張清單失效。
mapfile -t allowed < <(python3 -c '
import json, sys
table, skill = sys.argv[1], sys.argv[2]
d = json.load(open(table, encoding="utf-8"))
station = d.get("stations", {}).get(skill)
if station is None:
    sys.exit(f"{skill} 不在 tools.json 的清單裡。沒有清單就不給工具。")
for pattern in station["allow"]:
    print(pattern)
' "$tools_file" "$skill")

[[ ${#allowed[@]} -gt 0 ]] || { echo "$skill 的允許清單是空的或查不到。停下來。" >&2; exit 1; }

# 監控站的兩條來源指令，tools.json 管不到，所以在這裡寫死（#268）。
# 只寫這兩條完全一樣的指令，不開 node 整個，也不從 factory.json 動態讀。
# 要加來源就另開任務改這裡，每次都經過廠主確認。
# dist/ 沒建的話指令會失敗，監控站記「沒有來源」。
if [[ $skill == fac-monitor ]]; then
  allowed+=(
    "Bash(node dist/server/monitor-log/cli.js errors)"
    "Bash(node dist/server/monitor-log/cli.js traffic)"
  )
fi

# 不要加 --permission-mode acceptEdits。它會讓工人在工作目錄裡寫任何檔案，
# 不管允許清單有沒有給 Write —— 2026-12-02 實測，只給 Read 的工人照樣寫得出檔案。
# 那等於把 tools.json 整張架空。
#
# --model 與 --effort 七站共用（任務 #2888）。拿掉那一行，工人就回到 claude 自己的預設。
#
# 寫法守則是提示層，四層裡最弱的一層。它讓撞牆少了，擋不住。
# factory-console 加上它之後，148 個動作撞牆約 7 個（腳手架 #27）。
worker=(claude -p "載入 $skill 這份 skill，然後用它處理任務 #$task。

照那份 skill 的硬規則做。它沒寫的事不要做。
做不到的時候停下來回報，不要找替代寫法繞過去。被擋過的動作派工會另外列出來，不用你自述。

要送多行文字上 GitHub 時，先寫進 .factory/tmp/ 底下的檔案，再用 --body-file。

這是無人看守的執行環境。沒列在允許清單上的指令，以及檢查不了的 shell 寫法，都會直接被拒。照下面寫，省下撞牆的那幾輪：
- 一次 Bash 只跑一條簡單指令。不要用管線、&&、;、heredoc、\$( )、{ }、變數。
- 讀檔用 Read。找檔案用 find，找內容用 grep，一次一條。不要用 cat、sed -n、awk、head 拼。
- 建檔用 Write，它會自己建目錄，不要 mkdir。改檔用 Edit，不要 sed -i、mv、python 改檔。
- gh 的 JSON 輸出用 --jq 篩，不要接 python。
- 被擋一次就換成上面的寫法。換了還是被擋，就照 skill 寫的做；skill 沒寫就停下來回報，不要找別的路繞過去。" \
  --allowedTools "${allowed[@]}" \
  --model claude-sonnet-5-6 --effort high \
  --output-format stream-json --verbose --include-partial-messages)

# --include-partial-messages 讓串流多送 message_delta，那裡才有每一次呼叫最後的輸出 token。
# 串流因此變大很多（一個字一個事件），但 stream-view.py 只留 turn，紀錄檔不變大（腳手架 #91）。

# 每一輪的動作存一份，在 .factory/runs/。不進版本控制。推理文字丟掉，動作留著。
# 工人結束之後由這裡包在外面轉成 OpenTelemetry 的 span，不靠工人自己記得寫（腳手架 #39）。
# 轉換是共用的 .factory/trace.py，格式才不會每座工廠各一份。.factory/runs/ 留著當原料。
root=$(cd -- "$here/.." && pwd)
# worktree 的 .git 指回主 repo 的 .git。紀錄要寫在主 repo，因為 worktree 跑完就被派工移除。
main_root=$(cd -- "$(git -C "$root" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)
mkdir -p "$main_root/.factory/runs"
run_log="$main_root/.factory/runs/$(date +%Y%m%d-%H%M%S)-${skill}-${task}.jsonl"
# 先留一個空的 .log，工人還沒印任何東西就被砍的那一輪也有檔案。建不成只印警告。
if ! : > "${run_log%.jsonl}.log"; then
  echo "警告：沒建成 ${run_log%.jsonl}.log" >&2
fi
commit_start=$(git -C "$root" rev-parse HEAD 2>/dev/null || true)

# 驗證站只准在派工開的那個 worktree 裡起：它停在 PR 分支的 head。直接起的話工人站在預設分支上，
# 照 fac-verify 3.1 什麼都不錄，白跑一輪（腳手架 #69）。這裡先擋，不花一輪工人。
if [[ $skill == fac-verify ]]; then
  pr_head=$(git -C "$root" rev-parse --verify --quiet "origin/task/$task" || true)
  if [[ $root == "$main_root" || -z $pr_head || $commit_start != "$pr_head" ]]; then
    echo "fac-verify 要在派工開的 worktree 裡跑，停在 origin/task/$task 的 head。現在在 $root 的 ${commit_start:0:7}。" >&2
    echo "用 .factory/dispatch.py run 派它，不要直接叫 run-worker.sh。" >&2
    exit 1
  fi
fi

# 用主 repo 的 trace.py，不用 worktree 裡那一份：worktree 是工人寫的分支，
# 它改過的程式不該在工人結束之後、在廠主的機器上、在 container 外面跑。
# 寫不成只印警告。動作紀錄寫不成不該讓一輪工作變成失敗。
finish() {
  python3 "$main_root/.factory/trace.py" "$run_log" --root "$main_root" \
    --skill "$skill" --task "$task" --exit "$1" \
    --commit-start "$commit_start" --commit-end "$(git -C "$root" rev-parse HEAD 2>/dev/null || true)" \
    || echo "警告：動作紀錄沒轉成 span" >&2
  exit "$1"
}

# 哪幾站跑在 container 裡，看 factory.json 的 worker.container.skills。
# 不在清單上的在本機跑。範本預設一站都不列。
image=$(python3 -c '
import json, sys
c = (json.load(open(sys.argv[1], encoding="utf-8")).get("worker") or {}).get("container") or {}
print(c.get("image", "") if sys.argv[2] in c.get("skills", []) else "")
' "$here/factory.json" "$skill")

# 留言第一行的站名註記由 worker/gh-shim.sh 加，不靠工人記得（腳手架 #311）。
# 在本機跑的站，把它放在 PATH 最前面。用主 repo 那一份：worktree 是工人寫的分支。
export FAC_STATION=$skill

if [[ -z $image ]]; then
  echo "動作紀錄：$run_log" >&2
  if real_gh=$(command -v gh) && [[ -x $main_root/.factory/worker/gh-shim.sh ]]; then
    shim_dir=$(mktemp -d)
    ln -s "$main_root/.factory/worker/gh-shim.sh" "$shim_dir/gh"
    export FAC_REAL_GH=$real_gh PATH="$shim_dir:$PATH"
    trap 'rm -rf -- "$shim_dir"' EXIT
  fi
  # < /dev/null：工人不讀 stdin。不然它會吃掉呼叫端後面的輸入。
  set +e
  "${worker[@]}" < /dev/null | python3 "$here/worker/stream-view.py" "$run_log"
  st=("${PIPESTATUS[@]}")
  set -e
  # 工人自己掛了就用它的結束碼；不然用 stream-view 的（結果是錯誤就非零）。
  (( st[0] != 0 )) && finish "${st[0]}"
  finish "${st[1]}"
fi

# ── container ──
#
# 工人看得到的只有：這座工廠的目錄、worktree 的目錄、兩把權杖。
# 廠主的家目錄、~/.config/gh、~/.ssh、~/.claude 都不掛進去。
#
# 權杖放在 repo 外面，讀檔送進去，不寫進指令列。
token_dir=${FAC_TOKEN_DIR:-$HOME/.config/factory}
[[ -s $token_dir/claude-oauth-token ]] || {
  echo "找不到 $token_dir/claude-oauth-token。先跑 claude setup-token，把印出來的權杖存進那個檔案（chmod 600）。" >&2
  exit 1
}
# GitHub 的身分：設了 GitHub App 就用 App 換的短效權杖，作者是 <app>[bot]（腳手架 #261）。
# 沒設（app-token.py exit 2）才用下面的 gh-token。設了卻換不到就不起工人：
# 退回廠主的權杖，工人做的事就會看起來像廠主親手做的。
app_status=0
gh_token=$(python3 "$main_root/.factory/app-token.py" "$main_root" 2>/dev/null) || app_status=$?
if (( app_status == 0 )); then
  IFS=$'\t' read -r bot_name bot_email < <(python3 "$main_root/.factory/app-token.py" "$main_root" --identity) || {
    echo "設了 GitHub App，卻讀不到它的 bot 帳號。不起工人。" >&2
    exit 1
  }
elif (( app_status != 2 )); then
  echo "設了 GitHub App，卻換不到權杖。跑 python3 .factory/app-token.py 看原因。不起工人。" >&2
  exit 1
elif [[ -s $token_dir/gh-token ]]; then
  gh_token=$(<"$token_dir/gh-token")
else
  echo "警告：沒有 $token_dir/gh-token，暫時借用 gh auth token。那把權杖碰得到你所有的 repo，換成只開這個 repo 的 fine-grained token。" >&2
  gh_token=$(gh auth token)
fi

# 主 repo 在裡面一定要是同一個絕對路徑，worktree 的 .git 才指得回去。
paths=(--path "$main_root")
[[ $root == "$main_root" ]] || paths+=(--path "$root")

name="fac-${skill}-${task}-$(date +%H%M%S)"
echo "動作紀錄：$run_log" >&2

export GH_TOKEN=$gh_token
CLAUDE_CODE_OAUTH_TOKEN=$(<"$token_dir/claude-oauth-token")
export CLAUDE_CODE_OAUTH_TOKEN
GIT_AUTHOR_NAME=${bot_name:-$(git -C "$root" config user.name)}
GIT_AUTHOR_EMAIL=${bot_email:-$(git -C "$root" config user.email)}
export GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL
export GIT_COMMITTER_NAME=$GIT_AUTHOR_NAME GIT_COMMITTER_EMAIL=$GIT_AUTHOR_EMAIL

# App 的權杖一小時過期，工人可能跑得更久（腳手架 #261）。權杖寫進一個只有這個 container 掛得到的檔案，
# 主機這一側每五分鐘換一次；container 裡的 gh 每次叫都重讀它（worker/gh-shim.sh）。
# 私鑰留在主機上，進去的只有換好的權杖。
gh_dir=$(mktemp -d)
printf '%s' "$gh_token" > "$gh_dir/gh-token"
refresher=
if [[ -n ${bot_name:-} ]]; then
  ( while sleep 300; do
      python3 "$main_root/.factory/app-token.py" "$main_root" > "$gh_dir/gh-token.new" 2>/dev/null \
        && mv "$gh_dir/gh-token.new" "$gh_dir/gh-token"
    done ) &
  refresher=$!
fi
paths+=(--read-only "$gh_dir" /run/fac-gh)

# 怎麼起由共用的 sandbox.py 決定，用哪一種看 factory.json 的 worker.container.sandbox。這裡不直接叫 docker。
# 用主 repo 那一份，理由跟 trace.py 一樣：worktree 是工人寫的分支。
# 標籤不能改：派工被砍掉之後靠它們認工人還在不在。
# 不用 exec：container 結束之後還要轉 span。
set +e
python3 "$main_root/.factory/sandbox.py" run --name "$name" --image "$image" --cwd "$PWD" \
  --label fac.skill="$skill" --label fac.task="$task" \
  "${paths[@]}" \
  --env GH_TOKEN --env FAC_STATION --env FAC_GH_TOKEN_FILE=/run/fac-gh/gh-token --env CLAUDE_CODE_OAUTH_TOKEN --env FAC_RUN_LOG="$run_log" \
  --env GIT_AUTHOR_NAME --env GIT_AUTHOR_EMAIL --env GIT_COMMITTER_NAME --env GIT_COMMITTER_EMAIL \
  -- "${worker[@]}" < /dev/null
status=$?
set -e
[[ -n $refresher ]] && kill "$refresher" 2>/dev/null
rm -rf "$gh_dir"
finish "$status"
