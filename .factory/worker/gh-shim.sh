#!/usr/bin/env bash
# 工人的 gh。container 裡裝成 /usr/local/bin/gh；在本機跑的站，run-worker.sh 把它放在 PATH 最前面。
#
# 兩件事：
#
# 1. 每次叫都重讀 FAC_GH_TOKEN_FILE，再交給真的 gh（腳手架 #261）。
#    GitHub App 的權杖一小時過期，主機那一側的 run-worker.sh 每五分鐘換一次那個檔案。
#    環境變數在 container 起來時就定了，不重讀的話跑超過一小時的工人碰 GitHub 會被拒。
#    沒有那個檔案就照環境變數的 GH_TOKEN，跟以前一樣。
#
# 2. 有 FAC_STATION 的話，留言的第一行加站名註記 `<!-- fac-station: <skill> -->`（腳手架 #311）。
#    控制台照留言當下的標籤推定是哪一站寫的，工人先換標籤再留言，留言就被算進下一站。
#    由這裡加，不靠工人記得，誰先誰後都不影響。
#    只管 issue comment、pr comment、pr review，與 issue close、pr close 的 --comment。
#    `gh api` 直接打的攔不到。註記只用來歸站，不拿來判斷權限 —— 任何人都打得出這一行。

real=${FAC_REAL_GH:-/usr/bin/gh}

if [[ -n ${FAC_GH_TOKEN_FILE:-} && -s $FAC_GH_TOKEN_FILE ]]; then
  GH_TOKEN=$(<"$FAC_GH_TOKEN_FILE")
  export GH_TOKEN
fi

station=${FAC_STATION:-}
[[ $station =~ ^[a-z0-9-]+$ ]] || exec "$real" "$@"
[[ $# -ge 2 ]] || exec "$real" "$@"

# 哪些旗標帶的是內文，哪些帶的是內文檔。pr review 的 -c 是「留言型的 review」，不帶值。
case "$1 $2" in
  "issue comment"|"pr comment") body_flags=" --body -b " file_flags=" --body-file -F " ;;
  "pr review")                  body_flags=" --body -b " file_flags=" --body-file -F " ;;
  "issue close"|"pr close")     body_flags=" --comment -c " file_flags=" " ;;
  *) exec "$real" "$@" ;;
esac

tag="<!-- fac-station: $station -->"
mark() {
  local text=$1
  [[ $text == "$tag"* ]] && { printf '%s' "$text"; return; }
  printf '%s\n%s' "$tag" "$text"
}

tmp=
trap '[[ -z $tmp ]] || rm -f -- "$tmp"' EXIT
args=()
while [[ $# -gt 0 ]]; do
  a=$1
  shift
  flag=${a%%=*}
  if [[ $a == --*=* ]]; then value=${a#*=} inline=1; else value= inline=; fi
  if [[ $body_flags == *" $flag "* ]]; then
    if [[ -z $inline ]]; then
      [[ $# -gt 0 ]] || { args+=("$a"); continue; }
      value=$1
      shift
    fi
    args+=("$flag" "$(mark "$value")")
  elif [[ $file_flags == *" $flag "* ]]; then
    if [[ -z $inline ]]; then
      [[ $# -gt 0 ]] || { args+=("$a"); continue; }
      value=$1
      shift
    fi
    tmp=$(mktemp)
    if [[ $value == - ]]; then text=$(cat; printf x); else text=$(cat -- "$value"; printf x); fi
    text=${text%x}
    mark "$text" > "$tmp"
    args+=("$flag" "$tmp")
  else
    args+=("$a")
  fi
done

# 不用 exec：暫存的內文檔要等 gh 讀完才刪。
"$real" "${args[@]}"
