#!/usr/bin/env bash
# 工人的 gh。container 裡裝成 /usr/local/bin/gh；在本機跑的站，run-worker.sh 把它放在 PATH 最前面。
#
# 三件事：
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
#
# 3. 驗證站貼證據之前，看每一個連結都有對應的檔案，有一個找不到就不貼（腳手架 #389）。
#    路徑少了 commit 資料夾，圖與錄影全部打不開，而沒有別的步驟會發現。
#    同樣只管經過這裡的留言，`gh api` 直接打的攔不到。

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

# 證據的連結。檔案都在回 0；有找不到的印出來，回 3。
# 只有 3 才擋：檢查自己壞掉的時候照常貼，不要讓驗證站卡在這裡。
target=("$@")
check_evidence() {
  [[ $station == fac-verify ]] || return 0
  local root
  root=$(git rev-parse --show-toplevel 2>/dev/null) || return 0
  printf '%s' "$1" | python3 -c "$EVIDENCE_PY" "$root" "${target[@]:2}"
  [[ $? -ne 3 ]] || exit 1
}
EVIDENCE_PY=$(cat <<'PY'
import re, sys
from pathlib import Path
from urllib.parse import unquote

text = sys.stdin.buffer.read().decode("utf-8", "replace")
text = re.sub(r"\A<!-- fac-station: [^\n]*-->\s*", "", text)
head = re.match(r"## 證據 — ([0-9a-f]{7,40})\b", text)
if not head:
    sys.exit(0)
commit = head[1]
evidence = Path(sys.argv[1]) / ".factory/evidence"
# 編號照 gh 收的寫法：數字或網址。沒給（gh 照分支找）就用 commit 資料夾認。
nums = [m[1] for a in sys.argv[2:] if (m := re.fullmatch(r"(?:https://\S+/(?:pull|issues)/)?(\d+)(?:#\S*)?", a))]
found = sorted(evidence.glob(f"pr-*/{commit}"))
base = evidence / f"pr-{nums[0]}" if nums else found[0].parent if found else evidence / "pr-？"

# 程式碼區塊裡的不是連結。
text = re.sub(r"(?ms)^ *(`{3,}|~{3,}).*?^ *\1", "", text)
text = re.sub(r"`[^`\n]*`", "", text)
links = [a or b for a, b in re.findall(r"\]\(\s*(?:<([^>\n]*)>|([^)\s]+))", text)]


def there(rel):
    if rel.startswith("/") or ".." in rel.split("/"):
        return False
    for r in {rel, unquote(rel)}:
        if (base / r).exists():
            return True
        # 重跑的段落在 run1-retry<N>/，派工等工人結束才併回 run1/。
        # 留言照併回之後的路徑寫，所以這時去 retry 找（腳手架 #398）。
        parts = r.split("/")
        if "run1" in parts:
            i = parts.index("run1")
            run1 = base.joinpath(*parts[:i + 1])
            if any(d.joinpath(*parts[i + 1:]).exists() for d in run1.parent.glob("run1-retry*")):
                return True
    return False


bad = []
for link in dict.fromkeys(links):
    if re.match(r"[A-Za-z][A-Za-z0-9+.-]*:|//|#", link) or there(link):
        continue
    fixed = f"{commit}/{link}"
    bad.append(f"  {link}  →  改成 {fixed}" if there(fixed) else f"  {link}  →  沒有這個檔案")
if bad:
    print(f"沒有貼出去：證據裡有 {len(bad)} 個連結找不到檔案。每一個路徑都以 commit 前七碼那一層開頭，相對於 {base}：", file=sys.stderr)
    print("\n".join(bad), file=sys.stderr)
    print("改好內文再貼一次。檔案真的沒有就拿掉那個連結，寫進「未驗證項目」。", file=sys.stderr)
    sys.exit(3)
PY
)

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
    check_evidence "$value"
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
    check_evidence "$text"
    mark "$text" > "$tmp"
    args+=("$flag" "$tmp")
  else
    args+=("$a")
  fi
done

# 不用 exec：暫存的內文檔要等 gh 讀完才刪。
"$real" "${args[@]}"
