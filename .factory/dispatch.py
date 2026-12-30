#!/usr/bin/env python3
"""派工。讀標籤，決定下一個工人是誰。

這支程式是派工表唯一的機器可讀副本。表本身的規格在
腳手架的 docs/factory.md 5.5。改這裡要連那裡一起改。

這一份由腳手架維護。不要改 —— 改了升級會停下來回報。
要改走外迴圈：產出一個對腳手架的 PR。

它預設只印出「會派什麼」，不真的起工人。要真的派工用 run。
起工人的指令讀 .factory/factory.json 的 worker.command。
FAC_WORKER_CMD 有給的話蓋過它，沒給不用給。

用法：
    dispatch.py table                  印出派工表。不需要 GitHub
    dispatch.py plan   [<工廠目錄>]    問 GitHub，印出會派什麼
    dispatch.py run    [<工廠目錄>]    真的派

    plan 與 run 都可以加 --only <任務編號>：只看那一筆。
    廠主在對話裡點名「跑某一站」時用它，不要手動照抄派工的步驟（腳手架 #86）。
    那一筆該派哪一站、等不等核准、派過了沒，照舊由派工判，不是由點名的人判。
"""

import collections
import fcntl
import hashlib
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.parse
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from datetime import datetime, timedelta, timezone
from pathlib import Path

# 執行層那一份（腳手架 #281）。工廠裡它在旁邊，腳手架裡它在 template/.factory/。
# 不寫 .pyc：.factory/ 進版本控制，多一個 __pycache__ 工作目錄就不乾淨。
sys.dont_write_bytecode = True
_here = Path(__file__).resolve().parent
sys.path.insert(0, str(_here if (_here / "sandbox.py").is_file() else _here.parent / "template" / ".factory"))
try:
    import sandbox  # noqa: E402
except ModuleNotFoundError:
    # 控制台單獨載入這一份讀 DISPATCH，旁邊不一定有它。載入得了，但不派。
    sandbox = None
try:
    import remote  # noqa: E402
except ModuleNotFoundError:
    remote = None

# 標籤 → 載入哪一份 skill。None 表示刻意不派工。
DISPATCH = {
    # 沒有標籤的任務直接給分辨站（腳手架 #268）。fac-intake 只剩「怎麼開任務」的寫法，不派工人。
    None: ("fac-triage", "任務身上還沒有 fac- 標籤，task/<編號> 也沒有 PR"),
    "fac-triage": ("fac-triage", ""),
    "fac-needs-spec": ("fac-spec", "要連 specs/<feature>/spec.json 一起讀"),
    "fac-ready": ("fac-implement", "跑在隔離的 worktree"),
    "fac-in-pr": ("fac-review", "跑在乾淨 session"),
    "fac-review-clean": ("fac-verify", ""),
    "fac-review-flagged": ("fac-verify", ""),
    "fac-needs-info": (None, "待補充"),
    "fac-needs-decision": (None, "待裁決"),
    "fac-evidence": (None, "待核准：看證據，然後合併或退回"),
    "fac-wont-do": (None, "待決定：不處理，等廠主關掉任務"),
}

# 不由標籤觸發的三個。
NOT_BY_LABEL = [
    ("fac-evidence 而 PR 合併了", "fac-ship", "唯一有部署權限的那一個。派工去問 PR"),
    ("帳本量測最後一列不是今天", "fac-monitor", "從帳本算，不用排程器。一天最多起一次"),
    ("帳本的帳超過門檻天數", "fac-outer", "開一筆 fac-outer，派工推它走外迴圈的六站。決定與改的不一樣要廠主"),
]

KIND_LABELS = {"fac-kind-bug", "fac-kind-feature", "fac-kind-copy", "fac-kind-chore"}
STATE_FILE = ".factory/dispatch-state.json"
# 工人結束之後怎麼了。跟簽名分開放：控制台讀 dispatch-state.json，那一份的格式不動。
OUTCOME_FILE = ".factory/dispatch-outcome.json"
# 這一輪派出去、還沒結束的工人，各自什麼時候開始（腳手架 #145）。
# 派工決定派那一筆就記，在準備 worktree、裝依賴之前；工人結束就拿掉，開始時間抄進 dispatch-outcome.json。
# 下游要算「已經跑了多久」讀這一份，不要讀 Docker 的容器時間，也不要讀貼標籤的時間。
RUNNING_FILE = ".factory/dispatch-running.json"
# 同一時間只准一輪派工。cron 與廠主手動跑撞在一起，同一筆會被派兩次。
LOCK_FILE = ".factory/dispatch-run.lock"
CONTRACT_FILE = ".factory/contract.json"
CHECKS_FILE = ".factory/checks.json"
# 裝好的依賴對應哪幾個檔案，sha256sum -c 讀得懂的格式。預覽的指令靠它決定要不要再裝（腳手架 #353）。
DEPS_NOTE = ".factory/tmp/deps.sha256"
# 現成的依賴多久沒用就刪；做失敗了多久再試。
DEPS_KEEP_DAYS = 7
DEPS_RETRY_SECONDS = 3600
FACTORY_FILE = ".factory/factory.json"
# 人要介入的五格與四個模式（腳手架 #188）。共用的。這座工廠選了什麼在 factory.json 的 dispatch.gates。
GATES_FILE = ".factory/gates.json"
GATE_IDS = ("requirements", "design", "tasks", "review", "verify")
# 沒設過 dispatch.gates 的工廠照舊：規格三道與驗證停，審查不單獨停（廠主合併時一起看）。
LEGACY_GATES = {"requirements": "stop", "design": "stop", "tasks": "stop", "review": "auto", "verify": "stop"}
ALL_STOP = {g: "stop" for g in GATE_IDS}
ALL_AUTO = {g: "auto" for g in GATE_IDS}
# 需求那一格多一個值：規格有畫面方案（specs/<feature>/ui/ 底下有檔案）才停，沒有就照 auto（腳手架 #252）。
# 只准在需求那一格。三個值由鬆到嚴排：一筆帶兩張模式標籤取嚴的，比方向也照這個。
UI_GATE = "stop-if-ui"
UI_GATE_ID = "requirements"
GATE_RANK = {"auto": 0, UI_GATE: 1, "stop": 2}
# 需求那一格是 stop-if-ui 時，派工放在規格站 worktree 的檔案。規格站看到它、又畫了方案，就設 hold（fac-spec 3.4）。
UI_GATE_FILE = ".factory/tmp/ui-gate-{n}.md"
# 審查那一格停過的紀錄，放 dispatch-outcome.json 的這一格。同一個 head 只留言一次。
REVIEW_HOLD_KEY = "review_gate"
# 審查站的風險說明對不上 PR 的 head，派工讓它重跑過的那個 head（腳手架 #205）。同一個 head 只重跑一次。
REVIEW_REDO_KEY = "review_redo"
# 兩次比對不一致、派工重派過驗證站的那個 head（腳手架 #279）。同一個 head 只重跑一次，推了新的 commit 才重算。
RERUN_KEY = "verify_rerun"
# 重跑之前，第一次的證據搬到 pr-<編號>/<commit 前七碼>-first/。同一個 commit 重跑會蓋掉原本那一份（#263）。
FIRST_RUN_SUFFIX = "-first"
# 重派的那一次，派工在驗證站的 worktree 放這個檔案，告訴它第一次的差異圖在哪（fac-verify 7.2.1）。
RERUN_FILE = ".factory/tmp/rerun-{n}.md"
# 驗證站要不要多拍寬度。派工看 PR 的 diff 決定，不靠工人判斷（腳手架 #303）。
WIDTHS_FILE = ".factory/tmp/widths-{n}.md"
# diff 的哪幾行算「跟寬度有關」。factory.json 的 browser.width_patterns 沒寫就用這一組。
# 用正規表示式比對 PR 增減的每一行，不分大小寫。
WIDTH_PATTERNS = (
    r"\b(max-|min-)?(inline-size|width)\s*:",
    r"\bmargin(-left|-right|-inline)?\s*:[^;]*\bauto\b",
    r"\b(justify-content|justify-items|justify-self|place-items|place-content|place-self|text-align)\s*:\s*center\b",
    r"\b(grid-template-columns|columns|column-count|flex-basis|flex-wrap)\s*:",
    r"@(media|container)\b",
    r"\bposition\s*:\s*(sticky|fixed|absolute)\b",
)
WIDTHS_HITS_MAX = 12
LEDGER = "docs/factory-log.md"

# 要在隔離的 worktree 裡跑的站。
# 規格站從腳手架 #172 起也是：規格寫在 spec/<任務編號> 分支，三道核准完開一個 PR，派工合併。
# 不再直推預設分支 —— 每推一次 merge queue 裡的 PR 就被踢一次，CI 每次補跑整套。
NEEDS_WORKTREE = {"fac-implement", "fac-spec"}
# 規格分支。push-spec.sh 與 approve-spec.sh 推到這裡，派工從這裡讀還沒合併的規格。
SPEC_BRANCH_RE = re.compile(r"^spec/(\d+)$")
# 規格 PR 停下來的理由與重排的次數，記在 dispatch-outcome.json 的這一格。
SPEC_PR_KEY = "spec_pr"

# 退回的一輪：派工把廠主的留言抄進 worktree 的這個檔案（腳手架 #100）。
# 寫在 skill 裡叫工人自己讀兩邊的留言，工人照樣只讀一邊。
REWORK_FILE = ".factory/tmp/rework.md"
# autopilot 對這一筆生效時，派工在實作站的 worktree 放這個檔案（腳手架 #167）。
# 有它，實作站遇到規格跟 code 對不上、而它有建議的選項，就照建議做、事後寫明，不停下來。
AUTOPILOT_FILE = ".factory/tmp/autopilot.md"
# 廠主把需求那一格交出去時，派工在分辨站與規格站的目錄放這個檔案（腳手架 #190）。
# 有它，有建議又好撤銷的題目照建議走、寫在任務上，不停下來問。
SUGGEST_FILE = ".factory/tmp/suggest-{n}.md"
SUGGEST_SKILLS = {"fac-triage", "fac-spec"}
# 規格拆出的子任務：派工寫明它要勾的是哪一份 tasks.md 的第幾項（腳手架 #173）。
# skill 只說「在 tasks.md 勾掉」，工作對象本身也是一份 tasks.md 時，實作站勾了對象那份，自己那份整份漏勾。
BLOCK_FILE = ".factory/tmp/block.md"
# 子任務的標題，規格站照 fac-spec 6 開：「<feature> 子任務 K：…」。
# 舊的標題寫「<feature> 第 K 塊：…」，已經開出去的不會改，兩種都認（腳手架 #322）。
BLOCK_TITLE_RE = re.compile(r"^([A-Za-z0-9][A-Za-z0-9._-]*) (?:子任務 (\d+)|第 (\d+) 塊)")
# 實作站開 PR 之前把內文寫在這裡。PR 開不成的話，派工拿它替實作站開（腳手架 #202）。
PR_BODY_FILE = ".factory/tmp/pr-body.md"
# 實作站停下來要廠主選的時候，最後的輸出帶這個標題（fac-implement 3.1.2）。有它，派工就不替它推、不替它開 PR。
ASK_RE = re.compile(r"^#*\s*要廠主決定\s*$")
# 驗證站的預覽是好的、產品卻走不到任務寫的畫面時，最後的輸出帶這個標題（fac-verify 9.1）。有它，派工退回實作站（腳手架 #219）。
BROKEN_RE = re.compile(r"^#+\s*產品走不到任務寫的畫面\s*$")
# 證據留言裡單獨一行，整筆都沒有可操作的畫面才寫（fac-verify 3.4.1）。派工靠它認出關卡上沒有東西可看的那一筆（腳手架 #220）。
NO_SCREEN_RE = re.compile(r"^整筆沒有可操作的畫面：是\s*$", re.M)
# 規格站在子任務內文寫的那一行（fac-spec 5.3 第三關）。驗證站說沒有畫面之外，規格也要這樣說（腳手架 #338）。
# 容許前面有清單符號或粗體，「驗證」與「沒有可操作的畫面」之間只准有冒號與空白。
SPEC_NO_SCREEN_RE = re.compile(r"^[\s>*_-]*驗證[：:][\s*_]*沒有可操作的畫面", re.M)
# 驗證站兩次比對不一致時單獨寫這一行（fac-verify 7.2，腳手架 #240）。有它，看證據那一格不分模式一律停。
MISMATCH_RE = re.compile(r"^兩次比對不一致：是\s*$", re.M)
# 證據裡有一段等廠主回答的問題（停下來問的形狀）。看證據那一格是自動的也停：合併了，那個問題就沒有人答過（腳手架 #410）。
# 文章「待確認」那一題不算：它問的就是合併或退回，關卡設成自動就是廠主選了不答。
EVIDENCE_ASK_RE = re.compile(r"^#+\s*(?:待釐清問題|要廠主決定|要廠主回答)\s*$", re.M)
# 替實作站推、開 PR，GitHub 暫時出錯時隔幾秒再試。factory-console #763 連試三次都失敗，隔一段時間就成功。
RESCUE_WAITS = (10, 60, 180)
# 上一輪跑到一半被砍掉、重派的那一筆，派工在工人的目錄放這個檔案（腳手架 #203）。
RESUMED_FILE = ".factory/tmp/resumed-{n}.md"
# 這兩種留言之後的，就是廠主這一輪要修的。fac-review 第 5 節與 fac-verify 第 7 節的開頭。
# 審查站的標題 2026-12-30 起是「程式檢查結果」，開著的 PR 上還有舊的「風險說明」，兩種都認（腳手架 #388）。
REWORK_MARKERS = ("## 程式檢查結果 —", "## 風險說明 —", "## 證據 —")

# 驗證站要對 PR 的 head commit 錄影，不是對預設分支（fac-verify 3.1）。
# 它不寫 code，所以 worktree 停在那個 commit 上，不開分支；跑完證據搬回工廠，worktree 整個丟掉。
VERIFY_TREE = {"fac-verify"}
# 起這幾站之前，升級前切的 PR 先跟上預設分支（腳手架 #269）。審查站也要：先跟上就不用為了新的 head 再審一次。
FOLLOW_SHARED = {"fac-review", "fac-verify"}
EVIDENCE_DIR = ".factory/evidence"
# 驗證站的腳本與設定檔寫在它 worktree 的 .factory/tmp/，跑完就丟。派工把它們跟證據一起搬回這裡（腳手架 #259）。
VERIFY_SCRIPT_DIR = "script"
# 操作腳本、設定檔，與它們 require 的共用檔案（common.cjs、helpers.cjs 之類）。只帶腳本本身的話，
# 實作站拿到的重現腳本一跑就找不到模組（腳手架 #408）。tmp 底下同一層的 JavaScript 都帶。
VERIFY_SCRIPT_GLOBS = ("*.cjs", "*.mjs", "*.js")
# 驗證站的腳本寫錯，修好後只重跑失敗的段落，輸出到 run1-retry1、run1-retry2……（腳手架 #364）。
# Playwright 開跑時清掉整個 --output，寫回 run1 會把通過的錄影清掉；驗證站又沒有 cp、mv。所以由派工併回 run1。
RETRY_DIR_RE = re.compile(r"^run1-retry(\d+)$")
# 退回實作站時，派工把上一輪驗證站的腳本與失敗現場放進實作站 worktree 的這裡（腳手架 #259）。
VERIFY_HANDOFF_DIR = ".factory/tmp/verify"

# 有 blocked-by 還開著就不派的站。分辨不用等，實作要等。
# 規格站從 design 那一道起要等：design 照當下的程式寫，讀不到還沒做出來的東西（腳手架 #152）。
# requirements 那一道不讀程式，照樣派。見 spec_reads_code。
WAIT_FOR_BLOCKERS = {"fac-implement", "fac-spec"}

# 要讀合約宣告與指令宣告的站。宣告還有佔位字串就不派（#10）。
NEEDS_DECLARATIONS = {"fac-implement", "fac-verify"}

# 工人撞到用量上限的樣子。它發生在任何副作用之前，所以重派是安全的（#6）。
# trace.py 的 LIMIT_RE 是同一條，改一邊要改另一邊（#60）。
# **只比對失敗的那一輪**（結束碼不是 0）。真的撞到上限時結果是 is_error，stream-view.py 以 1 結束；
# 成功的一輪報告裡寫到「rate limit」（講 GitHub 額度）就被當成撞上限，整座工廠停 15 分鐘（腳手架 #198）。
LIMIT_RE = re.compile(r"hit your .{0,40}limit|usage limit|rate limit", re.I)


# 工人不是自己失敗，是從外面被砍掉的：SIGHUP、SIGKILL、SIGTERM（容器裡的是 128 加上它）。
KILLED_CODES = {129, 137, 143}
# 同一筆、同一個簽名連續被砍掉幾次，就停下來等人，不再放回隊列（腳手架 #203）。
CUT_MAX = 3
# 次數記在 dispatch-outcome.json 的這一格。不是數字，控制台不讀它。
CUTS_KEY = "cuts"


# 工人斷網結束的樣子（腳手架 #336）。trace.py 的 NET_RE 是同一條，改一邊要改另一邊。
# **只比對失敗的那一輪，而且只看最後幾行裡 `API Error` 開頭的那一行**，或 Claude Code 自己的
# 「Unable to connect to API」。工人的測試也會印 ECONNREFUSED，比對整段輸出會把真的失敗當成斷網。
NET_RE = re.compile(r"^\W*API Error:.*\b(ECONNREFUSED|ECONNRESET|ENETUNREACH|EHOSTUNREACH|ENOTFOUND|EAI_AGAIN|ETIMEDOUT)\b"
                    r"|^\W*Unable to connect to API", re.I)
NET_TAIL = 8
# 斷網之後記在 dispatch-outcome.json 的這一格。有它就先確認連得到模型的 API，才起新的工人。
OFFLINE_KEY = "offline"
NET_PROBE_SECONDS = 5


def hit_network(code: int, tail) -> bool:
    """這一輪是不是斷網結束的。成功的一輪一律不是（腳手架 #336）。"""
    lines = [l.strip() for l in tail if l.strip()][-NET_TAIL:]
    return code != 0 and any(NET_RE.search(l) for l in lines)


def api_reachable() -> bool:
    """連得到模型的 API 嗎。只開 TCP 連線，不送請求、不花用量（腳手架 #336）。

    有 HTTPS_PROXY 就連它，有 ANTHROPIC_BASE_URL 就連它，都沒有連 api.anthropic.com。"""
    base = (os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
            or os.environ.get("ANTHROPIC_BASE_URL") or "https://api.anthropic.com")
    u = urllib.parse.urlsplit(base if "://" in base else "http://" + base)
    try:
        port = u.port or (443 if u.scheme == "https" else 80)
        socket.create_connection((u.hostname, port), timeout=NET_PROBE_SECONDS).close()
        return True
    except (OSError, ValueError, TypeError):
        return False


def network_down(factory: Path, outcomes):
    """上一次有工人斷網結束，而現在還連不到模型的 API，回一句原因。其他情況回 None（腳手架 #336）。

    只在斷過之後才試：平常不多一道會誤判的檢查。連得到就拿掉那一格。"""
    since = outcomes.get(OFFLINE_KEY)
    if not since:
        return None
    if api_reachable():
        with WRITE_LOCK:
            outcomes.pop(OFFLINE_KEY, None)
            save_json(factory, OUTCOME_FILE, outcomes)
        print(f"\n網路   連得到模型的 API 了。斷網結束的那幾筆照常再派")
        return None
    return f"連不到模型的 API（{since} UTC 起有工人斷網結束）"


def hit_limit(code: int, tail) -> bool:
    """這一輪是不是撞到用量上限。成功的一輪一律不是（腳手架 #198）。"""
    return code != 0 and any(LIMIT_RE.search(l) for l in tail)

# 撞到用量上限之後多久不起任何工人。上限是整個帳號的，不是那一筆任務的：
# 馬上重派只會在一秒內再撞一次，留下一堆空的 span（腳手架 #93）。
# factory.json 的 dispatch.limit_cooldown_minutes 有給就蓋過它。
LIMIT_COOLDOWN_MINUTES = 15

# 並行的位子最多開到幾個。設定隨時改得了，執行緒池開頭就要開夠（腳手架 #188）。
PARALLEL_MAX = 32
# 可以派到輔機的站（腳手架 #354）。第一階段只有驗證站：它不推 commit，只有證據要收回來。
# 審查站還不行：它跑在主 checkout，而 remote.collect 收結果時整個換掉工作目錄的 .factory/tmp/ 與
# .factory/evidence/，會把主 checkout 的蓋掉。要先讓它有自己的 worktree（腳手架 #354）。
REMOTE_OK = {"fac-verify"}
# 輔機用不了，幾秒內不再試它。這段時間都在主機跑。
MACHINE_RETRY_SECONDS = 300
# 這一輪派到輔機的：任務編號 → {"machine", "id"}。跟 dispatch-running.json 記的一樣。
SENT = {}
MACHINE_OFF = {}
# 不算工人失敗、放回隊列的結果。remote 是還沒起工人輔機就用不了。
NOT_COUNTED = ("limit", "cut", "remote")
# 證據沒有從輔機收回來的那幾筆，放 dispatch-outcome.json 的這一格：編號 → 派它時的標籤。
# 在這裡面的，不進核准、不自動合併，先換回標籤重跑驗證站。
LOST_KEY = "evidence_lost"

# 可以並行的站。實作站各在自己的 worktree，審查站只讀，
# 驗證站有自己的 verify-<n> worktree 與自己的 container，只把證據搬回工廠（腳手架 #128）。
# 規格站各在自己的 spec worktree（腳手架 #172）。
# 數量看 factory.json 的 dispatch.parallel。其他站跑在主 checkout，一次一個。
# **哪幾站能並行只看這一行。** 別的地方要講就指過來，不要再抄一份站名（腳手架 #206）。
PARALLEL_OK = {"fac-implement", "fac-review", "fac-verify", "fac-spec"}

# 接力（腳手架 #128）：一個工人結束就重排，空出的位子馬上補，不等同一批其他工人。
# 沒有工人結束時，最多隔這麼久也重排一次，看得到廠主在 GitHub 換的標籤。跟 cron 一分鐘一次同一個量。
REPLAN_SECONDS = 60
# 連續起幾個工人就停。上限是保險，擋的是失控一直起，不是跑得久（腳手架 #344）。
# 「連續」：有一次重排沒有起新的（位子滿了或沒有事），或距離上次歸零超過 STREAK_RESET_SECONDS，就歸零。
# 正常的工人跑超過 REPLAN_SECONDS，中間一定有一次重排位子是滿的；只有一結束就又起、一直在換的才數得滿。
# 以前算整次 run 的總數，滿了要等手上的全部結束，位子空著。
MAX_STARTS = 50
STREAK_RESET_SECONDS = 3600

# 同一筆任務在同一站最多起幾次，到了就停下來等廠主（腳手架 #224）。退回的也算，不管誰退回。
# 別的上限都對同一個 head 或同一個簽名，每退回一輪就換，等於重來。
# 撞到用量上限與被砍掉的不算。factory.json 的 dispatch.max_starts_per_station 有給就蓋過它。
STATION_MAX = 5
STATION_KEY = "station_starts"

# GitHub 的 REST 額度剩下少於這個數，就不派新的工人、不排新的一輪（腳手架 #180）。
# 派工、工人、控制台共用廠主帳號的額度，用光了整座工廠一起停。留給進行中的工人。
# factory.json 的 dispatch.github_min_remaining 有給就蓋過它。
GITHUB_MIN_REMAINING = 500

# 並行時寫 dispatch-state.json、dispatch-outcome.json 與印輸出要排隊。
# 可重入：finish 拿著它再呼叫 save_state。
WRITE_LOCK = threading.RLock()
# 主迴圈與工人的執行緒都會 fetch。兩個同時跑會搶 ref 的鎖，其中一個失敗。
FETCH_LOCK = threading.Lock()

# 上線站不由標籤觸發：任務停在 fac-evidence，而它的 PR 合併了（腳手架 #110）。
# 合併就是驗證關卡的點頭，所以那時候派工自己去問 PR，不等任何人換標籤。
SHIP_LABEL = "fac-evidence"
# 任務身上沒有狀態標籤時，排任務印的那一格。
NO_LABEL = "（沒有）"
# 審查站的兩種產出。審查那一格要停的話停在這裡（腳手架 #188）。
REVIEW_LABELS = ("fac-review-clean", "fac-review-flagged")
# 簽名多帶這一段，跟「還在等廠主合併」的 fac-evidence 分得開。
MERGED_MARK = "merged"

# 監控站不綁任務。run-worker.sh 照舊要一個編號，給 0（腳手架 #112）。
MONITOR_TASK = 0
# 監控與外迴圈的結果記在 dispatch-outcome.json 的這兩格。不是數字，控制台不讀它們。
MONITOR_KEY = "monitor"
IMPROVE_KEY = "improve"
IMPROVE_SKILLS = ("fac-improve-triage", "fac-improve-spec", "fac-improve-implement",
                  "fac-improve-review", "fac-improve-verify")
IMAGE_TITLE = "派工提醒：工人映像重建失敗"
# 上一次自己重建失敗的紀錄。在 tmp/ 底下，不進版本控制；不見了只是早一點再試一次。
IMAGE_FILE = ".factory/tmp/dispatch-image.json"
IMAGE_RETRY_MINUTES = 60
IMAGE_TIMEOUT_SECONDS = 1200

# autopilot：廠主看過嚴重性之後，讓派工替他過關卡（腳手架 2026-12-08）。
# 設定在 factory.json 的 dispatch.autopilot。沒有廠主原話就不生效。
AUTOPILOT_KEY = "autopilot"
# 審查站風險說明的格（fac-review 第 5 節）。右下角那一格 autopilot 照樣停。
# 新的寫「等級：重大（難撤銷，影響很多人）」，舊的寫「落在哪一格：難撤銷 × 大範圍」。兩種都認（腳手架 #388）。
QUADRANT_RE = re.compile(r"落在哪一格：\s*(好撤銷|難撤銷)\s*[×xX]\s*(小範圍|大範圍)")
LEVEL_RE = re.compile(r"^[\s*_]*等級[：:][\s*_]*(一般|留意|重要|重大)", re.M)
LEVEL_CELLS = {"一般": ("好撤銷", "小範圍"), "留意": ("好撤銷", "大範圍"),
               "重要": ("難撤銷", "小範圍"), "重大": ("難撤銷", "大範圍")}
# 審查站的總建議（fac-review 第 5 節）。舊的風險說明沒有這一行。
VERDICT_RE = re.compile(r"^[\s*_]*建議[：:][\s*_]*(退回|通過|親自決定)", re.M)
# 標了「建議退回」的那幾點。退回實作站時抄過去。
BACK_POINT_RE = re.compile(r"^###\s.*【建議退回】")
RISK_HEAD = ("## 程式檢查結果 —", "## 風險說明 —")
EVIDENCE_HEAD = "## 證據 —"
CI_OK = {"SUCCESS", "NEUTRAL", "SKIPPED"}
# CI 紅成這幾種才是 code 的問題，退回實作站（腳手架 #166）。被取消、要人按的照舊停。
CI_RED = {"FAILURE", "TIMED_OUT", "STARTUP_FAILURE"}
# 退回時抄進任務的失敗行數上限。整份 log 抄進去，實作站讀不完，任務也看不下去。
CI_LOG_LINES = 30
# merge queue 裡的 CI 被取消、PR 被踢出來，autopilot 對同一個 head 最多自己重排幾次（腳手架 #168）。
# 取消多半是規格站或監控站直接推了預設分支，不是 code 的問題，所以不算退回。上限擋繞圈。
REQUEUE_MAX = 3
RUN_URL_RE = re.compile(r"/actions/runs/(\d+)")
LOG_TIME_RE = re.compile(r"^\d{4}-\d\d-\d\dT[\d:.]+Z ?|\x1b\[[0-9;]*m")
ERROR_LINE_RE = re.compile(r"error|fail|✗|×|expected|assert", re.I)
# head 落後 base 時 autopilot 自己 update-branch（腳手架 #125）。一次只更新一筆：
# 一起更新的話，合併第一筆之後其他的又落後，CI 白跑。另一筆卡住超過這麼久就不等它。
UPDATING_KEY = "_updating"
UPDATING_MAX_MINUTES = 60
# 從 head 往回找審過的 commit，最多走幾步。每一步都是 autopilot 自己 update-branch 出來的合併。
UPDATE_CHAIN_MAX = 5
# 預設分支開了 merge queue 的話，autopilot 把 PR 送進隊列，不自己 update-branch（腳手架 #157）。
# 一次 run 只問一次：分支規則不會在一輪裡變。
_QUEUE_CACHE = {}
IN_QUEUE_QUERY = ("query($owner:String!,$repo:String!,$n:Int!)"
                  "{repository(owner:$owner,name:$repo){pullRequest(number:$n){isInMergeQueue}}}")
# 不用 gh pr merge：有 queue 的 repo 它一律走 enablePullRequestAutoMerge，
# 而 repo 沒開 auto-merge 就被拒，送不進去（factory-console #533 實測）。
ENQUEUE_MUTATION = "mutation($id:ID!){enqueuePullRequest(input:{pullRequestId:$id}){mergeQueueEntry{position}}}"
# 人送進 merge queue 的 PR，派工從進出隊列的事件接手（腳手架 #248）。
QUEUE_EVENTS_QUERY = (
    "query($owner:String!,$repo:String!,$n:Int!){repository(owner:$owner,name:$repo){pullRequest(number:$n){"
    "isInMergeQueue commits(last:1){nodes{commit{oid committedDate}}} "
    "timelineItems(last:10,itemTypes:[ADDED_TO_MERGE_QUEUE_EVENT,REMOVED_FROM_MERGE_QUEUE_EVENT]){nodes{__typename "
    "... on AddedToMergeQueueEvent{createdAt actor{login}} "
    "... on RemovedFromMergeQueueEvent{createdAt reason actor{login}}}}}}}")
# 隊列自己把 PR 踢出來時，事件的 actor 是它。是別人的話，是有人手動移出，派工不接手。
QUEUE_BOT = "github-merge-queue"

# 跑在工廠主 checkout 的站以外的那幾站。它們各有自己的 worktree，不受主 checkout 分岔影響（腳手架 #119）。
OWN_TREE = {"fac-implement", "fac-verify", "fac-spec"}

# 工人停下來時，派工把任務換到這個標籤（腳手架 #116）。廠主回答完換回原本的標籤，簽名就不一樣，會再派。
STOPPED_LABEL = "fac-needs-decision"
# 再派一筆上一輪停下來的任務時，派工把之後的留言與現在的內文抄進工人的目錄。
ANSWER_FILE = ".factory/tmp/answer-{n}.md"
# 審查站要讀的 diff，派工用本地的 git 先產好（腳手架 #333）。`gh pr diff` 超過 300 個檔案回 406，
# 而審查站不該多拿 `gh api`：規則只比對開頭，給了讀就給了寫。
REVIEW_DIFF_FILE = ".factory/tmp/review-diff-{n}.patch"
REVIEW_FILES_FILE = ".factory/tmp/review-files-{n}.md"
# 審查站寫風險說明的草稿（fac-review 5.1）。派工起它之前刪掉上一輪的（腳手架 #401）。
REVIEW_NOTE_FILE = ".factory/tmp/review-{n}.md"
# 任務上人寫的留言，審查站拿來對範圍（fac-review 0.3，腳手架 #409）。
REVIEW_SCOPE_FILE = ".factory/tmp/review-scope-{n}.md"
# 算「人寫的」：有寫入權限，而且第一行沒有站名註記 —— 工人、派工、approve-spec.sh 貼的都有。
SCOPE_ASSOC = {"OWNER", "MEMBER", "COLLABORATOR"}
# 一個目錄新增超過這麼多個檔案，只列數量、放兩個當例子，不整批放進 diff。
REVIEW_COLLAPSE_AT = 20
REVIEW_SAMPLES = 2
# 這筆任務等的那幾筆現在怎樣了。派工查、寫給規格站與實作站，工人不自己推測（腳手架 #242）。
DEPS_FILE = ".factory/tmp/deps-{n}.md"
# 規格站上一輪沒推出去的改動。派工存成 patch、重開乾淨的 worktree（腳手架 #244）。
LEFTOVER_FILE = ".factory/tmp/leftover-{n}.patch"
# tasks.md 的頂層項目：「- [ ] 1. <Boundary>」。子項目是「1.1」，不算（fac-spec 5）。
BLOCK_RE = re.compile(r"^- \[[ xX]\] (\d+)\. ", re.M)

# 貼回任務的工人輸出，最多幾行。
TAIL_LINES = 40

# 工人被擋下的動作，run-worker.sh 一個一行印成這個樣子（5.5.5.6）。
BLOCKED_PREFIX = "fac-blocked: "

# 工廠回饋的本地佇列（腳手架 #138）。這台機器上的事，不進版本控制。
FEEDBACK_FILE = ".factory/feedback.json"
# 工人最後的輸出裡那一段的標題，與每一條的四種。每一份 fac-* skill 的「工廠回饋」那一節寫同一個形狀。
FEEDBACK_HEAD_RE = re.compile(r"^#*\s*工廠回饋\s*$")
FEEDBACK_ITEM_RE = re.compile(r"^[-*]\s*(缺|不符|重複|衝突)\s*[：:]\s*(.+)$")
# 佇列留到外迴圈讀過（腳手架 #347）。以前固定 300 條，忙的工廠只留得住一天，外迴圈一週讀一次。
# 「讀過」：最後出現在帳本「帳」最後一列那一天之前。讀過的最多留 FEEDBACK_MAX 條；
# 還沒讀過的全留，只有超過 FEEDBACK_HARD_MAX 才丟最舊的 —— 那是保險，不是平常的上限。
FEEDBACK_MAX = 300
FEEDBACK_HARD_MAX = 5000
FEEDBACK_KEEP = 10


def die(msg):
    raise SystemExit(msg)


class GitHubFailed(SystemExit):
    """問 GitHub 失敗。有工人在跑時，接力接住它，這一次不排，下一次重排再試（腳手架 #357）。

    是 SystemExit 的一種：沒有人接的話照舊印出原因退出，交給 cron。"""


def print_table():
    print("標籤 → skill\n")
    for label, (skill, note) in DISPATCH.items():
        name = label or "（沒有 fac- 標籤）"
        if skill is None:
            print(f"  {name:22} 不派工。{note}")
        else:
            print(f"  {name:22} {skill:14} {note}")
    print("\n不由標籤觸發：\n")
    for trigger, skill, note in NOT_BY_LABEL:
        print(f"  {trigger:22} {skill:14} {note}")
    print("\n那四個不派工的標籤就是關卡的實作。人不出手，任務就不動。")


def gh(args, cwd):
    if not shutil.which("gh"):
        die("需要 gh。沒有它就問不到標籤。")
    done = subprocess.run(
        ["gh", *args], cwd=cwd, capture_output=True, text=True
    )
    if done.returncode != 0:
        raise GitHubFailed(f"gh {' '.join(args)} 失敗：\n{done.stderr.strip()}")
    return json.loads(done.stdout or "[]")


def rate_limits(factory: Path):
    """GitHub 的 REST 與 GraphQL 額度：剩多少、上限、幾點重置（epoch 秒）。讀不到回 None。

    `gh api rate_limit` 本身不算額度。"""
    done = subprocess.run(["gh", "api", "rate_limit"], cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        return None
    try:
        res = json.loads(done.stdout)["resources"]
    except (ValueError, KeyError, TypeError):
        return None
    out = {}
    for name, word in (("core", "rest"), ("graphql", "graphql")):
        r = res.get(name) or {}
        if r.get("remaining") is not None:
            out[word] = {"remaining": r.get("remaining"), "limit": r.get("limit"), "reset": r.get("reset")}
    return out or None


def github_budget(factory: Path, conf, quota="讀"):
    """GitHub 額度夠不夠排下一輪。夠就回 None，不夠回一句給人看的話（腳手架 #180）。

    quota 是 rate_limits 讀到的那一份；沒給就自己讀。讀不到就當成夠：不要因為這一支失敗就停掉整座工廠。"""
    floor = int((conf.get("dispatch") or {}).get("github_min_remaining", GITHUB_MIN_REMAINING))
    if quota == "讀":
        quota = rate_limits(factory)
    for name, word in (("rest", "REST"), ("graphql", "GraphQL")):
        r = (quota or {}).get(name) or {}
        left = r.get("remaining")
        if left is None or left >= floor:
            continue
        at = datetime.fromtimestamp(int(r.get("reset") or 0)).strftime("%H:%M")
        return f"GitHub {word} 額度剩 {left}（門檻 {floor}），{at} 重置"
    return None


# 每一次排任務記一行的本機紀錄（腳手架 #199）。控制台畫時間軸用：額度怎麼變、什麼時候停派、為什麼，
# 還有這台機器多擠（腳手架 #207）。
# 一行一個 JSON，只有數字與固定的幾種原因，不放任務內文。不進版本控制。
ROUNDS_FILE = ".factory/dispatch-rounds.jsonl"
# 留幾天。factory.json 的 dispatch.round_log_days 有給就蓋過它。一分鐘一行，30 天約 4 萬行、20 MB 以內。
ROUND_LOG_DAYS = 30
# 證據照 commit 分資料夾：.factory/evidence/pr-<編號>/<commit 前七碼>/（腳手架 #263）。
# 每個 PR 最後一次的一直留，更早的留這麼多天。factory.json 的 dispatch.evidence_keep_days 有給就蓋過它。
EVIDENCE_KEEP_DAYS = 30
SHA_DIR_RE = re.compile(r"^[0-9a-f]{7}$")
# 停派的原因。固定這幾種，控制台照它分顏色。
HALT_REASONS = {
    "github-quota": "GitHub 額度低於門檻",
    "usage-limit": "撞到用量上限，冷卻中",
    "code-changed": "dispatch.py 換了新版，等手上的工人結束",
    "max-starts": "連續起的工人到上限了",
    # 接力只要一直有工作就不結束，而監控站要等手上的工人都結束才排（腳手架 #344）。
    # 2026-12-29 起不再用（腳手架 #367）：監控到期只等主 checkout，不停派。留著給舊的紀錄。
    "monitor-due": "監控站到期，等手上的工人結束",
    # 代號與這句字控制台都照抄，測試比對一字不差。執行層換了別種再兩邊一起改。
    "docker-down": "Docker 連不到，工人起不來",
    "github-app": "設了 GitHub App 卻換不到權杖",
    "off-default-branch": "主 checkout 不在預設分支上",
    "network-down": "連不到模型的 API，等網路恢復",
    # 排到一半問 GitHub 失敗（腳手架 #357）。這一次可能已經起了幾個工人，started 照實記。
    "github-down": "問 GitHub 失敗，下一次重排再試",
}

# 每一次排任務，每一筆為什麼往下走或沒往下走（腳手架 #273）。整份覆寫，不進版本控制。
# 控制台讀代號，不讀理由那一句：print 的字之後會改，代號不改。
WAITING_FILE = ".factory/dispatch-waiting.json"
# 代號 → (要不要人動手, 說明)。要人動手的是：不動它，派工永遠不會再往下派。
WAIT_CODES = {
    "dispatched": (False, "這一次派了工人"),
    "running": (False, "工人在跑"),
    "dispatched-before": (False, "派過了，在等工人的結果或下一個標籤"),
    "advanced-stuck": (True, "工人記成往前了，標籤卻還是派它時那一個"),
    "slots-full": (False, "並行的位子滿了"),
    "main-checkout-busy": (False, "上一個跑在主 checkout 的工人還沒結束"),
    "limit-cooldown": (False, "撞到用量上限，冷卻中"),
    "blocked-by": (False, "在等 blocked-by 的任務合併"),
    "children": (False, "在等子任務"),
    "fetch-pending": (False, "子任務的合併還沒 fetch 到"),
    "spec-not-merged": (False, "規格還沒進預設分支"),
    "worktree-failed": (False, "worktree 開不起來或裝依賴失敗，下一次重排再試"),
    "follow-shared": (False, "派工在替它跟上預設分支"),
    "label-restored": (False, "補回了斷在一半的狀態標籤"),
    "just-opened": (False, "剛開出來，等開的那一方貼上標籤"),
    "gh-unreadable": (False, "讀不到 GitHub，下一次重排再看"),
    "reworked": (False, "派工退回實作站了"),
    "verify-rerun": (False, "兩次比對不一致，派工重派驗證站再跑一次"),
    "merged": (False, "PR 合併了，交給上線站"),
    "ci-running": (False, "PR 的 CI 還在跑"),
    "mergeable-pending": (False, "GitHub 還在算能不能合併"),
    "merge-queue": (False, "在 merge queue 裡"),
    "behind-base": (False, "head 落後 base，派工在跟上"),
    "pr-pending": (False, "PR 還有事在跑，下一次重排再看"),
    "needs-info": (True, "待補充"),
    "needs-decision": (True, "待裁決"),
    "wont-do": (True, "判不做，等廠主關掉"),
    "evidence": (True, "看證據，然後合併或退回"),
    "spec-approval": (True, "規格待核准"),
    "review-approval": (True, "看風險說明"),
    "held": (True, "派工停下來，等廠主"),
    "pr-missing": (True, "fac-evidence 卻找不到 PR，或 PR 關了沒合併"),
    "worker-failed": (True, "工人失敗了，派工不會再派同一個簽名"),
    "worker-stopped": (True, "工人停下來了"),
    "station-full": (True, "同一站起到上限了"),
    "declarations": (True, "宣告沒填完"),
    "main-diverged": (True, "主 checkout 跟 GitHub 分岔了"),
}
# held 的那幾筆，停下來的是哪一種（腳手架 #278）。控制台照它寫短句，不比對 reason 的字。
# 值固定這一組。在產生理由的地方一起給，不從字串猜。
HELD_CAUSES = {
    "major": "落在難撤銷 × 大範圍",
    "mismatch": "兩次比對不一致，有差異圖。重跑過一次還是不一致（腳手架 #279）",
    "mismatch-no-diff": "寫了兩次比對不一致，但沒有差異圖",
    "queue-kicked": "merge queue 退回來了，派工不再重排",
    "merge-failed": "送不進 merge queue、gh pr merge 或 update-branch 失敗",
    "ci-red": "CI 紅了，派工退回過一次，同一個 head 還是紅的",
    "ci-not-green": "CI 沒有全綠，但沒有紅的（例如被取消）",
    "conflict": "PR 有衝突，派工退回過一次，同一個 head 還是衝突",
    "risk-stale": "最新的風險說明不是對現在的 head 寫的",
    "evidence-stale": "最新的證據不是對現在的 head 錄的",
    "risk-no-level": "風險說明讀不出落在哪一格",
    "spec-hold": "規格有一道要廠主逐條答（spec.json 的 hold）",
    "other": "其他",
}


class Why(str):
    """停下來的理由，帶著它是哪一種（HELD_CAUSES）。照樣是字串，印、比對、存檔都不變。
    再拼接或 f-string 就變回普通字串，cause 跟著掉 —— 掉了就是 other，要保留就重新包。"""
    def __new__(cls, cause: str, text: str):
        assert cause in HELD_CAUSES, cause
        obj = super().__new__(cls, text)
        obj.cause = cause
        return obj


def cause_of(why) -> str:
    return getattr(why, "cause", "other")


# 這一次排任務看到的每一筆。one_round 填，log_round 寫出去。只有主執行緒動它。
WAITING = {}


def say(number: int, label: str, code: str, text: str, cause: str = ""):
    """印一行，並記下這一筆的代號（腳手架 #273）。印的字照舊，給人看；代號給程式認。
    code 是 held 時多記 cause：停下來的是哪一種（腳手架 #278）。code 照舊是 held，舊的控制台不受影響。"""
    assert code in WAIT_CODES, code
    print(f"#{number:<5} {label:22} {text}")
    WAITING[number] = {"number": number, "label": None if label == NO_LABEL else label, "code": code,
                       "human": WAIT_CODES[code][0], "reason": text.strip(), "at": now_utc()}
    if code == "held":
        WAITING[number]["cause"] = cause if cause in HELD_CAUSES else "other"


def wait_code(why: str) -> str:
    """autopilot 與退回在等的理由，對成代號。理由都是這支程式自己寫的，不是工人寫的。"""
    if "merge queue" in why:
        return "merge-queue"
    if "CI" in why or "必要檢查" in why:
        return "ci-running"
    if "能不能合併" in why:
        return "mergeable-pending"
    if "落後 base" in why:
        return "behind-base"
    return "pr-pending"


def seconds_since(stamp):
    """GitHub 的時間戳（2026-12-16T05:01:02Z）到現在幾秒。讀不懂回 None。"""
    try:
        then = datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None
    return (datetime.now(timezone.utc) - then).total_seconds()


# 在等位子的那幾種。停派之後不再排任務，位子可能早就空了，真正在等的是停派的原因（腳手架 #362）。
SLOT_WAITS = ("slots-full", "main-checkout-busy")


def drop_slot_waits():
    """拿掉上一次排任務記下的「等位子」。停派時它們是過期的，原因看 halt。"""
    for number in [n for n, w in WAITING.items() if w["code"] in SLOT_WAITS]:
        WAITING.pop(number)


def write_waiting(factory: Path, halt=None):
    """整份覆寫。寫不成不影響派工。
    停派時多寫 halt_reason，看得出是整座工廠停派、為什麼；任務上不留著過期的「等位子」（腳手架 #362）。"""
    if halt is not None:
        drop_slot_waits()
    data = {"at": now_utc(), "halt": halt, "halt_reason": HALT_REASONS.get(halt),
            "tasks": [WAITING[n] for n in sorted(WAITING)]}
    try:
        tmp = factory / (WAITING_FILE + ".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        tmp.replace(factory / WAITING_FILE)
    except OSError as e:
        print(f"紀錄   {WAITING_FILE} 寫不了：{e}")


# 上一次量 CPU 時的累計值。兩次相減才是這段時間的平均，瞬間值跳動太大（腳手架 #207）。
CPU_LAST = None
# 兩次至少隔幾秒才算得準。這個行程的第一次沒有上一筆，就等這麼久量一次。
CPU_MIN_SECONDS = 1.0


def cpu_counters():
    """開機到現在的累計：(時刻, 忙碌的 tick, 全部的 tick, 有工作在等 CPU 的微秒)。最後一格讀不到是 None。"""
    with open("/proc/stat", encoding="ascii") as f:
        # user nice system idle iowait irq softirq steal。後面的 guest 已經算在 user 裡。
        ticks = [int(x) for x in f.readline().split()[1:9]]
    waited = None
    try:
        with open("/proc/pressure/cpu", encoding="ascii") as f:
            waited = int(f.readline().rsplit("total=", 1)[1])
    except (OSError, ValueError, IndexError):
        pass  # 有的核心沒開這一項
    return time.monotonic(), sum(ticks) - ticks[3] - ticks[4], sum(ticks), waited


def cpu_load():
    """上一次量到現在，CPU 平均忙幾成、有幾成的時間有工作在等。0 到 1。讀不到回 None。"""
    global CPU_LAST
    try:
        before = CPU_LAST or cpu_counters()
        short = CPU_MIN_SECONDS - (time.monotonic() - before[0])
        if short > 0:
            time.sleep(short)
        now = CPU_LAST = cpu_counters()
    except (OSError, ValueError, IndexError):
        return None
    seconds, busy, total = (now[i] - before[i] for i in range(3))
    if total <= 0:
        return None
    ratio = lambda x: round(min(1.0, max(0.0, x)), 3)
    waited = None if now[3] is None or before[3] is None else ratio((now[3] - before[3]) / 1e6 / seconds)
    return {"threads": os.cpu_count(), "busy": ratio(busy / total), "wait": waited, "seconds": round(seconds)}


def memory_use():
    """記憶體已用與總量，位元組。已用是總量減掉還能用的，快取不算已用。讀不到回 None。"""
    try:
        with open("/proc/meminfo", encoding="ascii") as f:
            kb = {k: int(v.split()[0]) for k, v in (l.split(":", 1) for l in f)}
        return {"used": (kb["MemTotal"] - kb["MemAvailable"]) * 1024, "total": kb["MemTotal"] * 1024}
    except (OSError, ValueError, KeyError, IndexError):
        return None


APP_TOKEN = ".factory/app-token.py"
_app_warned = False


def use_app_identity(factory: Path):
    """派工與它起的工人用 GitHub App 的身分（腳手架 #261）。回一句問題，沒有問題回空字串。

    設了就把權杖與 bot 的 git 作者放進環境變數：派工自己叫的 gh 與 git、它起的工人都繼承。
    每一次重排都叫一次：權杖一小時過期，app-token.py 剩不到十分鐘才換新的，平常只讀快取。
    沒有設就照舊用這台機器登入的帳號，一輪印一次警告，不擋。
    設了卻換不到，不退回廠主的帳號：那樣做的事看起來像廠主親手做的，正是要避免的那一枚假章。"""
    global _app_warned
    script = factory / APP_TOKEN
    if not script.is_file():
        return ""
    done = subprocess.run([sys.executable, str(script), str(factory)], capture_output=True, text=True)
    if done.returncode == 2:
        if os.environ.pop("FAC_GH_APP", None):
            # 跑到一半拿掉了 App 的設定：上一次放進去的權杖與作者也拿掉。
            for k in ("GH_TOKEN", "GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL"):
                os.environ.pop(k, None)
        if not _app_warned:
            print("身分   沒有設 GitHub App：派工與工人用這台機器登入的帳號，GitHub 上分不出是你還是工廠做的。"
                  "見腳手架的 docs/factory.md 5.5.11")
            _app_warned = True
        return ""
    if done.returncode != 0:
        return (done.stderr.strip() or done.stdout.strip() or "app-token.py 失敗了").splitlines()[-1]
    os.environ["GH_TOKEN"] = done.stdout.strip()
    os.environ["FAC_GH_APP"] = "1"
    who = subprocess.run([sys.executable, str(script), str(factory), "--identity"], capture_output=True, text=True)
    if who.returncode != 0 or "\t" not in who.stdout:
        return (who.stderr.strip() or "讀不到 App 的 bot 帳號").splitlines()[-1]
    name, email = who.stdout.strip().split("\t", 1)
    for k in ("GIT_AUTHOR", "GIT_COMMITTER"):
        os.environ[f"{k}_NAME"], os.environ[f"{k}_EMAIL"] = name, email
    return ""


def log_round(factory: Path, quota, running: int, started: int, halt=None):
    """記一行。寫不成不影響派工。"""
    assert halt is None or halt in HALT_REASONS, halt
    line = {"at": now_utc(), "github": quota, "running": running, "started": started, "halt": halt,
            "machine": {"cpu": cpu_load(), "memory": memory_use()}}
    try:
        with open(factory / ROUNDS_FILE, "a", encoding="utf-8") as f:
            f.write(json.dumps(line, ensure_ascii=False) + "\n")
    except OSError as e:
        print(f"紀錄   {ROUNDS_FILE} 寫不了：{e}")
    # 逐筆的那一份跟著同一個時鐘寫。停派的那幾次沒有重排，任務是上一次看到的樣子，各帶自己的 at（腳手架 #273）。
    write_waiting(factory, halt)


def trim_rounds(factory: Path, conf):
    """丟掉超過保留天數的那幾行。只讀第一行判斷要不要動，平常不花力氣。"""
    days = (conf.get("dispatch") or {}).get("round_log_days", ROUND_LOG_DAYS)
    path = factory / ROUNDS_FILE
    try:
        days = float(days)
        with open(path, encoding="utf-8") as f:
            first = json.loads(f.readline() or "{}").get("at", "")
    except (OSError, ValueError, TypeError, AttributeError):
        return
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")
    if not first or first >= cutoff:
        return
    keep = []
    with open(path, encoding="utf-8") as f:
        for l in f:
            try:
                if json.loads(l).get("at", "") >= cutoff:
                    keep.append(l)
            except ValueError:
                continue
    tmp = path.with_suffix(".tmp")
    tmp.write_text("".join(keep), encoding="utf-8")
    tmp.replace(path)


def status_label(labels):
    """一筆任務同時只准帶一個狀態標籤。兩個就停下來。"""
    found = [
        n
        for n in labels
        if n.startswith("fac-") and n not in KIND_LABELS and n in DISPATCH
    ]
    if len(found) > 1:
        return "衝突:" + ",".join(sorted(found))
    return found[0] if found else None


# 這一次排任務時，每一筆開著的任務帶哪些標籤。算關卡時找主任務的標籤用，不再多問一次 GitHub。
_OPEN_LABELS = {}
# 任務 → 主任務的編號，0 是沒有。排任務時一起讀，不再一筆一筆問。
_PARENTS = {}
# 這一次 plan 讀到的每一筆任務什麼時候開的。沒有狀態標籤的剛開出來，先等一下（腳手架 #268）。
_CREATED = {}
# 開出來多久之內不派。開任務與貼標籤不是同一個指令的話，中間的空檔會被當成沒有標籤的任務。
FRESH_SECONDS = 120


# 位子滿的時候先補誰（腳手架 #343）：離上線近的站先，同一站等最久的先，拿不到時間就編號小的先。
# 新任務一直開，舊的就一直輪不到；等越久越容易衝突，又要退回重跑。只改順序，不改派不派。
# 數字小的先。fac-ready 有 task/<編號> 分支的是退回的實作，排在新的實作前面。
FILL_ORDER = {"fac-evidence": 0, "fac-review-clean": 1, "fac-review-flagged": 1, "fac-in-pr": 2,
              "fac-ready+pr": 3, "fac-ready": 4, "fac-needs-spec": 5, "fac-triage": 6, None: 6}
# 每一筆第一次被看到帶著現在這個狀態標籤的時間。派工每分鐘看一次，所以差不到一分鐘。
# 這台機器上的事，放 tmp/。剛升級時每一筆都是同一個時間，照編號排。
LABEL_SINCE_FILE = ".factory/tmp/label-since.json"


def fill_order(factory: Path, issues):
    """回 {編號: 排序鍵}。讀不到檔案或分支就照編號，不擋派工。"""
    since = load_json(factory, LABEL_SINCE_FILE)
    now = now_utc()
    fresh = {}
    for i in issues:
        key = str(i["number"])
        label = status_label([l["name"] for l in i["labels"]]) or ""
        old = since.get(key)
        fresh[key] = old if isinstance(old, list) and old[:1] == [label] else [label, now]
    if fresh != since:
        try:
            save_json(factory, LABEL_SINCE_FILE, fresh)
        except OSError:
            pass
    refs = git(["for-each-ref", "--format=%(refname:lstrip=3)", "refs/remotes/origin/task/"],
               factory, check=False).stdout.split()
    has_branch = {r.removeprefix("task/") for r in refs}
    order = {}
    for i in issues:
        n = i["number"]
        label = status_label([l["name"] for l in i["labels"]])
        tag = "fac-ready+pr" if label == "fac-ready" and str(n) in has_branch else label
        order[n] = (FILL_ORDER.get(tag, len(FILL_ORDER)), fresh[str(n)][1], n)
    return order


def plan(factory: Path):
    issues = gh(
        ["issue", "list", "--state", "open", "--limit", "200",
         "--json", "number,title,labels,parent,createdAt"],
        factory,
    )
    _OPEN_LABELS.clear()
    _OPEN_LABELS.update({i["number"]: [l["name"] for l in i["labels"]] for i in issues})
    _PARENTS.update({i["number"]: (i.get("parent") or {}).get("number", 0) for i in issues if "parent" in i})
    _CREATED.update({i["number"]: i.get("createdAt") or "" for i in issues})
    order = fill_order(factory, issues)
    issues = sorted(issues, key=lambda i: order[i["number"]])
    jobs = []
    for issue in issues:
        if any(l["name"] in UPGRADE_LABELS or l["name"] == OUTER_LABEL for l in issue["labels"]):
            # 升級的請求不是產品產線的任務，由 upgrade_tick 處理（腳手架 #351）。
            continue
        label = status_label([l["name"] for l in issue["labels"]])
        if label and label.startswith("衝突:"):
            jobs.append((issue["number"], label, None, "兩個狀態標籤。停下來，不要猜", []))
            continue
        skill, note = DISPATCH[label]
        jobs.append((issue["number"], label or NO_LABEL, skill, note,
                     [l["name"] for l in issue["labels"]]))
    return jobs


def load_factory(factory: Path):
    """讀工廠宣告。缺了就停下來，不要猜。"""
    path = factory / FACTORY_FILE
    if not path.is_file():
        die(f"找不到 {FACTORY_FILE}。那一份宣告「這座工廠怎麼跑」，少了它派不了工。")
    d = json.loads(path.read_text(encoding="utf-8"))
    cmd = (d.get("worker") or {}).get("command") or ""
    if not cmd or cmd.startswith("{{"):
        die("factory.json 的 worker.command 還沒填。\n"
            "建廠第 4 站該填它。見腳手架的 docs/factory-setup.md 第 3 節的驗收清單。")
    return d


def fresh_conf(factory: Path, conf):
    """每次排任務之前重讀 factory.json 的 dispatch（腳手架 #188）。接力跑很久，開頭讀的那一份會舊。

    讀 fetch 下來的預設分支那一版，不讀工作目錄：主 checkout 上有工人時這一輪不 pull。
    廠主在本機改了還沒 commit 的話照舊讀本機的，那是他正在試的。
    只換 dispatch。worker 與 isolation 要跟磁碟上的腳本同一版。
    讀到壞的就沿用手上那一份並印出來，不要整座停掉。"""
    if git(["diff", "--quiet", "HEAD", "--", FACTORY_FILE], factory, check=False).returncode == 0:
        shown = git(["show", f"origin/{default_branch(factory)}:{FACTORY_FILE}"], factory, check=False)
        text = shown.stdout if shown.returncode == 0 else None
    else:
        text = None
    try:
        if text is None:
            text = (factory / FACTORY_FILE).read_text(encoding="utf-8")
        d = json.loads(text).get("dispatch")
        if not isinstance(d, dict):
            raise ValueError("沒有 dispatch")
        new = {**conf, "dispatch": d}
        problem = dispatch_problem(d)
        if problem:
            raise ValueError(problem)
    except (OSError, ValueError, AttributeError) as e:
        print(f"設定   factory.json 的 dispatch 讀不了：{e}。沿用上一份")
        return conf
    if d != conf.get("dispatch"):
        print("設定   factory.json 的 dispatch 變了。這一次排任務起用新的，在跑的工人不受影響")
    return new


def dispatch_problem(d):
    """dispatch 裡隨時會被改的那兩格寫壞了沒有。沒有回 None。"""
    n = d.get("parallel", 1)
    if isinstance(n, bool) or not isinstance(n, int) or n < 1:
        return f"parallel 要是 1 以上的整數，現在是 {n!r}"
    return gates_problem(d.get("gates"))


def gates_problem(gates):
    if gates is None:
        return None
    if not isinstance(gates, dict):
        return "gates 要是一格一個值的物件"
    odd = [k for k in gates if k not in GATE_IDS and k != "note"]
    if odd:
        return f"gates 有不認得的格子：{'、'.join(odd)}"
    bad = [g for g in GATE_IDS if gates.get(g, "stop") not in ("stop", "auto")
           and not (g == UI_GATE_ID and gates.get(g) == UI_GATE)]
    if bad:
        return f"gates 的 {'、'.join(bad)} 只能是 stop 或 auto（需求那一格還可以是 {UI_GATE}）"
    return None


def worker_argv(template: str, skill: str, task: int):
    """把宣告裡的指令樣板展開。{skill} 與 {task} 是它的兩個洞。"""
    if "{skill}" not in template:
        die("worker.command 裡沒有 {skill}。那樣起來的工人不知道自己是哪一站。")
    return [
        part.replace("{skill}", skill).replace("{task}", str(task))
        for part in template.split()
    ]


def ledger_last_day(factory: Path, section: str):
    """工廠帳本某一節最後一列的日期。排程不是服務，帳本就是那個時鐘。

    監控看「量測」，外迴圈看「帳」。不分節的話，監控每天記一列，外迴圈永遠不到期。
    帳本沒有那一節（舊的格式）就看整份。"""
    path = factory / LEDGER
    if not path.is_file():
        return None
    days, everywhere, current = [], [], ""
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("## "):
            current = line[3:].strip()
            continue
        m = re.match(r"\|\s*(20\d\d-\d\d-\d\d)\b", line)
        if not m:
            continue
        everywhere.append(m.group(1))
        if current == section:
            days.append(m.group(1))
    has_section = any(l.strip() == f"## {section}"
                      for l in path.read_text(encoding="utf-8").splitlines())
    pool = days if has_section else everywhere
    return max(pool) if pool else None


def outer_read_until(factory: Path):
    """上一次外迴圈讀到哪一天。外迴圈的起點與到期都看它（腳手架 #412）。

    原本看帳本「帳」的最後一列。但每一次改工廠都記一列，升級與對話裡的小改動也算，
    起點就被往後推，一次只讀得到一天；常改工廠的話也一直不到期。
    所以改看 .factory/outer/log.jsonl：找問題跑完的那幾次，記的 read_until。
    舊的紀錄沒有 read_until，跑完而不是失敗的那幾次拿結束那天。一次都沒有才退回看帳本。"""
    path = factory / OUTER_DIR / "log.jsonl"
    days = []
    if path.is_file():
        for line in path.read_text(encoding="utf-8").splitlines():
            try:
                e = json.loads(line)
            except ValueError:
                continue
            if e.get("read_until"):
                days.append(e["read_until"][:10])
            elif "read_until" not in e and e.get("stage") in ("done", "nothing", "dropped") and e.get("at"):
                days.append(e["at"][:10])
    return max(days) if days else ledger_last_day(factory, "帳")


def ledger_digest(factory: Path):
    """帳本整份的雜湊。監控站停下來時，用它分「帳本完全沒動」與「動了卻沒有量測那一列」（腳手架 #264）。"""
    path = factory / LEDGER
    return hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None


# 監控停下來的兩種，派工印的字。
STOPPED_WORDS = {
    "untouched": "沒有寫進帳本",
    "no-row": "改了帳本，但「量測」表格沒有今天（UTC）那一列。文字段落不算，見 fac-monitor 3.4",
}


def today():
    # 帳本的日期一律 UTC（腳手架 #178）。工人在 container 裡是 UTC，派工用主機本地時間的話，
    # UTC+8 的工廠在 00:00 到 08:00 跑的監控寫的是前一天，派工判成沒寫帳本。
    return datetime.now(timezone.utc).date()


def due(factory: Path, conf, outcomes):
    """該不該跑監控與外迴圈。算出來的，不是排程器叫的。回 (監控, 外迴圈)，不到期的是 None。"""
    from datetime import date
    every = (conf.get("dispatch") or {}).get("improve_every_days", 7)
    monitor = improve = None
    last = ledger_last_day(factory, "量測")
    if last is None:
        monitor = "監控（帳本的量測還是空的，所以第一輪就該跑）"
    else:
        gap = (today() - date.fromisoformat(last)).days
        if gap >= 1:
            monitor = f"監控（帳本量測最後一列是 {last}，{gap} 天前）"
    # 外迴圈的時鐘是上一次外迴圈讀到哪一天，或派工上一次開外迴圈的那一天，取晚的。
    # 不看帳的最後一列：每一次改工廠都記一列，常改工廠就一直不到期（腳手架 #412）。
    marks = [d for d in (outer_read_until(factory),
                         (outcomes.get(IMPROVE_KEY) or {}).get("day")) if d]
    last = max(marks) if marks else None
    gap = (today() - date.fromisoformat(last)).days if last else None
    if gap is None or gap >= every:
        since = f"距今 {gap} 天" if gap is not None else "帳還是空的"
        improve = f"外迴圈（{since}，門檻 {every}）"
    return monitor, improve


def load_state(factory: Path):
    path = factory / STATE_FILE
    if path.is_file():
        return json.loads(path.read_text(encoding="utf-8"))
    return {}


def save_state(factory: Path, state):
    save_json(factory, STATE_FILE, state)


def load_json(factory: Path, name: str):
    path = factory / name
    if path.is_file():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except ValueError:
            return {}
    return {}


def save_json(factory: Path, name: str, data):
    # 主迴圈與工人的執行緒都會寫。先複製一份再寫，寫的時候上鎖（腳手架 #128）。
    with WRITE_LOCK:
        # 先寫旁邊再換過去。寫到一半斷電的話，原本那一份還在（腳手架 #203）。
        path = factory / name
        tmp = factory / ".factory" / "tmp" / (path.name + ".tmp")
        tmp.parent.mkdir(parents=True, exist_ok=True)
        tmp.write_text(
            json.dumps(dict(data), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        os.replace(tmp, path)


def now_utc():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def mark_started(factory: Path, key: str, skill: str, sig=None):
    """派工決定派這一筆：記下開始時間（腳手架 #145）。回那個時間。"""
    started = now_utc()
    with WRITE_LOCK:
        running = load_json(factory, RUNNING_FILE)
        running[key] = {"skill": skill, "signature": sig, "started": started}
        save_json(factory, RUNNING_FILE, running)
    return started


def mark_done(factory: Path, key: str):
    """這一筆不跑了（結束、或準備失敗沒起來）：拿掉，回它的開始時間。"""
    with WRITE_LOCK:
        running = load_json(factory, RUNNING_FILE)
        rec = running.pop(key, None) or {}
        save_json(factory, RUNNING_FILE, running)
    return rec.get("started")


def note_pid(factory: Path, key: str, pid: int):
    """記下工人的行程。派工被砍掉而工人還活著的話，下一輪靠它認出來（腳手架 #203）。"""
    with WRITE_LOCK:
        running = load_json(factory, RUNNING_FILE)
        if key in running:
            running[key]["pid"] = pid
            save_json(factory, RUNNING_FILE, running)


def note_machine(factory: Path, key: str, machine: str, run_id: str, labels):
    """記下這一筆在哪一台輔機跑。沒有這一格就是在主機。主機重開之後靠它接回來（腳手架 #354）。"""
    with WRITE_LOCK:
        running = load_json(factory, RUNNING_FILE)
        if key in running:
            running[key].update(machine=machine, remote_id=run_id, labels=sorted(labels))
            save_json(factory, RUNNING_FILE, running)
    SENT[int(key)] = {"machine": machine, "id": run_id}


def remote_env(machine: str, run_id: str, argv, slot=None):
    """叫 sandbox.py 把這個工人起在輔機上。環境變數一路經過 run-worker.sh 傳到那裡。"""
    env = [f"FAC_MACHINE={machine}", f"FAC_REMOTE_ID={run_id}"]
    if slot:
        env.append(f"FAC_DEPS_SLOT={json.dumps(slot)}")
    return ["env", *env, *argv]


def pick_machine(factory: Path, conf, skill: str, running):
    """這一筆派到哪一台輔機。沒有就回 None，在主機跑。

    先用輔機：主機的位子留給只能在主機跑的站。派之前自己再問一次，不看檔案裡的記號。"""
    if remote is None or skill not in REMOTE_OK or skill not in container_skills(conf):
        return None
    try:
        listed = remote.machines(conf)
    except ValueError as e:
        print(f"輔機   {e}。都在主機跑")
        return None
    for m in listed:
        # 每一台自己設定跑哪幾站（腳手架 #354）。沒寫就是 REMOTE_OK 全部；寫了也只認 REMOTE_OK 裡的。
        if m.get("skills") is not None and skill not in m["skills"]:
            continue
        used = sum(1 for n in running if (SENT.get(n) or {}).get("machine") == m["name"])
        if used >= m["slots"] or time.monotonic() - MACHINE_OFF.get(m["name"], float("-inf")) < MACHINE_RETRY_SECONDS:
            continue
        why = remote.ready(factory, m, conf)
        if not why:
            return m["name"]
        MACHINE_OFF[m["name"]] = time.monotonic()
        print(f"輔機   {m['name']} 現在不能派：{why}。先在主機跑，{MACHINE_RETRY_SECONDS // 60} 分鐘後再看")
    return None


def lost_evidence(factory: Path, outcomes, number: int, prefix="") -> bool:
    """證據沒有收回來的這一筆，換回派它時的標籤，重跑驗證站（腳手架 #354）。還沒換好就回 False。

    驗證站是先貼證據留言、換 fac-evidence，檔案之後才收回來。不換回去的話，
    沒有證據的這一筆進得了核准與自動合併。換不了（例如 GitHub 連不到）就留著，下一次排任務再試。"""
    back = (outcomes.get(LOST_KEY) or {}).get(str(number))
    if not back:
        return True
    now = current_signature(factory, number)
    if now == UNREAD:
        return False
    if (now or "").split("|")[0] == SHIP_LABEL:
        print(f"{prefix}       證據留言貼了，檔案沒有收回來。換回 {back}，重跑驗證站")
        if not edit_labels(factory, number, add=[back], remove=[SHIP_LABEL]):
            return False
    with WRITE_LOCK:
        outcomes[LOST_KEY].pop(str(number), None)
        save_json(factory, OUTCOME_FILE, outcomes)
    return True


def mark_lost(factory: Path, outcomes, key: str, skill: str, sig: str):
    if skill in VERIFY_TREE:
        with WRITE_LOCK:
            outcomes.setdefault(LOST_KEY, {})[key] = sig.split("|")[0]
            save_json(factory, OUTCOME_FILE, outcomes)


def container_skills(conf):
    """跑在 container 裡的站。沒有映像就一站都不算。"""
    c = (conf.get("worker") or {}).get("container") or {}
    return set(c.get("skills") or []) if c.get("image") else set()


def sandbox_down(conf):
    """有站要跑在 container 而執行層連不到，回一句原因。連得到、或用不到就回 None（腳手架 #203）。

    開機後 cron 可能比執行層先好。不先看的話工人起不來，記成失敗，要人出手，而工人沒有錯。"""
    if not container_skills(conf):
        return None
    if sandbox is None:
        return "找不到 .factory/sandbox.py，不知道怎麼起 container"
    try:
        return sandbox.pick(conf).down()
    except ValueError as e:
        return str(e)


def fresh_image(factory: Path, conf):
    """工人的映像跟 .factory/worker/ 不一致就先重建，再起工人（腳手架 #293）。

    映像是做的那一刻的快照。改了 .factory/worker/ 而沒有人重建，工人一直用舊的，什麼提醒都沒有：
    factory-console 有 309 輪的 log 因此全部是空的，三個關卡都過了。

    重建失敗不停產線：舊的映像還在，照舊派，開一筆提醒，一小時後再試。
    主 checkout 在預設分支上（前面看過），所以建進去的是合併過的版本。沒 commit 的改動不建。"""
    if not container_skills(conf) or not (factory / ".factory" / "worker" / "Dockerfile").is_file():
        return
    last = load_json(factory, IMAGE_FILE)
    if last.get("at"):
        ago = datetime.now(timezone.utc) - datetime.strptime(last["at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        if ago < timedelta(minutes=IMAGE_RETRY_MINUTES):
            return
    shown = git(["status", "--porcelain", "--", ".factory/worker"], factory, check=False)
    if shown.returncode != 0 or shown.stdout.strip():
        print("映像   .factory/worker/ 有沒 commit 的改動，不看映像新不新")
        return
    try:
        done = subprocess.run([sys.executable, ".factory/ci.py", "build", "--if-stale"], cwd=factory,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                              errors="replace", timeout=IMAGE_TIMEOUT_SECONDS)
        code, out = done.returncode, done.stdout
    except subprocess.TimeoutExpired:
        code, out = 1, f"{IMAGE_TIMEOUT_SECONDS // 60} 分鐘還沒建完，停掉了"
    lines = out.strip().splitlines()
    if code == 0:
        if lines:
            print("映像   跟 .factory/worker/ 不一致，重建好了。下一個工人就用新的")
            for line in lines:
                if line.startswith("ci："):
                    print(f"       {line[3:]}")
        if last:
            if last.get("issue"):
                subprocess.run(station_marked(["gh", "issue", "close", str(last["issue"]), "--comment", "派工：映像重建好了。"]),
                               cwd=factory, capture_output=True, text=True)
            (factory / IMAGE_FILE).unlink(missing_ok=True)
        return
    print("映像   跟 .factory/worker/ 不一致，重建失敗。沿用舊的照樣派，一小時後再試。最後的輸出：")
    for line in lines[-10:]:
        print(f"       │ {line}")
    (factory / IMAGE_FILE).parent.mkdir(parents=True, exist_ok=True)
    save_json(factory, IMAGE_FILE, {"at": now_utc(),
                                    "issue": last.get("issue") or remind_image(factory, lines[-20:])})


def remind_image(factory: Path, tail):
    """映像重建失敗，開一筆提醒。回編號；開不了回 None。已經有一筆開著就用那一筆。"""
    open_ones = subprocess.run(
        ["gh", "issue", "list", "--state", "open", "--search", f"{IMAGE_TITLE} in:title",
         "--json", "number", "--jq", ".[].number"],
        cwd=factory, capture_output=True, text=True,
    )
    if open_ones.returncode == 0 and open_ones.stdout.strip():
        return open_ones.stdout.split()[0]
    path = factory / ".factory" / "tmp" / "dispatch-image.md"
    path.write_text(
        "派工：`.factory/worker/` 改過了，工人的映像要重建，派工自己建失敗了。\n\n"
        "產線沒有停，工人還在用**舊的**映像：這次改動對工人還沒有生效。派工每小時再試一次，好了會關掉這一筆。\n\n"
        "要自己看就在主 checkout 跑 `python3 .factory/ci.py build --if-stale`。最後的輸出：\n\n"
        "```\n" + "\n".join(tail) + "\n```\n", encoding="utf-8")
    done = subprocess.run(
        ["gh", "issue", "create", "--title", IMAGE_TITLE, "--label", "fac-needs-decision", "--body-file", str(path)],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0 or not done.stdout.strip():
        print(f"映像   提醒開不了：{done.stderr.strip()}")
        return None
    url = done.stdout.strip().splitlines()[-1]
    print(f"映像   開了提醒 {url}")
    return url.rsplit("/", 1)[-1]


def still_alive(factory: Path, conf, key: str, rec) -> bool:
    """上一輪留下的這一筆，工人是不是還在跑。

    只有派工被砍掉、機器沒重開時才會。行程編號會被重用，所以連指令裡的 skill 一起比。"""
    skill = rec.get("skill") or ""
    if rec.get("pid"):
        try:
            done = subprocess.run(["ps", "-ww", "-o", "command=", "-p", str(rec["pid"])],
                                  capture_output=True, text=True)
            if done.returncode == 0 and skill and skill in done.stdout:
                return True
        except OSError:
            pass
    if skill in container_skills(conf):
        # 起 container 的那個行程死了，container 可能還在。標籤是 run-worker.sh 範本貼的。
        task = MONITOR_TASK if key == MONITOR_KEY else key
        return sandbox.pick(conf).alive({"fac.skill": skill, "fac.task": task}, factory)
    return False


def station_of(skill: str, spec):
    """次數算在哪一格。規格站每一道各自算：一筆正常就要起好幾次（腳手架 #224）。"""
    if skill != "fac-spec":
        return skill
    if (spec or {}).get("phase") in ("implementing", "done"):
        return f"{skill} 收尾"
    approvals = (spec or {}).get("approvals") or {}
    stage = next((s for s in SPEC_STAGES if not (approvals.get(s) or {}).get("approved")), "拆子任務")
    return f"{skill} {stage}"


def station_max(conf) -> int:
    try:
        return max(1, int((conf.get("dispatch") or {}).get("max_starts_per_station", STATION_MAX)))
    except (TypeError, ValueError):
        return STATION_MAX


def station_starts(outcomes, key: str, station: str):
    return ((outcomes.get(STATION_KEY) or {}).get(key) or {}).get(station) or []


def count_start(outcomes, key: str, station: str, skill: str):
    """起工人之前記一次，帶為什麼起。呼叫端拿著 WRITE_LOCK，自己存檔。"""
    rows = outcomes.setdefault(STATION_KEY, {}).setdefault(key, {}).setdefault(station, [])
    last = outcomes.get(key) or {}
    back = ((outcomes.get(AUTOPILOT_KEY) or {}).get(key) or {}).pop("back", None) if skill == "fac-implement" else None
    if back:
        why = f"派工退回：{back}"
    elif not rows:
        why = "第一次"
    elif last.get("result") == "stopped":
        why = "停下來，回答之後再派"
    elif last.get("result") == "failed":
        why = "失敗之後再派"
    elif last.get("result") == "redo":
        why = "風險說明對不上 PR 的 head，重跑"
    elif skill in ("fac-implement", "fac-spec"):
        why = "退回，理由在任務的留言"
    else:
        why = "又走到這一站"
    rows.append({"at": now_utc(), "why": why})


def uncount_start(outcomes, key: str):
    """最後起的那一次不算：撞到用量上限或被砍掉。沒有做完任何事，不是繞圈。呼叫端拿著 WRITE_LOCK。"""
    stations = (outcomes.get(STATION_KEY) or {}).get(key) or {}
    # 一筆任務同時只有一個工人，所以沒有結果、時間最晚的那一列就是它。
    open_rows = [rows for rows in stations.values() if rows and "result" not in rows[-1]]
    if open_rows:
        max(open_rows, key=lambda rows: rows[-1].get("at", "")).pop()


RESULT_WORDS = {"advanced": "往前了", "stopped": "停下來", "failed": "失敗", "reworked": "退回實作站",
                "redo": "要重跑", "no-commit": "沒有新 commit", "unread": "讀不到任務"}


def station_full(factory: Path, state, outcomes, number: int, label: str, station: str, most: int):
    """這一站起滿了：換成 fac-needs-decision，留言列出每一次（腳手架 #224）。換不了標籤就下一次重排再試。

    計數在這裡歸零。廠主回答完換回去就是重新開始算，不歸零的話馬上又停。"""
    key = str(number)
    if not to_decision(factory, number, label):
        print("       換不了標籤。下一次重排再試")
        return
    with WRITE_LOCK:
        rows = station_starts(outcomes, key, station)
        table = "\n".join(f"| {i} | {r.get('at', '')} | {r.get('why', '')} | {RESULT_WORDS.get(r.get('result'), '不知道')} |"
                          for i, r in enumerate(rows, 1))
        ((outcomes.get(STATION_KEY) or {}).get(key) or {}).pop(station, None)
        # 記成停下來：換回去再派時，write_answers 才會把廠主的回答抄給工人。
        # 簽名換成這一站的標籤：重新派工要照它換回去，而最後結束的那一次可能是別站（腳手架 #326）。
        outcomes[key] = {**(outcomes.get(key) or {}), "signature": label, "result": "stopped", "at": now_utc()}
        state[key] = STOPPED_LABEL
        save_json(factory, OUTCOME_FILE, outcomes)
        save_state(factory, state)
    tmp = factory / ".factory" / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    path = tmp / f"dispatch-{number}.md"
    path.write_text(
        f"派工：這一筆在同一站（`{station}`）起過 {len(rows)} 次了，停下來等你。\n\n"
        f"上限是 {most} 次，退回的也算。再派多半只是繞圈（腳手架 #224）。\n\n"
        f"| 次 | 開始（UTC） | 為什麼起 | 結果 |\n|---|---|---|---|\n{table}\n\n"
        f"任務換成了 `{STOPPED_LABEL}`。看是需求寫得不夠清楚、還是該拆小，**寫在這則之後的留言，或直接改內文**，"
        f"然後把標籤換回 `{label}`。換回去之後重新從 0 算。\n", encoding="utf-8")
    subprocess.run(station_marked(["gh", "issue", "comment", key, "--body-file", str(path)]),
                   cwd=factory, capture_output=True, text=True)


def cut_off(factory: Path, state, outcomes, key: str, skill: str, sig, tail=(), why="killed"):
    """工人跑到一半被砍掉。撤掉簽名讓它重派，回 "cut"（腳手架 #203）。

    同一個簽名連續第 CUT_MAX 次就不放回去，換成 fac-needs-decision 等人，回 "stopped"：
    每一次都斷在同一個地方的話，再派只是繞圈。"""
    with WRITE_LOCK:
        uncount_start(outcomes, key)
        cuts = outcomes.setdefault(CUTS_KEY, {})
        rec = cuts.get(key) or {}
        count = rec.get("count", 0) + 1 if rec.get("signature") == sig else 1
        if count < CUT_MAX:
            cuts[key] = {"signature": sig, "skill": skill, "count": count, "at": now_utc(), "why": why}
            state.pop(key, None)
            save_json(factory, OUTCOME_FILE, outcomes)
            save_state(factory, state)
            return "cut"
        cuts.pop(key, None)
    moved = to_decision(factory, int(key), sig)
    with WRITE_LOCK:
        # 換不了標籤就留著簽名，不再派，plan 印「要人出手」。
        state[key] = STOPPED_LABEL if moved else sig
        save_state(factory, state)
        save_json(factory, OUTCOME_FILE, outcomes)
    report(factory, int(key), skill, "cut", 0, tail, [], moved,
           extra="最後一次是斷網：工人連不到模型的 API。" if why == "network" else
           "最後一次是輔機斷線太久或不見了，結果收不回來。" if why == "remote" else "")
    return "stopped"


def recover(factory: Path, conf, state, outcomes):
    """拿到鎖之後、清掉 dispatch-running.json 之前：裡面還在的每一筆都是被腰斬的（腳手架 #203）。

    起工人之前就記了簽名（5.5.4），而行程被砍掉就沒有人寫結果。不放回去的話，
    那一筆每一輪都印「已經派過了」，沒有失敗留言，也沒有提醒。
    簽名跟記下的不一樣，就是還沒起工人，或結果已經寫了，不用動。監控站沒有結果，自己會再起。

    跑在輔機上的不算被腰斬：工人還在那邊跑，或結果還在那邊。留在 dispatch-running.json，
    回它們的 (編號, 紀錄)，呼叫的人接回來（腳手架 #354）。"""
    back, held, away = [], [], {}
    for key, rec in load_json(factory, RUNNING_FILE).items():
        sig = rec.get("signature") if isinstance(rec, dict) else None
        if not key.isdigit() or not sig or state.get(key) != sig:
            continue
        skill = rec.get("skill") or ""
        if remote and rec.get("remote_id") and remote.unfinished(factory, rec["remote_id"]):
            away[key] = rec
            continue
        why = "killed"
        if rec.get("remote_id"):
            # 輔機那邊有結局了，主機在寫結果之前斷的。收齊的證據還在 worktree 裡，先搬回來；沒有就是沒收到。
            tree = (factory / ((conf.get("isolation") or {}).get("worktree_root") or "")).resolve() / f"verify-{key}"
            if (tree / EVIDENCE_DIR).is_dir():
                drop_verify_tree(factory, tree)
            else:
                why = "remote"
                mark_lost(factory, outcomes, key, skill, sig)
        if cut_off(factory, state, outcomes, key, skill, sig, why=why) == "cut":
            back.append(f"#{key} {skill}")
        else:
            held.append(f"#{key} {skill}")
            outcomes[key] = {"signature": sig, "skill": skill, "result": "stopped", "exit": None,
                             "blocked": 0, "started": rec.get("started"), "at": now_utc()}
            save_json(factory, OUTCOME_FILE, outcomes)
    if back:
        print(f"復原   上一輪派工被砍掉了。放回隊列：{'、'.join(back)}")
    if held:
        print(f"復原   連續 {CUT_MAX} 次跑到一半被砍掉，不再重派，等人看：{'、'.join(held)}")
    if away:
        print("復原   還在輔機上的，接回來：" + "、".join(f"#{k} {r['skill']}（{r.get('machine')}）" for k, r in away.items()))
    save_json(factory, RUNNING_FILE, away)
    return away


def rejoin(factory: Path, conf, state, outcomes, worker, away, pool, running):
    """主機重開之後，接回輔機上的工人（腳手架 #354）。跟新起的一樣佔位子、一樣判結果。

    run-worker.sh 只准驗證站停在 PR 分支的 head。主機不在的時候 PR 往前了，或 worktree 不見了，
    那一輪的證據就不能用：叫輔機停掉，放回隊列。"""
    base = (factory / ((conf.get("isolation") or {}).get("worktree_root") or "")).resolve()
    for key, rec in away.items():
        number, skill = int(key), rec["skill"]
        tree = base / f"verify-{number}"
        head = git(["rev-parse", "HEAD"], tree, check=False).stdout.strip() if tree.is_dir() else ""
        same = head and head == git(["rev-parse", f"origin/task/{number}"], factory, check=False).stdout.strip()
        if same:
            argv, cwd = remote_env(rec["machine"], rec["remote_id"], worker_argv(worker, skill, number)), tree
        else:
            argv, cwd = end_argv(factory, rec["remote_id"]), factory
        SENT[number] = {"machine": rec["machine"], "id": rec["remote_id"]}
        job = (number, skill, rec["signature"], argv, cwd, tree, None, rec.get("labels") or [])
        running[pool.submit(finish, factory, conf, state, outcomes, job, f"#{number} │ ")] = job


def ask_machines(factory: Path, conf):
    """問每一台輔機的狀況。它只給人看，出什麼錯都不能讓派工停下來。"""
    try:
        remote.refresh(factory, conf)
    except Exception as e:  # noqa: BLE001
        print(f"輔機   問不到狀況：{type(e).__name__} {e}")


def end_argv(factory: Path, run_id: str):
    return [sys.executable, str(factory / ".factory" / "remote.py"), "end", run_id, str(factory)]


def write_resumed(cwd: Path, number: int, skill: str, sig, outcomes):
    """重派被腰斬的那一筆：告訴工人上一輪可能做到一半（腳手架 #203）。不是就拿掉舊的那一份。"""
    path = cwd / RESUMED_FILE.format(n=number)
    rec = (outcomes.get(CUTS_KEY) or {}).get(str(number)) or {}
    if rec.get("signature") != sig:
        path.unlink(missing_ok=True)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    if rec.get("why") == "remote":
        # 那一輪的檔案在輔機上，收不回來。照「做過的不要再做」查的話，看到證據留言就不錄了。
        path.write_text(
            f"# #{number} 上一輪的檔案沒有收回來\n\n"
            f"派工寫的（腳手架 #354）。上一個 `{skill}` 的工人跑在輔機上，輔機斷線太久或不見了。"
            f"它不是自己失敗的。這是連續第 {rec['count']} 次，時間是 {rec['at']}（UTC）。\n\n"
            "**整輪重做。** GitHub 上可能已經有它貼的證據留言，但留言指的檔案不存在，不算數。"
            "照你那份 skill 從頭錄、從頭貼一則新的。\n", encoding="utf-8")
        print(f"       上一輪在輔機上，沒有收回來。寫了 {RESUMED_FILE.format(n=number)}")
        return
    how = ("斷網，連不到模型的 API（腳手架 #336）" if rec.get("why") == "network"
           else "機器重開，或行程被砍掉")
    path.write_text(
        f"# #{number} 上一輪跑到一半被砍掉了\n\n"
        f"派工寫的（腳手架 #203）。上一個 `{skill}` 的工人沒有跑完：{how}。"
        f"它不是自己失敗的。這是連續第 {rec['count']} 次，時間是 {rec['at']}（UTC）。\n\n"
        "**它可能已經做了一部分，而且做了的留在 GitHub 上。** 動手之前先照你那份 skill 的"
        "「上一輪斷在一半」查做到哪，做過的不要再做一次。\n", encoding="utf-8")
    print(f"       上一輪跑到一半被砍掉了，寫了 {RESUMED_FILE.format(n=number)}")


def fetch(factory: Path) -> bool:
    """跟上 GitHub。--prune：合併後刪掉的 spec/<n> 不留下來，不然派工會讀到舊的規格（腳手架 #172）。"""
    with FETCH_LOCK:
        return git(["fetch", "-q", "--prune", "origin"], factory, check=False).returncode == 0


def lock(factory: Path):
    """同一時間只准一輪。拿不到就回 None，呼叫端安靜地結束 —— cron 下一輪會再來。"""
    path = factory / LOCK_FILE
    path.parent.mkdir(parents=True, exist_ok=True)
    f = open(path, "w")
    try:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        f.close()
        return None
    f.write(str(os.getpid()))
    f.flush()
    return f


def sync(factory: Path, pull: bool, busy: str = ""):
    """派工讀工作目錄的 spec.json，而核准落在 GitHub。先跟上，不然看不到核准（#2）。

    工作目錄有改動就不 pull，印出來。那些改動是廠主的，不替他處理。
    回 False 表示主 checkout 跟 GitHub 分岔了：跑在主 checkout 的站這一輪不派（腳手架 #119）。
    busy 是 run 因為主 checkout 有工人而不 pull 時，那個工人是誰（腳手架 #185）。"""
    if not fetch(factory):
        print("同步   fetch 失敗。讀到的 spec.json 可能是舊的")
        return True
    behind = git(["rev-list", "--count", "HEAD..@{upstream}"], factory, check=False)
    n = int(behind.stdout.strip() or 0) if behind.returncode == 0 else 0
    ahead = git(["rev-list", "--count", "@{upstream}..HEAD"], factory, check=False)
    m = int(ahead.stdout.strip() or 0) if ahead.returncode == 0 else 0
    if n and m:
        # 本機有沒推上去的 commit，GitHub 又往前了。pull --ff-only 永遠失敗，
        # 照舊派的話主 checkout 上的站整晚讀舊檔（腳手架 #119）。
        log = git(["log", "--oneline", "@{upstream}..HEAD"], factory, check=False).stdout.strip()
        print(f"同步   **主 checkout 跟 GitHub 分岔了**：本機多 {m} 個 commit、少 {n} 個。"
              "跑在主 checkout 的站這一輪不派。要人處理：rebase 或丟掉本機那幾個 commit")
        for line in log.splitlines()[:10]:
            print(f"       本機多的：{line}")
        return False
    if n == 0:
        return True
    if not pull:
        if busy:
            print(f"同步   落後 GitHub {n} 個 commit。主 checkout 有工人在跑（{busy}），這一輪不 pull")
        else:
            print(f"同步   落後 GitHub {n} 個 commit。run 會先 pull")
        return True
    if git(["status", "--porcelain", "--untracked-files=no"], factory, check=False).stdout.strip():
        print(f"同步   落後 GitHub {n} 個 commit，但工作目錄有改動，沒有 pull。讀到的 spec.json 可能是舊的")
        return True
    done = git(["pull", "-q", "--ff-only"], factory, check=False)
    if done.returncode != 0:
        print(f"同步   pull --ff-only 失敗，照舊讀本機的：{done.stderr.strip()}")
    else:
        print(f"同步   pull 了 {n} 個 commit")
    return True


def off_default_branch(factory: Path) -> str:
    """主 checkout 不在預設分支上，回一句為什麼。在就回空字串（腳手架 #288）。

    在對話裡直接在主 checkout 開分支，cron 叫起來的派工就跑在那個分支的程式與設定上，
    看起來正常，而 pull 不進新版。範本 CLAUDE.md 寫了「改東西開 worktree」，這裡往上推一層。
    detached HEAD 也算不在。"""
    cur = git(["rev-parse", "--abbrev-ref", "HEAD"], factory, check=False).stdout.strip()
    base = default_branch(factory)
    if cur == base:
        return ""
    where = "detached HEAD" if cur in ("", "HEAD") else f"`{cur}`"
    return (f"主 checkout 在 {where}，不在 `{base}`。派工跑在別的分支的程式與設定上，也 pull 不進新版。"
            f"要人處理：先存好那裡的改動，`git -C {factory} switch {base}`；改東西用 git worktree")


def placeholders(factory: Path):
    """宣告裡還沒填的格子。建廠第 5 站該擋，沒擋到就在這裡擋（#10）。"""
    out = []

    # 不適用的格子不用填。兩種寫法：物件裡帶 "applicable": false（例如 login），
    # 或旁邊一格 "<名字>_applicable": false（例如 ci_when_personal_data）。
    def walk(v, path, name):
        if isinstance(v, dict):
            if v.get("applicable") is False:
                return
            for k, x in v.items():
                if v.get(f"{k}_applicable") is False:
                    continue
                walk(x, f"{path}.{k}" if path else k, name)
        elif isinstance(v, list):
            for i, x in enumerate(v):
                walk(x, f"{path}[{i}]", name)
        elif isinstance(v, str) and "{{" in v:
            out.append(f"{name} 的 {path}")

    for name in (CONTRACT_FILE, CHECKS_FILE):
        path = factory / name
        if not path.is_file():
            out.append(f"{name}（整份不在）")
            continue
        walk(json.loads(path.read_text(encoding="utf-8")), "", Path(name).name)
    return out


def run_worker(argv, cwd, prefix="", on_start=None):
    """起工人，輸出照樣印出來，同時留最後幾行與被擋的動作。on_start 拿到它的行程編號。

    派工要拿它判斷工人怎麼結束的。被擋的動作不靠工人自述（#15）。"""
    tail = collections.deque(maxlen=TAIL_LINES)
    blocked = []
    asked = None
    try:
        proc = subprocess.Popen(argv, cwd=cwd, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                                text=True, errors="replace")
    except OSError as e:
        return 127, [f"起不了工人：{e}"], []
    if on_start:
        on_start(proc.pid)
    for line in proc.stdout:
        with WRITE_LOCK:
            sys.stdout.write(prefix + line)
            sys.stdout.flush()
        line = line.rstrip("\n")
        if line.startswith(BLOCKED_PREFIX):
            blocked.append(line[len(BLOCKED_PREFIX):])
        else:
            tail.append(line)
            if ASK_RE.match(line) or BROKEN_RE.match(line):
                asked = line
    lines = list(tail)
    if asked and asked not in lines:
        # 問題寫得長，標題被擠出最後幾行。補回去，不然派工以為它做完了（腳手架 #202）。
        lines.insert(0, asked)
    return proc.wait(), lines, blocked


def pr_state(factory: Path, number: int):
    """任務的 PR 現在的狀態：OPEN、MERGED 或 CLOSED。讀不到回 None。

    PR 用實作站的分支找，跟 fac-ship 2.0 同一條路（腳手架 #110）。"""
    done = subprocess.run(
        ["gh", "pr", "view", f"task/{number}", "--json", "state", "--jq", ".state"],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        return None
    return done.stdout.strip() or None


# 工人結束時讀不到任務。它不是任何一個簽名，finish 看到它不判往前了（腳手架 #302）。
UNREAD = "讀不到"
# 讀不到時隔幾秒再讀一次。GitHub 暫時出錯多半幾十秒內就好。
UNREAD_RETRY = (5, 15, 40)


def current_signature(factory: Path, number: int):
    """工人結束之後，這筆任務現在的簽名。任務關了回 None。

    讀不到就隔幾秒重試，還是讀不到回 UNREAD，並把 gh 的錯誤印進 log。
    finish 原本只比跟派它時一不一樣，讀不到也算不一樣，判成往前了，任務從此每一輪都「已經派過了」（腳手架 #302）。"""
    for wait in (0, *UNREAD_RETRY):
        if wait:
            time.sleep(wait)
        done = subprocess.run(
            ["gh", "issue", "view", str(number), "--json", "state,labels"],
            cwd=factory, capture_output=True, text=True,
        )
        if done.returncode == 0:
            try:
                d = json.loads(done.stdout)
                break
            except ValueError:
                err = "回來的不是 JSON"
        else:
            err = (done.stderr or "").strip()[-300:] or f"結束碼 {done.returncode}"
        print(f"       工人結束後讀不到 #{number}：{err}")
    else:
        return UNREAD
    if d.get("state") != "OPEN":
        return None
    label = status_label([l["name"] for l in d.get("labels", [])])
    if label == SHIP_LABEL and pr_state(factory, number) == "MERGED":
        # 上線站跑完沒關掉任務，簽名要跟派它時一樣，才判得出它停下來了。
        return f"{label}|{MERGED_MARK}"
    spec = spec_for(factory, number) if DISPATCH.get(label, (None,))[0] == "fac-spec" else None
    sig = signature(label or "（沒有）", spec)
    if spec and spec.get("phase") == "implementing":
        # 跟派它時同一個記號，才判得出規格站有沒有補開子任務（腳手架 #122、#129）。
        sig += children_mark(factory, number)[0]
    return sig


def drop_stale_ready(factory: Path, number: int, rework, prefix=""):
    """實作站換回 fac-in-pr 時撕錯了標籤，任務同時帶 fac-ready 與 fac-in-pr（腳手架 #306）。

    派工退回時撕掉了 fac-evidence、貼 fac-ready，工人卻照留言的前一句去撕 fac-evidence。
    PR 在、而且這一輪有新的 commit，就是做完了、只差撕標籤：派工替它撕掉 fac-ready，回新的簽名。
    退回的一輪 head 沒變，不撕 —— 那要照 #100 送到待決定，這裡不判。撕不掉回 None，照衝突停下來。"""
    head = remote_head(factory, number)
    if not head or (rework and head == rework[1]):
        return None
    if not edit_labels(factory, number, remove=["fac-ready"]):
        return None
    print(f"{prefix}       任務同時帶 fac-ready 與 fac-in-pr，PR 有新的 commit。派工替它撕掉 fac-ready")
    return "fac-in-pr"


def ask_section(tail):
    """工人最後的輸出裡「## 要廠主決定」那一段，跟其餘的輸出。沒有那一段回 ("", tail)（腳手架 #262）。

    那一段到下一個二級標題（通常是「## 工廠回饋」）為止，三級的「### 問題 N」（舊的寫「### 選項」）算在裡面。
    有好幾段取最後一段：前面的多半是工人引用的舊問題。"""
    starts = [i for i, l in enumerate(tail) if ASK_RE.match(l) and l.lstrip().startswith("## ")]
    if not starts:
        return "", tail
    i = starts[-1]
    j = next((k for k in range(i + 1, len(tail)) if tail[k].startswith("## ")), len(tail))
    return "\n".join(tail[i:j]).strip(), tail[:i] + ["（「要廠主決定」那一段搬到上面了）"] + tail[j:]


STATION_TAG = "<!-- fac-station: dispatch -->"
STATION_TAG_RE = re.compile(r"<!-- fac-station: [a-z0-9-]+ -->")


def station_marked(cmd):
    """派工自己貼的留言，第一行加站名註記（腳手架 #311）。控制台照它歸站，不照留言當下的標籤猜。
    --body 與 --comment 改值；--body-file 改檔案的內容，那些檔案都是派工自己剛寫的。"""
    cmd = list(cmd)
    for i, a in enumerate(cmd[:-1]):
        if a in ("--body", "-b", "--comment", "-c"):
            if not cmd[i + 1].startswith(STATION_TAG):
                cmd[i + 1] = f"{STATION_TAG}\n{cmd[i + 1]}"
        elif a in ("--body-file", "-F"):
            path = Path(cmd[i + 1])
            text = path.read_text(encoding="utf-8")
            if not text.startswith(STATION_TAG):
                path.write_text(f"{STATION_TAG}\n{text}", encoding="utf-8")
    return cmd


def unmark(body) -> str:
    """留言拿掉第一行的站名註記再讀。字頭、第一行的 commit 都照拿掉之後的算（腳手架 #311）。"""
    body = body or ""
    first, nl, rest = body.partition("\n")
    return rest if nl and STATION_TAG_RE.fullmatch(first.strip()) else body


def defang(text: str) -> str:
    """工人寫的字移出程式碼區塊之前，拿掉會自己動的東西（腳手架 #262）。

    區塊裡什麼都不會渲染；搬出來之後圖片會被 GitHub 抓（網址裡帶得出資料）、@ 會通知人、
    HTML 會渲染。工人讀過別人寫的字，這一則是它往外寫字的出口，只留要人點才會動的連結。

    區段裡（圍欄、行內反引號）不轉：那裡本來就不渲染，轉了 `&lt;` 會原樣露出來（腳手架 #313）。
    認不準是不是區段的一律當成外面，寧可多轉：
    - 圍欄只認頂格的，而且每一行像圍欄的都頂格、成對。有縮排的圍欄可能在清單裡，清單結束之後的字 GitHub 會渲染。
    - 行內程式碼不跨行、不含 `|`（表格先照 `|` 切格），前面有反斜線的反引號不算開頭。"""
    lines = text.splitlines(keepends=True)
    inside = _fenced_lines(lines)
    return "".join(line if i in inside else _defang_inline(line) for i, line in enumerate(lines))


FENCE_LIKE_RE = re.compile(r"^\s*(`{3,}|~{3,})")


def _fenced_lines(lines) -> set:
    """頂格圍欄裡的行（連圍欄本身）。有一行認不準就回空的，整段照外面轉。"""
    inside, fence, start = set(), None, 0
    for i, line in enumerate(lines):
        m = FENCE_LIKE_RE.match(line)
        if fence is None:
            if not m:
                continue
            run = m.group(1)
            if line[0] not in "`~" or (run[0] == "`" and "`" in line.strip()[len(run):]):
                return set()
            fence, start = run, i
        else:
            if not m:
                continue
            if line[0] not in "`~":
                return set()
            run = m.group(1)
            if run[0] == fence[0] and len(run) >= len(fence) and not line.strip()[len(run):]:
                inside.update(range(start, i + 1))
                fence = None
            elif run[0] == fence[0] or line.strip()[len(run):] == "":
                return set()
    return set() if fence else inside


def _defang_outside(text: str) -> str:
    text = text.replace("![", "!\u200b[").replace("<", "&lt;")
    return re.sub(r"@(?=[A-Za-z0-9])", "@\u200b", text)


def _defang_inline(line: str) -> str:
    """一行裡行內程式碼以外的部分。"""
    out, i = [], 0
    for m in re.finditer(r"`+", line):
        if m.start() < i or (m.start() > 0 and line[m.start() - 1] == "\\"):
            continue
        close = re.compile(r"(?<!`)" + m.group(0) + r"(?!`)").search(line, m.end())
        if not close or "|" in line[m.end():close.start()]:
            continue
        out.append(_defang_outside(line[i:m.start()]))
        out.append(line[m.start():close.end()])
        i = close.end()
    out.append(_defang_outside(line[i:]))
    return "".join(out)


def report(factory: Path, number: int, skill: str, result: str, code: int, tail, blocked, moved=None, extra=""):
    """派工替工人貼一則留言。工人不需要權限，失敗也看得見（#6、#18）。

    失敗或停下來一定貼；往前了而有被擋的動作也貼 —— 工人的自述說沒有繞路，
    這一則才是事實（#15）。一個簽名只派一次，所以一個簽名最多貼一則。"""
    head = {
        "failed": f"派工：`{skill}` 的工人失敗了（結束碼 {code}）。任務的狀態沒有往前。",
        "stopped": f"派工：`{skill}` 的工人結束了，但任務的狀態沒有變。它停下來了，要人看一眼。",
        "mismatch": f"派工：`{skill}` 的風險說明對不上這個 PR。派工停下來，要人看一眼。",
        "advanced": f"派工：`{skill}` 的工人做完了，過程中被擋了 {len(blocked)} 次。",
        "cut": f"派工：`{skill}` 的工人連續 {CUT_MAX} 次跑到一半被砍掉（機器重開、記憶體不夠、行程被砍，或斷網）。"
               "派工停下來，不再重派。先看這台機器怎麼了。",
    }[result]
    body = head + "\n" + (f"\n{extra}\n" if extra else "")
    ask, tail = ask_section(tail) if result != "advanced" else ("", tail)
    if ask:
        # 問題放在最前面、不包在程式碼區塊裡，表格與標題才會排版，控制台也照標題取得到（腳手架 #262）。
        body += "\n" + defang(ask) + "\n"
    if blocked:
        rows = "\n".join(f"| `{b.replace('|', '¦').replace('`', 'ˋ')[:200]}` |" for b in blocked[:30])
        body += (f"\n被擋下的動作（從動作紀錄來，不是工人自述）：\n\n| 動作 |\n|---|\n{rows}\n")
    if moved:
        back = moved if moved.startswith("fac-") else "（拿掉標籤）"
        body += (f"\n任務換成了 `{STOPPED_LABEL}`。**回答寫在這則之後的留言，或直接改內文**，"
                 f"然後把標籤換回 `{back}`。派工會把那些抄給下一個工人。\n")
    if result != "advanced":
        text = "\n".join(tail)[-6000:] or "（沒有留下輸出）"
        body += (f"\n下面是它最後的輸出{'（執行紀錄）' if ask else ''}。派工不會再派這一筆，"
                 f"直到它的標籤或規格變了。\n\n~~~~text\n{text}\n~~~~\n")
    tmp = factory / ".factory" / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    path = tmp / f"dispatch-{number}.md"
    path.write_text(body, encoding="utf-8")
    done = subprocess.run(
        station_marked(["gh", "issue", "comment", str(number), "--body-file", str(path)]),
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        print(f"       留言貼不上：{done.stderr.strip()}")


def git(args, cwd, check=True):
    return subprocess.run(["git", *args], cwd=cwd, check=check,
                          capture_output=True, text=True)


def dirty(tree: Path) -> bool:
    """worktree 裡有沒 commit 的改動。"""
    out = git(["status", "--porcelain"], tree, check=False).stdout
    return bool(out.strip())


def start_point(factory: Path, ref: str) -> str:
    """worktree 從哪裡開：ref、短 SHA、落後 GitHub 上的預設分支幾個 commit。印出來，也交給動作紀錄（腳手架 #185）。

    原本只記得 commit，要從時間戳與 first parent 反推它是哪一個 ref、舊了多少。"""
    sha = git(["rev-parse", "--short", ref], factory, check=False).stdout.strip() or "?"
    base = f"origin/{default_branch(factory)}"
    out = git(["rev-list", "--count", f"{ref}..{base}"], factory, check=False)
    behind = out.stdout.strip() if out.returncode == 0 else "?"
    note = f"{ref} {sha}，落後 {base} {behind} 個 commit"
    print(f"       起點 {note}")
    return note


def make_spec_worktree(factory: Path, base: Path, number: int):
    """規格站的 worktree，停在 spec/<n>（腳手架 #172）。

    起點：還沒合併的 origin/spec/<n>，不然是預設分支。每一次都從 GitHub 上那一版開 ——
    廠主的核准由 approve-spec.sh 推到同一條分支，舊的 worktree 接著寫會在推的時候衝突。
    上一輪留下、有沒 commit 改動的照舊接著用，成果不丟（腳手架 #21）。

    開之前先 fetch。一輪開頭 fetch 之後子任務可能剛合併，而它關掉的狀態是當下問 GitHub 的；
    從舊的預設分支開，收尾的規格站會把做完的子任務判成漏做（腳手架 #186）。fetch 失敗回 None，這一輪不派。"""
    tree = base / f"spec-{number}"
    branch = f"spec/{number}"
    kept = factory / LEFTOVER_FILE.format(n=number)
    if tree.exists():
        if dirty(tree):
            # 原本接著用（腳手架 #21），但推送被擋下來的改動也留著，下一輪的規格站要還原它們卻拿不到 git（腳手架 #244）。
            # 存成 patch 再重開：成果不丟，起點乾淨。patch 先放主 checkout，fetch 失敗這一輪不派也不會丟。
            git(["add", "-A"], tree, check=False)
            diff = subprocess.run(["git", "diff", "--cached", "--binary", "HEAD"], cwd=tree, capture_output=True)
            if diff.returncode == 0 and diff.stdout:
                kept.parent.mkdir(parents=True, exist_ok=True)
                kept.write_bytes(diff.stdout)
                print(f"       上一輪留下沒推出去的改動，存到 {LEFTOVER_FILE.format(n=number)}，從 GitHub 上那一版重開")
        git(["worktree", "remove", "--force", str(tree)], factory, check=False)
    if not fetch(factory):
        print("       fetch 失敗。從舊的預設分支開會讀到舊的規格，這一輪不派")
        return None
    start = spec_branch_ref(factory, number) or f"origin/{default_branch(factory)}"
    print(f"       規格分支 {branch}，從 {start} 開")
    WORKTREE_START[str(tree)] = start_point(factory, start)
    git(["worktree", "add", "-q", "-B", branch, str(tree), start], factory)
    merged = catch_up(factory, tree, branch)
    if merged is False:
        # 規格分支只碰 specs/<feature>，跟預設分支衝突是怪事。用舊的 skill 跑比停下來糟：看不出來（腳手架 #192）。
        print(f"       {branch} 合併預設分支衝突了。不用舊的 skill 跑，這一輪不派。要人看一眼")
        git(["worktree", "remove", "--force", str(tree)], factory, check=False)
        return None
    if merged:
        # 推上去，規格站的 push-spec.sh 才不會把這個合併當成「本機還沒推的 commit」擋下來。
        done = git(["push", "-q", "origin", branch], tree, check=False)
        if done.returncode != 0:
            print(f"       推不上 {branch}：{done.stderr.strip()[-200:]}。這一輪不派")
            git(["worktree", "remove", "--force", str(tree)], factory, check=False)
            return None
    if kept.is_file():
        # 規格站讀它，要留的自己用 Edit 寫回去。下一輪不再給：寫回去了就在 worktree 裡，沒寫回去就是不要了。
        dest = tree / LEFTOVER_FILE.format(n=number)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(kept.read_bytes())
        kept.unlink()
    return tree


# 合併預設分支時，衝突留在 worktree 裡給實作站解。派工在這個檔案寫明（腳手架 #192）。
MERGING_FILE = ".factory/tmp/merging.md"


def catch_up(factory: Path, tree: Path, branch: str, leave_conflict: bool = False):
    """worktree 從還沒合併的分支開時，把 GitHub 上的預設分支合進來（腳手架 #192）。

    分支是上一次開的時候切的，它的 .claude/skills/fac-* 與 .factory/ 是那時候的版本。
    中間升級了腳手架的話，派工是新的、工人讀的 skill 是舊的 —— 跟 #176 同一類，兩邊混著跑，而且看不出來。
    合進來，共用的檔案就是預設分支那一版。工人寫不了共用的檔案，所以那一部分不會衝突。

    回 None：已經包含預設分支，沒動。True：合併了。False：衝突。
    leave_conflict 是 True 的話衝突留著（實作站解），不然撤掉。"""
    base = f"origin/{default_branch(factory)}"
    if git(["rev-parse", "--verify", "--quiet", "MERGE_HEAD"], tree, check=False).returncode != 0:
        (tree / MERGING_FILE).unlink(missing_ok=True)
    if git(["merge-base", "--is-ancestor", base, "HEAD"], tree, check=False).returncode == 0:
        return None
    behind = git(["rev-list", "--count", f"HEAD..{base}"], tree, check=False).stdout.strip() or "?"
    done = git(["merge", "--no-edit", "-q", "-m",
                f"派工：合併 {base} 進 {branch}，共用的 skill 與 .factory/ 跟上（腳手架 #192）", base],
               tree, check=False)
    if done.returncode == 0:
        print(f"       {branch} 落後 {base} {behind} 個 commit，合併進來了")
        return True
    if leave_conflict:
        files = git(["diff", "--name-only", "--diff-filter=U"], tree, check=False).stdout.split()
        note = tree / MERGING_FILE
        note.parent.mkdir(parents=True, exist_ok=True)
        note.write_text(
            "# worktree 停在合併中途\n\n"
            f"派工寫的。{branch} 落後 {base} {behind} 個 commit，派工把它合併進來，讓共用的 skill 與 .factory/ "
            "是最新的一版（腳手架 #192）。這幾個檔案衝突了，沒有 commit：\n\n"
            + "".join(f"- `{f}`\n" for f in files)
            + "\n先解掉這幾個衝突，再 `git commit --no-edit` 完成合併，然後才做這一輪的事。"
            "**這一輪的事如果就只是解衝突，也要做到底：推上去，撕掉 `fac-ready`、換回 `fac-in-pr`。** "
            "留在本機的 commit 沒有人看得到（腳手架 #202）。"
            "**不要 `git merge --abort`** —— 撤掉的話你讀的 skill 是舊版的。"
            "解衝突時兩邊的意思都要留：預設分支上的是已經過了關卡的東西。\n", encoding="utf-8")
        print(f"       {branch} 合併 {base} 衝突了（{len(files)} 個檔案）。留給實作站解，寫了 {MERGING_FILE}")
        return False
    git(["merge", "--abort"], tree, check=False)
    return False


# worktree 的起點，起工人時交給 run-worker.sh，trace.py 寫進動作紀錄（腳手架 #185）。
WORKTREE_START = {}


def make_worktree(factory: Path, conf, number: int, skill: str = "fac-implement"):
    """實作站與規格站跑在隔離的 worktree。派工建，跑完移除。

    三種起點，照順序看：

    1. 上一輪留下、沒 commit 的 worktree：接著用。成果不丟（腳手架 #21）。
    2. PR 分支已經在 GitHub 上：從它開。這是退回的一輪，在既有 PR 上修（#16）。
    3. 都沒有：從 GitHub 上的預設分支開新的。

    本機分支沒有自己的 commit 的話，不沿用它，從 GitHub 上的預設分支重開。
    它停在上一次開的那一刻，讀不到之後合併的規格（腳手架 #183）。
    新的也不從主 checkout 的 HEAD 開：主 checkout 上有工人在跑時派工不 pull，HEAD 可能是舊的。

    開之前先 fetch，跟規格站一樣。「前一筆合併了沒」是當下問 GitHub 的，從哪裡開卻是本機的 origin；
    前一筆在一輪開頭 fetch 之後才合併的話，worktree 裡沒有它（腳手架 #201）。fetch 失敗回 None，這一輪不派。
    """
    root = (conf.get("isolation") or {}).get("worktree_root") or ""
    if not root or root.startswith("{{"):
        die("factory.json 的 isolation.worktree_root 還沒填。"
            "實作站要隔離的 worktree，不然它污染工作目錄。")
    base = (factory / root).resolve()
    base.mkdir(parents=True, exist_ok=True)
    if skill == "fac-spec":
        return make_spec_worktree(factory, base, number)
    tree = base / f"task-{number}"
    branch = f"task/{number}"
    if not fetch(factory):
        print("       fetch 失敗。從舊的預設分支開會讀不到剛合併的那一筆，這一輪不派")
        return None

    if tree.exists():
        head = git(["rev-parse", "--abbrev-ref", "HEAD"], tree, check=False).stdout.strip()
        if head != branch:
            die(f"{tree} 已經在了，但不在 {branch} 上（在 {head or '不明'}）。"
                "先看一眼再決定，不要蓋掉。")
        if dirty(tree):
            print("       接著用上一輪留下的 worktree（有沒 commit 的改動）。沒合併預設分支，skill 可能是舊版的")
        else:
            print("       接著用上一輪留下的 worktree")
            catch_up(factory, tree, branch, leave_conflict=True)
        return tree

    remote = git(["ls-remote", "--heads", "origin", branch], factory, check=False).stdout.strip()
    local = git(["rev-parse", "--verify", "--quiet", f"refs/heads/{branch}"], factory, check=False).returncode == 0
    if remote:
        upstream = f"origin/{branch}"
        if local and git(["merge-base", "--is-ancestor", branch, upstream], factory, check=False).returncode != 0:
            # 本機分支有 GitHub 上沒有的 commit。用本機的，不要蓋掉。
            print(f"       本機的 {branch} 有沒推上去的 commit，從本機的開")
            WORKTREE_START[str(tree)] = start_point(factory, branch)
            git(["worktree", "add", str(tree), branch], factory)
        else:
            print(f"       PR 分支已經在 GitHub 上，從 {upstream} 開。這是退回的一輪")
            WORKTREE_START[str(tree)] = start_point(factory, upstream)
            git(["worktree", "add", "-B", branch, str(tree), upstream], factory)
    else:
        base_ref = f"origin/{default_branch(factory)}"
        if local and git(["merge-base", "--is-ancestor", branch, base_ref], factory, check=False).returncode != 0:
            print(f"       本機已有 {branch}，有自己的 commit，從它開")
            WORKTREE_START[str(tree)] = start_point(factory, branch)
            git(["worktree", "add", str(tree), branch], factory)
        else:
            if local:
                print(f"       本機的 {branch} 沒有自己的 commit，從 {base_ref} 重開")
            WORKTREE_START[str(tree)] = start_point(factory, base_ref)
            git(["worktree", "add", "-B", branch, str(tree), base_ref], factory)
    catch_up(factory, tree, branch, leave_conflict=True)
    return tree


def deps_conf(factory: Path, conf, skill: str):
    """依賴存一份現成的要用到什麼（腳手架 #353）。回 (映像, 指令, 看哪些檔案, 存哪些目錄)，不用就回 None。

    看哪些檔案、存哪些目錄是產品技術，寫在 checks.json 的 install_cache，派工不猜。
    只給跑在 container 裡的站用：不在 container 裡的工人碰得到存的那一份。"""
    try:
        checks = json.loads((factory / CHECKS_FILE).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    want = checks.get("install_cache") or {}
    cmd = (checks.get("commands") or {}).get("install") or ""
    c = (conf.get("worker") or {}).get("container") or {}
    if not isinstance(want, dict) or want.get("applicable") is False or not cmd or cmd.startswith("{{"):
        return None
    key, paths = want.get("key") or [], want.get("paths") or []
    if not key or not paths or skill not in (c.get("skills") or []) or not c.get("image"):
        return None
    names = [*key, *paths] if isinstance(key, list) and isinstance(paths, list) else [None]
    if any(not isinstance(n, str) or not n.strip("./") or n.startswith("/") or ".." in Path(n).parts for n in names):
        print("依賴   checks.json 的 install_cache 要是相對路徑的清單，而且不准有 ..。這一輪照舊裝")
        return None
    return c["image"], cmd, key, paths


def deps_root(factory: Path) -> Path:
    """存的那一份放在工廠外面。工廠的目錄整個掛進工人的 container，而且寫得進去：
    放在裡面，一個工人就改得到後面每一個工人的依賴。"""
    base = Path(os.environ.get("FAC_DEPS_DIR") or Path.home() / ".cache" / "factory-deps").resolve()
    return base / f"{factory.name}-{hashlib.sha256(str(factory.resolve()).encode()).hexdigest()[:8]}"


def deps_key(conf, want, read) -> str:
    """存的那一份的名字：看的檔案、指令、存哪些目錄、映像，有一樣變了就是另一份。read(檔名) 回內容或 None。"""
    image, cmd, key, paths = want
    h = hashlib.sha256()
    for part in (cmd, json.dumps(paths), json.dumps(sandbox.pick(conf).labels(image), sort_keys=True)):
        h.update(part.encode() + b"\0")
    for name in key:
        body = read(name)
        h.update(name.encode() + b"\0" + (b"-" if body is None else hashlib.sha256(body).digest()))
    return h.hexdigest()[:24]


def plain_file(tree: Path, name: str):
    """worktree 裡的一般檔案。分支是工人寫的，符號連結不跟過去。"""
    path = tree / name
    if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(tree.resolve()):
        return None
    return path.read_bytes()


def clear_path(tree: Path, name: str) -> Path:
    """清掉 worktree 裡的這個目錄，回它的路徑。

    這一步跑在廠主的機器上，不在 container 裡。上層目錄被換成指到外面的符號連結的話，不准寫過去。"""
    path = tree / name
    if not path.parent.resolve().is_relative_to(tree.resolve()):
        raise OSError(f"{name} 的上層指到 worktree 外面")
    if path.is_symlink() or path.is_file():
        path.unlink()
    elif path.exists():
        shutil.rmtree(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def note_deps(tree: Path, want):
    """記下裝好的依賴對應哪幾個檔案。預覽的指令用 `sha256sum -c` 看它，對得上就不用再裝一次。"""
    lines = []
    for name in want[2]:
        body = plain_file(tree, name)
        if body is not None:
            lines.append(f"{hashlib.sha256(body).hexdigest()}  {name}\n")
    note = tree / DEPS_NOTE
    note.parent.mkdir(parents=True, exist_ok=True)
    note.write_text("".join(lines), encoding="utf-8")


def build_deps(factory: Path, conf, want, root: Path, name: str) -> bool:
    """從預設分支做一份。不從工人的分支做：套件設定是工人寫得到的，做出來的卻要給每一個工人用。

    同一時間只有一輪派工，而準備 worktree 都在主迴圈，所以沒有兩個人同時做。"""
    failed = root / f"{name}.failed"
    if failed.is_file() and time.time() - failed.stat().st_mtime < DEPS_RETRY_SECONDS:
        return False
    image, cmd, _, paths = want
    tree = (factory / (conf.get("isolation") or {}).get("worktree_root", "")).resolve() / "deps-build"
    draft = root / f".building-{name}"
    print(f"       依賴還沒有現成的，從預設分支做一份（在 {image} 裡，不給權杖）：{cmd}")
    try:
        root.mkdir(parents=True, exist_ok=True)
        for old in root.glob(".building-*"):
            shutil.rmtree(old)
        git(["worktree", "remove", "--force", str(tree)], factory, check=False)
        made = git(["worktree", "add", "--detach", str(tree), f"origin/{default_branch(factory)}"], factory, check=False)
        if made.returncode != 0:
            raise OSError(made.stderr.strip()[-300:])
        done = subprocess.run(sandbox.pick(conf).run(image, ["-c", cmd], cwd=tree, paths=[(tree, tree, False)],
                                                     entrypoint="bash"),
                              capture_output=True, text=True, errors="replace")
        if done.returncode != 0:
            raise OSError("\n".join((done.stdout + done.stderr).strip().splitlines()[-8:]))
        for p in paths:
            if (tree / p).is_symlink() or not (tree / p).is_dir():
                raise OSError(f"裝完沒有 {p} 這個目錄")
            (draft / p).parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(tree / p), str(draft / p))
        # 先寫到磁碟再換名字。斷電之後看得到這個名字，裡面就是完整的。
        os.sync()
        os.rename(draft, root / name)
    except OSError as e:
        print(f"       做不出來，這一輪照舊裝，一小時後再試：\n{e}")
        try:
            failed.touch()
        except OSError:
            pass
        return False
    finally:
        shutil.rmtree(draft, ignore_errors=True)
        git(["worktree", "remove", "--force", str(tree)], factory, check=False)
    for old in root.iterdir():
        if old.name != name and time.time() - old.stat().st_mtime > DEPS_KEEP_DAYS * 86400:
            shutil.rmtree(old) if old.is_dir() else old.unlink()
    return True


def copy_deps(factory: Path, tree: Path, conf, skill: str, away: bool = False):
    """依賴沒變就複製現成的（腳手架 #353）。複製好了回 True；其他都回 False，呼叫端照舊裝。

    每個工人拿自己的複本，不用硬連結：硬連結改到的是同一份檔案。
    away 是工人要跑在輔機：這裡不複製，回 {slot, paths}，由 remote.py 在那一台複製（腳手架 #354）。"""
    note = tree / DEPS_NOTE
    want = deps_conf(factory, conf, skill)
    try:
        note.unlink(missing_ok=True)
        if want is None:
            return False

        def on_default(name):
            done = subprocess.run(["git", "show", f"origin/{default_branch(factory)}:{name}"], cwd=factory, capture_output=True)
            return done.stdout if done.returncode == 0 else None

        name = deps_key(conf, want, lambda n: plain_file(tree, n))
        root = deps_root(factory)
        if root.is_relative_to(factory.resolve()):
            print("依賴   FAC_DEPS_DIR 在工廠目錄裡，工人改得到。不用現成的，照舊裝")
            return False
        slot = root / name
        if not slot.is_dir():
            if deps_key(conf, want, on_default) != name:
                print("       依賴跟預設分支不一樣，不用現成的")
                return False
            if not build_deps(factory, conf, want, root, name):
                return False
        started = time.monotonic()
        if away:
            os.utime(slot)
            note_deps(tree, want)
            return {"slot": str(slot), "paths": want[3]}
        for p in want[3]:
            done = subprocess.run(["cp", "-a", str(slot / p), str(clear_path(tree, p))], capture_output=True, text=True)
            if done.returncode != 0:
                raise OSError(done.stderr.strip()[-300:])
        os.utime(slot)
        note_deps(tree, want)
    except (OSError, subprocess.SubprocessError) as e:
        print(f"       複製現成的依賴失敗，照舊裝：{e}")
        return False
    print(f"       依賴沒變，複製現成的（{time.monotonic() - started:.0f} 秒）")
    return True


def install(factory: Path, tree: Path, conf, skill: str) -> bool:
    """在 worktree 裡裝依賴。新 worktree 沒有依賴，工人第一次跑測試就失敗（#26）。

    指令讀 checks.json 的 commands.install。那是產品技術，派工不知道它是什麼。
    它沒有副作用，重跑也一樣，所以放在記簽名之前：失敗了不記，下一輪再試。

    **worktree 是工人寫的分支。** 裝依賴會跑分支裡的套件設定，所以它要跟工人跑在同一道牆後面（#37）。
    這一站跑在 container 裡，裝依賴就在同一個映像裡跑，只掛 worktree，不給任何權杖。"""
    path = factory / CHECKS_FILE
    if not path.is_file():
        return True
    cmd = ((json.loads(path.read_text(encoding="utf-8")).get("commands") or {})
           .get("install") or "")
    if not cmd or cmd.startswith("{{"):
        return True
    if copy_deps(factory, tree, conf, skill):
        return True
    c = (conf.get("worker") or {}).get("container") or {}
    if skill in (c.get("skills") or []) and c.get("image"):
        print(f"       裝依賴（在 {c['image']} 裡，不給權杖）：{cmd}")
        argv = sandbox.pick(conf).run(c["image"], ["-c", cmd], cwd=tree, paths=[(tree, tree, False)],
                                      entrypoint="bash")
        done = subprocess.run(argv, capture_output=True, text=True)
    else:
        print(f"       裝依賴（在這台機器上。工人寫的套件設定會用你的身分跑）：{cmd}")
        done = subprocess.run(cmd, shell=True, cwd=tree, capture_output=True, text=True)
    if done.returncode != 0:
        tail = "\n".join((done.stdout + done.stderr).strip().splitlines()[-8:])
        print(f"       裝依賴失敗，這一輪不起工人：\n{tail}")
        return False
    want = deps_conf(factory, conf, skill)
    if want:
        note_deps(tree, want)
    return True


def make_verify_tree(factory: Path, conf, number: int):
    """驗證站的 worktree：停在 GitHub 上 PR 分支的 head。找不到 PR 分支就回 None，這一輪不起工人。

    上一輪留下的直接丟掉重開：驗證站不寫 code，裡面只有證據，而證據跑完就搬走了。"""
    root = (conf.get("isolation") or {}).get("worktree_root") or ""
    if not root or root.startswith("{{"):
        die("factory.json 的 isolation.worktree_root 還沒填。"
            "驗證站要停在 PR 的 commit 上，不然它錄的是預設分支。")
    base = (factory / root).resolve()
    base.mkdir(parents=True, exist_ok=True)
    tree = base / f"verify-{number}"
    branch = f"task/{number}"
    if tree.exists():
        git(["worktree", "remove", "--force", str(tree)], factory, check=False)
    if not git(["ls-remote", "--heads", "origin", branch], factory, check=False).stdout.strip():
        print(f"       GitHub 上沒有 {branch}。驗證站要 PR 的 commit，這一輪不起工人")
        return None
    if not fetch(factory):
        print("       fetch 失敗。不知道 PR 的 head 是不是最新的，這一輪不起工人")
        return None
    git(["worktree", "add", "--detach", str(tree), f"origin/{branch}"], factory)
    head = git(["rev-parse", "--short", "HEAD"], tree).stdout.strip()
    print(f"       停在 origin/{branch} 的 {head}")
    overlay_shared(factory, tree)
    return tree


def shared_paths(factory: Path, base: str):
    """預設分支的 manifest 列為整檔共用的檔案。讀不到回空清單。"""
    shown = git(["show", f"{base}:.factory/manifest.json"], factory, check=False)
    try:
        shared = json.loads(shown.stdout).get("shared") or {} if shown.returncode == 0 else {}
    except ValueError:
        return []
    return [path for path, meta in shared.items() if (meta or {}).get("mode") == "file"]


def shared_moved(factory: Path, number: int):
    """PR 分支切出去之後，預設分支動過哪些整檔共用的檔案（腳手架 #269）。沒有、或算不出來，回空清單。

    從分岔點比，不是拿兩邊的內容比：PR 跟上預設分支之後分岔點就是最新的，一定變空，不會一直更新。"""
    base = f"origin/{default_branch(factory)}"
    fork = git(["merge-base", base, f"origin/task/{number}"], factory, check=False).stdout.strip()
    paths = shared_paths(factory, base)
    if not fork or not paths:
        return []
    done = git(["diff", "--name-only", fork, base, "--", *paths], factory, check=False)
    return done.stdout.splitlines() if done.returncode == 0 else []


def follow_shared(factory: Path, state, outcomes, number: int, label: str, labels=()):
    """起審查站或驗證站之前：升級前切的 PR，先跟上預設分支（腳手架 #269）。
    回一句話，表示這一輪不起工人；回 None 照常起。

    不跟上的話，驗證站拿到的是新的共用檔案配舊的產品 code（overlay_shared）。那個組合沒有在 CI 跑過，
    也不是會合併的樣子，產品的 code 讀共用檔案時它自己就壞，而 PR 沒有錯。

    風險說明與證據要對同一個 commit，所以等驗證的那一筆換回 fac-in-pr，審查站對新的 head 重跑。
    有衝突就退回實作站。更新不了（沒有權限、GitHub 出錯）就照舊起，overlay_shared 是退路。"""
    if not fetch(factory):
        return None
    moved = shared_moved(factory, number)
    if not moved:
        return None
    done = subprocess.run(["gh", "pr", "view", f"task/{number}", "--json", "number,state,headRefOid,baseRefName"],
                          cwd=factory, capture_output=True, text=True)
    try:
        d = json.loads(done.stdout) if done.returncode == 0 else {}
    except ValueError:
        d = {}
    # PR 的 base 不是預設分支的話，update-branch 帶不進那些檔案，會每一輪都更新。
    if d.get("state") != "OPEN" or d.get("baseRefName") != default_branch(factory):
        return None
    head = d.get("headRefOid") or ""

    def again():
        """任務往回走了：忘掉派過的記號，不然換回派過的標籤會被當成已經派過了。
        廠主貼的「看過了」也撕掉 —— 他看的是舊的風險說明，留著的話新的那一份沒有人看就放行。"""
        with WRITE_LOCK:
            state.pop(str(number), None)
            save_state(factory, state)
        if reviewed_label(factory) in labels:
            edit_labels(factory, number, remove=[reviewed_label(factory)])

    if conflict_files(factory, d["baseRefName"], number):
        with WRITE_LOCK:
            held = outcomes.setdefault(AUTOPILOT_KEY, {})
            verdict, why = autopilot_conflict(factory, outcomes, held, number, d, auto=False, label=label)
        if verdict == "reworked":
            again()
            return f"共用檔案是舊版，跟上時{why}。換成 fac-ready，退回實作站"
        print(f"       PR 的共用檔案是舊版，跟不上：{why}。照舊往下走")
        return None
    done = subprocess.run(["gh", "pr", "update-branch", str(d["number"])], cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        print(f"       PR 的共用檔案是舊版，gh pr update-branch 失敗：{done.stderr.strip()[-200:]}。照舊往下走")
        return None
    note = f"PR 的 {len(moved)} 個共用檔案是舊版，從 {head[:7]} 跟上預設分支了"
    if label == "fac-in-pr":
        return f"{note}。下一次重排再派審查站"
    if not edit_labels(factory, number, add=["fac-in-pr"], remove=[label]):
        # 標籤沒換成，下一輪會拿舊的風險說明往下走，autopilot 合併前會擋下來（reviewed_head）。
        return f"{note}，但換不回 fac-in-pr。下一次重排再看"
    again()
    return f"{note}。換回 fac-in-pr，審查站對新的 head 重跑"


def conflict_first(factory: Path, state, outcomes, number: int, label: str, labels=()):
    """起審查站或驗證站之前：PR 已經跟預設分支衝突，就先退回實作站解（腳手架 #345）。
    回一句話，表示這一輪不起工人；回 None 照常起。

    衝突的 PR 合併不了，解完 head 就變了，審查與驗證要整套重跑，這一次等於白做。
    以前要等證據貼出來、停在 fac-evidence 才由 evidence_rework 退回（#238）。

    只認 GitHub 說 CONFLICTING、而且 merge-tree 算得出衝突的檔案。GitHub 還在算、或算不出來，都照常起。
    只是落後預設分支不退回。同一個 head 退回過一次還衝突就停，計數跟衝突、CI 紅共用。"""
    done = subprocess.run(["gh", "pr", "view", f"task/{number}", "--json",
                           "number,state,headRefOid,baseRefName,mergeable"],
                          cwd=factory, capture_output=True, text=True)
    try:
        d = json.loads(done.stdout) if done.returncode == 0 else {}
    except ValueError:
        d = {}
    if d.get("state") != "OPEN" or d.get("mergeable") != "CONFLICTING":
        return None
    if not conflict_files(factory, d.get("baseRefName") or "", number):
        return None
    station = "審查站" if label == "fac-in-pr" else "驗證站"
    context = (f"這個 PR 已經跟 `{d.get('baseRefName')}` 衝突。衝突的 PR 合併不了，解完 head 就變了，"
               f"{station}這一次會白跑，所以先退回實作站解，不派{station}（腳手架 #345）。")
    with WRITE_LOCK:
        held = outcomes.setdefault(AUTOPILOT_KEY, {})
        verdict, why = autopilot_conflict(factory, outcomes, held, number, d, auto=False, label=label,
                                          context=context)
    if verdict == "reworked":
        with WRITE_LOCK:
            state.pop(str(number), None)
            save_state(factory, state)
        return f"{why}。換成 fac-ready，退回實作站解衝突，不派{station}"
    # 退回過一次還是衝突：停下來等廠主，不派一個一定白跑的站。
    key = str(number)
    if not to_decision(factory, number, label):
        return f"{why}。要停下來等廠主，但換不了標籤。下一次重排再試"
    with WRITE_LOCK:
        outcomes[key] = {**(outcomes.get(key) or {}), "signature": label, "result": "stopped", "at": now_utc()}
        state[key] = STOPPED_LABEL
        save_json(factory, OUTCOME_FILE, outcomes)
        save_state(factory, state)
    tmp = factory / ".factory" / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    path = tmp / f"dispatch-{number}.md"
    path.write_text(
        f"派工：{why}，停下來等你。\n\n"
        f"實作站解過一次衝突，同一個 head 還是衝突。再退回多半只是繞圈，派{station}也合併不了（腳手架 #345）。\n\n"
        f"任務換成了 `{STOPPED_LABEL}`。自己把衝突解掉推上去，或在這則之後的留言寫要怎麼解，"
        f"然後把標籤換回 `{label}`。\n", encoding="utf-8")
    subprocess.run(station_marked(["gh", "issue", "comment", key, "--body-file", str(path)]),
                   cwd=factory, capture_output=True, text=True)
    return f"{why}。換成 {STOPPED_LABEL} 等廠主"


def overlay_shared(factory: Path, tree: Path):
    """驗證站的 worktree 停在 PR 的 head，不能合併預設分支 —— 證據要對那個 commit 錄。
    所以只把整檔共用的檔案換成預設分支那一版，不 commit（腳手架 #192）。worktree 跑完整個丟掉。

    PR 分支是升級前切的話，它的 skill 與 .factory/ 是舊的，驗證站照舊的做而看不出來。
    平常輪不到它：起驗證站之前 follow_shared 已經讓 PR 跟上了。跟不上的時候它是退路（腳手架 #269）。
    換的只有 manifest 列為整檔共用的檔案：工人寫不了它們，產品的 code 一行都不動。"""
    base = f"origin/{default_branch(factory)}"
    if git(["merge-base", "--is-ancestor", base, "HEAD"], tree, check=False).returncode == 0:
        return
    changed = []
    for path in shared_paths(factory, base):
        new = subprocess.run(["git", "show", f"{base}:{path}"], cwd=factory, capture_output=True)
        if new.returncode != 0:
            continue
        dest = tree / path
        if dest.is_file() and dest.read_bytes() == new.stdout:
            continue
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(new.stdout)
        mode = git(["ls-tree", base, "--", path], factory, check=False).stdout.split()
        if mode and mode[0] == "100755":
            dest.chmod(0o755)
        changed.append(path)
    if changed:
        print(f"       PR 分支的共用檔案是舊版，換成 {base} 的 {len(changed)} 個（不 commit）")


def commit_dirs(pr_dir: Path):
    """pr-<編號>/ 底下照 commit 分的資料夾，舊的在前。舊格式（直接放在 pr-<編號>/）沒有這一層，回空的。"""
    if not pr_dir.is_dir():
        return []
    dirs = [d for d in pr_dir.iterdir() if d.is_dir() and SHA_DIR_RE.match(d.name)]
    return sorted(dirs, key=lambda d: d.stat().st_mtime)


def evidence_dir(factory: Path, pr, head: str = ""):
    """這個 PR 要看的那一份證據（腳手架 #263）。

    有 head 而它的資料夾在，就是它；不然是最後搬回來的那一份；都沒有就是舊格式的 pr-<編號>/ 本身。
    舊的資料夾不搬，照原路徑讀得到。"""
    base = factory / EVIDENCE_DIR / f"pr-{pr}"
    if head and (base / head[:7]).is_dir():
        return base / head[:7]
    dirs = commit_dirs(base)
    return dirs[-1] if dirs else base


def trim_evidence(factory: Path, conf):
    """每個 PR 最後一次的證據一直留，更早的過了保留天數就刪（腳手架 #263）。舊格式的不動。"""
    days = (conf.get("dispatch") or {}).get("evidence_keep_days", EVIDENCE_KEEP_DAYS)
    root = factory / EVIDENCE_DIR
    try:
        cutoff = time.time() - float(days) * 86400
        prs = [p for p in root.iterdir() if p.is_dir() and p.name.startswith("pr-")]
    except (OSError, ValueError, TypeError):
        return
    gone = 0
    for pr in prs:
        # 第一次的證據（-first）跟它重跑後的那一份同一天產生，照保留天數一起刪（腳手架 #279）。
        firsts = [d for d in pr.glob(f"*{FIRST_RUN_SUFFIX}") if d.is_dir()]
        for d in commit_dirs(pr)[:-1] + firsts:
            try:
                if d.stat().st_mtime < cutoff:
                    shutil.rmtree(d)
                    gone += 1
            except OSError:
                continue
    if gone:
        print(f"證據   刪掉 {gone} 份超過 {days} 天、不是最後一次的證據")


def keep_verify_script(tree: Path, src: Path):
    """驗證站的操作腳本、設定檔與基準圖，複製進這一次的證據旁邊的 script/（腳手架 #259）。

    這一次的證據是 pr-<編號>/<commit 前七碼>/（腳手架 #263）。驗證站照舊格式寫的話，放在 pr-<編號>/script/。

    它們在 .factory/tmp/，worktree 一丟就沒了。只在完整連跑時出現的錯，實作站沒有那支腳本就重現不了。
    設定檔寫 testDir: __dirname，所以放在一起還是跑得起來。腳本 require 的共用檔案一起搬（腳手架 #408）。
    tmp 裡別的檔案不搬。"""
    tmp = tree / ".factory/tmp"
    files = [f for g in VERIFY_SCRIPT_GLOBS for f in tmp.glob(g) if f.is_file()]
    snaps = tmp / "snapshots"
    if not files or not src.is_dir():
        return
    for pr in src.glob("pr-*"):
        if not pr.is_dir():
            continue
        dst = (commit_dirs(pr) or [pr])[-1] / VERIFY_SCRIPT_DIR
        if dst.exists():
            shutil.rmtree(dst)
        dst.mkdir(parents=True)
        for f in files:
            shutil.copy2(f, dst / f.name)
        if snaps.is_dir():
            shutil.copytree(snaps, dst / "snapshots")


def verify_handoff(factory: Path, tree: Path, pr: int):
    """上一輪驗證站的腳本與 error-context.md 放進實作站的 worktree。回放了哪些路徑（腳手架 #259）。

    Playwright 失敗時寫的 error-context.md 有測試原始碼、卡在哪一行、當下的頁面內容。
    以前它跟著證據搬回工廠，卻沒有人告訴實作站，實作站重現不了就停下來要腳本。"""
    src = evidence_dir(factory, pr)
    if not src.is_dir():
        return []
    picked = [f for f in (src / VERIFY_SCRIPT_DIR).rglob("*") if f.is_file()] if (src / VERIFY_SCRIPT_DIR).is_dir() else []
    picked += [f for f in src.rglob("error-context.md") if VERIFY_SCRIPT_DIR not in f.relative_to(src).parts[:1]]
    if not picked:
        return []
    dst = tree / VERIFY_HANDOFF_DIR
    if dst.exists():
        shutil.rmtree(dst)
    out = []
    for f in picked:
        rel = f.relative_to(src)
        (dst / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(f, dst / rel)
        out.append(f"{VERIFY_HANDOFF_DIR}/{rel.as_posix()}")
    return sorted(out)


def diff_images(factory: Path, pr, head: str = "") -> int:
    """工廠的證據目錄裡，這個 PR 這一份證據有幾張差異圖（toHaveScreenshot 不一致時寫的 -diff.png）。"""
    src = evidence_dir(factory, pr, head)
    return sum(1 for _ in src.rglob("*-diff.png")) if src.is_dir() else 0


def mismatch_reason(factory: Path, pr, evidence: str, head: str = "", outcomes=None, number: int = 0):
    """驗證站寫了「兩次比對不一致：是」時，停下來的理由。沒寫回空字串。

    有差異圖才叫廠主看差異圖。沒有的話多半是要比的東西在比對頁沒出現，那不是不一致（腳手架 #258）。
    照樣停：派工分不出是產品壞了還是驗證站的腳本錯了，但理由要照實寫。
    有差異圖的，派工先重派一次驗證站（腳手架 #279）。走到這裡多半是重跑過了。"""
    if not MISMATCH_RE.search(evidence):
        return ""
    if diff_images(factory, pr, head):
        again = bool(head) and rerun_head(outcomes or {}, number) == head
        return Why("mismatch", "驗證站兩次比對不一致" + ("，重跑過一次，還是不一致" if again else "")
                   + "，要你看差異圖")
    where = evidence_dir(factory, pr, head).relative_to(factory).as_posix()
    return Why("mismatch-no-diff", f"驗證站寫了兩次比對不一致，但 {where}/ 裡沒有差異圖。"
               "多半是要比的東西沒出現，不是不一致：看證據留言，產品壞了就說退回")


def evidence_question(evidence: str) -> str:
    """證據裡有等廠主回答的問題時，停下來的理由。沒有回空字串（腳手架 #410）。"""
    if not EVIDENCE_ASK_RE.search(evidence or ""):
        return ""
    return "證據裡有等你回答的問題。合併了就沒有人答過，看證據留言再決定合併或退回"


def fold_retries(src: Path):
    """run1-retry<N>/ 的段落併回 run1/，編號小的先併，同一段後面的蓋過前面的（腳手架 #364）。

    一段一個資料夾，名字由腳本與段落的標題決定，所以修好重跑的那一段跟 run1 裡失敗的那一份同名，整個換掉。
    .last-run.json 不搬：run1 的那一份說的是第一次跑。併完把 retry 資料夾刪掉，控制台只讀 run1。"""
    for run1 in src.glob("pr-*/**/run1"):
        if not run1.is_dir():
            continue
        retries = sorted((d for d in run1.parent.iterdir() if d.is_dir() and RETRY_DIR_RE.match(d.name)),
                         key=lambda d: int(RETRY_DIR_RE.match(d.name).group(1)))
        for retry in retries:
            for seg in retry.iterdir():
                if not seg.is_dir():
                    continue
                target = run1 / seg.name
                if target.exists():
                    shutil.rmtree(target)
                shutil.move(str(seg), str(target))
            shutil.rmtree(retry)


def drop_verify_tree(factory: Path, tree: Path):
    """證據搬回工廠的 .factory/evidence/，然後整個 worktree 丟掉。

    驗證站只寫得進 .factory/evidence/ 與 .factory/tmp/，所以 --force 丟掉的只有暫存與裝好的依賴。"""
    src = tree / EVIDENCE_DIR
    keep_verify_script(tree, src)
    if src.is_dir():
        fold_retries(src)
    if src.is_dir():
        # 好幾筆驗證並行時，一次搬一筆（腳手架 #128）。
        with WRITE_LOCK:
            dst = factory / EVIDENCE_DIR
            dst.mkdir(parents=True, exist_ok=True)
            for item in src.iterdir():
                if item.is_dir() and commit_dirs(item):
                    # 新格式：pr-<編號>/<commit>/。只換同一個 commit 的那一份，別次的留著（腳手架 #263）。
                    moved = [(c, dst / item.name / c.name) for c in commit_dirs(item)]
                    (dst / item.name).mkdir(parents=True, exist_ok=True)
                else:
                    moved = [(item, dst / item.name)]
                for one, target in moved:
                    if target.is_dir():
                        shutil.rmtree(target)
                    elif target.exists():
                        target.unlink()
                    shutil.move(str(one), str(target))
                    # 「最後一次」照搬回來的時間算，不照檔案寫的時間。
                    os.utime(target)
    git(["worktree", "remove", "--force", str(tree)], factory, check=False)


def remote_head(factory: Path, number: int) -> str:
    """GitHub 上 task/<編號> 的 head commit。沒有那個分支回空字串。"""
    out = git(["ls-remote", "--heads", "origin", f"task/{number}"], factory, check=False).stdout.split()
    return out[0] if out else ""


def write_rework(factory: Path, tree: Path, number: int):
    """退回的一輪：把任務與 PR 兩邊、最後一則風險說明或證據之後的留言，抄進 worktree（腳手架 #100）。

    沒有開著的 PR 就不是退回的一輪，回 None。有就回 PR 編號。
    #70 之後 skill 已經寫了「讀兩個地方的留言」，工人照樣只讀任務那一邊，三站對同一個 commit 白跑。
    派工抄好放在 worktree 裡，工人不用自己找。"""
    done = subprocess.run(["gh", "pr", "view", f"task/{number}", "--json",
                           "number,state,comments,reviews,createdAt"],
                          cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        return None
    pr = json.loads(done.stdout)
    if pr.get("state") != "OPEN":
        return None
    items = []
    for c in pr.get("comments") or []:
        items.append((c.get("createdAt", ""), f"PR #{pr['number']}", unmark(c.get("body"))))
    for r in pr.get("reviews") or []:
        if unmark(r.get("body")).strip():
            items.append((r.get("submittedAt", ""), f"PR #{pr['number']} 的 review", unmark(r["body"])))
    issue = subprocess.run(["gh", "issue", "view", str(number), "--json", "comments"],
                           cwd=factory, capture_output=True, text=True)
    if issue.returncode == 0:
        for c in json.loads(issue.stdout).get("comments") or []:
            items.append((c.get("createdAt", ""), f"任務 #{number}", unmark(c.get("body"))))
    items.sort(key=lambda i: i[0])
    marks = [i for i, (_, _, body) in enumerate(items) if body.lstrip().startswith(REWORK_MARKERS)]
    after = items[marks[-1] + 1:] if marks else items
    after = [i for i in after if not i[2].lstrip().startswith("派工：")]
    if not marks and issue.returncode == 0 and not any(i[0] > pr.get("createdAt", "") for i in after):
        # 開了 PR 就斷掉：沒有人審查過，也沒有人說過要改什麼。照退回的一輪走，
        # 工人找不到退回的理由，只會停下來問（腳手架 #203）。
        path = tree / REWORK_FILE
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            f"# 這不是退回的一輪：#{number}，PR #{pr['number']}\n\n"
            "派工寫的（腳手架 #203）。PR 開了，但審查站還沒看過，開了之後也沒有人留言。"
            "上一輪斷在開 PR 與換標籤之間。\n\n"
            "範圍照任務內文與規格。照 fac-implement 3.5 自檢：都做完了就只換標籤成 `fac-in-pr`，"
            "**不用為了有新 commit 而改東西**；還差什麼就在同一個 PR 分支上做完、推上去，再換標籤。\n",
            encoding="utf-8")
        print(f"       PR #{pr['number']} 開了但還沒審查過，也沒有人要改什麼。接著做完")
        return None

    lines = [f"# 退回的一輪：#{number}，PR #{pr['number']}", "",
             "派工抄的。這一輪的範圍就是下面這幾則（fac-implement 3.1.1）。", ""]
    if issue.returncode != 0:
        lines += ["**讀不到任務那一邊的留言。** 自己跑 `gh issue view` 補讀。", ""]
    if not marks:
        lines += ["找不到風險說明或證據留言，下面是兩邊全部的留言。", ""]
    if not after:
        lines += ["**最後一則風險說明或證據之後，沒有任何留言。** 照 3.1.1 停下來問，不要換標籤。"]
    for at, where, body in after:
        lines += [f"## {at}　{where}", "", body.strip(), ""]
    handed = verify_handoff(factory, tree, pr["number"])
    if handed:
        lines += ["## 上一輪驗證站的腳本與失敗現場", "",
                  "派工放的（腳手架 #259）。`script/` 是驗證站的操作腳本、設定檔與基準圖，"
                  "`error-context.md` 是 Playwright 失敗時寫的：測試原始碼、卡在哪一行、當下的頁面內容。"
                  "照 fac-implement 3.1.1.2 重現時從它開始，不要從頭寫。", ""]
        lines += [f"- `{h}`" for h in handed] + [""]
    path = tree / REWORK_FILE
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"       退回的一輪。{len(after)} 則留言抄進 {REWORK_FILE}"
          + (f"，驗證站的腳本與失敗現場 {len(handed)} 個檔案放進 {VERIFY_HANDOFF_DIR}/" if handed else ""))
    return pr["number"]


def block_of(factory: Path, number: int):
    """這筆任務是哪一份規格的第幾項。回 (feature, K)，不是規格拆出的子任務回 None（腳手架 #173）。"""
    done = subprocess.run(["gh", "issue", "view", str(number), "--json", "title,parent",
                           "--jq", "[.title, (.parent.number // \"\")] | @tsv"],
                          cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        return None
    title, _, parent = done.stdout.rstrip("\n").partition("\t")
    m = BLOCK_TITLE_RE.match(title)
    if not m or not parent:
        return None
    return m.group(1), int(m.group(2) or m.group(3))


def unticked(text: str, k: int):
    """tasks.md 裡第 k 項還沒勾的那幾行：K. 本身與 K.1、K.2…。驗證站證據那幾行沒有核取方塊，不算。"""
    pat = re.compile(rf"^- \[ \] {k}(\.\d+)*\.?\s")
    return [l for l in text.splitlines() if pat.match(l)]


def write_block_note(tree: Path, block):
    """規格拆出的子任務就放 BLOCK_FILE，不是就拿掉 —— worktree 會留到下一輪。"""
    path = tree / BLOCK_FILE
    if block is None:
        path.unlink(missing_ok=True)
        return
    feature, k = block
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        f"# 這一筆是 `specs/{feature}/tasks.md` 的第 {k} 項（子任務 {k}）\n\n"
        "派工寫的（腳手架 #173）。\n\n"
        f"做完勾的是 **`specs/{feature}/tasks.md`** 裡 `{k}.` 開頭的那幾條：子項目 `{k}.1`、`{k}.2`…，"
        f"都勾完再勾父項目 `{k}.`。\n\n"
        "這一筆的工作對象如果也是一份規格（例如改另一份 `tasks.md`），那一份的勾選不是你的進度，不要拿它代替。\n\n"
        f"autopilot 合併之前會看 PR 的 head 上這幾條勾了沒有。沒勾就退回給你。\n", encoding="utf-8")
    print(f"       第 {k} 項，寫了 {BLOCK_FILE}")


def autopilot_unticked(factory: Path, outcomes, held, number: int, d):
    """規格拆出的子任務，PR 的 head 上自己那一項沒勾完：退回實作站（腳手架 #173）。回 None 表示沒事。

    head 上沒有那份 tasks.md 不算沒事：預設分支上有就退回，也沒有就停。結果每次都印（腳手架 #185）。

    不擋的話規格站收尾時停在 fac-needs-decision，掛 blocked-by 的下游全部跟著等，而那時已經合併了，
    它不讀 PR，判斷不了做完了沒。合併之前擋最便宜。計數跟衝突、CI 紅共用。"""
    block = block_of(factory, number)
    if block is None:
        print("       合併前查勾選：不是規格拆出的子任務")
        return None
    feature, k = block
    path = f"specs/{feature}/tasks.md"
    head = d.get("headRefOid") or ""
    fetched = git(["fetch", "-q", "origin", f"task/{number}"], factory, check=False).returncode == 0
    if git(["cat-file", "-e", f"{head}^{{commit}}"], factory, check=False).returncode != 0:
        # 本機沒有 head 這個 commit：讀不到不是檔案不在。等下一輪，不退回。
        print(f"       合併前查勾選：讀不到 head {head[:7]}" + ("" if fetched else "（fetch 失敗）"))
        return "wait", f"讀不到 head {head[:7]}，下一輪再查第 {k} 項勾了沒"
    text = git(["show", f"{head}:{path}"], factory, check=False)
    if text.returncode != 0:
        # 認得出是第幾項，head 上卻沒有那份 tasks.md：worktree 從舊的預設分支開（腳手架 #185）。
        # 以前當成沒事放行，而合併之後規格站收尾就停住。
        base = default_branch(factory)
        git(["fetch", "-q", "origin", base], factory, check=False)
        if git(["cat-file", "-e", f"origin/{base}:{path}"], factory, check=False).returncode != 0:
            print(f"       合併前查勾選：head {head[:7]} 與 origin/{base} 都沒有 {path}")
            return "stop", f"讀不到 {path}：head {head[:7]} 與 origin/{base} 上都沒有"
        print(f"       合併前查勾選：head {head[:7]} 沒有 {path}")
        reason = f"head 沒有 {path}，先合併預設分支再勾"
        if head and reworked_on(held, number) == head:
            return "stop", f"{reason}。對 {head[:7]} 退回過一次了，還是不行"
        body = (f"## autopilot 退回實作：head 沒有 `{path}`\n\n"
                f"PR #{d['number']} 的 head `{head[:7]}` 上沒有 `{path}`，查不了第 {k} 項勾了沒。"
                f"`origin/{base}` 上有：這個分支從規格合併之前的預設分支開（腳手架 #185）。\n\n"
                f"實作站：先把 `{base}` 合併進這個 PR 分支，照規格檢查做完的部分，"
                f"勾 `{path}` 第 {k} 項的那幾條，推上去，撕掉 `fac-ready`、換回 `fac-in-pr`。\n")
        return send_to_implement(factory, outcomes, held, number, head, reason, body)
    left = unticked(text.stdout, k)
    if not left:
        print(f"       合併前查勾選：{path} 第 {k} 項勾完了")
        return None
    print(f"       合併前查勾選：{path} 第 {k} 項還有 {len(left)} 條沒勾")
    reason = f"{path} 第 {k} 項還有 {len(left)} 條沒勾"
    if head and reworked_on(held, number) == head:
        return "stop", f"{reason}。對 {head[:7]} 退回過一次了，還是不行"
    listed = "\n".join(f"- `{l.strip()[:120]}`" for l in left[:10])
    body = (f"## autopilot 退回實作：`specs/{feature}/tasks.md` 第 {k} 項沒勾\n\n"
            f"PR #{d['number']} 的 head `{head[:7]}` 上，這一筆自己那一項還有這幾條沒勾：\n\n{listed}\n\n"
            "合併之後規格站收尾會停在這裡，下游的子任務跟著等（腳手架 #173）。\n\n"
            f"實作站：做完了就在同一個 PR 分支上勾 `specs/{feature}/tasks.md` 的這幾條，推上去，撕掉 `fac-ready`、換回 `fac-in-pr`。"
            "沒做完就做完。**範圍只有這幾條。** 工作對象如果是別的規格，那一份的勾選不算。\n")
    return send_to_implement(factory, outcomes, held, number, head, reason, body)


def write_autopilot_note(tree: Path, ap):
    """autopilot 對這一筆生效就放 AUTOPILOT_FILE，不生效就拿掉 —— worktree 會留到下一輪（腳手架 #167）。"""
    path = tree / AUTOPILOT_FILE
    if ap is None:
        path.unlink(missing_ok=True)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "# autopilot 對這一筆生效\n\n"
        "派工寫的。規格三道是預先核准的，廠主沒有逐道看過。"
        "規格跟 code 對不上、或驗收條件做不到，而你有一個建議的選項時，照 fac-implement 3.1.3 做，不停下來。\n\n"
        + basis_note(ap),
        encoding="utf-8")
    print(f"       autopilot 生效，寫了 {AUTOPILOT_FILE}")


def write_suggest_note(cwd: Path, number: int, rule):
    """需求那一格是自動的就放 SUGGEST_FILE，不是就拿掉 —— 分辨站跑在主 checkout，上一輪的會留著。"""
    path = cwd / SUGGEST_FILE.format(n=number)
    # stop-if-ui 也寫：沒有畫面的需求照 auto；有畫面的，廠主看方案時連照建議走的題目一起看。
    if rule["gates"]["requirements"] not in ("auto", UI_GATE):
        path.unlink(missing_ok=True)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        f"# #{number} 有建議的題目照建議走\n\n"
        "派工寫的。廠主把「需求與畫面」那一格交出去了。沒有人答、而你有明確建議又好撤銷的題目，"
        "照建議走並寫在任務上，不停下來問。哪些照樣要停，見 fac-triage 3.4.4。\n\n"
        + basis_note(rule["ap"]),
        encoding="utf-8")
    print(f"       需求那一格是自動的，寫了 {SUGGEST_FILE.format(n=number)}")


def send_back(factory: Path, number: int, pr: int, head: str):
    """實作站沒有新 commit 就換回 fac-in-pr：派工把任務送到待決定（腳手架 #100）。

    不送的話審查站與驗證站對同一個 commit 再跑一輪，廠主以為改好了。"""
    gh_edit(factory, number, ["--remove-label", "fac-in-pr", "--add-label", "fac-needs-decision"])
    body = (f"派工：這是退回的一輪，但實作站結束時 PR #{pr} 的 head 還是 `{head[:7]}`，"
            "一個新 commit 都沒有，它卻換回了 `fac-in-pr`。\n\n"
            "派工把任務換成 `fac-needs-decision`，審查站與驗證站這一輪不跑。\n\n"
            "| 你的意思 | 怎麼做 |\n|---|---|\n"
            "| 要改，但工人沒讀到 | 在任務上寫清楚要改什麼，換回 `fac-ready` |\n"
            "| 其實不用改 | 看原本的證據，合併或關掉 |\n")
    tmp = factory / ".factory" / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    path = tmp / f"dispatch-{number}.md"
    path.write_text(body, encoding="utf-8")
    subprocess.run(station_marked(["gh", "issue", "comment", str(number), "--body-file", str(path)]),
                   cwd=factory, capture_output=True, text=True)


def committed_work(tree: Path, number: int):
    """實作站的 worktree 移除之前，記下它 commit 到哪、PR 內文寫了什麼（腳手架 #202）。

    有沒 commit 的改動、停在合併中途、不在自己的分支上，都不算做完，回 None。"""
    if dirty(tree) or git(["rev-parse", "--verify", "--quiet", "MERGE_HEAD"], tree, check=False).returncode == 0:
        return None
    if git(["rev-parse", "--abbrev-ref", "HEAD"], tree, check=False).stdout.strip() != f"task/{number}":
        return None
    body = tree / PR_BODY_FILE
    return {"head": git(["rev-parse", "HEAD"], tree, check=False).stdout.strip(),
            "body": body.read_text(encoding="utf-8", errors="replace").strip() if body.is_file() else ""}


def branch_prs(factory: Path, number: int):
    """task/<編號> 的 PR：[{number, state}]。讀不到回 None。"""
    done = subprocess.run(["gh", "pr", "list", "--head", f"task/{number}", "--state", "all",
                           "--json", "number,state"], cwd=factory, capture_output=True, text=True)
    try:
        return json.loads(done.stdout or "[]") if done.returncode == 0 else None
    except ValueError:
        return None


def finish_for_worker(factory: Path, number: int, work, rework, now, tail):
    """實作站的 commit 做完了，卡在推送、開 PR 或換標籤：派工替它做完（腳手架 #202）。

    回 (成了沒, 一句話)。不是這種情況回 (False, "")。那幾步是機械動作，停下來的話廠主沒有東西可以裁決。
    審查站與驗證站照常對新的 head 跑，關卡不少一個。

    分得出「做完了」與「停下來問」的是三件事：沒有「要廠主決定」那一段、
    規格拆出的子任務自己那幾條都勾了、還沒有 PR 的話內文已經寫好（fac-implement 自檢過才寫）。"""
    if not work or not work["head"] or any(ASK_RE.match(l) for l in tail):
        return False, ""
    head, branch = work["head"], f"task/{number}"
    if rework and rework[1] == head:
        return False, ""
    base = default_branch(factory)
    ahead = git(["rev-list", "--count", f"origin/{base}..{head}"], factory, check=False)
    if ahead.returncode != 0 or ahead.stdout.strip() == "0":
        return False, ""
    block = block_of(factory, number)
    if block:
        text = git(["show", f"{head}:specs/{block[0]}/tasks.md"], factory, check=False)
        if text.returncode != 0 or unticked(text.stdout, block[1]):
            return False, f"派工沒有替它推：`specs/{block[0]}/tasks.md` 第 {block[1]} 項還沒勾完。"

    body = factory / ".factory" / "tmp" / f"pr-body-{number}.md"
    kept = ""
    if work["body"]:
        body.parent.mkdir(parents=True, exist_ok=True)
        body.write_text(work["body"] + "\n", encoding="utf-8")
        kept = f"PR 內文留在工廠的 `.factory/tmp/{body.name}`。"
    did, why, pushed, opened = [], "", False, None
    for wait_s in (*RESCUE_WAITS, None):
        why = ""
        prs = branch_prs(factory, number)
        if prs is None:
            why = "讀不到 PR"
        elif any(p.get("state") == "OPEN" for p in prs):
            opened = next(p["number"] for p in prs if p.get("state") == "OPEN")
        elif prs or not work["body"]:
            # 合併或關掉過的、沒寫內文的，不是這一站斷在開 PR。
            return False, ""
        if not why and not pushed and remote_head(factory, number) != head:
            # 不 force：GitHub 上有這裡沒有的 commit 就該被拒。hook 綁產品技術，這台機器上不一定跑得動，CI 會擋。
            done = git(["push", "-q", "--no-verify", "origin", f"{head}:refs/heads/{branch}"], factory, check=False)
            if done.returncode == 0:
                did.append(f"把 `{head[:7]}` 推上 `{branch}`")
            else:
                why = f"推不上去：{done.stderr.strip()[-200:]}"
                if "rejected" in why or "non-fast-forward" in why:
                    break
        pushed = pushed or not why
        if not why and opened is None:
            title = subprocess.run(["gh", "issue", "view", str(number), "--json", "title", "--jq", ".title"],
                                   cwd=factory, capture_output=True, text=True).stdout.strip()
            done = subprocess.run(["gh", "pr", "create", "--head", branch, "--base", base,
                                   "--title", f"{title} (#{number})".strip(), "--body-file", str(body)],
                                  cwd=factory, capture_output=True, text=True)
            if done.returncode == 0:
                opened = done.stdout.strip().rsplit("/", 1)[-1]
                did.append(f"開了 PR #{opened}")
            else:
                why = f"開不了 PR：{done.stderr.strip()[-200:]}"
                if not TRANSIENT_RE.search(done.stderr or ""):
                    break
        if not why or wait_s is None:
            break
        print(f"       #{number} {why}。{wait_s} 秒後再試")
        time.sleep(wait_s)
    if not why and now != "fac-in-pr":
        if edit_labels(factory, number, add=["fac-in-pr"], remove=["fac-ready"]):
            did.append("換成 `fac-in-pr`")
        else:
            why = "換不了標籤"
    if why:
        return False, f"實作站的 commit 做完了（`{head[:7]}`），派工替它收尾也沒成：{why}。{kept}"
    text = (f"派工：`fac-implement` 的 commit 做完了，卡在最後幾步。派工替它{'、'.join(did)}（腳手架 #202）。\n\n"
            "審查站與驗證站照常對這個 head 跑。\n\n下面是它最後的輸出。\n\n"
            "~~~~text\n" + "\n".join(tail)[-6000:] + "\n~~~~\n")
    path = factory / ".factory" / "tmp" / f"dispatch-{number}.md"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    subprocess.run(station_marked(["gh", "issue", "comment", str(number), "--body-file", str(path)]),
                   cwd=factory, capture_output=True, text=True)
    return True, "、".join(did)


def drop_worktree(factory: Path, tree: Path):
    """跑完移除。有沒 commit 的改動就留著，不用 --force（#21）。

    工人停下來沒 commit，成果就在那裡。刪掉等於丟掉。下一輪派工會接著用它。"""
    if dirty(tree):
        print(f"       {tree} 有沒 commit 的改動，留著。下一輪接著用")
        # 沒追蹤的檔案點名出來。工人的暫時檔留在這裡，下一輪 git add -A 會帶進 commit（腳手架 #80）。
        untracked = git(["ls-files", "--others", "--exclude-standard"], tree, check=False).stdout.split()
        for f in untracked[:20]:
            print(f"       沒追蹤：{f}")
        return
    git(["worktree", "remove", str(tree)], factory, check=False)


_REPO_NAME: dict = {}


def repo_name(factory: Path) -> str:
    """問到一次就留著用。它不會變，每次重排都問只是多一個會斷的地方（腳手架 #357）。"""
    key = str(factory)
    if key not in _REPO_NAME:
        _REPO_NAME[key] = gh(["repo", "view", "--json", "nameWithOwner"], factory)["nameWithOwner"]
    return _REPO_NAME[key]


def open_blockers(factory: Path, repo: str, number):
    """一筆任務還在擋人的 blocked-by。讀不到回 None。

    還開著、而且它的 PR 還沒合併的才算（腳手架 #155）。後面那一筆要的是前面的 code 在預設分支上，
    不是上線站把任務關掉。上線站停下來的話，等的那一串原本全部跟著停，而它們要的東西早就合併了。
    沒有自己的 PR 的任務（拆成子任務的功能）照舊等它關掉：規格站收尾才關它，那時每一筆都做完了。

    別的 repo 的也等它關掉，不查 PR（腳手架 #326）。`task/<編號>` 是這個 repo 的分支，
    拿別的 repo 的編號去查，會查到這裡同編號的 PR，剛好合併過就當成不用等。
    這個 repo 的回 int，別的 repo 的回 "owner/name#N"，用 blocker_ref 印。"""
    done = subprocess.run(
        ["gh", "api", f"repos/{repo}/issues/{number}/dependencies/blocked_by",
         "--jq", '[.[] | select(.state == "open") | [.number, (.repository_url // "")]]'],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        return None
    out = []
    for n, url in json.loads(done.stdout or "[]"):
        other = other_repo(repo, url)
        if other:
            out.append(f"{other}#{n}")
        elif pr_state(factory, n) != "MERGED":
            out.append(n)
    return out


def other_repo(repo: str, url: str):
    """blocked-by 掛的那一筆在別的 repo 就回 "owner/name"，同一個 repo 或看不出來回 None（腳手架 #326）。"""
    name = "/".join((url or "").rstrip("/").split("/")[-2:])
    return name if url and name.lower() != repo.lower() else None


def blocker_ref(n) -> str:
    return f"#{n}" if isinstance(n, int) else str(n)


def waiting_on(factory: Path, repo: str, number: int):
    """這筆任務在等哪幾筆還開著的任務，每一筆印成「#N」。看 GitHub 的 blocked-by，不看內文（#1）。

    規格站拆出的幾筆子任務有先後。一起貼 fac-ready 的話，派工會並行開工，
    後面那一筆在前面那一筆還沒合併時就開始寫，只能猜介面。

    母任務掛的也算（腳手架 #152）。廠主把 blocked-by 掛在他開的那一筆上，
    而實作派的是規格站拆出的子任務。不往上看一層，子任務照樣並行開工，擋住的只有不會被實作派到的母任務。
    規格站不用把母任務的抄到每一筆：抄了之後廠主改母任務的，子任務不會跟著改。

    讀不到就回 None：不知道就當作在等。"""
    mine = open_blockers(factory, repo, number)
    if mine is None:
        return None
    done = subprocess.run(
        ["gh", "issue", "view", str(number), "--json", "parent", "--jq", ".parent.number // empty"],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        return None
    ids = [blocker_ref(n) for n in mine]
    parent = done.stdout.strip()
    if parent:
        theirs = open_blockers(factory, repo, parent)
        if theirs is None:
            return None
        ids += [f"{blocker_ref(n)}（母任務 #{parent} 掛的）" for n in theirs
                if n != number and blocker_ref(n) not in ids]
        # 母任務的規格還在 spec/<母任務> 上、沒合併進預設分支：子任務從預設分支開，讀不到它（腳手架 #172）。
        if spec_branch_ref(factory, parent):
            ids.append(f"母任務 #{parent} 的規格 PR（spec/{parent} 還沒合併）")
    return ids


def write_deps(factory: Path, cwd: Path, repo: str, number: int):
    """這筆任務等的那幾筆現在怎樣了，寫給工人（腳手架 #242）。

    派工本來就查 blocked-by 決定派不派，派了之後卻沒告訴工人。規格站拿不到 PR 狀態，只能從預設分支上有沒有那些檔案推測：
    檔案在不代表合併了，不在也可能是改了名字。母任務掛的也列（跟 waiting_on 一樣往上看一層）。
    關掉的也列：工人要知道的是它等的東西在不在預設分支上。沒有任何 blocked-by 就不寫，舊的拿掉。"""
    path = cwd / DEPS_FILE.format(n=number)
    path.unlink(missing_ok=True)
    rows, seen = [], set()
    parent = parent_of(factory, number)
    for who, by in ((number, ""), (parent, f"（母任務 #{parent} 掛的）")):
        if not who:
            continue
        done = subprocess.run(["gh", "api", f"repos/{repo}/issues/{who}/dependencies/blocked_by",
                               "--jq", "[.[] | {number, state, repository_url}]"], cwd=factory, capture_output=True, text=True)
        if done.returncode != 0:
            rows.append(f"| #{who} 掛的 | 讀不到 | | |")
            continue
        for dep in json.loads(done.stdout or "[]"):
            n = dep.get("number")
            other = other_repo(repo, dep.get("repository_url"))
            if other:
                # 別的 repo 的不查 PR：task/<編號> 是這個 repo 的分支（腳手架 #326）。
                ref = f"{other}#{n}"
                if ref not in seen:
                    seen.add(ref)
                    rows.append(f"| {ref}{by} | {dep.get('state')} | 別的 repo，不查 | "
                                f"{'不適用，任務關了' if dep.get('state') == 'closed' else '不適用，等它關掉'} |")
                continue
            if n in seen or n == number:
                continue
            seen.add(n)
            pr = subprocess.run(["gh", "pr", "view", f"task/{n}", "--json", "number,state,mergeCommit",
                                 "--jq", "[.number, .state, (.mergeCommit.oid // \"\")] | @tsv"],
                                cwd=factory, capture_output=True, text=True)
            if pr.returncode != 0 or not pr.stdout.strip():
                prs = "沒有自己的 PR"
                inbase = "任務關了" if dep.get("state") == "closed" else "還沒"
            else:
                num, state, oid = (pr.stdout.strip().split("\t") + ["", ""])[:3]
                prs = f"#{num} {state}" + (f"，合併 commit `{oid[:7]}`" if oid else "")
                base = f"origin/{default_branch(factory)}"
                inbase = "是" if oid and git(["merge-base", "--is-ancestor", oid, base], factory,
                                             check=False).returncode == 0 else "還沒"
            rows.append(f"| #{n}{by} | {dep.get('state')} | {prs} | {inbase} |")
    if not rows:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        f"# #{number} 等的那幾筆\n\n"
        "派工寫的，派你之前剛查過 GitHub 的 blocked-by（腳手架 #242）。照這張表判斷它們做完了沒，"
        "**不要從預設分支上有沒有那些檔案推測。**\n\n"
        "| 任務 | 任務狀態 | PR | 在預設分支上了 |\n|---|---|---|---|\n" + "\n".join(rows) + "\n\n"
        "內文寫了要等、這張表卻沒有的那一筆，派工不知道它，也就不會等它。停下來，請廠主在 GitHub 上把它掛成 blocked-by。\n",
        encoding="utf-8")


def spec_reads_code(spec):
    """規格站這一次會不會寫到 design。會就要等 blocked-by（腳手架 #152）。

    requirements 只問廠主要什麼，不讀程式，先寫不吃虧。design 照當下的程式寫，
    要等的東西還沒合併就只能猜。預先核准的話一次寫完三道，從 requirements 起就要等。
    implementing 之後子任務自己等，收尾也不讀程式，不用等。"""
    if not spec:
        return False
    phase = spec.get("phase", "")
    if phase in ("implementing", "done"):
        return False
    if phase in ("", "initialized"):
        return bool(spec.get("preapproved"))
    return True


SPEC_STAGES = ("requirements", "design", "tasks")


def open_children(factory: Path, number: int):
    """規格拆出的子任務：(還開著的那幾筆, 一共幾筆)。讀 GitHub 的 sub-issue，不讀內文（#20）。

    回 None 表示讀不到，或一筆都沒掛 —— 兩種都不知道該不該收尾，所以不派。"""
    done = subprocess.run(
        ["gh", "issue", "view", str(number), "--json", "subIssues",
         "--jq", ".subIssues"],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        return None
    d = json.loads(done.stdout or "{}")
    nodes = d.get("nodes") or []
    if not nodes or d.get("totalCount", 0) > len(nodes):
        return None
    return [n["number"] for n in nodes if n.get("state") == "OPEN"], len(nodes)


def merges_missing(factory: Path, number: int) -> str:
    """收尾之前：每一筆子任務的 PR 合併 commit 都要在 GitHub 上的預設分支裡（腳手架 #186）。

    先 fetch 預設分支。回還沒到的那幾筆，例如「#648」；都到了回空字串。
    沒有自己的 PR、或 PR 沒合併的子任務不算 —— 那是規格站要判斷的事。fetch 或讀不到也回那一筆，寧可晚一輪。"""
    base = default_branch(factory)
    if git(["fetch", "-q", "origin", base], factory, check=False).returncode != 0:
        return "（fetch 失敗）"
    done = subprocess.run(["gh", "issue", "view", str(number), "--json", "subIssues",
                           "--jq", "[.subIssues.nodes[].number] | @tsv"],
                          cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        return "（讀不到子任務）"
    late = []
    for kid in done.stdout.split():
        pr = subprocess.run(["gh", "pr", "view", f"task/{kid}", "--json", "state,mergeCommit",
                             "--jq", "[.state, (.mergeCommit.oid // \"\")] | @tsv"],
                            cwd=factory, capture_output=True, text=True)
        if pr.returncode != 0:
            continue
        state, _, oid = pr.stdout.strip().partition("\t")
        if state != "MERGED" or not oid:
            continue
        if git(["merge-base", "--is-ancestor", oid, f"origin/{base}"], factory, check=False).returncode != 0:
            late.append(f"#{kid}")
    return "、".join(late)


def spec_blocks(factory: Path, number: int):
    """tasks.md 有幾個頂層項目。一項一筆子任務（fac-spec 5.3）。讀不到回 None。"""
    with FETCH_LOCK:
        text = spec_text(factory, spec_locate(factory, number), "tasks.md")
    if text is None:
        return None
    return len(set(BLOCK_RE.findall(text)))


def children_mark(factory: Path, number: int):
    """implementing 的規格，簽名多帶的記號。回 (記號, open_children 的結果, 項數)。

    帶掛了幾筆子任務：規格站補開一筆、開了子任務，照 6.2 留在 fac-needs-spec 等它，
    標籤、phase、三道核准都沒變，只有筆數變了。不帶的話派工判成停下來，換成 fac-needs-decision（腳手架 #129）。
    新的那一筆關了，筆數也跟派它時不一樣，所以會再派規格站回來收尾。
    掛上的比 tasks.md 的項數少，再帶「開了 N/M 塊」（腳手架 #122）。
    記號的字不改：簽名是比字的，改了升級之後每一筆會被重派一次。

    派它時與它結束時都用這一個，兩邊的記號才比得起來。"""
    got = open_children(factory, number)
    blocks = spec_blocks(factory, number)
    total = got[1] if got else 0
    mark = f"|子任務{total}筆"
    if blocks and total < blocks:
        mark += f"|開了{total}/{blocks}塊"
    return mark, got, blocks


_DEFAULT_BRANCH = {}


def default_branch(factory: Path) -> str:
    key = str(factory)
    if key not in _DEFAULT_BRANCH:
        out = git(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"], factory, check=False).stdout.strip()
        if not out:
            out = subprocess.run(["gh", "repo", "view", "--json", "defaultBranchRef", "-q", ".defaultBranchRef.name"],
                                 cwd=factory, capture_output=True, text=True).stdout.strip()
            out = out or "main"
        _DEFAULT_BRANCH[key] = out.removeprefix("origin/")
    return _DEFAULT_BRANCH[key]


def spec_branch_ref(factory: Path, number) -> str | None:
    """origin/spec/<n> 在、而且還沒合併進預設分支，回它。不然 None —— 規格在預設分支上（腳手架 #172）。"""
    ref = f"origin/spec/{number}"
    if git(["rev-parse", "--verify", "--quiet", f"refs/remotes/{ref}"], factory, check=False).returncode != 0:
        return None
    if git(["merge-base", "--is-ancestor", ref, f"origin/{default_branch(factory)}"],
           factory, check=False).returncode == 0:
        return None
    return ref


def spec_locate(factory: Path, number: int):
    """這筆任務的規格在哪。回 (ref, feature)，ref 是 None 表示讀主 checkout。找不到回 None。

    還沒合併的 spec/<n> 優先：寫到一半、核准到一半的規格只在那裡。
    不然讀 origin 的預設分支，不讀主 checkout。合併了沒看的是 fetch 過的 origin，
    主 checkout 有工人在跑時卻不 pull：規格剛合併的那一段會讀不到它，母任務被當成還沒寫規格的新任務（腳手架 #214）。
    沒有 origin 才讀主 checkout。
    用 spec.json 裡的 issue 欄位對，不從目錄名猜。"""
    base = f"origin/{default_branch(factory)}"
    has_base = git(["rev-parse", "--verify", "--quiet", f"refs/remotes/{base}"], factory, check=False).returncode == 0
    for ref in (spec_branch_ref(factory, number), base if has_base else None):
        if not ref:
            continue
        # 一次 grep 先篩，不用每一份規格都起一個 git。子任務或別處剛好有同一個字樣的，下面解析 json 再確認。
        hits = git(["grep", "-l", "-z", "-E", f'"issue"[[:space:]]*:[[:space:]]*{number}([^0-9]|$)', ref,
                    "--", "specs/*/spec.json"], factory, check=False).stdout.split("\0")
        for hit in hits:
            parts = hit.removeprefix(f"{ref}:").split("/")
            if len(parts) != 3:
                continue
            text = git(["show", f"{ref}:{'/'.join(parts)}"], factory, check=False)
            try:
                if text.returncode == 0 and json.loads(text.stdout).get("issue") == number:
                    return ref, parts[1]
            except ValueError:
                continue
    if has_base:
        return None
    for path in sorted((factory / "specs").glob("*/spec.json")):
        try:
            d = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if d.get("issue") == number:
            return None, path.parent.name
    return None


def spec_text(factory: Path, loc, name: str):
    """規格目錄裡一個檔案的內容。讀不到回 None。"""
    if not loc:
        return None
    ref, feature = loc
    if ref is None:
        path = factory / "specs" / feature / name
        return path.read_text(encoding="utf-8") if path.is_file() else None
    done = git(["show", f"{ref}:specs/{feature}/{name}"], factory, check=False)
    return done.stdout if done.returncode == 0 else None


def spec_for(factory: Path, number: int):
    # fetch --prune 先刪 spec/<n> 才更新預設分支。別的執行緒正在 fetch 時讀，兩邊都找不到（腳手架 #214）。
    with FETCH_LOCK:
        text = spec_text(factory, spec_locate(factory, number), "spec.json")
    try:
        return json.loads(text) if text else None
    except ValueError:
        return None


def spec_waiting(spec):
    """產出了但還沒核准的那一道。有就是關卡，不派工。"""
    approvals = spec.get("approvals") or {}
    for stage in SPEC_STAGES:
        a = approvals.get(stage) or {}
        if a.get("generated") and not a.get("approved"):
            return stage
    return None


def note_waiting(factory: Path, state, key: str, sig: str):
    """規格停在待核准，把當下的簽名記下來，跟停在不派工的標籤同一套（腳手架 #216）。

    不記的話，同一道連續退回兩次，兩次的 spec.json 長得一樣，派工看不出中間寫完過，第二次判成已經派過了。"""
    with WRITE_LOCK:
        if state.get(key) != sig:
            state[key] = sig
            save_state(factory, state)


def signature(label, spec):
    """上一次派工時這筆任務長什麼樣。不一樣了就再派一次。

    只記標籤不夠：任務退回到派過的標籤，或規格站同一個標籤要跑好幾道，
    標籤都一樣，派工就會以為派過了。"""
    if not spec:
        return label
    approvals = spec.get("approvals") or {}
    marks = "".join(
        ("g" if (approvals.get(s) or {}).get("generated") else "-")
        + ("a" if (approvals.get(s) or {}).get("approved") else "-")
        for s in SPEC_STAGES
    )
    return f"{label}|{spec.get('phase', '')}|{marks}"


def write_answers(factory: Path, cwd: Path, number: int):
    """上一輪停下來的任務再派一次：把那次之後的留言與現在的內文抄給工人（腳手架 #116）。

    廠主的答案可能寫在留言，也可能直接改內文。工人照樣只讀一邊 —— 跟退回的一輪（#100）同一套。"""
    done = subprocess.run(["gh", "issue", "view", str(number), "--json", "body,comments"],
                          cwd=factory, capture_output=True, text=True)
    path = cwd / ANSWER_FILE.format(n=number)
    path.parent.mkdir(parents=True, exist_ok=True)
    if done.returncode != 0:
        path.write_text(f"# #{number} 上一輪停下來了\n\n**讀不到任務。** 自己跑 `gh issue view {number} --comments` 補讀。\n",
                        encoding="utf-8")
        return
    d = json.loads(done.stdout)
    comments = d.get("comments") or []
    stops = [i for i, c in enumerate(comments)
             if (unmark(c.get("body"))).startswith("派工：") and "停下來" in (unmark(c.get("body")))]
    after = comments[stops[-1] + 1:] if stops else comments
    after = [c for c in after if not (unmark(c.get("body"))).startswith("派工：")]
    lines = [f"# #{number} 上一輪停下來了，這是之後的回答", "",
             "派工抄的。廠主的答案在下面的留言，或在內文裡（他可能直接改了內文）。兩邊都讀。", "",
             "## 任務內文（現在的）", "", (d.get("body") or "").strip(), "",
             "## 停下來之後的留言", ""]
    if not after:
        lines += ["**沒有任何留言。** 答案只可能在內文。內文也沒有就再停一次，說清楚還缺什麼。"]
    for c in after:
        lines += [f"### {c.get('createdAt', '')}", "", (unmark(c.get("body"))).strip(), ""]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"       上一輪停下來了。{len(after)} 則留言與內文抄進 {ANSWER_FILE.format(n=number)}")


def write_review_scope(factory: Path, cwd: Path, number: int):
    """廠主在任務留言裡補的範圍，抄給審查站（腳手架 #409）。

    審查站不讀任務留言：裡面有實作工人寫的說明。但廠主常在留言放寬或補範圍，沒寫回內文，
    審查站只看得到 tasks.md 的偏離原計畫，對不了。工人、派工貼的留言第一行都有站名註記（#311），
    所以只抄沒有註記、有寫入權限的人寫的。讀不到就寫明讀不到，審查站照舊只對內文與規格。"""
    path = cwd / REVIEW_SCOPE_FILE.format(n=number)
    path.parent.mkdir(parents=True, exist_ok=True)
    done = subprocess.run(["gh", "issue", "view", str(number), "--json", "comments"],
                          cwd=factory, capture_output=True, text=True)
    try:
        comments = (json.loads(done.stdout).get("comments") or []) if done.returncode == 0 else None
    except ValueError:
        comments = None
    head = (f"# #{number} 任務上人寫的留言\n\n派工抄的（腳手架 #409）。只有沒有站名註記、有寫入權限的人寫的，"
            "工人與派工貼的不在這裡。拿來對範圍：廠主在這裡補的、放寬的，跟內文的「需求理解」一樣算判準。"
            "這不是實作工人的說明。\n\n")
    if comments is None:
        path.write_text(head + "**讀不到任務的留言。** 範圍只對內文與規格，在「範圍」寫明沒對到留言。\n", encoding="utf-8")
        return
    mine = [c for c in comments if (c.get("authorAssociation") or "").upper() in SCOPE_ASSOC
            and unmark(c.get("body")) == (c.get("body") or "")]
    if not mine:
        path.write_text(head + "沒有。\n", encoding="utf-8")
        return
    parts = [f"## {c.get('createdAt') or '?'}，{(c.get('author') or {}).get('login') or '?'}\n\n{(c.get('body') or '').strip()}\n"
             for c in mine]
    path.write_text(head + "\n".join(parts), encoding="utf-8")
    print(f"       任務上人寫的留言 {len(mine)} 則，寫了 {REVIEW_SCOPE_FILE.format(n=number)}")


def write_review_diff(factory: Path, cwd: Path, number: int):
    """審查站的 diff 與檔案清單，派工先產好放進工人的目錄（腳手架 #333）。

    PR 超過 300 個檔案，`gh pr diff` 回 406，審查站只能停下來。派工本來就有 git，工人用 Read 讀就好，不多給權限。
    跟合併基點比（三個點），跟 PR 頁面上的 diff 一樣。同一個目錄新增一大批檔案（例如一筆一檔的初始資料）只列數量，
    放兩個當例子：整批展開的話，真正要審的那幾個檔案會淹在裡面。刪掉的檔案只寫刪了，不印原本的內容（`-D`）。產不出來就拿掉舊的，審查站照舊用 `gh pr diff`。"""
    diff_path = cwd / REVIEW_DIFF_FILE.format(n=number)
    list_path = cwd / REVIEW_FILES_FILE.format(n=number)
    diff_path.unlink(missing_ok=True)
    list_path.unlink(missing_ok=True)
    # 上一輪的風險說明草稿也拿掉。審查站跑在主 checkout，檔案留著的話 Edit 要它先讀，
    # 乾淨 session 一開頭就讀到上一輪的結論（腳手架 #401）。
    (cwd / REVIEW_NOTE_FILE.format(n=number)).unlink(missing_ok=True)
    if not fetch(factory):
        print("       fetch 失敗。審查站的 diff 沒有先產，它照舊用 gh pr diff")
        return
    base, head = f"origin/{default_branch(factory)}", f"origin/task/{number}"
    sha = git(["rev-parse", head], factory, check=False).stdout.strip()
    names = git(["diff", "--name-status", "-M", f"{base}...{head}"], factory, check=False)
    if not sha or names.returncode != 0:
        print(f"       讀不到 {head}。審查站的 diff 沒有先產，它照舊用 gh pr diff")
        return
    rows = []
    for line in names.stdout.splitlines():
        parts = line.split("\t")
        if len(parts) >= 2:
            rows.append((parts[0][:1], parts[-1]))
    added = {}
    for kind, path in rows:
        if kind == "A":
            added.setdefault(path.rsplit("/", 1)[0] if "/" in path else ".", []).append(path)
    folded = {d: sorted(ps) for d, ps in added.items() if len(ps) > REVIEW_COLLAPSE_AT}
    hidden = {p for ps in folded.values() for p in ps[REVIEW_SAMPLES:]}
    shown = [p for _, p in rows if p not in hidden]
    patch = git(["diff", "-M", "-D", f"{base}...{head}", "--", *[f":(literal){p}" for p in shown]],
                factory, check=False) if shown else None
    diff_path.parent.mkdir(parents=True, exist_ok=True)
    if patch is not None and patch.returncode == 0:
        diff_path.write_text(patch.stdout, encoding="utf-8")
    dirs = {}
    for kind, path in rows:
        d = path.rsplit("/", 1)[0] if "/" in path else "."
        dirs.setdefault(d, {}).setdefault(kind, 0)
        dirs[d][kind] += 1
    kinds = (("A", "新增"), ("M", "修改"), ("D", "刪除"), ("R", "改名"))
    lines = [f"# #{number} 的 PR 改了哪些檔案", "",
             f"派工用本地的 git 產的（腳手架 #333）：`{base}...{head}`，head 是 `{sha}`。"
             f"風險說明第一行的 commit 照 `fac-review` 第 5 節拿，對不上這個 head 就以 GitHub 為準。", "",
             f"一共 {len(rows)} 個檔案。diff 在 `{REVIEW_DIFF_FILE.format(n=number)}`。", "",
             "| 目錄 | " + " | ".join(n for _, n in kinds) + " | 其他 |",
             "|---|" + "---|" * (len(kinds) + 1)]
    for d in sorted(dirs):
        c = dirs[d]
        other = sum(v for k, v in c.items() if k not in dict(kinds))
        lines.append(f"| `{d}` | " + " | ".join(str(c.get(k, "")) for k, _ in kinds) + f" | {other or ''} |")
    if folded:
        lines += ["", "## 沒有逐檔放進 diff 的", "",
                  f"同一個目錄新增超過 {REVIEW_COLLAPSE_AT} 個檔案，只放前 {REVIEW_SAMPLES} 個當例子。"
                  "**風險說明要寫出這幾個目錄沒有逐檔看。**", ""]
        for d, ps in sorted(folded.items()):
            lines.append(f"- `{d}/`：新增 {len(ps)} 個。例子：" + "、".join(f"`{p}`" for p in ps[:REVIEW_SAMPLES]))
    list_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"       審查站的 diff：{len(rows)} 個檔案，{len(hidden)} 個只列數量。寫進 {REVIEW_FILES_FILE.format(n=number)}")


def to_decision(factory: Path, number: int, sig: str):
    """工人停下來：把任務換到 fac-needs-decision（腳手架 #116）。回原本的標籤，換不了回 None。

    不換的話任務以原站的樣子卡著，控制台不把它算進待決定；廠主回答了，簽名也沒變，不會再派。"""
    label = sig.split("|")[0]
    args = ["--add-label", STOPPED_LABEL]
    if label.startswith("fac-") and label != STOPPED_LABEL:
        args += ["--remove-label", label]
    done = gh_edit(factory, number, args)
    return label if done.returncode == 0 else None


def autopilot(conf):
    """回 (設定, 問題)。沒開回 (None, None)。開了但沒有廠主原話，回 (None, 為什麼不生效)。"""
    a = (conf.get("dispatch") or {}).get("autopilot") or {}
    if not a.get("enabled"):
        return None, None
    quote = ((a.get("confirmed") or {}).get("quote") or "").strip()
    if not quote:
        return None, ("dispatch.autopilot 開了，但 confirmed.quote 是空的，所以不生效。"
                      "要先跟廠主說嚴重性，貼他確認的那一句原話")
    when = a.get("when", "all")
    if when != "all" and not (isinstance(when, dict) and when.get("labels")):
        return None, "dispatch.autopilot.when 要是 \"all\" 或 {\"labels\": [...]}，所以不生效"
    return a, None


def gate_presets(factory: Path):
    """模式的標籤 → (名字, 五格)。讀不到回空的：那就沒有任何標籤蓋得過預設。"""
    try:
        d = json.loads((factory / GATES_FILE).read_text(encoding="utf-8"))
        return {p["label"]: (p["name"], {g: p["gates"][g] for g in GATE_IDS}) for p in d["presets"]}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def reviewed_label(factory: Path):
    return load_json(factory, GATES_FILE).get("reviewed_label") or "fac-gate-reviewed"


def rerun_label(factory: Path):
    return load_json(factory, GATES_FILE).get("rerun_label") or "fac-gate-rerun"


def rerun_stuck(state, outcomes, key: str, sig: str) -> bool:
    """標籤沒變而派工不會再派的那幾種：工人失敗、停下來、記成往前了卻沒變（腳手架 #326）。"""
    last = outcomes.get(key) or {}
    return state.get(key) == sig and last.get("signature") == sig \
        and last.get("result") in ("failed", "stopped", "advanced")


def rerun_home(state, outcomes, key: str):
    """派工換成 fac-needs-decision 的那一筆，原本在哪個標籤（腳手架 #326）。不是派工換的回 None。

    工人自己貼 fac-needs-decision 問廠主的不算：結果記的是往前了。那一種要的是回答，不是再跑一次。"""
    last = outcomes.get(key) or {}
    home = (last.get("signature") or "").split("|")[0]
    if state.get(key) != STOPPED_LABEL or last.get("result") != "stopped":
        return None
    return home if home == NO_LABEL or home == SHIP_LABEL or DISPATCH.get(home, (None,))[0] else None


def take_rerun(factory: Path, state, number: int, home=None) -> bool:
    """用掉「重新派工」：先撕標籤，撕掉了才撤簽名。home 有給就順便從 fac-needs-decision 換回去。

    順序不能反。先撤簽名而標籤撕不掉的話，工人又停下來時標籤還在，會自己一直重派。"""
    add = [home] if home and home != NO_LABEL else []
    remove = [rerun_label(factory)] + ([STOPPED_LABEL] if home else [])
    if not edit_labels(factory, number, add=add, remove=remove):
        return False
    with WRITE_LOCK:
        state.pop(str(number), None)
        save_state(factory, state)
    return True


def parent_for_gates(factory: Path, number: int):
    """主任務的編號，沒有回 0，讀不到回 None。parent_of 兩種都回空的，這裡要分開：
    讀不到當成沒有的話，主任務設得比較嚴時會照預設放行。"""
    if number in _PARENTS:
        return _PARENTS[number]
    done = subprocess.run(
        ["gh", "issue", "view", str(number), "--json", "parent", "--jq", ".parent.number // 0"],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0 or not done.stdout.strip().isdigit():
        return None
    _PARENTS[number] = int(done.stdout.strip())
    return _PARENTS[number]


def labels_of(factory: Path, number: int):
    """這筆任務的標籤。排任務時讀過就用那一份。讀不到回 None。"""
    if number in _OPEN_LABELS:
        return _OPEN_LABELS[number]
    done = subprocess.run(
        ["gh", "issue", "view", str(number), "--json", "labels", "--jq", "[.labels[].name]"],
        cwd=factory, capture_output=True, text=True,
    )
    return json.loads(done.stdout or "[]") if done.returncode == 0 else None


# 單一任務也能一格一格設（腳手架 #382）：fac-gate-<格>-<值>。需求那一格多一個 stop-if-ui。
# 跟模式標籤一樣只有廠主貼；工人貼的照 #211 看方向改回去。
GATE_LABEL_RE = re.compile(r"^fac-gate-(requirements|design|tasks|review|verify)-(stop-if-ui|stop|auto)$")
GATE_PREFIX_RE = re.compile(r"^fac-gate-(requirements|design|tasks|review|verify)-")


def gate_label_value(name):
    """一格一格設的標籤 → (格, 值)。不是或寫錯回 None。stop-if-ui 只有需求那一格有。"""
    m = GATE_LABEL_RE.match(name or "")
    if not m or (m.group(2) == UI_GATE and m.group(1) != "requirements"):
        return None
    return m.group(1), m.group(2)


def is_gate_setting(factory: Path, name) -> bool:
    """這個標籤決定停不停：模式，或一格一格設的。"""
    return name in gate_presets(factory) or bool(GATE_LABEL_RE.match(name or ""))


def gates_for(factory: Path, conf, ap, number: int, labels):
    """這一筆在五格上停不停（腳手架 #188）。回 {"gates": 五格, "ap": 派工替廠主過關卡時的依據}。

    每一格由近到遠找：這一筆一格一格設的標籤 → 這一筆的模式標籤 → 主任務的同樣兩種 → 更上層 →
    factory.json 的 dispatch.gates → 舊的 dispatch.autopilot（腳手架 #382）。
    同一層帶兩個模式標籤，每一格照嚴的。同一層同一格有兩個值、或標籤寫錯，讀不懂：五格都停。
    讀不到主任務就五格都停，這一輪不放行，下一輪再看。"""
    presets = gate_presets(factory)
    gates, source, why = {}, {}, []
    at, names, seen = number, labels, set()
    while True:
        level = {}
        for n in names:
            if GATE_PREFIX_RE.match(n) and not gate_label_value(n):
                return {**gate_result(conf, dict(ALL_STOP), f"讀不懂的關卡標籤 {n}"), "unread": True}
            v = gate_label_value(n)
            if v:
                if v[0] in level and level[v[0]] != v[1]:
                    return {**gate_result(conf, dict(ALL_STOP), f"#{at} 的 {v[0]} 那一格有兩個值"), "unread": True}
                level[v[0]] = v[1]
        modes = [presets[n] for n in names if n in presets]
        for g in GATE_IDS:
            if g in gates:
                continue
            if g in level:
                gates[g], source[g] = level[g], at
            elif modes:
                gates[g] = max((p[g] for _, p in modes), key=lambda v: GATE_RANK.get(v, 2))
                source[g] = at
        hit = [n for n in names if n in presets or gate_label_value(n)]
        if hit:
            why.append(("這一筆" if at == number else f"主任務 #{at}") + "的" + "、".join(hit))
        if len(gates) == len(GATE_IDS):
            break
        seen.add(at)
        nxt = parent_for_gates(factory, at)
        if nxt == 0 or nxt in seen:
            break
        names = labels_of(factory, nxt) if nxt else None
        if names is None:
            print(f"#{number:<5} 讀不到主任務的標籤，不知道關卡怎麼設。這一輪五格都停")
            return {**gate_result(conf, dict(ALL_STOP), "讀不到主任務"), "unread": True}
        at = nxt
    if len(gates) == len(GATE_IDS):
        return {**gate_result(conf, gates, "；".join(why)), "inherited": source.get("verify") != number}
    mine = (conf.get("dispatch") or {}).get("gates")
    if mine is not None:
        # 寫壞的設定 fresh_conf 擋掉了。一開頭就是壞的會走到這裡：五格都停。
        base = dict(ALL_STOP) if gates_problem(mine) else {g: mine.get(g, "stop") for g in GATE_IDS}
        where = "factory.json 的 dispatch.gates"
    elif not gates and autopilot_covers(factory, ap, number, labels):
        return {"gates": dict(ALL_AUTO), "ap": ap}
    elif not gates:
        return {"gates": dict(LEGACY_GATES), "ap": None}
    elif autopilot_covers(factory, ap, number, labels):
        # 只設了幾格：其他格照預設，而這座工廠的預設是舊的 autopilot（腳手架 #386）。
        base, where = dict(ALL_AUTO), "factory.json 的 dispatch.autopilot"
    else:
        base, where = dict(LEGACY_GATES), "舊的預設"
    if not gates:
        return gate_result(conf, base, where)
    merged = {g: gates.get(g, base[g]) for g in GATE_IDS}
    return {**gate_result(conf, merged, "；".join(why) + f"；其他格照 {where}"),
            "inherited": source.get("verify", number) != number}


def rerun_head(outcomes, number) -> str:
    """派工對這一筆重派過驗證站的那個 head（腳手架 #279）。沒有回空字串。"""
    return ((outcomes.get(RERUN_KEY) or {}).get(str(number)) or {}).get("head") or ""


def verify_rerun(factory: Path, outcomes, state, number: int):
    """證據寫了兩次比對不一致：同一個 head 第一次，派工先重派一次驗證站（腳手架 #279）。回重派的理由，沒重派回空字串。

    不一致可能是產品不穩定，也可能是截早了或初始資料沒重置乾淨，派工分不出來。
    停在廠主面前的理由裡這一種最多，看久了就不仔細看。所以先完整重跑一次：重新起預覽、重置初始資料、再比兩次。
    一致就照關卡往下走，還是不一致才停，理由寫明重跑過。不分關卡怎麼設；難撤銷 × 大範圍照樣停在後面。

    要守的：
    - 一個 head 最多一次。記在 dispatch-outcome.json，重開派工不重算。
    - 第一次的證據搬到 <commit>-first/，不被重跑蓋掉。驗證站在留言裡指過去。
    - 不加容許清單、不放寬比例 —— 那是驗證站照舊的規則，派工不碰。
    只認有差異圖的（#258）、證據對現在的 head、CI 不紅、沒有衝突。紅的或衝突的照 evidence_rework 退回實作站。"""
    done = subprocess.run(["gh", "pr", "view", f"task/{number}", "--json",
                           "number,state,headRefOid,mergeable,statusCheckRollup,comments"],
                          cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        return ""
    try:
        d = json.loads(done.stdout)
    except ValueError:
        return ""
    head = d.get("headRefOid") or ""
    pr = d.get("number")
    if d.get("state") != "OPEN" or not head or rerun_head(outcomes, number) == head:
        return ""
    bodies = [unmark(c.get("body")) for c in d.get("comments") or []]
    evidence = next((b for b in reversed(bodies) if b.startswith(EVIDENCE_HEAD)), "")
    if not MISMATCH_RE.search(evidence) or not first_line_has(evidence, head[:7]):
        return ""
    if not diff_images(factory, pr, head):
        return ""
    if d.get("mergeable") == "CONFLICTING" or \
            any((c.get("conclusion") or "").upper() in CI_RED for c in d.get("statusCheckRollup") or []):
        return ""
    last = outcomes.get(str(number)) or {}
    back = (last.get("signature") or "").split("|")[0] if last.get("skill") == "fac-verify" else ""
    back = back if back in REVIEW_LABELS else REVIEW_LABELS[0]
    src = factory / EVIDENCE_DIR / f"pr-{pr}" / head[:7]
    first = src.with_name(head[:7] + FIRST_RUN_SUFFIX)
    with WRITE_LOCK:
        if src.is_dir():
            if first.exists():
                shutil.rmtree(first)
            shutil.move(str(src), str(first))
        # 先記再換標籤：換到一半斷了，下一次也不會再重派一次。
        outcomes.setdefault(RERUN_KEY, {})[str(number)] = {
            "head": head, "pr": pr, "first": first.relative_to(factory).as_posix() if first.is_dir() else "",
            "at": now_utc()}
        # 風險說明對這個 head 看過了（或那一格是自動）。送回審查的標籤，不再停在審查那一格。
        outcomes.setdefault(REVIEW_HOLD_KEY, {}).setdefault(str(number), {})["passed"] = head
        save_json(factory, OUTCOME_FILE, outcomes)
    if not edit_labels(factory, number, add=[back], remove=[SHIP_LABEL]):
        return ""
    with WRITE_LOCK:
        # 簽名跟第一次派驗證站一樣，不撤掉就判成派過了。
        state.pop(str(number), None)
        save_state(factory, state)
    unhold(factory, outcomes, number)
    tmp = factory / ".factory" / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    path = tmp / f"rerun-{number}.md"
    path.write_text(
        f"派工：驗證站對 `{head[:7]}` 兩次比對不一致。先重派一次驗證站，完整重跑（腳手架 #279）。\n\n"
        "不一致可能是產品不穩定，也可能是截早了或初始資料沒重置乾淨。重跑一致就照關卡往下走，"
        "還是不一致才停下來等你看差異圖。同一個 head 只重跑一次。\n\n"
        + (f"第一次的證據搬到 `{first.relative_to(factory).as_posix()}/`。\n" if first.is_dir() else ""),
        encoding="utf-8")
    subprocess.run(station_marked(["gh", "issue", "comment", str(number), "--body-file", str(path)]),
                   cwd=factory, capture_output=True, text=True)
    return f"兩次比對不一致，第一次。換回 {back}，下一次重排重派驗證站"


def width_hits(tree: Path, base: str, patterns):
    """PR 增減的行裡跟寬度有關的那幾行：[(檔名, 行)]。讀不到 diff 回 None。"""
    done = git(["diff", "-U0", "--no-color", f"origin/{base}...HEAD"], tree, check=False)
    if done.returncode != 0:
        return None
    try:
        rx = [re.compile(x, re.I) for x in patterns]
    except re.error as e:
        print(f"       factory.json 的 browser.width_patterns 有一條寫錯了：{e}。照預設的比")
        rx = [re.compile(x, re.I) for x in WIDTH_PATTERNS]
    hits, name = [], ""
    for line in done.stdout.splitlines():
        if line.startswith("+++ "):
            name = line[6:] if line.startswith("+++ b/") else line[4:]
        elif line.startswith("--- "):
            continue
        elif line[:1] in "+-" and any(r.search(line[1:]) for r in rx):
            hits.append((name, line[1:].strip()[:120]))
    return hits


def write_widths_note(factory: Path, cwd: Path, conf, number: int):
    """跟寬度有關的變更，告訴驗證站多拍哪幾種寬度、為什麼（腳手架 #303）。沒有就拿掉舊的。

    判斷由派工做：工人自己挑的話，每一次挑的都不一樣，而一種寬度看不出置中沒置中。"""
    path = cwd / WIDTHS_FILE.format(n=number)
    path.unlink(missing_ok=True)
    browser = conf.get("browser") or {}
    extra = [w for w in browser.get("extra_widths") or [] if isinstance(w, int) and w > 0]
    if not extra:
        return
    hits = width_hits(cwd, default_branch(factory), browser.get("width_patterns") or WIDTH_PATTERNS)
    if hits is None:
        why = "派工讀不到這個 PR 的 diff，不知道有沒有動到寬度。**照有動到的拍。**"
    elif not hits:
        return
    else:
        rows = "\n".join(f"| `{n}` | `{l.replace('|', '¦')}` |" for n, l in hits[:WIDTHS_HITS_MAX])
        more = f"\n\n還有 {len(hits) - WIDTHS_HITS_MAX} 行沒列。" if len(hits) > WIDTHS_HITS_MAX else ""
        why = f"這個 PR 增減了跟寬度有關的行：\n\n| 檔案 | 行 |\n|---|---|\n{rows}{more}"
    widths = "、".join(str(w) for w in extra)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        f"# #{number} 要多拍寬度\n\n"
        f"派工寫的（腳手架 #303）。{why}\n\n"
        f"這次變更碰到的畫面，除了 `browser.viewports` 那幾種，**再用寬度 {widths} 各截一張**。"
        "高度照電腦那一種。只截圖，不錄影，不進兩次比對。見 fac-verify 3.5.3。\n",
        encoding="utf-8")
    print(f"       跟寬度有關，驗證站多拍 {widths}")


def write_rerun_note(cwd: Path, outcomes, number: int, head: str):
    """重派的那一次驗證站：告訴它第一次不一致、差異圖在哪（腳手架 #279）。不是重派的就拿掉。"""
    path = cwd / RERUN_FILE.format(n=number)
    mine = (outcomes.get(RERUN_KEY) or {}).get(str(number)) or {}
    if not head or mine.get("head") != head:
        path.unlink(missing_ok=True)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    first = mine.get("first") or ""
    path.write_text(
        f"# #{number} 是重跑的那一次\n\n"
        f"派工寫的。上一次驗證站對 `{head[:7]}` 兩次比對不一致，派工重派一次（腳手架 #279）。\n\n"
        "照平常完整跑一次：起預覽、重置初始資料、比兩次。**不加容許清單、不放寬比例。**\n\n"
        "證據留言多寫一行，一個字都不要改，路徑照抄：\n\n"
        f"`第一次驗證不一致：{first or '（派工沒找到第一次的證據目錄）'}`\n\n"
        "這一次一致，就不寫 `兩次比對不一致：是`；還是不一致就照寫。見 fac-verify 7.2.1。\n",
        encoding="utf-8")


def nothing_to_see(factory: Path, outcomes, number: int, rule):
    """停在「看證據後合併」，而關卡上沒有東西可看：派工替廠主合併（腳手架 #220）。回 (合併的依據或 None, 說明)。

    廠主在主任務貼 PM 的模式是要看畫面，而沒有畫面的那幾筆也跟著停，證據只有一張首頁。那是空關卡。
    五件全部成立才放行，少一件就照舊停：停是從主任務沿用的、證據寫明整筆沒有可操作的畫面、
    任務內文也寫了「驗證：沒有可操作的畫面」（腳手架 #338）、好撤銷 × 小範圍、CI 全綠。廠主看過嚴重性之後確認的，2026-12-11。

    這裡只看要不要放行。能不能合併（衝突、勾選、隊列）照舊由 autopilot_merge 看。"""
    if not rule.get("inherited"):
        return None, ""
    done = subprocess.run(["gh", "pr", "view", f"task/{number}", "--json", "number,headRefOid,statusCheckRollup,comments"],
                          cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        return None, ""
    d = json.loads(done.stdout)
    bodies = [unmark(c.get("body")) for c in d.get("comments") or []]
    risk = next((b for b in reversed(bodies) if b.startswith(RISK_HEAD)), "")
    evidence = next((b for b in reversed(bodies) if b.startswith(EVIDENCE_HEAD)), "")
    why = mismatch_reason(factory, d.get("number") or "", evidence, d.get("headRefOid") or "", outcomes, number)
    if why:
        return None, why
    why = evidence_question(evidence)
    if why:
        return None, why
    if not NO_SCREEN_RE.search(evidence):
        return None, ""
    # 有沒有畫面不只聽驗證站的：規格站拆的時候也要說這一筆沒有畫面（腳手架 #338）。改嚴，不多放行。
    body = subprocess.run(["gh", "issue", "view", str(number), "--json", "body"],
                          cwd=factory, capture_output=True, text=True)
    if body.returncode != 0:
        return None, "驗證站說沒有可操作的畫面，但讀不到任務內文，對不了規格"
    if not SPEC_NO_SCREEN_RE.search(json.loads(body.stdout).get("body") or ""):
        return None, "驗證站說沒有可操作的畫面，但規格沒說這一筆沒有畫面"
    if risk_cell(risk) != ("好撤銷", "小範圍"):
        return None, "沒有可操作的畫面，但不是好撤銷 × 小範圍"
    held = (outcomes.get(AUTOPILOT_KEY) or {}).get(str(number)) or {}
    if reviewed_head(factory, d.get("headRefOid") or "", risk, evidence, held) is None:
        return None, "沒有可操作的畫面，但風險說明或證據不是對現在的 head 寫的"
    checks = d.get("statusCheckRollup") or []
    if any((c.get("conclusion") or "").upper() in CI_RED for c in checks):
        return None, "沒有可操作的畫面，但 CI 紅了"
    if not checks or any((c.get("conclusion") or c.get("state") or "").upper() not in CI_OK for c in checks):
        return None, "沒有可操作的畫面，等 CI 全綠"
    ap = dict(rule["ap"])
    ap["setting"] = f"{ap['setting']}。這一筆整筆沒有可操作的畫面，沒有東西可看，派工替廠主過（腳手架 #220）"
    ap["no_screen"] = True
    return ap, ""


def gate_result(conf, gates, where):
    d = conf.get("dispatch") or {}
    auto = "、".join(g for g in GATE_IDS if gates[g] == "auto") or "沒有"
    return {"gates": gates, "ap": {
        "setting": f"{where}。派工替廠主過的：{auto}",
        "merge_method": d.get("merge_method") or (d.get("autopilot") or {}).get("merge_method", "merge"),
    }}


def spec_has_ui(factory: Path, number: int) -> bool:
    """這筆任務的規格畫了方案沒有：specs/<feature>/ui/ 底下有沒有檔案（腳手架 #252）。
    讀的地方跟 spec.json 同一個：還沒合併的 spec/<n> 優先。找不到規格當成沒有。"""
    with FETCH_LOCK:
        loc = spec_locate(factory, number)
        if not loc:
            return False
        ref, feature = loc
        path = f"specs/{feature}/ui"
        if ref:
            return bool(git(["ls-tree", "-r", "--name-only", ref, "--", f"{path}/"], factory, check=False).stdout.strip())
    d = factory / path
    return d.is_dir() and any(f.is_file() for f in d.rglob("*"))


def gate_at(factory: Path, rule, stage: str, number: int):
    """這一筆在這一格實際是 stop 還是 auto。stop-if-ui 看規格有沒有畫面方案（腳手架 #252）。"""
    v = rule["gates"][stage]
    if v == UI_GATE:
        return "stop" if spec_has_ui(factory, number) else "auto"
    return v


def write_ui_gate_note(cwd: Path, number: int, rule):
    """需求那一格是 stop-if-ui 就放 UI_GATE_FILE，不是就拿掉。
    規格站預先核准時自己設 approved，派工攔不到；有這個檔案又畫了方案，它設 hold，跟偏離原稿同一條（fac-spec 3.4）。"""
    path = cwd / UI_GATE_FILE.format(n=number)
    if rule["gates"]["requirements"] != UI_GATE:
        path.unlink(missing_ok=True)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        f"# #{number} 有畫面就停\n\n"
        "派工寫的。需求那一格設成「有畫面才停」（stop-if-ui）。\n\n"
        "這一道畫了方案（specs/<feature>/ui/ 有檔案）的話，`spec.json` 設 "
        "`\"hold\": \"有畫面方案，要廠主看\"`，不設 `approved`，就算有預先核准也一樣。"
        "沒有畫面就照常，不設 hold。見 fac-spec 3.4。\n",
        encoding="utf-8")
    print(f"       需求那一格是有畫面才停，寫了 {UI_GATE_FILE.format(n=number)}")


def gates_line(gates):
    word = {"stop": "停", "auto": "自動", UI_GATE: "有畫面才停"}
    return "，".join(f"{g} {word.get(gates.get(g, 'stop'), '停')}" for g in GATE_IDS)


def back_points(risk: str) -> str:
    """風險說明裡標了「建議退回」的那幾點，含內文。沒有回空字串。"""
    out, keep = [], False
    for line in (risk or "").splitlines():
        if line.startswith("## ") and keep:
            keep = False
        if line.startswith("### "):
            keep = bool(BACK_POINT_RE.match(line))
        if keep:
            out.append(line)
    return "\n".join(out).strip()


def review_reject(factory: Path, outcomes, number: int, label: str, act: bool):
    """審查那一格是自動的，而審查站建議退回：退回實作站一次（腳手架 #388）。回 (結果, 理由)：
    reworked、stop，或 (None, "") 表示不是這種情況。act 是 False 時只說會怎樣，不動任何東西。

    以前那一格自動時，審查站寫了跟需求不一致也照樣往下走，廠主到證據才看得到。
    退回不放行任何東西，審查與驗證照常對新的 head 重跑。
    退回過一次之後審查站還是建議退回，就照審查那一格設成停處理，等廠主看。
    「同一個問題」比不出來：點的字是模型寫的，每次不一樣。所以退回過一次之後再建議退回，一律當成同一個（跟 #320 同一條）。
    只認對現在的 head 寫的、新寫法的「建議：退回」。舊的風險說明沒有這一行，照舊往下走。"""
    done = subprocess.run(["gh", "pr", "view", f"task/{number}", "--json", "number,headRefOid,comments"],
                          cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        return None, ""
    try:
        d = json.loads(done.stdout)
    except ValueError:
        return None, ""
    head = d.get("headRefOid") or ""
    bodies = [unmark(c.get("body")) for c in d.get("comments") or []]
    risk = next((b for b in reversed(bodies) if b.startswith(RISK_HEAD)), "")
    if not head or not first_line_has(risk, head) or risk_verdict(risk) != "退回":
        return None, ""
    mine = (outcomes.get(REVIEW_HOLD_KEY) or {}).get(str(number)) or {}
    reason = "審查站建議退回"
    if mine.get("rejected"):
        return "stop", f"{reason}。對 {mine['rejected'][:7]} 自動退回過一次，修過之後還是建議退回，等你看"
    if not act:
        return "reworked", f"{reason}，會退回實作站一次"
    points = back_points(risk) or "（沒有找到標了「建議退回」的點，看 PR 上的程式檢查結果全文）"
    body = (f"## 派工退回實作：{reason}\n\n"
            f"審查那一格是自動的，而審查站對 `{head[:7]}` 寫了「建議：退回」。"
            "派工先退回實作站一次，不停下來等廠主（腳手架 #388）。修好之後審查與驗證照常對新的 head 重跑；"
            "審查站還是建議退回，就停下來等廠主。\n\n"
            f"標了建議退回的幾點：\n\n{defang(points)}\n\n"
            "實作站：照「需求」改成跟需求一致，撕掉 `fac-ready`、換回 `fac-in-pr`。"
            "覺得需求本身過時了，不要硬改，照 3.1.1 停下來問。\n")
    held = outcomes.setdefault(AUTOPILOT_KEY, {})
    verdict, why = send_to_implement(factory, outcomes, held, number, head, reason, body, label)
    if verdict == "reworked":
        outcomes.setdefault(REVIEW_HOLD_KEY, {}).setdefault(str(number), {})["rejected"] = head
        save_json(factory, OUTCOME_FILE, outcomes)
    return verdict, why


def hold_review(factory: Path, outcomes, number: int, label: str):
    """審查那一格要廠主看。在任務上說一次，同一個 head 不重貼。"""
    mine = outcomes.setdefault(REVIEW_HOLD_KEY, {}).setdefault(str(number), {})
    key, head = str(number), remote_head(factory, number)
    if mine.get("asked") == head:
        return
    seen = reviewed_label(factory)
    tmp = factory / ".factory" / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    path = tmp / f"review-gate-{number}.md"
    path.write_text(
        f"派工：審查站寫好程式檢查結果了（`{label}`，`{head[:7]}`），等你看。\n\n"
        f"- 可以往下走：在這一筆任務貼 `{seen}`。派工會派驗證站，並撕掉它。\n"
        f"- 要改：把 `{label}` 換成 `fac-ready`，並在 PR 上寫要改什麼。\n", encoding="utf-8")
    done = subprocess.run(station_marked(["gh", "issue", "comment", key, "--body-file", str(path)]),
                          cwd=factory, capture_output=True, text=True)
    if done.returncode == 0:
        mine["asked"] = head
        save_json(factory, OUTCOME_FILE, outcomes)


def risk_mismatch(factory: Path, number: int):
    """審查站往前了，最新的風險說明是不是對 PR 現在的 head 寫的（腳手架 #205）。

    回 None 是對得上，或這一次讀不到 —— 讀不到不重跑，後面的 autopilot_merge 還會再看一次。
    對不上回 (完整的 head, 那則留言的第一行)。完全沒有風險說明，第一行回空字串。"""
    done = subprocess.run(["gh", "pr", "view", f"task/{number}", "--json", "headRefOid,comments"],
                          cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        return None
    try:
        d = json.loads(done.stdout)
    except ValueError:
        return None
    head = d.get("headRefOid") or ""
    if not head:
        return None
    bodies = [unmark(c.get("body")) for c in d.get("comments") or []]
    risk = next((b for b in reversed(bodies) if b.startswith(RISK_HEAD)), "")
    if first_line_has(risk, head):
        return None
    return head, (risk.splitlines() or [""])[0]


def review_passed(factory: Path, outcomes, number: int, labels) -> bool:
    """廠主看過這一輪的風險說明了沒：貼了標籤，或同一個 head 看過了，或改動跟看過的那個 head 一樣。

    標籤派驗證站時就撕掉。驗證站停下來、廠主把任務送回來時 head 沒變，不用再看一次。
    衝突或 CI 紅退回、實作站只把預設分支合進來，head 變了而這一筆改的東西沒變，也不用再看（腳手架 #320）。"""
    if reviewed_label(factory) in labels:
        return True
    mine = (outcomes.get(REVIEW_HOLD_KEY) or {}).get(str(number)) or {}
    seen, head = mine.get("passed"), remote_head(factory, number)
    if not seen or not head:
        return False
    if seen == head:
        return True
    if not same_change(factory, seen, head):
        return False
    print(f"#{number:<5} 風險說明看過 {seen[:7]}，{head[:7]} 改的東西一樣，沿用")
    with WRITE_LOCK:
        mine["passed"] = head
        save_json(factory, OUTCOME_FILE, outcomes)
    return True


def own_lines(factory: Path, base: str, head: str):
    """這一筆自己加減了哪些行：跟 base 的合併基點比。每一行去掉頭尾空白與行尾逗號，連檔名一起數。
    減掉又加回同一行的抵掉。

    不看上下文與行號：把預設分支合進來、解掉衝突，這一筆的行沒變，周圍變了。
    JSON 陣列兩邊都往後加，解衝突時多一個逗號，所以也不看行尾逗號。讀不到回 None。"""
    mb = git(["merge-base", f"origin/{base}", head], factory, check=False)
    if mb.returncode != 0 or not mb.stdout.strip():
        return None
    d = git(["diff", "--no-color", "--no-ext-diff", "--no-renames", "-U0", mb.stdout.strip(), head],
            factory, check=False)
    if d.returncode != 0:
        return None
    seen, name, hunk = collections.Counter(), "", False
    for line in d.stdout.splitlines():
        if line.startswith("diff --git "):
            name, hunk = line, False
        elif line.startswith("@@"):
            hunk = True
        elif hunk and line[:1] in "+-":
            seen[(name, line[0], line[1:].strip().rstrip(","))] += 1
    # 同一個檔案減一行又加回同一行，只是行尾逗號變了，不算這一筆改的。
    for (name, sign, text), n in list(seen.items()):
        if sign == "-":
            both = min(n, seen[(name, "+", text)])
            seen[(name, "-", text)] -= both
            seen[(name, "+", text)] -= both
    return +seen


def same_change(factory: Path, old: str, new: str) -> bool:
    """兩個 head 改的東西一不一樣（腳手架 #320）。只認得出完全一樣：多一行、少一行都算不一樣。

    廠主看過 old 的風險說明。new 只是把預設分支合進來，這一筆加減的行跟 old 一樣，看的就是同一件事。
    舊的 head 不在本機、讀不到就當成不一樣 —— 寧可多停一次。"""
    if not fetch(factory):
        return False
    for sha in (old, new):
        if git(["cat-file", "-e", f"{sha}^{{commit}}"], factory, check=False).returncode != 0:
            return False
    base = default_branch(factory)
    a, b = own_lines(factory, base, old), own_lines(factory, base, new)
    return a is not None and b is not None and bool(a) and a == b


def edit_labels(factory: Path, number: int, add=(), remove=()):
    args = [x for n in add for x in ("--add-label", n)] + [x for n in remove for x in ("--remove-label", n)]
    return gh_edit(factory, number, args).returncode == 0


# GitHub 暫時出錯的樣子：5xx、逾時、連線斷掉。換標籤遇到它就隔一下重試（腳手架 #197）。
TRANSIENT_RE = re.compile(r"\b5\d\d\b|timed? ?out|timeout|connection|EOF|temporar"
                          r"|something went wrong while executing", re.I)


def gh_edit(factory: Path, number: int, args):
    """gh issue edit，GitHub 暫時出錯就重試兩次（腳手架 #197）。

    換標籤斷在一半，任務會變成「開著、沒有狀態標籤」，被當成新任務送進分辨站。
    其他錯誤（標籤不存在、沒有權限）不重試：再試一次也一樣。"""
    for wait_s in (5, 20, None):
        done = subprocess.run(["gh", "issue", "edit", str(number), *args],
                              cwd=factory, capture_output=True, text=True)
        if done.returncode == 0 or wait_s is None or not TRANSIENT_RE.search(done.stderr or ""):
            return done
        time.sleep(wait_s)
    return done


def orphan_label(factory: Path, number: int):
    """沒有狀態標籤的任務，看 task/<編號> 的 PR 該補回哪個標籤（腳手架 #197）。

    回 (標籤, 說明)。沒有 PR 回 (None, None)，照舊派分辨站。讀不到回 ("讀不到", 說明)，這一次不派：
    讀不到當成沒有 PR 的話，正是 GitHub 出錯的那幾分鐘把做完的任務送回分辨站。"""
    done = subprocess.run(
        ["gh", "pr", "list", "--head", f"task/{number}", "--state", "all", "--json", "state"],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        return "讀不到", f"讀不到 task/{number} 的 PR：{(done.stderr or '').strip()[-120:]}"
    try:
        states = {p.get("state") for p in json.loads(done.stdout or "[]")}
    except ValueError:
        return "讀不到", f"task/{number} 的 PR 讀回來不是 JSON"
    if "MERGED" in states:
        return SHIP_LABEL, f"task/{number} 的 PR 已經合併。補回 {SHIP_LABEL}，交給上線站收尾"
    if "OPEN" in states:
        return "fac-in-pr", f"task/{number} 的 PR 開著。補回 fac-in-pr"
    return None, None


def gate_shift(factory: Path, conf, number: int, before, after):
    """關卡標籤從 before 變成 after，這一筆實際停的格是變多還是變少（腳手架 #211）。

    比的是五格的結果，不是標籤的名字：貼一張模式標籤是收緊還是放鬆，看它蓋過的那一份預設。
    回 "keep" 是沒有任何一格放鬆；"looser" 是只有放鬆；"unclear" 是有鬆有緊，或讀不到主任務。"""
    if parent_for_gates(factory, number) is None:
        return "unclear"
    ap, _ = autopilot(conf)
    old = gates_for(factory, conf, ap, number, before)
    new = gates_for(factory, conf, ap, number, after)
    if old.get("unread") or new.get("unread"):
        return "unclear"
    old, new = old["gates"], new["gates"]
    rank = lambda v: GATE_RANK.get(v, 2)
    looser = any(rank(new[g]) < rank(old[g]) for g in GATE_IDS)
    stricter = any(rank(new[g]) > rank(old[g]) for g in GATE_IDS)
    return "keep" if not looser else "unclear" if stricter else "looser"


def guard_gate_labels(factory: Path, conf, number: int, before, prefix=""):
    """工人跑的那段時間，關卡的標籤被放鬆過就改回去（腳手架 #188）。

    工人拿得到 gh issue edit，而標籤決定這一筆停不停。只寫在 skill 裡，它就放寬得了自己的關卡。
    派工分不出是工人還是廠主貼的（同一個帳號），所以看改的方向（腳手架 #211）：

    - 收緊：留著。工人替自己加關卡沒有好處，而廠主常常是看到任務開始跑了才想到要停。
    - 放鬆：改回去，並在任務上說。是廠主貼的就再貼一次。
    - 分不出：改回去，回說明文字，呼叫的人要把任務停下來。只改回去的話，同一次重排就照預設替廠主核准，
      留言還沒人看到。其他情況回空字串。"""
    seen = reviewed_label(factory)
    done = subprocess.run(
        ["gh", "issue", "view", str(number), "--json", "labels", "--jq", "[.labels[].name]"],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        print(f"{prefix}       讀不到標籤，沒有比關卡標籤有沒有被動過")
        return ""
    now = set(json.loads(done.stdout or "[]"))
    # 模式與一格一格設的都算（腳手架 #382）。
    presets = {n for n in now | set(before) if is_gate_setting(factory, n)}
    was = set(before) & presets
    add, drop = was - now, (now & presets) - was
    shift = "keep"
    if add or drop:
        # 比五格時只換模式標籤。其他標籤用現在的，舊的 autopilot 範圍可能看它們。
        shift = gate_shift(factory, fresh_conf(factory, conf), number, sorted((now - presets) | was), sorted(now))
        if shift == "keep":
            print(f"{prefix}       工人跑的時候關卡標籤變了，沒有變鬆。留著，下一次重排照它")
            add, drop = set(), set()
    # 工人跑的時候貼的重新派工也撕掉：不撕的話，工人停下來之前替自己貼一張就會再跑一次（腳手架 #326）。
    drop |= {seen, rerun_label(factory)} & now
    if not add and not drop:
        return ""
    ok = edit_labels(factory, number, sorted(add), sorted(drop))
    what = "、".join([f"撕掉 `{n}`" for n in sorted(drop)] + [f"貼回 `{n}`" for n in sorted(add)])
    print(f"{prefix}       工人跑的時候關卡標籤變了。{what}{'' if ok else '，但改不動'}")
    note = f"派工：工人在跑的時候，這一筆的關卡標籤變了。{what}{'。' if ok else '，**但改不動，要你手動改**。'}"
    if shift == "unclear":
        return note
    subprocess.run(
        station_marked(["gh", "issue", "comment", str(number), "--body",
         f"{note}\n\n工人不能改自己的關卡。是你改的話，現在再貼一次。"]),
        cwd=factory, capture_output=True, text=True)
    return ""


def gate_hold(factory: Path, state, number: int, note: str, prefix=""):
    """分不出關卡標籤是收緊還是放鬆：任務停在 fac-needs-decision 等廠主，不照預設往下走（腳手架 #211）。

    已經停在不派工的標籤（含工人停下來的那一條路）就不換，只留言。"""
    labels = None
    done = subprocess.run(
        ["gh", "issue", "view", str(number), "--json", "state,labels"],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode == 0:
        d = json.loads(done.stdout or "{}")
        if d.get("state") == "CLOSED":
            return
        labels = [l["name"] for l in d.get("labels", [])]
    label = status_label(labels) if labels is not None else None
    back = None
    if label and (DISPATCH.get(label, (None,))[0] or label == SHIP_LABEL):
        back = to_decision(factory, number, label)
        if back:
            with WRITE_LOCK:
                state[str(number)] = STOPPED_LABEL
                save_state(factory, state)
    how = (f"任務換成了 `{STOPPED_LABEL}`。要停在哪就貼那個模式的標籤，然後把標籤換回 `{back}`。" if back
           else "要停在哪就貼那個模式的標籤，再讓任務往下走。")
    print(f"{prefix}       分不出關卡是收緊還是放鬆。" + (f"換成 {STOPPED_LABEL}，等廠主" if back else "留言等廠主"))
    subprocess.run(
        station_marked(["gh", "issue", "comment", str(number), "--body",
         f"{note}\n\n分不出是收緊還是放鬆，所以不照預設往下走。{how}"]),
        cwd=factory, capture_output=True, text=True)


def autopilot_covers(factory: Path, ap, number: int, labels):
    """這筆任務在不在 autopilot 的範圍裡。條件看任務自己的標籤，沒有就看它的父任務 ——
    規格站拆出的子任務不帶廠主貼在原任務上的標籤。"""
    if ap is None:
        return False
    when = ap.get("when", "all")
    if when == "all":
        return True
    want = set(when.get("labels") or [])
    if want & set(labels):
        return True
    parent = parent_of(factory, number)
    if not parent:
        return False
    done = subprocess.run(
        ["gh", "issue", "view", parent, "--json", "labels", "--jq", "[.labels[].name]"],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        return False
    return bool(want & set(json.loads(done.stdout or "[]")))


def parent_of(factory: Path, number: int):
    """掛在哪一筆底下（GitHub 的 sub-issue）。沒有或讀不到回空字串。"""
    done = subprocess.run(
        ["gh", "issue", "view", str(number), "--json", "parent", "--jq", ".parent.number // empty"],
        cwd=factory, capture_output=True, text=True,
    )
    return done.stdout.strip() if done.returncode == 0 else ""


def conflict_files(factory: Path, base: str, number: int):
    """PR 跟 base 衝突的檔案。用 git merge-tree 在記憶體裡合一次，不碰主 checkout 的檔案。算不出來回空清單。"""
    if not base:
        return []
    if git(["fetch", "-q", "origin", base, f"task/{number}"], factory, check=False).returncode != 0:
        return []
    done = git(["merge-tree", "--write-tree", "--name-only", "--no-messages",
                f"origin/{base}", f"origin/task/{number}"], factory, check=False)
    if done.returncode != 1:
        # 0 是沒有衝突（GitHub 還沒重算），其他是出錯。
        return []
    return list(dict.fromkeys(l for l in done.stdout.splitlines()[1:] if l.strip()))


def reworked_on(held, number: int):
    """這一筆上一次被 autopilot 退回實作時的 head。衝突與 CI 紅共用（腳手架 #166）。"""
    mine = held.get(str(number)) or {}
    return mine.get("reworked") or mine.get("conflict") or ""


def send_to_implement(factory: Path, outcomes, held, number: int, head: str, reason: str, body: str,
                      label: str = SHIP_LABEL):
    """派工走回頭的箭頭：留言寫明為什麼、從 label 換回 fac-ready。回 (結果, 理由)。

    留言開頭是「## autopilot 退回實作」或「## 派工退回實作」，不是「派工：」—— write_rework 只略過後者，
    所以下一輪它會進 rework.md，就是實作站這一輪的範圍。"""
    tmp = factory / ".factory" / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    path = tmp / f"autopilot-{number}.md"
    path.write_text(body, encoding="utf-8")
    done = gh_edit(factory, number, ["--remove-label", label, "--add-label", "fac-ready"])
    if done.returncode != 0:
        return "stop", f"{reason}。要退回實作，但換不了標籤：{done.stderr.strip()[-200:]}"
    subprocess.run(station_marked(["gh", "issue", "comment", str(number), "--body-file", str(path)]),
                   cwd=factory, capture_output=True, text=True)
    held.setdefault(str(number), {}).update(
        {"reworked": head, "reason": None, "back": reason, "at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")})
    if (held.get(UPDATING_KEY) or {}).get("number") == number:
        held.pop(UPDATING_KEY)
    save_json(factory, OUTCOME_FILE, outcomes)
    return "reworked", reason


def autopilot_conflict(factory: Path, outcomes, held, number: int, d, auto: bool = True,
                       label: str = SHIP_LABEL, context: str = ""):
    """PR 跟 base 衝突，派工自己走回頭的箭頭（腳手架 #130）。回 (結果, 理由)：reworked 或 stop。

    同一個功能的幾筆子任務並行做、碰同一批檔案，先合併一筆，後面的幾乎一定衝突。
    解衝突是實作站的事，不是要廠主判斷的事。所以派工在任務上寫明哪幾個檔案衝突、換回 fac-ready，
    下一輪實作站在同一個 PR 上解，審查與驗證照常對新的 head 重跑。關卡不少一個。

    不是兄弟子任務的原本照樣停，2026-12-13 起也退回（腳手架 #238）：base 上的那一邊已經過了關卡，該讓的是這一邊。
    同一個 head 退回過一次還衝突，也停 —— 實作站沒解掉，再退回只是繞圈。計數跟 CI 紅共用。

    auto 是 False 時，是關卡停在看證據的那一筆（腳手架 #238）。不退回的話廠主說合併才發現排不進隊列。
    label 不是 fac-evidence 時，是升級前切的 PR 要跟上共用檔案（腳手架 #269）。"""
    head = d.get("headRefOid") or ""
    pr = str(d["number"])
    base = d.get("baseRefName") or ""
    files = conflict_files(factory, base, number)
    reason = "PR 有衝突" + (f"：{'、'.join(files[:4])}" + ("……" if len(files) > 4 else "") if files else "")
    parent = parent_of(factory, number) if auto else ""
    if head and reworked_on(held, number) == head:
        return "stop", Why("conflict", f"{reason}。對 {head[:7]} 退回過一次了，還是不行")
    listed = "\n".join(f"- `{f}`" for f in files[:20]) if files else \
        f"- 派工算不出來。自己把 `{base}` 合進來看"
    why = context if context else \
        (f"腳手架升級換了共用檔案，這個 PR 是升級前切的。審查與驗證之前要先跟上 `{base}`，而它衝突了（腳手架 #269）。") \
        if label != SHIP_LABEL else \
        ((f"這一筆是母任務 #{parent} 拆出的子任務。並行的幾筆碰同一批檔案時，先合併的會讓後面的衝突。" if parent else
            f"`{base}` 上先合併的那一邊已經過了關卡，要讓的是還沒合併的這一邊（腳手架 #238）。")
           + "autopilot 開著，所以派工自己走回頭的箭頭，不停下來等廠主（腳手架 #130）。") if auto else \
        (f"這一筆停在看證據等廠主，這段時間 `{base}` 往前了。衝突的 PR 合併不了，廠主在關卡上也只能退回，"
         "所以派工先走回頭的箭頭，讓廠主看到的證據是在最新的 base 上產的（腳手架 #238）。修好之後照樣停在看證據等廠主。")
    body = (f"## {'autopilot' if auto else '派工'}退回實作：PR #{pr} 跟 `{base}` 衝突\n\n"
            f"{why}\n\n"
            f"衝突的檔案：\n\n{listed}\n\n"
            f"實作站：在同一個 PR 分支上把 `{base}` 合進來，解掉衝突，推上去，撕掉 `fac-ready`、換回 `fac-in-pr`。"
            f"**範圍只有解衝突**：讓這一筆在新的 `{base}` 上照原本的樣子動，同時不弄壞先合併的那一筆。不加別的。\n\n"
            f"審查站與驗證站會對新的 head 重跑。autopilot 等新的風險說明與證據才合併。\n")
    return send_to_implement(factory, outcomes, held, number, head, reason, body, label)


def broken_section(tail):
    """驗證站寫的「產品走不到任務寫的畫面」那一段，不含標題與後面的工廠回饋。沒有那個標題回 None。"""
    at = next((i for i, l in enumerate(tail) if BROKEN_RE.match(l)), None)
    if at is None:
        return None
    out = []
    for l in tail[at + 1:]:
        if re.match(r"^#{1,2}\s", l) or l.startswith("動作紀錄："):
            break
        out.append(l)
    return "\n".join(out).strip()


def verify_broken(factory: Path, outcomes, number: int, label: str, checked: str, tail):
    """驗證站看到產品壞了：退回實作站（腳手架 #219）。回 (結果, 理由)：reworked、stop，或 (None, "") 表示不是這種情況。

    以前停在 fac-needs-decision 等廠主說一句「退回」，而那裡沒有東西要他判斷。
    不分關卡怎麼設：退回不放行任何東西，審查與驗證照常對新的 head 重跑。
    checked 是驗證站那個 worktree 停的 commit。同一個 head 退回過一次就停，計數跟衝突、CI 紅共用。"""
    seen = broken_section(tail)
    if seen is None:
        return None, ""
    reason = "預覽是好的，產品走不到任務寫的畫面"
    if not seen:
        return "stop", f"{reason}，但驗證站沒有寫看到什麼"
    head = remote_head(factory, number)
    if not head or head != checked:
        return "stop", f"{reason}，但 PR 的 head 讀不到或變了，不知道它看的是不是現在這一版"
    held = outcomes.setdefault(AUTOPILOT_KEY, {})
    if reworked_on(held, number) == head:
        return "stop", f"{reason}。對 {head[:7]} 退回過一次了，還是不行"
    body = (f"## 派工退回實作：{reason}\n\n"
            f"驗證站對 `{head[:7]}` 起了預覽、重置了初始資料，都成功，但操作之後到不了任務寫的畫面（腳手架 #219）。\n\n"
            f"它看到的：\n\n{seen}\n\n"
            "操作的步驟在 PR 最後一則「## 證據 —」留言。驗證站的腳本與 Playwright 的 `error-context.md`，"
            f"派工下一次派實作站時放進 worktree 的 `{VERIFY_HANDOFF_DIR}/`，`rework.md` 列出路徑。\n\n"
            "實作站：先照 fac-implement 3.1.1.2 在預覽裡重現，找到原因再改。補一條修之前會紅的測試。"
            "在同一個 PR 分支上修，推上去，撕掉 `fac-ready`、換回 `fac-in-pr`。**範圍只有這件事**，不加別的。\n\n"
            "審查站與驗證站會對新的 head 重跑。\n")
    return send_to_implement(factory, outcomes, held, number, head, reason, body, label)


_FAILED_SOURCES = []


def failed_sources() -> str:
    """上一次 failed_lines 抓的那幾行出自哪裡：job 網址與步驟（腳手架 #323 第 14 條）。
    工人與控制台照著連回去，不重抄數字、不自己讀整份 log。"""
    if not _FAILED_SOURCES:
        return ""
    return "出處：" + "；".join(f"{u}" + (f" 步驟「{st}」" if st else "") for u, st in _FAILED_SOURCES) + "\n\n"


def failed_lines(factory: Path, checks):
    """紅掉的 CI 印了什麼。從 detailsUrl 認出 run，讀 --log-failed，挑 error 那幾行。讀不到回空清單。
    出處記在 _FAILED_SOURCES，由 failed_sources() 寫進留言。"""
    runs, urls = [], {}
    _FAILED_SOURCES.clear()
    for c in checks:
        m = RUN_URL_RE.search(c.get("detailsUrl") or "")
        if m and (c.get("conclusion") or "").upper() in CI_RED and m.group(1) not in runs:
            runs.append(m.group(1))
            urls[m.group(1)] = c.get("detailsUrl")
    lines = []
    for run in runs[:2]:
        done = subprocess.run(["gh", "run", "view", run, "--log-failed"],
                              cwd=factory, capture_output=True, text=True)
        if done.returncode != 0:
            continue
        # 每一行是「job<TAB>step<TAB>時間 內容」。只留內容；有錯的那幾行出自哪一步記下來。
        raw = [l.split("\t") for l in done.stdout.splitlines()]
        steps = list(dict.fromkeys(p[1] for p in raw if len(p) >= 3 and ERROR_LINE_RE.search(p[-1])))
        for st in steps[:2] or [""]:
            _FAILED_SOURCES.append((urls[run], st))
        got = [LOG_TIME_RE.sub("", l.split("\t")[-1]).rstrip() for l in done.stdout.splitlines()]
        got = [l for l in got if l.strip()]
        # 同一個錯誤常印好幾次（重試、多個 step）。一樣的只留一行。
        hit = list(dict.fromkeys(l for l in got if ERROR_LINE_RE.search(l)))
        lines += (hit or got)[-CI_LOG_LINES:]
    return [l[:300] for l in lines[-CI_LOG_LINES:]]


def autopilot_ci_red(factory: Path, outcomes, held, number: int, d, bad, auto: bool = True,
                     label: str = SHIP_LABEL, context: str = ""):
    """PR 的 CI 紅了。那是實作站的事，不是要廠主判斷的事：比照衝突退回（腳手架 #166）。

    auto 是 False 時，是關卡停在看證據的那一筆（腳手架 #233），留言不說 autopilot。
    label 不是 fac-evidence、context 有字時，是驗證站停下來而 CI 紅的那一筆（腳手架 #287）。

    跟衝突不同，不限規格拆出的子任務 —— CI 紅沒有「兩邊誰該讓」的問題。
    同一個 head 退回過一次還紅就停，計數跟衝突共用。flaky 不另外分辨：紅兩次就停，已經擋住重跑。"""
    head = d.get("headRefOid") or ""
    pr = str(d["number"])
    reason = f"CI 沒有全綠：{'、'.join(bad[:4])}"
    if head and reworked_on(held, number) == head:
        return "stop", Why("ci-red", f"{reason}。對 {head[:7]} 退回過一次了，還是不行")
    lines = failed_lines(factory, d.get("statusCheckRollup") or [])
    log = ("```\n" + "\n".join(lines) + "\n```") if lines else \
        f"派工讀不到失敗的那幾行。自己跑 `gh pr checks {pr}`，找紅的那一個看 log。"
    who, why = ("派工", context) if context else \
        ("autopilot", "autopilot 開著，所以派工自己走回頭的箭頭，不停下來等廠主（腳手架 #166）。") if auto else \
        ("派工", "關卡停在看證據，但 CI 紅了廠主也只能退回，所以派工自己走回頭的箭頭（腳手架 #233）。"
                 "修好之後照樣停在看證據等廠主。")
    body = (f"## {who}退回實作：PR #{pr} 的 CI 紅了\n\n"
            f"紅的：{'、'.join(bad)}。head 是 `{head[:7]}`。"
            f"{why}\n\n"
            f"失敗的那幾行：\n\n{log}\n\n{failed_sources()}"
            "實作站：在同一個 PR 分支上修到 CI 綠，推上去，撕掉 `fac-ready`、換回 `fac-in-pr`。"
            "**範圍只有讓 CI 綠**：多半是 base 上別的改動讓這一筆的型別或測試資料過時。不加別的。"
            "**不要刪測試或放寬檢查讓它綠** —— 審查站會列出來，autopilot 也就不會替你合併。\n\n"
            f"審查站與驗證站會對新的 head 重跑。同一個 head 再紅一次，{who}就停下來等廠主。\n")
    return send_to_implement(factory, outcomes, held, number, head, reason, body, label)


# 新增的行是衝突標記（腳手架 #286）。======= 單獨一行也可能是 Markdown 的標題底線，只在同一個檔案也有前後兩種時才算。
MARKER_RE = re.compile(r"^(<{7}|>{7})( |$)")
MARKER_MID_RE = re.compile(r"^={7}$")
HUNK_RE = re.compile(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@")


def added_markers(factory: Path, base: str, head: str):
    """head 相對 base 新增的行裡的衝突標記。回 [(檔案, 行號, 那一行)]；算不出來回 None。"""
    done = git(["diff", "-U0", "--no-color", "--no-ext-diff", f"{base}...{head}"], factory, check=False)
    if done.returncode != 0:
        return None
    found, path, line = {}, "", 0
    for l in done.stdout.splitlines():
        if l.startswith("+++ "):
            path = l[6:] if l.startswith("+++ b/") else ""
            continue
        m = HUNK_RE.match(l)
        if m:
            line = int(m.group(1))
            continue
        if l.startswith("+") and path:
            text = l[1:]
            if MARKER_RE.match(text) or MARKER_MID_RE.match(text):
                found.setdefault(path, []).append((line, text.rstrip()))
            line += 1
    return [(f, n, t) for f, rows in found.items() if any(MARKER_RE.match(t) for _, t in rows) for n, t in rows]


def conflict_markers(factory: Path, outcomes, number: int):
    """實作站交給審查站之前，查 PR 新增的行有沒有留下衝突標記（腳手架 #286）。回 (結果, 理由)，沒事回 (None, "")。

    git add 之後 git 就當成解完了，git commit 不擋。漏一行，審查、驗證都白跑一輪，最後 CI 紅停在待裁決。
    有就帶著檔名與行號退回實作站。同一個 head 退回過一次就不再退，交給審查站，計數跟衝突、CI 紅共用。"""
    base = default_branch(factory)
    git(["fetch", "-q", "origin", base, f"task/{number}"], factory, check=False)
    head = remote_head(factory, number)
    if not head or git(["cat-file", "-e", f"{head}^{{commit}}"], factory, check=False).returncode != 0:
        return None, ""
    found = added_markers(factory, f"origin/{base}", head)
    if not found:
        return None, ""
    held = outcomes.setdefault(AUTOPILOT_KEY, {})
    reason = f"PR 留著衝突標記：{'、'.join(sorted({f for f, _, _ in found})[:4])}"
    if reworked_on(held, number) == head:
        return "stop", f"{reason}。對 {head[:7]} 退回過一次了，交給審查站"
    listed = "\n".join(f"- `{f}:{n}` `{t[:40]}`" for f, n, t in found[:20])
    body = (f"## 派工退回實作：PR 留著衝突標記\n\n"
            f"head `{head[:7]}` 相對 `{base}` 新增的行裡有衝突標記（腳手架 #286）。"
            "`git add` 之後 git 就當成解完了，commit 不擋，所以派工在交給審查站之前查。\n\n"
            f"{listed}\n\n"
            "實作站：在同一個 PR 分支上把這幾處照兩邊的意思解掉，commit 之前再找一次標記，跑一次建置與測試，"
            "推上去，撕掉 `fac-ready`、換回 `fac-in-pr`。**範圍只有這件事**，不加別的。\n")
    return send_to_implement(factory, outcomes, held, number, head, reason, body, "fac-in-pr")


# 驗證站停下來時，等同一個 head 的 CI 最多幾分鐘、隔幾秒看一次（腳手架 #287）。
VERIFY_CI_WAIT_MINUTES = 15
VERIFY_CI_POLL_SECONDS = 30


def verify_ci_red(factory: Path, outcomes, number: int, label: str, checked: str):
    """驗證站停下來、沒換標籤：先看同一個 head 的 CI（腳手架 #287）。回 (結果, 理由)，不是這種情況回 (None, "")。

    預覽起不來可能是環境或合約沒接好，也可能是這個 PR 的程式碼自己建置不起來（例如留著衝突標記）。
    後者 CI 也會紅，而 CI 紅本來就退回實作站（#166）。停在待裁決的話走不到那條路。
    所以等 CI 跑完：紅就退回，同一個 head 一次，計數共用；綠、沒有 CI、head 變了、等太久都照舊停。
    在工人的執行緒裡等，不另開狀態：CI 多半幾分鐘就跑完，這一種很少見。"""
    deadline = time.time() + VERIFY_CI_WAIT_MINUTES * 60
    while True:
        done = subprocess.run(["gh", "pr", "view", f"task/{number}", "--json",
                               "number,state,headRefOid,statusCheckRollup"],
                              cwd=factory, capture_output=True, text=True)
        if done.returncode != 0:
            return None, ""
        try:
            d = json.loads(done.stdout)
        except ValueError:
            return None, ""
        if d.get("state") != "OPEN" or not checked or d.get("headRefOid") != checked:
            return None, ""
        checks = d.get("statusCheckRollup") or []
        if not checks:
            return None, ""
        pending = any((c.get("status") or "COMPLETED").upper() != "COMPLETED" or
                      (c.get("state") or "").upper() in ("PENDING", "EXPECTED") for c in checks)
        if not pending:
            break
        if time.time() >= deadline:
            return None, f"等了 {VERIFY_CI_WAIT_MINUTES} 分鐘 CI 還沒跑完。"
        time.sleep(VERIFY_CI_POLL_SECONDS)
    if not any((c.get("conclusion") or "").upper() in CI_RED for c in checks):
        return None, ""
    bad = [c.get("name") or c.get("context") or "?" for c in checks
           if (c.get("conclusion") or c.get("state") or "").upper() not in CI_OK]
    held = outcomes.setdefault(AUTOPILOT_KEY, {})
    context = ("驗證站停下來、沒有產出證據，而同一個 head 的 CI 也紅了：多半是這個 PR 自己建置不起來，"
               "不是預覽的環境（腳手架 #287）。驗證站的回報在任務上。")
    with WRITE_LOCK:
        return autopilot_ci_red(factory, outcomes, held, number, d, bad, auto=False, label=label, context=context)


def evidence_rework(factory: Path, outcomes, number: int):
    """關卡停在看證據，而 PR 合併不了：CI 紅了（腳手架 #233）或跟 base 衝突（腳手架 #238），退回實作站。
    回 (結果, 理由)：reworked、stop，或 (None, "") 表示不是這種情況。

    兩種 PR 都合併不了，廠主在關卡上能做的也只有退回。停在那裡就是空關卡。
    不分關卡怎麼設，跟 #219 同一條：退回不放行任何東西，修好之後照樣停在看證據。
    CI 只認 CI_RED。還在跑的是等；被取消、要人按的照舊停。衝突只認 GitHub 算好的 CONFLICTING。
    同一個 head 退回過一次還不行就停，計數跟衝突、CI 紅共用。"""
    done = subprocess.run(["gh", "pr", "view", f"task/{number}", "--json",
                           "number,state,headRefOid,baseRefName,mergeable,statusCheckRollup"],
                          cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        return None, ""
    try:
        d = json.loads(done.stdout)
    except ValueError:
        return None, ""
    checks = d.get("statusCheckRollup") or []
    for c in checks:
        if (c.get("status") or "COMPLETED").upper() != "COMPLETED" or \
                (c.get("state") or "").upper() in ("PENDING", "EXPECTED"):
            return None, ""
    if d.get("state") != "OPEN":
        return None, ""
    held = outcomes.setdefault(AUTOPILOT_KEY, {})
    if any((c.get("conclusion") or "").upper() in CI_RED for c in checks):
        bad = [c.get("name") or c.get("context") or "?" for c in checks
               if (c.get("conclusion") or c.get("state") or "").upper() not in CI_OK]
        return autopilot_ci_red(factory, outcomes, held, number, d, bad, auto=False)
    if d.get("mergeable") == "CONFLICTING":
        return autopilot_conflict(factory, outcomes, held, number, d, auto=False)
    return human_queue(factory, outcomes, held, number, d)


def human_queue(factory: Path, outcomes, held, number: int, d):
    """關卡停在看證據，而有人自己把 PR 送進 merge queue：派工接手，跟 autopilot 送的一樣管（腳手架 #248）。
    回 (結果, 理由)：wait、reworked、stop，或 (None, "") 表示不是這種情況。

    廠主在關卡上點頭有兩條路：派工送（autopilot），或人送（控制台的合併按鈕、gh 手動送）。
    後一條送完沒有人管，被踢出來就一直停在 fac-evidence。被踢不是要廠主判斷的事：
    CI 被取消就重排，真的紅了就退回實作站，判斷不了才停 —— 全部照 queue_kick。

    不另開一個「交給派工合併」的入口。送進隊列本身就是點頭，而誰送的 GitHub 記在進隊列的事件上。
    多一個入口，控制台要改、兩條路的判斷會分岔。

    看事件，不只看現在在不在隊列裡：送進去到被踢可能只有幾分鐘，落在兩輪之間也接得到。
    接手的條件：被踢的是隊列自己（有人手動移出就不管），而現在的 head 在送進去之前就有了 ——
    之後推的 commit 沒有人點過頭，派工不替它重排。同一次被踢只處理一次。"""
    pr = str(d["number"])
    if not merge_queue_on(factory, d.get("baseRefName") or default_branch(factory)):
        return None, ""
    done = subprocess.run(
        ["gh", "api", "graphql", "-f", f"query={QUEUE_EVENTS_QUERY}",
         "-F", "owner={owner}", "-F", "repo={repo}", "-F", f"n={pr}",
         "--jq", ".data.repository.pullRequest"],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        return None, ""
    try:
        q = json.loads(done.stdout or "{}") or {}
    except ValueError:
        return None, ""
    events = ((q.get("timelineItems") or {}).get("nodes")) or []
    added = next((e for e in reversed(events) if e.get("__typename") == "AddedToMergeQueueEvent"), None)
    if not added:
        return None, ""
    who = ((added.get("actor") or {}).get("login")) or "有人"
    head = (d.get("headRefOid") or "")[:7]
    mine = held.setdefault(str(number), {})
    if q.get("isInMergeQueue"):
        if mine.get("queued") != head:
            mine.update({"queued": head, "queued_at": added.get("createdAt") or "", "by": who})
            save_json(factory, OUTCOME_FILE, outcomes)
        return "wait", f"{head} 在 merge queue 裡（{who} 送的），被踢出來派工接手"
    removed = next((e for e in reversed(events) if e.get("__typename") == "RemovedFromMergeQueueEvent"), None)
    if not removed or (removed.get("createdAt") or "") < (added.get("createdAt") or ""):
        return None, ""
    if mine.get("kick_seen") == removed.get("createdAt"):
        return None, ""
    if ((removed.get("actor") or {}).get("login")) != QUEUE_BOT:
        mine["kick_seen"] = removed.get("createdAt")
        save_json(factory, OUTCOME_FILE, outcomes)
        return None, ""
    last = ((((q.get("commits") or {}).get("nodes")) or [{}])[-1].get("commit")) or {}
    if last.get("oid") != d.get("headRefOid") or (last.get("committedDate") or "9") > (added.get("createdAt") or ""):
        mine["kick_seen"] = removed.get("createdAt")
        save_json(factory, OUTCOME_FILE, outcomes)
        return "stop", (f"merge queue 把 {who} 送進去的 PR 踢出來了（{removed.get('reason') or '理由沒寫'}），"
                        f"而 {head} 是送進去之後才推的。沒有人對它點過頭，派工不替它重排")
    if mine.get("queued") != head:
        mine.update({"queued": head, "queued_at": added.get("createdAt") or "", "by": who})
    since = mine.get("queued_at")
    verdict, why = queue_kick(factory, outcomes, held, number, d, who="派工")
    if verdict != "wait" or mine.get("queued_at") != since:
        # 還在等 merge group 的 CI 停下來的話不記，下一輪再看一次。
        mine["kick_seen"] = removed.get("createdAt")
    save_json(factory, OUTCOME_FILE, outcomes)
    return verdict, why


def autopilot_source(ap):
    """派工替廠主過關卡的依據，(原話, 出處)。關卡設定沒有原話：記錄是那個 commit 或那張標籤。"""
    if ap.get("setting"):
        return None, ap["setting"]
    c = ap.get("confirmed") or {}
    return c.get("quote", "").strip(), f"factory.json 的 dispatch.autopilot（{c.get('source', '').strip() or '出處沒寫'}）"


AUTOPILOT_SETTING = "factory.json 的 dispatch.autopilot"


def owner_quote(quote: str, where: str) -> str:
    """廠主的原話寫成引用，最後一行標出說話者與出處（腳手架 #310）。控制台照最後一行畫成「廠主說」。"""
    lines = [f"> {l}" if l.strip() else ">" for l in quote.strip().splitlines()]
    return "\n".join(lines + [">", f"> —— 廠主，{where}"]) + "\n"


def basis_quote(ap) -> str:
    """設定背後的那一句原話，寫成引用。關卡設定沒有原話，回空字串。"""
    quote, _ = autopilot_source(ap)
    if quote is None:
        return ""
    where = ((ap.get("confirmed") or {}).get("source") or "").strip() or "出處沒寫"
    return "廠主原話（開這個設定時說的，不是對這一筆）：\n\n" + owner_quote(quote, where)


def basis_setting(ap) -> str:
    """依據永遠寫成關卡設定：autopilot 的原話是開設定時說的，不是對這一筆說的（腳手架 #312）。"""
    quote, source = autopilot_source(ap)
    return source if quote is None else AUTOPILOT_SETTING


def basis_note(ap) -> str:
    """寫給工人看的依據：一行依據，有原話再加引用。"""
    q = basis_quote(ap)
    return f"依據：關卡設定。{basis_setting(ap)}\n" + (f"\n{q}" if q else "")


def basis_rows(ap):
    return f"| 依據 | 關卡設定。{basis_setting(ap)} |\n"


def autopilot_preapprove(factory: Path, ap, number: int, stage: str = "all"):
    """規格由派工替廠主核准。stage 是 all 就是預先核准後面每一道，不然只核准那一道。走 approve-spec.sh，跟廠主自己預先核准同一條路，
    所以 spec.json 的 preapproved 與任務上的留言一樣都有，只是出處寫 autopilot。"""
    loc = spec_locate(factory, number)
    if loc is None:
        return False
    quote, source = autopilot_source(ap)
    # autopilot 也走「依關卡設定」：原話是開 autopilot 時說的，不是對這一筆說的（腳手架 #312）。
    where = ((ap.get("confirmed") or {}).get("source") or "").strip() or "出處沒寫"
    basis = ["--setting", source] if quote is None else \
        ["--setting", AUTOPILOT_SETTING, "--quote", quote, "--source", where]
    done = subprocess.run(
        [str(factory / ".factory" / "approve-spec.sh"), loc[1], stage, *basis],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        print(f"       派工替廠主核准失敗：{(done.stderr or done.stdout).strip()[-400:]}")
        return False
    return True


def risk_cell(risk: str):
    """風險說明寫的格：(好撤銷|難撤銷, 小範圍|大範圍)。讀不出來回 None —— 呼叫的人當成右下角。

    新的寫「等級：…」，舊的寫「落在哪一格：…」，開著的 PR 上兩種都有（腳手架 #388）。"""
    m = LEVEL_RE.search(risk or "")
    if m:
        return LEVEL_CELLS[m.group(1)]
    m = QUADRANT_RE.search(risk or "")
    return m.groups() if m else None


def risk_verdict(risk: str):
    """風險說明最上面的總建議：退回、通過、親自決定。舊的沒有這一行，回空字串。"""
    m = VERDICT_RE.search(risk or "")
    return m.group(1) if m else ""


def first_line_has(body: str, sha: str):
    return bool(body) and sha[:7] in body.splitlines()[0]


def reviewed_head(factory: Path, head: str, risk: str, evidence: str, updated):
    """風險說明與證據對的是哪一個 commit。回完整的 sha，找不到回 None。

    head 本身就是，回 head。不是的話，只認 autopilot 自己 update-branch 出來的那種 commit：
    GitHub 做的合併（committer 是 web-flow）、兩個 parent、第一個 parent 是 autopilot 記下來更新過的 head。
    這樣多出來的只有 base 上已經過了關卡的東西，而 CI 對新的 head 照樣要全綠（腳手架 #125）。"""
    h = head
    for _ in range(UPDATE_CHAIN_MAX):
        if first_line_has(risk, h) and first_line_has(evidence, h):
            return h
        if not updated.get("from"):
            return None
        done = subprocess.run(
            ["gh", "api", f"repos/{{owner}}/{{repo}}/commits/{h}", "--jq",
             "{p: [.parents[].sha], c: (.committer.login // \"\")}"],
            cwd=factory, capture_output=True, text=True,
        )
        if done.returncode != 0:
            return None
        c = json.loads(done.stdout or "{}")
        parents = c.get("p") or []
        if len(parents) != 2 or c.get("c") != "web-flow" or parents[0] not in updated.get("from", []):
            return None
        h = parents[0]
    return None


def merge_queue_on(factory: Path, base: str):
    """base 分支的 ruleset 有沒有 merge queue。讀不到當成沒有，照舊一筆一筆 update-branch。"""
    key = (str(factory), base)
    if key not in _QUEUE_CACHE:
        done = subprocess.run(
            ["gh", "api", f"repos/{{owner}}/{{repo}}/rules/branches/{base}", "--jq", '[.[].type] | index("merge_queue") != null'],
            cwd=factory, capture_output=True, text=True,
        )
        if done.returncode != 0:
            # 讀失敗不記下來，下一筆再問。記成「沒開」會讓這一輪全部改走一筆一筆跟上。
            return False
        _QUEUE_CACHE[key] = done.stdout.strip() == "true"
    return _QUEUE_CACHE[key]


def in_merge_queue(factory: Path, pr: str):
    """PR 在不在 merge queue 裡。讀不到回 None。"""
    done = subprocess.run(
        ["gh", "api", "graphql", "-f", f"query={IN_QUEUE_QUERY}",
         "-F", "owner={owner}", "-F", "repo={repo}", "-F", f"n={pr}",
         "--jq", ".data.repository.pullRequest.isInMergeQueue"],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        return None
    return done.stdout.strip() == "true"


def enqueue(factory: Path, pr: str):
    """把 PR 送進 merge queue。回 None 是成功，不然回錯誤訊息。"""
    done = subprocess.run(["gh", "pr", "view", pr, "--json", "id", "--jq", ".id"],
                          cwd=factory, capture_output=True, text=True)
    if done.returncode != 0 or not done.stdout.strip():
        return f"讀不到 PR 的 id：{done.stderr.strip()[-200:]}"
    done = subprocess.run(
        ["gh", "api", "graphql", "-f", f"query={ENQUEUE_MUTATION}", "-f", f"id={done.stdout.strip()}"],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        return done.stderr.strip()[-300:]
    return None


# 送進 merge queue 被拒，理由是必要檢查還沒跑完。GitHub 的原話例如：Required status check "factory-checks" is queued
CHECKS_PENDING_RE = re.compile(
    r"required status checks?\b.*\b(queued|in[ _]progress|pending|expected|waiting|requested)\b", re.I | re.S)


def enqueue_refused(err: str):
    """送不進 merge queue 時回 (結果, 理由)。必要檢查還沒跑完就等，下一次重排再送，不叫廠主（腳手架 #215）。"""
    if CHECKS_PENDING_RE.search(err) and not re.search(r"\bfail", err, re.I):
        return "wait", "必要檢查還沒跑完，下一次重排再送進 merge queue"
    return "stop", Why("merge-failed", f"送不進 merge queue：{err}")


def merged_meanwhile(factory: Path, pr) -> bool:
    """要說「沒有合併」之前再看一次。列出 PR 之後、動手之前它可能合併了（腳手架 #215）。"""
    done = subprocess.run(["gh", "pr", "view", str(pr), "--json", "state", "--jq", ".state"],
                          cwd=factory, capture_output=True, text=True)
    return done.returncode == 0 and done.stdout.strip() == "MERGED"


def merge_group_runs(factory: Path, pr: str, since: str):
    """這個 PR 在 merge queue 裡跑過的 CI，since 之後的。merge group 的分支名是 gh-readonly-queue/<base>/pr-<N>-<sha>。
    讀不到回 None。"""
    done = subprocess.run(
        ["gh", "run", "list", "--event", "merge_group", "--limit", "100",
         "--json", "databaseId,status,conclusion,headBranch,createdAt,url"],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        return None
    mark = f"/pr-{pr}-"
    return [r for r in json.loads(done.stdout or "[]")
            if mark in (r.get("headBranch") or "") and (r.get("createdAt") or "") >= since]


def kicked_by_front(factory: Path, run, base: str):
    """merge group 的 CI 紅了，那一組底下是不是疊著還沒合併的 PR（腳手架 #222）。

    分支名最後一段是這一組疊在哪個 commit 上。排第一的，那是當時的預設分支；
    排後面的，那是前一組合出來的 commit，前一筆合併了它才會進預設分支。
    它在預設分支裡，紅的就是這一筆跟現在的 base 合起來的樣子，合了 base 重現得出來。
    不在，就是前面那一筆也被踢了，紅的可能是它。認不出來或 fetch 失敗回 None。"""
    m = re.search(r"-([0-9a-f]{40})$", run.get("headBranch") or "")
    if not m or not fetch(factory):
        return None
    if git(["cat-file", "-e", f"{m.group(1)}^{{commit}}"], factory, check=False).returncode != 0:
        # 前一組沒合併，它的 commit 就不在任何分支上，fetch 不會帶回來。
        return True
    return git(["merge-base", "--is-ancestor", m.group(1), f"origin/{base}"], factory, check=False).returncode != 0


def queue_red(factory: Path, outcomes, held, number: int, d, run, who: str = "autopilot"):
    """merge group 上的 CI 真的紅了：比照 autopilot_ci_red 退回實作站（腳手架 #222）。

    先合併的那一邊已經在預設分支上、過了關卡，要讓的是還沒合併的這一邊。
    同一個 head 退回過一次就停，計數跟衝突、CI 紅共用。"""
    head = d.get("headRefOid") or ""
    pr = str(d["number"])
    base = d.get("baseRefName") or default_branch(factory)
    reason = "merge queue 上的 CI 紅了"
    if head and reworked_on(held, number) == head:
        return "stop", Why("ci-red", f"{reason}。對 {head[:7]} 退回過一次了，還是不行")
    url = run.get("url") or ""
    lines = failed_lines(factory, [{"detailsUrl": url, "conclusion": "FAILURE"}])
    log = ("```\n" + "\n".join(lines) + "\n```") if lines else \
        f"派工讀不到失敗的那幾行。自己跑 `gh run view {run.get('databaseId')} --log-failed`。"
    body = (f"## {who}退回實作：PR #{pr} 在 merge queue 上的 CI 紅了\n\n"
            f"PR 自己的 CI 是綠的，跟現在的 `{base}` 合起來才紅。head 是 `{head[:7]}`。"
            f"**PR 的 checks 看不到原因**，紅的是這一次：{url}\n\n"
            f"失敗的那幾行：\n\n{log}\n\n{failed_sources()}"
            f"實作站：先把 `{base}` 合進這個 PR 分支。**git 不報衝突不代表沒事** —— 兩邊加在不同行，合得起來而型別或測試不過。"
            "合完跑 `checks.json` 的指令，重現上面那幾行，修到綠，推上去，撕掉 `fac-ready`、換回 `fac-in-pr`。"
            f"`{base}` 上已經有的東西優先：同一個值有兩個名字，就改用先合併的那一個。"
            "**範圍只有讓它綠**，不加別的。**不要刪測試或放寬檢查讓它綠**。\n\n"
            f"審查站與驗證站會對新的 head 重跑。同一個 head 再紅一次，{who}就停下來等廠主（腳手架 #222）。"
            + ("" if who == "autopilot" else "修好之後照樣停在看證據，要你再送一次（腳手架 #248）。") + "\n")
    return send_to_implement(factory, outcomes, held, number, head, reason, body)


def queue_kick(factory: Path, outcomes, held, number: int, d, who: str = "autopilot"):
    """排進去的 head 不在隊列裡、也沒合併：被踢出來了。回 (結果, 理由)。

    merge group 上的 CI 是被取消的，不是紅的，就自己再排一次（腳手架 #168）。
    取消多半是有人直接推了預設分支：規格站的 push-spec.sh、監控站的 push-log.sh、控制台的核准。
    base 一變，隊列裡的 merge group 全部重建，跑到一半的 CI 被取消，GitHub 當成 failed_checks 踢人。
    那不是 code 的問題，也不是要廠主判斷的事。同一個 head 重排 REQUEUE_MAX 次還被踢才停。
    merge group 上真的紅了，退回實作站，見 queue_red（腳手架 #222）。
    底下疊著沒合併的 PR 時不算這一筆的，跟被取消一樣重排。
    人送進去的也走這裡，who 是「派工」，見 human_queue（腳手架 #248）。"""
    pr = str(d["number"])
    head = (d.get("headRefOid") or "")[:7]
    mine = held.setdefault(str(number), {})
    runs = merge_group_runs(factory, pr, mine.get("queued_at", ""))
    if runs is None:
        return "stop", Why("queue-kicked", f"merge queue 把 {head} 退回來了，讀不到 merge group 上的 CI。推新的 commit，或自己再排一次")
    if any((r.get("status") or "").lower() != "completed" for r in runs):
        return "wait", f"{head} 被移出 merge queue，merge group 上的 CI 還沒停"
    ends = {(r.get("conclusion") or "").lower() for r in runs}
    if not runs:
        return "stop", Why("queue-kicked", f"merge queue 把 {head} 退回來了：找不到 merge group 上的 CI，可能是有人把它移出隊列。"
                           "推新的 commit，或自己再排一次")
    what, retry = "merge group 上的 CI 被取消", False
    if ends - {"cancelled", "skipped", "success"}:
        # 重排過的話有好幾次，看最後紅的那一次。
        red = max((r for r in runs if (r.get("conclusion") or "").upper() in CI_RED),
                  key=lambda r: r.get("createdAt") or "", default=None)
        front = kicked_by_front(factory, red, d.get("baseRefName") or default_branch(factory)) if red else None
        if front is False and mine.get("red_retry") == head:
            return queue_red(factory, outcomes, held, number, d, red, who)
        if front is False:
            # 第一次真的紅，先重排一次。跟這一筆無關的誤紅（計時、外部服務）多半重跑就綠，
            # 退回實作站的話它沒有東西可以修，還要多走審查與驗證一輪（腳手架 #320）。
            # 哪些測試跟這一筆有關，綁產品技術，派工判不出來；重跑是唯一不綁的判法。
            retry = True
            what = "merge group 上的 CI 紅了，先重排一次，看是不是跟這一筆無關的誤紅"
        elif front is None:
            return "stop", Why("queue-kicked", f"merge queue 把 {head} 退回來了：merge group 上的 CI 紅了，"
                               "判斷不了是不是這一筆的問題。推新的 commit，或自己再排一次")
        else:
            what = "merge group 上的 CI 紅了，而排在前面的那一筆也沒合併，不一定是這一筆的問題"
    again = mine.get("requeued") or {}
    times = again.get("n", 0) if again.get("head") == head else 0
    if retry and times >= REQUEUE_MAX:
        # 重排的次數被取消用完了，不再試，照真的紅退回。
        return queue_red(factory, outcomes, held, number, d, red, who)
    if times >= REQUEUE_MAX:
        return "stop", Why("queue-kicked", f"merge queue 把 {head} 退回來了，{what}。"
                           f"自己重排了 {times} 次還是被踢，停下來")
    asked = datetime.now(timezone.utc)
    err = enqueue(factory, pr)
    if err:
        verdict, why = enqueue_refused(err)
        text = f"{what}，要重排。{why}"
        return verdict, Why("queue-kicked", text) if verdict == "stop" else text
    mine.update({"requeued": {"head": head, "n": times + 1},
                 "queued_at": asked.strftime("%Y-%m-%dT%H:%M:%SZ")})
    if retry:
        mine["red_retry"] = head
    save_json(factory, OUTCOME_FILE, outcomes)
    print(f"       #{number} 被踢出隊列：{what}。重排 {head}（第 {times + 1} 次）")
    return "wait", f"{what}，重排了 {head}（第 {times + 1} 次）"


def autopilot_update_branch(factory: Path, outcomes, held, number: int, pr: str, head: str):
    """head 落後 base：跟上它，下一輪等 CI 對新的 head 跑完再合併。回 (結果, 理由)。

    一次只更新一筆。另一筆還在等 CI 的話先等它合併（腳手架 #125）。"""
    now = datetime.now(timezone.utc)
    other = held.get(UPDATING_KEY) or {}
    if other and other.get("number") != number:
        started = datetime.strptime(other.get("at", "1970-01-01T00:00:00Z"), "%Y-%m-%dT%H:%M:%SZ") \
            .replace(tzinfo=timezone.utc)
        fresh = (now - started).total_seconds() < UPDATING_MAX_MINUTES * 60
        if fresh and pr_state(factory, other["number"]) == "OPEN":
            return "wait", f"head 落後 base。#{other['number']} 先跟上、先合併，一次一筆"
    done = subprocess.run(["gh", "pr", "update-branch", pr], cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        return "stop", Why("merge-failed", f"head 落後 base，gh pr update-branch 失敗：{done.stderr.strip()[-300:]}")
    mine = held.setdefault(str(number), {})
    mine.setdefault("from", [])
    if head not in mine["from"]:
        mine["from"].append(head)
    held[UPDATING_KEY] = {"number": number, "from": head, "at": now.strftime("%Y-%m-%dT%H:%M:%SZ")}
    save_json(factory, OUTCOME_FILE, outcomes)
    return "wait", f"head 落後 base。跟上了，等 CI 對新的 head 跑完再合併（證據沿用 {head[:7]} 的）"


def autopilot_merge(factory: Path, ap, number: int, outcomes=None):
    """證據貼上了、CI 綠、不在右下角，就替廠主合併。回 (結果, 理由)：merged、wait、reworked 或 stop。

    右下角（難撤銷 × 大範圍）照樣停：廠主定的，那一格逐行讀 diff 沒有例外。
    風險說明讀不出落在哪一格，當成右下角 —— 跟審查站「判不出來就當難撤銷」同一條。

    head 落後 base 不是要廠主判斷的事。autopilot 自己 update-branch，一次一筆（腳手架 #125）。
    base 開了 merge queue 就不自己跟上，送進隊列，由隊列一次排好幾筆（腳手架 #157）。
    跟兄弟子任務衝突也不是。派工退回實作站，見 autopilot_conflict（腳手架 #130）。
    CI 紅也不是。派工退回實作站，見 autopilot_ci_red（腳手架 #166）。
    規格拆出的子任務沒勾自己那一項也不是。派工退回實作站，見 autopilot_unticked（腳手架 #173）。
    隊列裡的 CI 被取消也不是。派工自己重排，見 queue_kick（腳手架 #168）。
    隊列裡的 CI 紅了也不是。派工退回實作站，見 queue_red（腳手架 #222）。"""
    outcomes = outcomes if outcomes is not None else {}
    held = outcomes.setdefault(AUTOPILOT_KEY, {})
    done = subprocess.run(
        ["gh", "pr", "view", f"task/{number}", "--json",
         "number,state,isDraft,headRefOid,baseRefName,mergeable,mergeStateStatus,statusCheckRollup,comments"],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        return "stop", "讀不到 PR"
    d = json.loads(done.stdout)
    if d.get("state") != "OPEN":
        return "stop", f"PR 是 {d.get('state')}"
    if d.get("isDraft"):
        return "stop", "PR 還是草稿"
    head_full = d.get("headRefOid") or ""
    head = head_full[:7]
    checks = d.get("statusCheckRollup") or []
    if not checks:
        return "stop", "PR 上沒有任何 CI。紅的不准上，沒跑的也一樣"
    for c in checks:
        if (c.get("status") or "COMPLETED").upper() != "COMPLETED" or \
                (c.get("state") or "").upper() in ("PENDING", "EXPECTED"):
            return "wait", "CI 還在跑"
    bad = [c.get("name") or c.get("context") or "?" for c in checks
           if (c.get("conclusion") or c.get("state") or "").upper() not in CI_OK]
    if bad:
        red = [c for c in checks if (c.get("conclusion") or "").upper() in CI_RED]
        if red:
            return autopilot_ci_red(factory, outcomes, held, number, d, bad)
        return "stop", Why("ci-not-green", f"CI 沒有全綠：{'、'.join(bad[:4])}")
    if d.get("mergeable") == "CONFLICTING":
        return autopilot_conflict(factory, outcomes, held, number, d)
    if d.get("mergeable") != "MERGEABLE":
        return "wait", "GitHub 還在算能不能合併"
    ticked = autopilot_unticked(factory, outcomes, held, number, d)
    if ticked:
        return ticked
    bodies = [unmark(c.get("body")) for c in d.get("comments") or []]
    risk = next((b for b in reversed(bodies) if b.startswith(RISK_HEAD)), "")
    evidence = next((b for b in reversed(bodies) if b.startswith(EVIDENCE_HEAD)), "")
    why = mismatch_reason(factory, d.get("number") or "", evidence, head_full, outcomes, number)
    if why:
        # 不分模式一律停：可能是產品不穩定，也可能是容許清單漏了，兩種處理不同，要人看差異圖（腳手架 #240）。
        return "stop", why
    why = evidence_question(evidence)
    if why:
        return "stop", why
    seen = reviewed_head(factory, head_full, risk, evidence, held.get(str(number)) or {})
    if seen is None:
        if not first_line_has(risk, head):
            return "stop", Why("risk-stale", f"最新的風險說明不是對 head {head} 寫的")
        return "stop", Why("evidence-stale", f"最新的證據不是對 head {head} 錄的")
    cell = risk_cell(risk)
    if not cell:
        return "stop", Why("risk-no-level", "風險說明讀不出落在哪一格。判不出來就當右下角")
    if cell == ("難撤銷", "大範圍"):
        return "stop", Why("major", "落在難撤銷 × 大範圍。這一格要逐行讀 diff，autopilot 不合併。讀不了 diff 就找工程師看")
    method = ap.get("merge_method", "merge")
    if method not in ("merge", "squash", "rebase"):
        return "stop", f"merge_method 是 {method}，只認 merge、squash、rebase"
    pr = str(d["number"])
    queue = merge_queue_on(factory, d.get("baseRefName") or "main")
    if queue:
        # 送進隊列的就是現在這個 head，風險說明與證據上面剛對它確認過。
        # 隊列在 merge group 上合出來的 commit 不是 PR 的 head，不拿它比（腳手架 #157）。
        inside = in_merge_queue(factory, pr)
        if inside:
            return "wait", f"{head} 在 merge queue 裡"
        if (held.get(str(number)) or {}).get("queued") == head:
            if inside is None:
                return "wait", f"{head} 排進過 merge queue，讀不到它還在不在"
            if pr_state(factory, number) == "MERGED":
                return "merged", f"{cell[0]} × {cell[1]}"
            return queue_kick(factory, outcomes, held, number, d)
        # 時間在送之前記：merge group 的 CI 可能比這裡的下一行先建出來。queue_kick 只看這之後的。
        asked = datetime.now(timezone.utc)
        err = enqueue(factory, pr)
        if err:
            return enqueue_refused(err)
    else:
        if (held.get(str(number)) or {}).get("queued") == head:
            return "wait", f"{head} 已經排進 merge queue"
        asked = datetime.now(timezone.utc)
        if d.get("mergeStateStatus") == "BEHIND":
            return autopilot_update_branch(factory, outcomes, held, number, pr, head_full)
        done = subprocess.run(["gh", "pr", "merge", pr, f"--{method}"],
                              cwd=factory, capture_output=True, text=True)
        if done.returncode != 0:
            if "not up to date" in done.stderr:
                return autopilot_update_branch(factory, outcomes, held, number, pr, head_full)
            return "stop", Why("merge-failed", f"gh pr merge 失敗：{done.stderr.strip()[-300:]}")
    queued = pr_state(factory, number) != "MERGED"
    if (held.get(UPDATING_KEY) or {}).get("number") == number:
        held.pop(UPDATING_KEY)
    if queued:
        # 開了 merge queue 的話，gh pr merge 是排進隊列，還沒合併（腳手架 #118）。
        # 記下來，下一輪不再排一次；合併了 pr_state 會是 MERGED，照常派上線站。
        held.setdefault(str(number), {}).update(
            {"queued": head, "queued_at": asked.strftime("%Y-%m-%dT%H:%M:%SZ")})
    save_json(factory, OUTCOME_FILE, outcomes)
    cell = f"{cell[0]} × {cell[1]}"
    seen_note = f"對 `{head}` 錄的" if seen == head_full else \
        (f"對 `{seen[:7]}` 錄的。之後 `{head}` 只多了 autopilot 跟上 base 的合併，"
         f"那一段沒有人看過證據；CI 對 `{head}` 全綠")
    body = (f"派工：autopilot {'把' if queued else '合併了'} `{head}`{'排進 merge queue' if queued else ''}。\n\n"
            f"| | |\n|---|---|\n| 落在哪一格 | {cell} |\n| CI | 全綠 |\n"
            f"| 證據 | {seen_note} |\n{basis_rows(ap)}\n"
            + (f"{basis_quote(ap)}\n" if basis_quote(ap) else "") +
            "這一筆沒有人在驗證關卡上看過。"
            + ("沒有畫面的子任務也要停下來看，開任務時在子任務自己貼模式標籤。" if ap.get("no_screen") else
               "要停下來看，把 factory.json 的 dispatch.gates.verify 改成 stop，或在任務上換一張模式標籤。"
               if ap.get("setting") else "要停掉 autopilot，把 factory.json 的 dispatch.autopilot.enabled 改成 false。"))
    tmp = factory / ".factory" / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    path = tmp / f"autopilot-{number}.md"
    path.write_text(body, encoding="utf-8")
    subprocess.run(station_marked(["gh", "pr", "comment", pr, "--body-file", str(path)]),
                   cwd=factory, capture_output=True, text=True)
    if queued:
        return "wait", f"排進 merge queue 了（{cell}）"
    return "merged", cell


def spec_pr_verdict(factory: Path, held, d):
    """一個規格 PR 能不能合併。回 (結果, 理由)：merged、wait 或 stop。

    這不是關卡：規格的關卡是 spec.json 的三道 approved，廠主或 autopilot 已經過了。
    合併只是把核准完的規格放進預設分支，讓子任務讀得到（腳手架 #172）。
    要廠主再按一次合併，等於核准要兩個動作 —— 那是 2026-12-02 不開 PR 的理由。
    所以不分 autopilot 開沒開，派工都合併。照樣查的：只碰 specs/、三道都核准、CI 綠、沒有衝突。"""
    pr = str(d["number"])
    number = int(SPEC_BRANCH_RE.match(d["headRefName"]).group(1))
    head = d.get("headRefOid") or ""
    if d.get("isDraft"):
        return "stop", "PR 是草稿"
    files = subprocess.run(["gh", "pr", "view", pr, "--json", "files", "--jq", "[.files[].path]"],
                           cwd=factory, capture_output=True, text=True)
    if files.returncode != 0:
        return "wait", "讀不到 PR 改了哪些檔案"
    outside = [f for f in json.loads(files.stdout or "[]") if not f.startswith("specs/")]
    if outside:
        return "stop", f"碰到 specs/ 以外：{'、'.join(outside[:4])}。規格 PR 只該改規格"
    if git(["rev-parse", f"refs/remotes/origin/spec/{number}"], factory, check=False).stdout.strip() != head:
        git(["fetch", "-q", "origin", f"spec/{number}"], factory, check=False)
    spec = spec_for(factory, number)
    if not spec:
        return "stop", f"spec/{number} 上找不到 issue 是 {number} 的 spec.json"
    missing = [st for st in SPEC_STAGES if not ((spec.get("approvals") or {}).get(st) or {}).get("approved")]
    if missing:
        return "wait", f"還沒核准：{'、'.join(missing)}"
    checks = d.get("statusCheckRollup") or []
    if not checks:
        return "wait", "還沒有 CI"
    if any((c.get("status") or "COMPLETED").upper() != "COMPLETED" or
           (c.get("state") or "").upper() in ("PENDING", "EXPECTED") for c in checks):
        return "wait", "CI 還在跑"
    bad = [c.get("name") or c.get("context") or "?" for c in checks
           if (c.get("conclusion") or c.get("state") or "").upper() not in CI_OK]
    if bad:
        return "stop", f"CI 沒有全綠：{'、'.join(bad[:4])}"
    if d.get("mergeable") == "CONFLICTING":
        return "stop", "PR 有衝突。規格分支跟預設分支改到同一個規格檔"
    if d.get("mergeable") != "MERGEABLE":
        return "wait", "GitHub 還在算能不能合併"
    mine = held.setdefault(str(number), {})
    if merge_queue_on(factory, d.get("baseRefName") or default_branch(factory)):
        inside = in_merge_queue(factory, pr)
        if inside or inside is None:
            return "wait", "在 merge queue 裡" if inside else "讀不到它在不在 merge queue 裡"
        # 不在隊列裡：第一次送，或被踢出來了。規格 PR 被踢多半是 merge group 的 CI 被取消，自己重排，上限同 queue_kick。
        times = mine.get("requeued", 0) if mine.get("head") == head else 0
        if times >= REQUEUE_MAX + 1:
            return "stop", f"送進 merge queue {times} 次都沒合併"
        err = enqueue(factory, pr)
        if err:
            return enqueue_refused(err)
        mine.update({"head": head, "requeued": times + 1})
        return "wait", "送進 merge queue 了" + (f"（第 {times + 1} 次）" if times else "")
    if d.get("mergeStateStatus") == "BEHIND":
        done = subprocess.run(["gh", "pr", "update-branch", pr], cwd=factory, capture_output=True, text=True)
        if done.returncode != 0:
            return "stop", f"head 落後 base，gh pr update-branch 失敗：{done.stderr.strip()[-200:]}"
        return "wait", "head 落後 base。跟上了，等 CI"
    done = subprocess.run(["gh", "pr", "merge", pr, "--merge", "--delete-branch"],
                          cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        return "stop", f"gh pr merge 失敗：{done.stderr.strip()[-300:]}"
    return "merged", "三道都核准了"


# 合併了卻沒刪的 spec/<n> 多久掃一次（腳手架 #335）。記在 dispatch-outcome.json 的這一格。
SPEC_SWEEP_KEY = "spec_sweep"
SPEC_SWEEP_MINUTES = 60
SPEC_SWEEP_BATCH = 50
SPEC_SWEEP_ASK = 100


def sweep_spec_branches(factory: Path, outcomes, open_heads):
    """刪掉已經合併的 spec/<n>（腳手架 #335）。

    走 merge queue 的規格 PR 只送進隊列，合併的時候派工不在場，分支一直留著；
    控制台找還沒合併的規格時每一條都要問一次 GitHub。不走隊列的那條路用 --delete-branch，本來就刪。
    三個條件都成立才刪：沒有開著的 PR、head 在預設分支裡、head 就是某個已合併 PR 的 head。
    刪的時候帶 --force-with-lease：收尾的規格站剛推了新的一版，head 變了就不刪。
    已經累積的也在第一次掃的時候一起清掉。不碰 task/*。"""
    last = outcomes.get(SPEC_SWEEP_KEY) or ""
    try:
        if last and datetime.now(timezone.utc) - datetime.strptime(last, "%Y-%m-%dT%H:%M:%SZ").replace(
                tzinfo=timezone.utc) < timedelta(minutes=SPEC_SWEEP_MINUTES):
            return
    except ValueError:
        pass
    base = f"origin/{default_branch(factory)}"
    refs = git(["for-each-ref", "--format=%(refname:strip=3) %(objectname)", "refs/remotes/origin/spec/"],
               factory, check=False).stdout.split("\n")
    left = {}
    for line in refs:
        name, _, sha = line.partition(" ")
        if not SPEC_BRANCH_RE.match(name) or name in open_heads or not sha:
            continue
        if git(["merge-base", "--is-ancestor", sha, base], factory, check=False).returncode == 0:
            left[name] = sha
    outcomes[SPEC_SWEEP_KEY] = now_utc()
    if not left:
        return
    gone = []
    # 一條問一次：PR 有幾千筆的 repo，列最近的幾百筆會漏掉舊的。一次最多問 SPEC_SWEEP_ASK 條，其餘下一次。
    for n, sha in sorted(left.items())[:SPEC_SWEEP_ASK]:
        done = subprocess.run(["gh", "pr", "list", "--state", "merged", "--head", n, "--limit", "20",
                               "--json", "headRefOid", "--jq", "[.[].headRefOid]"],
                              cwd=factory, capture_output=True, text=True)
        if done.returncode != 0:
            print("規格PR 讀不到已合併的 PR，這一次不再刪 spec 分支")
            break
        if sha in json.loads(done.stdout or "[]"):
            gone.append((n, sha))
    deleted = 0
    for i in range(0, len(gone), SPEC_SWEEP_BATCH):
        part = gone[i:i + SPEC_SWEEP_BATCH]
        argv = ["push", "--porcelain"] + [f"--force-with-lease=refs/heads/{n}:{sha}" for n, sha in part]
        argv += ["origin"] + [f":refs/heads/{n}" for n, _ in part]
        out = git(argv, factory, check=False)
        deleted += sum(1 for l in out.stdout.splitlines() if l.startswith("-\t"))
    if gone:
        print(f"規格PR 刪掉已經合併的規格分支 {deleted} 條" + (f"（{len(gone) - deleted} 條沒刪成）" if deleted < len(gone) else ""))
        fetch(factory)


def merge_spec_prs(factory: Path, outcomes):
    """規格 PR 核准完就合併（腳手架 #172）。停下來的在任務上說一次為什麼。"""
    done = subprocess.run(
        ["gh", "pr", "list", "--state", "open", "--limit", "100", "--json",
         "number,headRefName,headRefOid,baseRefName,isDraft,mergeable,mergeStateStatus,statusCheckRollup"],
        cwd=factory, capture_output=True, text=True,
    )
    if done.returncode != 0:
        print("規格PR 讀不到開著的 PR")
        return
    held = outcomes.setdefault(SPEC_PR_KEY, {})
    changed = False
    for d in json.loads(done.stdout or "[]"):
        m = SPEC_BRANCH_RE.match(d.get("headRefName") or "")
        if not m:
            continue
        number = m.group(1)
        verdict, why = spec_pr_verdict(factory, held, d)
        if verdict == "stop" and merged_meanwhile(factory, d["number"]):
            verdict = "merged"
        print(f"規格PR #{d['number']:<5} #{number} 的規格。{'合併了' if verdict == 'merged' else why}")
        changed = True
        mine = held.setdefault(number, {})
        if verdict != "stop":
            mine.pop("reason", None)
            continue
        if mine.get("reason") == why:
            continue
        mine["reason"] = why
        tmp = factory / ".factory" / "tmp"
        tmp.mkdir(parents=True, exist_ok=True)
        path = tmp / f"spec-pr-{number}.md"
        path.write_text(f"派工：規格 PR #{d['number']} 沒有合併，等你。\n\n理由：{why}\n\n"
                        "子任務要等它合併才開工 —— 它們從預設分支讀規格（腳手架 #172）。\n", encoding="utf-8")
        subprocess.run(station_marked(["gh", "issue", "comment", number, "--body-file", str(path)]),
                       cwd=factory, capture_output=True, text=True)
    before = outcomes.get(SPEC_SWEEP_KEY)
    sweep_spec_branches(factory, outcomes, {d.get("headRefName") for d in json.loads(done.stdout or "[]")})
    if changed or outcomes.get(SPEC_SWEEP_KEY) != before:
        save_json(factory, OUTCOME_FILE, outcomes)


# 刻意不派工的標籤 → 代號（腳手架 #273）。
LABEL_CODES = {
    "fac-needs-info": "needs-info",
    "fac-needs-decision": "needs-decision",
    "fac-wont-do": "wont-do",
    "fac-evidence": "evidence",
}


def unhold(factory: Path, outcomes, number: int):
    """任務離開 fac-evidence 了，忘掉上一次停下來說過的理由（腳手架 #273）。

    廠主手動退回、重跑之後又因同一個理由停下來，不忘掉的話 autopilot_hold 判成說過了，
    任務上最新的留言比最新的狀態標籤早。派工自己退回的那一條（send_to_implement）本來就清掉。"""
    held = (outcomes.get(AUTOPILOT_KEY) or {}).get(str(number))
    if held and held.get("reason"):
        with WRITE_LOCK:
            held["reason"] = None
            save_json(factory, OUTCOME_FILE, outcomes)


def autopilot_hold(factory: Path, outcomes, number: int, reason: str, who: str = "autopilot 沒有合併這一筆"):
    """autopilot 停下來，在任務上說一次為什麼。同一個理由不重貼 —— cron 每五分鐘看一次。"""
    held = outcomes.setdefault(AUTOPILOT_KEY, {})
    key = str(number)
    if (held.get(key) or {}).get("reason") == reason:
        return
    tmp = factory / ".factory" / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    path = tmp / f"autopilot-{number}.md"
    path.write_text(f"派工：{who}，等你。\n\n理由：{reason}\n", encoding="utf-8")
    subprocess.run(station_marked(["gh", "issue", "comment", key, "--body-file", str(path)]),
                   cwd=factory, capture_output=True, text=True)
    held.setdefault(key, {}).update(
        {"reason": reason, "at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")})
    if (held.get(UPDATING_KEY) or {}).get("number") == number:
        # 停下來的那一筆不再擋著別筆更新分支。
        held.pop(UPDATING_KEY)
    save_json(factory, OUTCOME_FILE, outcomes)


def feedback_items(tail):
    """工人最後的輸出裡的「工廠回饋」那一段。回 (有沒有那一段, [(種類, 一句話)])。

    那一段要在最後的輸出的最後，派工只留最後 TAIL_LINES 行。寫「沒有」就是有那一段、零條。"""
    start = None
    for i, line in enumerate(tail):
        if FEEDBACK_HEAD_RE.match(line.strip()):
            start = i
    if start is None:
        return False, []
    items = []
    for line in tail[start + 1:]:
        line = line.strip()
        if line.startswith("#"):
            break
        m = FEEDBACK_ITEM_RE.match(line)
        if m:
            items.append((m.group(1), m.group(2).strip()[:200]))
    return True, items


# 合併時路徑換成同一個字（腳手架 #347）。工人每次碰的檔名不同，同一件事就各算一條。
PATH_RE = re.compile(r"[\w.~*{}@-]*(?:/[\w.~*{}@-]+)+/?")


def norm(text):
    """合併用的鍵。路徑換成 <路徑>、數字換成 #，空白收成一個 —— 同一條指令帶不同的任務編號或檔名算同一件事。"""
    return re.sub(r"\s+", " ", re.sub(r"\d+", "#", PATH_RE.sub("<路徑>", text))).strip()[:160]


def trim_feedback(factory: Path, items):
    """留還沒被外迴圈讀過的，讀過的留最新的 FEEDBACK_MAX 條（腳手架 #347）。"""
    items = sorted(items, key=lambda e: e.get("last", ""))
    read = outer_read_until(factory)
    if not read:
        return items[-FEEDBACK_HARD_MAX:]
    old = [e for e in items if e.get("last", "")[:10] < read]
    new = [e for e in items if e.get("last", "")[:10] >= read]
    return (old[-FEEDBACK_MAX:] + new)[-FEEDBACK_HARD_MAX:]


def collect_feedback(factory: Path, skill: str, task, result: str, code: int, tail, blocked):
    """收一輪的工廠回饋進本地佇列（腳手架 #138）。撞到用量上限的那一輪不收。

    三樣：工人自己寫的那一段、被擋下的動作、失敗。同一件事合成一條，記次數、站、任務、commit。
    合併只認字面：意思一樣、字不一樣的兩條由外迴圈合。派工是程式，不猜意思。"""
    has_block, items = feedback_items(tail)
    found = [(kind, text) for kind, text in items]
    found += [("擋", b[:200]) for b in blocked]
    if result == "failed":
        found.append(("失敗", f"結束碼 {code}"))
    head = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=factory,
                          capture_output=True, text=True).stdout.strip()
    at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with WRITE_LOCK:
        path = factory / FEEDBACK_FILE
        try:
            q = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            q = {}
        q.setdefault("note", "工廠回饋的佇列。派工每一輪寫，外迴圈開頭讀。出現兩次以上的才是訊號。腳手架 docs/factory.md 7.5")
        entries = {e["key"]: e for e in q.get("items", []) if isinstance(e, dict) and "key" in e}
        for kind, text in found:
            key = f"{kind}|{skill}|{norm(text)}"
            e = entries.setdefault(key, {"key": key, "kind": kind, "skill": skill, "text": text,
                                         "count": 0, "first": at, "tasks": [], "commits": []})
            e["count"] += 1
            e["last"] = at
            for field, v in (("tasks", task), ("commits", head)):
                if v and v not in e[field]:
                    e[field] = (e[field] + [v])[-FEEDBACK_KEEP:]
        if code == 0 and not has_block:
            # 工人沒寫那一段。漏要看得見：外迴圈看得到哪一站常常不寫。
            missing = q.setdefault("missing", {})
            missing[skill] = missing.get(skill, 0) + 1
        q["items"] = trim_feedback(factory, entries.values())
        save_json(factory, FEEDBACK_FILE, q)
    if found:
        print(f"       工廠回饋 {len(found)} 條收進 {FEEDBACK_FILE}")


def feedback_summary(factory: Path):
    """外迴圈提醒裡的那一段：出現兩次以上的幾條。沒有回空字串。"""
    try:
        q = json.loads((factory / FEEDBACK_FILE).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ""
    hot = sorted((e for e in q.get("items", []) if e.get("count", 0) >= 2),
                 key=lambda e: -e["count"])[:15]
    missing = q.get("missing") or {}
    if not hot and not missing:
        return ""
    out = f"\n工廠回饋（`{FEEDBACK_FILE}`，出現兩次以上的，最多 15 條）：\n\n"
    if hot:
        out += "| 次數 | 站 | 種類 | 一句話 |\n|---|---|---|---|\n"
        for e in hot:
            text = str(e.get("text", "")).replace("|", "¦").replace("`", "ˋ").replace("\n", " ")[:120]
            out += f"| {e['count']} | `{e.get('skill')}` | {e.get('kind')} | {text} |\n"
    else:
        out += "沒有出現兩次以上的。\n"
    if missing:
        out += "\n沒寫「工廠回饋」那一段的輪數：" + "、".join(f"`{k}` {v}" for k, v in sorted(missing.items())) + "\n"
    out += ("\n上線、監控沒有自己的外迴圈，它們的那幾條在對話裡跟廠主一起看。"
            "問題在共用零件的，廠主點頭之後對腳手架開 issue 或送 PR。\n")
    return out


def finish(factory: Path, conf, state, outcomes, job, prefix):
    """起一個工人，等它結束，判斷它怎麼結束的。並行時好幾個同時跑，寫檔要上鎖。"""
    number, skill, sig, argv, cwd, tree, rework, gate_labels = job
    key = str(number)
    work = None
    # 驗證站的 worktree 跑完就丟，先記下它停在哪個 commit（腳手架 #219）。
    checked = git(["rev-parse", "HEAD"], tree, check=False).stdout.strip() if tree and skill in VERIFY_TREE else ""
    try:
        code, tail, blocked = run_worker(argv, cwd, prefix, lambda pid: note_pid(factory, key, pid))
        away = SENT.get(number)
        if away and remote.unfinished(factory, away["id"]):
            # 主機這一側的行程先死了，輔機上的還在。停掉它再放回隊列，不然會有兩個工人做同一筆（腳手架 #354）。
            print(f"{prefix}       主機這一側斷了，{away['machine']} 上可能還在跑。先停掉它")
            run_worker(end_argv(factory, away["id"]), factory, prefix)
            code = remote.LOST
        if tree and skill == "fac-implement":
            work = committed_work(tree, number)
    finally:
        if tree and skill in VERIFY_TREE:
            drop_verify_tree(factory, tree)
        elif tree and (conf.get("isolation") or {}).get("remove_after", True):
            drop_worktree(factory, tree)

    # 工人怎麼結束的。看結束碼，也看任務有沒有往前（#6、#18）。
    at = now_utc()
    # 結果寫好才從 dispatch-running.json 拿掉。先拿掉的話，斷在這中間的那一筆沒有人記得（腳手架 #203）。
    started = (load_json(factory, RUNNING_FILE).get(key) or {}).get("started")
    before = outcomes.get(key) or {}
    # 先改回關卡標籤再判往前了沒：主迴圈下一次排任務就會照標籤放行。
    unclear = guard_gate_labels(factory, conf, number, gate_labels, prefix)
    sent_back = False
    now, counted = "", True
    if hit_limit(code, tail):
        # 用量上限發生在任何副作用之前。撤掉簽名，下一輪重派。
        result = "limit"
        counted = False
        with WRITE_LOCK:
            uncount_start(outcomes, key)
            state.pop(key, None)
            save_state(factory, state)
        print(f"{prefix}       撞到用量上限。撤掉簽名，冷卻之後重派")
    elif away and code == remote.NOT_STARTED:
        # 還沒起工人。不是工人失敗，不留言，下一次重排在主機跑（腳手架 #354）。
        result = "remote"
        counted = False
        MACHINE_OFF[away["machine"]] = time.monotonic()
        with WRITE_LOCK:
            uncount_start(outcomes, key)
            state.pop(key, None)
            save_state(factory, state)
        print(f"{prefix}       {away['machine']} 用不了，還沒起工人。放回隊列，改在主機跑")
    elif code < 0 or code in KILLED_CODES or (code and skill in container_skills(conf) and sandbox_down(conf)):
        # 從外面被砍掉，或關機時執行層比派工先死。工人沒有錯，不記成失敗（腳手架 #203）。
        counted = False
        lost = bool(away) and code == remote.LOST
        if lost:
            MACHINE_OFF[away["machine"]] = time.monotonic()
            # 先記再換標籤：換到一半斷了，下一次排任務也擋得住它。
            mark_lost(factory, outcomes, key, skill, sig)
            lost_evidence(factory, outcomes, number, prefix)
        result = cut_off(factory, state, outcomes, key, skill, sig, tail, why="remote" if lost else "killed")
        print(f"{prefix}       工人跑到一半被砍掉了（結束碼 {code}）。"
              + ("放回隊列" if result == "cut" else f"連續 {CUT_MAX} 次，停下來等人看"))
    elif hit_network(code, tail):
        # 斷網。工人沒有錯，照被砍掉處理：放回隊列、不算次數、連續 CUT_MAX 次才停（腳手架 #336）。
        # 記下斷過，網路恢復之前不起新的工人，不然斷網期間很快就用完那幾次。
        counted = False
        with WRITE_LOCK:
            outcomes.setdefault(OFFLINE_KEY, at)
        result = cut_off(factory, state, outcomes, key, skill, sig, tail, why="network")
        print(f"{prefix}       工人斷網結束（連不到模型的 API）。"
              + ("放回隊列，網路恢復再派" if result == "cut" else f"連續 {CUT_MAX} 次，停下來等人看"))
    else:
        if skill == "fac-spec":
            # 規格站推到 spec/<n>。先跟上，簽名才讀得到它剛推的那一版（腳手架 #172）。
            fetch(factory)
        now = current_signature(factory, number)
        if skill == "fac-implement" and code == 0 and now == "衝突:fac-in-pr,fac-ready":
            now = drop_stale_ready(factory, number, rework, prefix) or now
        if now == UNREAD:
            # 不知道工人有沒有把任務往前送。撤掉簽名，下一輪照那時的標籤再判：
            # 往前了就派下一站；沒動就重派這一站，它會先查上一輪做到哪（腳手架 #302）。
            # 不留著這一輪的輸出等下一輪判：判法要用到這一輪的 worktree，跑完已經丟了。
            result, now = "unread", ""
            with WRITE_LOCK:
                state.pop(key, None)
                save_state(factory, state)
            print(f"{prefix}       工人結束了，讀不到 #{number} 現在的標籤。撤掉簽名，下一輪再判")
        else:
            extra = ""
            if skill == "fac-implement" and code == 0 and now in (sig, "fac-in-pr"):
                stuck = now == sig or (rework and remote_head(factory, number) == rework[1])
                done, extra = finish_for_worker(factory, number, work, rework, now, tail) if stuck else (False, "")
                if done:
                    print(f"{prefix}       實作站的 commit 做完了，卡在最後幾步。派工替它{extra}")
                    now, extra = "fac-in-pr", ""
            if rework and code == 0 and now == "fac-in-pr" and remote_head(factory, number) == rework[1]:
                print(f"{prefix}       退回的一輪沒有新 commit 就換回 fac-in-pr。送到待決定")
                send_back(factory, number, rework[0], rework[1])
                now = current_signature(factory, number)
                sent_back = True
            redo, why = None, ""
            if code != 0:
                result = "failed"
            elif now == sig:
                result = "stopped"
                if skill == "fac-verify":
                    back, said = verify_broken(factory, outcomes, number, sig.split("|")[0], checked, tail)
                    if back is None:
                        # 不是產品走不到，多半是預覽起不來。先看這個 head 的 CI（腳手架 #287）。
                        back, said = verify_ci_red(factory, outcomes, number, sig.split("|")[0], checked)
                    if back == "reworked":
                        result = "reworked"
                        print(f"{prefix}       {said}。退回實作站，換成 fac-ready")
                    elif back:
                        extra = f"{said}。派工沒有退回，等你看。"
                    elif said:
                        extra = said
            else:
                result = "advanced"
                if skill == "fac-implement" and now == "fac-in-pr" and not sent_back:
                    back, said = conflict_markers(factory, outcomes, number)
                    if back == "reworked":
                        result = "reworked"
                        with WRITE_LOCK:
                            # 簽名還是這一次派實作站的 fac-ready，不撤掉就判成派過了。
                            state.pop(key, None)
                            save_state(factory, state)
                        print(f"{prefix}       {said}。退回實作站，換成 fac-ready")
                    elif back:
                        print(f"{prefix}       {said}")
                if skill == "fac-review" and now in REVIEW_LABELS:
                    redo = risk_mismatch(factory, number)
                    if not redo:
                        (outcomes.get(REVIEW_REDO_KEY) or {}).pop(key, None)
            if redo:
                # 在這裡擋，不等證據貼完才由 autopilot 停下來（腳手架 #205）。
                head, line = redo
                wrote = f"第一行是「{line}」" if line else "PR 上沒有風險說明"
                with WRITE_LOCK:
                    redone = outcomes.setdefault(REVIEW_REDO_KEY, {})
                    again = redone.get(key) == head
                    if again:
                        redone.pop(key)
                    else:
                        redone[key] = head
                if again:
                    # 重跑過還是對不上。再派只是繞圈，等人看。照停下來的那條路走。
                    result, why = "stopped", "mismatch"
                    extra = (f"風險說明對不上 PR 的 head `{head[:7]}`：{wrote}。審查站重跑過一次還是這樣。")
                elif edit_labels(factory, number, add=["fac-in-pr"], remove=[now]):
                    result = "redo"
                    with WRITE_LOCK:
                        state.pop(key, None)
                        save_state(factory, state)
                    print(f"{prefix}       風險說明對不上 head {head[:7]}（{wrote}）。換回 fac-in-pr，審查站重跑一次")
                else:
                    with WRITE_LOCK:
                        redone.pop(key, None)
                    print(f"{prefix}       風險說明對不上 head {head[:7]}（{wrote}），但換不回 fac-in-pr。照舊往下走")
            if result in ("failed", "stopped"):
                moved = to_decision(factory, number, now if why else sig) if result == "stopped" else None
                if moved and why:
                    moved = "fac-in-pr"  # 換回去是再審一次，不是拿著對不上的風險說明往下走
                if moved:
                    with WRITE_LOCK:
                        state[key] = STOPPED_LABEL
                        save_state(factory, state)
                print(f"{prefix}       工人{'失敗了' if result == 'failed' else '停下來了'}。貼一則留言到 #{number}"
                      + (f"，換成 {STOPPED_LABEL}" if moved else ""))
                report(factory, number, skill, why or result, code, tail, blocked, moved, extra)
            elif blocked:
                print(f"{prefix}       工人被擋了 {len(blocked)} 次。貼一則留言到 #{number}")
                report(factory, number, skill, "advanced", code, tail, blocked)
            if skill == "fac-ship" and result == "advanced" and now is None:
                # 上線站先關任務再撕標籤（腳手架 #197）。撕的那一步失敗，關著的任務留著 fac-evidence，
                # 外迴圈算「從哪個標籤關掉」會被汙染（#104）。派工替它補撕，撕不掉也不影響派工。
                edit_labels(factory, number, remove=[SHIP_LABEL])
            if result == "advanced" and now and DISPATCH.get(now, (1,))[0] is None:
                # 停在不派工的標籤（例如 fac-needs-decision）也記下來，跟主迴圈看到它時一樣。
                # 不記的話，廠主在下一輪派工之前就回完、把標籤送回原站，
                # 簽名跟這一次一樣，派工以為派過了，任務卡住（腳手架 #94）。
                with WRITE_LOCK:
                    state[key] = now
                    save_state(factory, state)
            elif result == "advanced" and now and skill == "fac-spec":
                # 寫完一道、待核准，也當場記。廠主在下一次重排之前就退回的話，主迴圈看不到待核准那一段（腳手架 #216）。
                spec = spec_for(factory, number)
                if spec and spec_waiting(spec) and now == signature(now.split("|")[0], spec):
                    note_waiting(factory, state, key, now)
    if unclear:
        # 往前了沒已經判完。在這裡才換標籤，上面那一段看到的是工人自己留下的狀態。
        gate_hold(factory, state, number, unclear, prefix)
    if sent_back:
        result = "no-commit"
    if result not in NOT_COUNTED:
        collect_feedback(factory, skill, number, result, code, tail, blocked)
    with WRITE_LOCK:
        stations = (outcomes.get(STATION_KEY) or {}).get(key) or {}
        if now is None:
            # 任務關了，次數用不到了。
            (outcomes.get(STATION_KEY) or {}).pop(key, None)
        elif counted:
            for rows in stations.values():
                if rows and "result" not in rows[-1]:
                    rows[-1]["result"] = result
        outcomes[key] = {"signature": sig, "skill": skill, "result": result,
                         "exit": code, "blocked": len(blocked), "started": started, "at": at}
        # 哪幾站停下來問過、還沒再跑過一次（腳手架 #333）。廠主回答之後任務可能先回實作站（例如衝突），
        # 只看上一輪的結果的話，答案抄給了實作工人，停下來的那一站再派時拿不到，停在同一處。
        waiting = set(before.get("answers_for") or [])
        if result not in NOT_COUNTED:
            waiting.discard(skill)
        if result == "stopped":
            waiting.add(skill)
        if waiting:
            outcomes[key]["answers_for"] = sorted(waiting)
        if result in NOT_COUNTED:
            # 這一輪不算數。上一輪停下來問的答案還沒有人讀到，重派時要再抄一次。
            if before.get("result") == "stopped" or before.get("answers"):
                outcomes[key]["answers"] = True
        else:
            (outcomes.get(CUTS_KEY) or {}).pop(key, None)
        save_json(factory, OUTCOME_FILE, outcomes)
        SENT.pop(number, None)
        mark_done(factory, key)
    return result


def wakeup_gap(factory: Path, conf):
    """沒有東西會再叫醒派工的話，回一句為什麼。有就回 None（腳手架 #106）。

    factory.json 的 dispatch.poll 宣告叫醒派工的是什麼：cron 或 manual。
    宣告 cron 就看 crontab 裡有沒有跑這座工廠的 dispatch.py run。讀不到 crontab 也算沒有 ——
    不知道就當作沒有，跟 blocked-by 讀不到時一樣。"""
    poll = (conf.get("dispatch") or {}).get("poll") or "manual"
    if poll != "cron":
        return f"factory.json 的 dispatch.poll 是 {poll}：只有廠主再跑一次 run，派工才會再動"
    try:
        done = subprocess.run(["crontab", "-l"], capture_output=True, text=True)
    except OSError:
        return "dispatch.poll 是 cron，但這台機器沒有 crontab 指令"
    lines = [l for l in done.stdout.splitlines()
             if not l.lstrip().startswith("#") and "dispatch.py run" in l]
    if done.returncode != 0 or not lines:
        return "dispatch.poll 是 cron，但 crontab 裡沒有一行跑 dispatch.py run"
    if not any(str(factory) in l for l in lines):
        return f"dispatch.poll 是 cron，但 crontab 裡跑 dispatch.py run 的那幾行都不在 {factory}"
    return None


def outside_container(conf):
    """跑在廠主機器上、而且沒寫理由的站。回站名的清單（腳手架 #146）。

    每一站預設都該進 container。留在本機要在 worker.container.local 寫理由，
    不然漏掉的那一站跟刻意留下的分不出來。監控站讀陌生人寫的字，留在本機看得到廠主的家目錄。"""
    c = (conf.get("worker") or {}).get("container") or {}
    inside = set(c.get("skills") or [])
    local = {k for k, v in (c.get("local") or {}).items() if str(v).strip()}
    every = sorted({v[0] for v in DISPATCH.values() if v[0]} | {"fac-ship", "fac-monitor"})
    return [s for s in every if s not in inside and s not in local]


def limit_cooldown(conf, outcomes):
    """最近一次撞到用量上限之後，還要等幾分鐘。不用等回 0。"""
    minutes = (conf.get("dispatch") or {}).get("limit_cooldown_minutes", LIMIT_COOLDOWN_MINUTES)
    last = max((o.get("at", "") for o in outcomes.values()
                if isinstance(o, dict) and o.get("result") == "limit"), default="")
    if not last:
        return 0
    try:
        at = datetime.strptime(last, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
    except ValueError:
        return 0
    left = float(minutes) - (datetime.now(timezone.utc) - at).total_seconds() / 60
    return max(0, int(left + 0.999))


def main(argv):
    if len(argv) < 2 or argv[1] not in {"table", "plan", "run"}:
        die(__doc__)
    action = argv[1]
    if action == "table":
        print_table()
        return 0

    rest = argv[2:]
    only = None
    if "--only" in rest:
        i = rest.index("--only")
        if i + 1 >= len(rest) or not rest[i + 1].lstrip("#").isdigit():
            die("--only 後面要一個任務編號")
        only = int(rest[i + 1].lstrip("#"))
        del rest[i:i + 2]
    factory = Path(rest[0] if rest else ".").resolve()
    if not (factory / ".factory" / "manifest.json").is_file():
        die(f"{factory} 不是一座工廠。找不到 .factory/manifest.json")

    conf = load_factory(factory)

    held = None
    away = {}
    state = load_state(factory)
    outcomes = load_json(factory, OUTCOME_FILE)
    if action == "run":
        if remote:
            # 在拿鎖之前問：一輪派工跑多久，都不會擋住它（腳手架 #354）。
            ask_machines(factory, conf)
        held = lock(factory)
        if held is None:
            print("另一輪派工正在跑。這一輪不做事。")
            return 0
        # 拿到鎖之後才讀：等鎖的那一刻，另一輪可能剛寫完。
        state = load_state(factory)
        outcomes = load_json(factory, OUTCOME_FILE)
        off = off_default_branch(factory)
        if off:
            # 最先看：後面讀的每一份設定都來自這個分支（腳手架 #288）。
            print(f"分支   {off}。這一輪不派")
            if only is None:
                log_round(factory, rate_limits(factory), 0, 0, "off-default-branch")
            return 0
        down = sandbox_down(conf)
        if down:
            # 先看這個再復原：執行層沒起來就認不出 container 裡的工人還在不在。
            print(f"{down}。這一輪不派，等它起來")
            if only is None:
                log_round(factory, rate_limits(factory), 0, 0, "docker-down")
            return 0
        left = load_json(factory, RUNNING_FILE)
        alive = [f"#{k} {r.get('skill')}" for k, r in left.items()
                 if isinstance(r, dict) and still_alive(factory, conf, k, r)]
        if alive:
            # 派工被砍掉，工人還活著。現在復原會對同一筆起第二個工人。
            print(f"復原   上一輪派工不在了，但它起的工人還在跑：{'、'.join(alive)}。等它結束，這一輪不派")
            return 0
        app = use_app_identity(factory)
        if app:
            print(f"身分   {app}。這一輪不派，不退回你的帳號")
            if only is None:
                log_round(factory, rate_limits(factory), 0, 0, "github-app")
            return 0
        away = recover(factory, conf, state, outcomes)
        trim_rounds(factory, conf)
        trim_evidence(factory, conf)

    worker = os.environ.get("FAC_WORKER_CMD") or conf["worker"]["command"]
    conf = fresh_conf(factory, conf)
    ap, ap_problem = autopilot(conf)
    mine = (conf.get("dispatch") or {}).get("gates")
    if mine is not None:
        problem = gates_problem(mine)
        print(f"關卡   {problem}。五格都停" if problem else f"關卡   {gates_line(mine)}。單一任務的模式標籤蓋過它")
    elif ap_problem:
        print(f"autopilot {ap_problem}")
    elif ap:
        print(f"autopilot 開著，範圍：{'整座工廠' if ap.get('when', 'all') == 'all' else '、'.join(ap['when']['labels'])}。"
              "規格預先核准、證據貼上就合併。右下角、待補充、待裁決的照樣停")

    # 接力（腳手架 #128）。以前一輪是一道柵欄：先把主 checkout 上的站一個一個跑完，
    # 再並行跑一批，等整批結束才重排。先做完的那一筆要陪最慢的那一筆等。
    # 現在一個工人結束就重排，空出的位子馬上補。還是同一個行程、同一把鎖，狀態檔只有它寫。
    # plan 只看一次。--only 是廠主點名一站：起那一個工人，等它結束，不重排。
    pool = ThreadPoolExecutor(max_workers=PARALLEL_MAX * 2 + 1) if action == "run" else None
    running = {}
    results = []
    starts = 0
    streak = 0
    streak_at = time.monotonic()
    # 監控到期了，等主 checkout 空出來（腳手架 #367）。以前整個停派，等全部工人結束（#344），
    # 一次空著的位子加起來 84 分鐘。實作、審查、驗證、規格都在自己的 worktree，不會跟它撞。
    monitor_wait = False
    first = True
    # 接力會一直跑，而每一輪都 pull。升級進來的 dispatch.py 在磁碟上是新的，
    # 記憶體裡還是舊的，兩邊混著跑（腳手架 #176）。變了就不再派，等手上的工人結束換成新程式。
    code = code_hash()
    stale = False
    low = None
    low_net = None
    down = None
    try:
        if away:
            rejoin(factory, conf, state, outcomes, worker, away, pool, running)
        while True:
            # 主 checkout 上有工人在寫（分辨、規格、上線）就不 pull，不要從它腳下換檔（腳手架 #117）。
            main_busy = [f"#{job[0]} {job[1]}" for job in running.values() if job[1] not in PARALLEL_OK]
            synced = sync(factory, pull=(action == "run" and not main_busy),
                          busy="、".join(main_busy) if action == "run" else "")
            if action == "run" and not stale and code_hash() != code:
                stale = True
                print("\n接力   dispatch.py 換了新版。不再派新的工人，手上的結束之後換成新程式")
            # 每一次排任務記一行（腳手架 #199）。cron 叫起的下一輪拿不到鎖就什麼都不做，
            # 那幾分鐘由這一輪記：接力最晚 REPLAN_SECONDS 秒繞回來一次。--only 是廠主點名，不記。
            logging = action == "run" and only is None
            quota = rate_limits(factory)
            if stale or (only is not None and not first):
                # 不排新的一輪，也不再花 GitHub 額度。只等手上的工人。
                if logging:
                    log_round(factory, quota, len(running), 0, "code-changed" if stale else None)
                if not running:
                    break
                settle(running, results)
                continue
            # 廠主隨時會改設定。fetch 之後、排任務之前重讀（腳手架 #188）。
            conf = fresh_conf(factory, conf)
            ap, _ = autopilot(conf)
            now_low = github_budget(factory, conf, quota)
            if now_low:
                if logging:
                    log_round(factory, quota, len(running), 0, "github-quota")
                if now_low != low:
                    print(f"\n額度   {now_low}。不派新的工人，留給進行中的"
                          + (f"（{len(running)} 個）" if running else ""))
                low = now_low
                first = False
                if not running:
                    break
                settle(running, results)
                continue
            low = None
            offline = network_down(factory, outcomes) if action == "run" else None
            if offline:
                if logging:
                    log_round(factory, quota, len(running), 0, "network-down")
                if offline != low_net:
                    print(f"\n網路   {offline}。不派新的工人")
                low_net = offline
                first = False
                if not running:
                    break
                settle(running, results)
                continue
            low_net = None
            was, down = down, sandbox_down(conf) if action == "run" else None
            if action == "run" and not down:
                app = use_app_identity(factory)
                if app:
                    if logging:
                        log_round(factory, quota, len(running), 0, "github-app")
                    print(f"\n身分   {app}。不派新的工人")
                    first = False
                    if not running:
                        break
                    settle(running, results)
                    continue
            if down:
                if logging:
                    log_round(factory, quota, len(running), 0, "docker-down")
                if not was:
                    print(f"\n{down}。不派新的工人")
                first = False
                if not running:
                    break
                settle(running, results)
                continue
            if action == "run":
                fresh_image(factory, conf)
                if remote and only is None:
                    # cron 隔很久才叫一次的工廠，由接力問。另外一條執行緒：輔機沒回應時不要擋住重排。
                    threading.Thread(target=ask_machines, args=(factory, conf), daemon=True).start()
            if action == "run" and only is None:
                with WRITE_LOCK:
                    merge_spec_prs(factory, outcomes)
                try:
                    upgrade_tick(factory, conf)
                except Exception as e:  # noqa: BLE001  升級壞了不能讓派工停下來
                    print(f"升級   出錯了，這一次跳過：{e}")
                if pool is not None and not ("limit" in results):
                    try:
                        outer_tick(factory, conf, outcomes, worker, pool, running)
                    except Exception as e:  # noqa: BLE001  外迴圈壞了不能讓派工停下來
                        print(f"外迴圈 出錯了，這一次跳過：{e}")
            try:
                jobs = plan(factory)
            except GitHubFailed as e:
                if not running:
                    raise
                github_failed(factory, quota, len(running), 0, e, logging)
                first = False
                settle(running, results)
                continue
            if only is not None:
                jobs = [j for j in jobs if j[0] == only]
                if not jobs and first:
                    print(f"#{only} 不在派工的清單上：任務關了，或者它沒有派工認得的狀態標籤。")
                    return 1
            if first and only is None:
                for line in due(factory, conf, outcomes):
                    if line:
                        print(f"排程   {line}")
            busy = {job[0] for job in running.values()}
            jobs = [j for j in jobs if j[0] not in busy]
            if not jobs and not running and first:
                print("沒有開著的任務。")
            if time.monotonic() - streak_at > STREAK_RESET_SECONDS:
                streak, streak_at = 0, time.monotonic()
            # 監控到期：主 checkout 上沒有工人就起它，跟其他工人一起跑。有就等那一個結束，
            # 這段時間不再派跑在主 checkout 的站，監控不會一直被插隊（腳手架 #367）。一天一次。
            # 在跑的那一次還沒寫結果，monitor_waiting 照樣說到期，所以先看它在不在跑。
            if action == "run" and only is None and not monitor_wait \
                    and not any(j[1] == "fac-monitor" for j in running.values()) \
                    and not limit_cooldown(conf, outcomes) and monitor_waiting(factory, conf, outcomes):
                monitor_wait = True
            if monitor_wait and not any(j[1] not in PARALLEL_OK for j in running.values()):
                monitor_wait = False
                job = (MONITOR_TASK, "fac-monitor", None, None, factory, None, None, [])
                running[pool.submit(monitor_job, factory, conf, outcomes, worker)] = job
            elif monitor_wait and first_wait(f"monitor-wait-{today().isoformat()}"):
                print("\n監控   到期了。等主 checkout 上的工人結束，這段時間不再派分辨與上線")
            halted = ("limit" in results or streak >= MAX_STARTS
                      or (only is not None and not first))
            new = 0
            failed = None
            if jobs and not halted:
                before = len(running)
                try:
                    new = one_round(factory, conf, action, jobs, state, outcomes, worker, ap, synced,
                                    pool=pool, running=running, hold_main=monitor_wait)
                except GitHubFailed as e:
                    if not running:
                        raise
                    # 斷掉之前起的工人已經在 running 裡。running 只有 settle 會拿掉，相減就是這一次起的。
                    failed, new = e, len(running) - before
                starts += new
                streak += new
                if new == 0:
                    streak, streak_at = 0, time.monotonic()
            if failed:
                github_failed(factory, quota, len(running), new, failed, logging)
                first = False
                settle(running, results)
                continue
            if logging:
                why = ("max-starts" if streak >= MAX_STARTS else
                       "usage-limit" if "limit" in results or limit_cooldown(conf, outcomes) else None)
                log_round(factory, quota, len(running), new, why)
            first = False
            if not running:
                break
            if only is None and not halted:
                print(f"\n接力   {len(running)} 個工人在跑："
                      + "、".join(f"#{j[0]} {j[1]}" for j in running.values())
                      + f"。一個結束就重排，最晚 {REPLAN_SECONDS} 秒重排一次")
            settle(running, results)
        if streak >= MAX_STARTS:
            print(f"\n接力   連續起了 {streak} 個工人，中間沒有一次位子是滿的。像是失控一直起，"
                  "停下來，剩下的交給下一次被叫醒")
    finally:
        if pool:
            pool.shutdown(wait=True)

    if stale and only is None:
        # 鎖的檔案描述子不跨 exec（Python 開的 fd 預設不繼承），新程式自己再拿一次鎖。
        held.close()
        print("接力   換成新版的派工重來\n", flush=True)
        os.execv(sys.executable, [sys.executable, str(Path(__file__).resolve()), *argv[1:]])

    if only is None and action == "run" and not low and not down:
        # 接力裡沒輪到監控的（例如接力一開始就沒工作），在這裡排。今天派過的 run_monitor 自己跳過。
        # 外迴圈的提醒照舊在這裡。
        # GitHub 額度低的時候不排，它們也要讀 GitHub。執行層連不到也不排。
        scheduled(factory, conf, state, outcomes, worker)

    # 沒有東西會再叫醒派工就說出來。撞到用量上限的那一筆最需要它：
    # 冷卻只在有人再叫派工時才有用，沒有 cron 就停在那裡直到有人回來看（腳手架 #106）。
    gap = wakeup_gap(factory, conf)
    if gap:
        limited = [k for k, o in outcomes.items() if isinstance(o, dict) and o.get("result") == "limit"
                   and k.isdigit() and state.get(k) is None]
        if limited:
            ids = "、".join(f"#{k}" for k in limited)
            print(f"\n**{ids} 撞到用量上限，不會自己重派。** {gap}。"
                  "\n用量重置之後再跑一次 run，或照 docs/factory.md 5.5.5.1 裝 cron，"
                  "並把 dispatch.poll 改成 cron。")
        else:
            print(f"\n提醒：{gap}。要自己跑就照 docs/factory.md 5.5.5.1 裝 cron，並把 dispatch.poll 改成 cron。")

    bare = outside_container(conf)
    if bare:
        print(f"\n提醒：{'、'.join(bare)} 跑在你的機器上，而且沒寫理由。"
              "要進 container 就把站名加進 factory.json 的 worker.container.skills；"
              "要留在本機就在 worker.container.local 寫理由（docs/factory.md 5.5.5.6）。")

    if action != "run":
        print("\n這是 plan。要真的派工加 run。")
    return 0


def github_failed(factory: Path, quota, running: int, started: int, error, logging: bool):
    """排任務途中問 GitHub 失敗：說出原因、記一次停派，不結束接力（腳手架 #357）。

    以前直接退出，而退出要等手上的工人全部結束：不補位、不上線，鎖還拿著，cron 也接不了手。
    原因也要等到那時候才印。所以這裡馬上印出來。
    「等位子」是上一次看到的，位子可能已經空了，不留著：log_round 寫出去時拿掉（腳手架 #362）。"""
    print(f"\nGitHub {error}\n       這一次不排了。手上的工人照跑，最晚 {REPLAN_SECONDS} 秒後再試", flush=True)
    drop_slot_waits()
    if logging:
        log_round(factory, quota, running, started, "github-down")


def settle(running, results):
    """等到有一個工人結束，最多等 REPLAN_SECONDS。結束的從 running 移到 results。"""
    done, _ = wait(list(running), timeout=REPLAN_SECONDS, return_when=FIRST_COMPLETED)
    for f in done:
        running.pop(f)
        results.append(f.result())


def code_hash():
    """這支程式與執行層那一份在磁碟上的內容。升級換掉哪一份，接力都看得到（腳手架 #176）。"""
    try:
        both = b"".join(Path(f).resolve().read_bytes() for f in
                        (__file__, sandbox and sandbox.__file__, remote and remote.__file__) if f)
        return hashlib.sha256(both).hexdigest()
    except OSError:
        return None


def parallel_of(conf):
    return min(PARALLEL_MAX, max(1, int((conf.get("dispatch") or {}).get("parallel", 1) or 1)))


def one_round(factory: Path, conf, action, jobs, state, outcomes, worker, ap=None, synced=True,
              pool=None, running=None, hold_main=False):
    """照標籤看過一遍，該起的工人丟進 pool，不等它們結束。回起了幾個。

    running 是正在跑的工人（future → job），主迴圈一個結束就再叫這裡一次（腳手架 #128）。
    能並行的站最多 dispatch.parallel 個；跑在主 checkout 的站一次一個。
    synced 是 False 表示主 checkout 分岔了，跑在主 checkout 的站不派（腳手架 #119）。
    hold_main 是 True 表示監控到期在等主 checkout，跑在主 checkout 的站先不派（腳手架 #367）。"""
    gaps = None
    repo = None
    parallel = parallel_of(conf)
    # 剛跟上預設分支、下一次重排才起審查站的那幾筆，這一次替它們留的位子（腳手架 #365）。
    reserved = 0
    running = {} if running is None else running
    started = 0
    WAITING.clear()
    for job in running.values():
        say(job[0], "", "running", f"工人在跑。{job[1]}")

    for number, label, skill, note, labels in jobs:
        key = str(number)
        ship = False
        away = None
        code = None
        cause = ""
        if action == "run" and label != SHIP_LABEL:
            # 狀態標籤換過了。之後又停在同一個理由，也要再說一次（腳手架 #273）。
            unhold(factory, outcomes, number)
        if label == NO_LABEL:
            # 換標籤斷在一半的任務長得跟新任務一樣。先看它有沒有 PR，再決定派不派分辨站（腳手架 #197）。
            back, why = orphan_label(factory, number)
            if back == "讀不到":
                say(number, label, "gh-unreadable", f"不派工。{why}。下一次重排再看")
                continue
            if back:
                if action != "run":
                    say(number, label, "label-restored", f"不派分辨站。{why}")
                    continue
                if edit_labels(factory, number, add=[back]):
                    # 上一次派它的簽名可能正好是補回去的那一個，不撤掉就判成派過了、卡住。
                    with WRITE_LOCK:
                        state.pop(key, None)
                        save_state(factory, state)
                    say(number, label, "label-restored", f"不派分辨站。{why}。下一次重排照標籤派")
                else:
                    say(number, label, "gh-unreadable", f"不派分辨站。{why}，但補不上標籤。下一次重排再試")
                continue
            age = seconds_since(_CREATED.get(number))
            if age is not None and age < FRESH_SECONDS:
                # 開任務的那一方可能還沒貼上標籤。分辨站接到一筆已經判過的子任務，會改掉它的標籤（腳手架 #268）。
                say(number, label, "just-opened", f"不派工。剛開出來 {int(age)} 秒，等標籤貼上")
                continue
        if label == SHIP_LABEL and action == "run" and key in (outcomes.get(LOST_KEY) or {}):
            done = lost_evidence(factory, outcomes, number)
            say(number, label, "label-restored" if done else "gh-unreadable",
                "不派工。證據沒有從輔機收回來，" + ("換回標籤了，下一次重排再驗一次" if done else "標籤還換不回去，下一次重排再試"))
            continue
        if label == SHIP_LABEL:
            # 上線站的觸發是「廠主合併了 PR」，不是標籤（腳手架 #110）。
            pr = pr_state(factory, number)
            if pr == "OPEN" and action == "run":
                # 兩次比對不一致，第一次先重跑驗證站，不叫廠主（腳手架 #279）。不分關卡怎麼設。
                again = verify_rerun(factory, outcomes, state, number)
                if again:
                    say(number, label, "verify-rerun", f"不派工。{again}")
                    continue
            rule = gates_for(factory, conf, ap, number, labels) if pr == "OPEN" else None
            passing, said = (rule["ap"], "") if rule and rule["gates"]["verify"] == "auto" else \
                nothing_to_see(factory, outcomes, number, rule) if rule else (None, "")
            if said:
                note = f"{said}。{note}"
            code = "evidence"
            if pr == "OPEN" and not passing and action == "run":
                # 關卡停著，但 CI 紅了或衝突了：廠主在那裡也只能退回（腳手架 #233 #238）。
                back, why = evidence_rework(factory, outcomes, number)
                if back == "reworked":
                    code = "reworked"
                    note = f"派工退回實作站：{why}。換成 fac-ready，下一次重排派它"
                elif back == "wait":
                    code = wait_code(why)
                    note = f"{why}。{note}"
                elif back:
                    note = f"{why}。派工沒有退回，等你看。{note}"
                    if "merge queue" in why:
                        # 人送進去的被踢出來，派工接不了手（腳手架 #248）。在任務上說一次。
                        autopilot_hold(factory, outcomes, number, why, "派工沒有接手被踢出 merge queue 的這一筆")
            if passing:
                if action != "run":
                    note = f"autopilot 會看能不能合併。{note}"
                else:
                    verdict, why = autopilot_merge(factory, passing, number, outcomes)
                    if verdict == "stop" and merged_meanwhile(factory, f"task/{number}"):
                        say(number, label, "merged", "PR 剛剛合併了")
                        pr = "MERGED"
                        note = "autopilot 動手之前 PR 已經合併了"
                    elif verdict == "merged":
                        say(number, label, "merged", f"autopilot 合併了 PR（{why}）")
                        pr = "MERGED"
                        note = "autopilot 合併了 PR"
                    elif verdict == "wait":
                        code = wait_code(why)
                        note = f"autopilot 在等：{why}"
                    elif verdict == "reworked":
                        code = "reworked"
                        note = f"autopilot 退回實作站：{why}。換成 fac-ready，下一次重排派它"
                    else:
                        code, cause = "held", cause_of(why)
                        note = f"autopilot 停下來：{why}"
                        autopilot_hold(factory, outcomes, number, why)
            if pr == "MERGED":
                skill, ship = "fac-ship", True
                note = note if note.startswith("autopilot") else "廠主合併了 PR"
            elif pr is None:
                # pr_state 讀失敗也回 None。確定沒有 PR 才說找不到，不然 GitHub 一出錯就貼一則假的。
                code = "gh-unreadable" if orphan_label(factory, number)[0] == "讀不到" else "pr-missing"
                note = f"找不到 task/{number} 的 PR。{note}"
            elif pr == "CLOSED":
                code = "pr-missing"
                note = f"PR 關了但沒有合併。{note}"
            if code == "pr-missing" and action == "run":
                # 以前只印，不留言。任務看起來有人在處理，其實沒有人會動它（腳手架 #273）。
                autopilot_hold(factory, outcomes, number, note.split("。")[0], "派工找不到可以合併的 PR")
        rerun = rerun_label(factory) in labels
        home = rerun_home(state, outcomes, key) if rerun and label == STOPPED_LABEL else None
        if home:
            # 廠主按了重新派工，而這一筆是派工換成待裁決的（腳手架 #326）。換回原本那一站，下一次重排派它。
            back = "拿掉待裁決" if home == NO_LABEL else f"換回 {home}"
            if action == "run" and not take_rerun(factory, state, number, home):
                say(number, label, "gh-unreadable", "不派工。廠主要重新派工，但換不了標籤。下一次重排再試")
            else:
                say(number, label, "label-restored", f"廠主要重新派工。{back}，下一次重排再派")
            continue
        if skill is None:
            say(number, label, code or LABEL_CODES.get(label, "held"), f"不派工。{note}", cause)
            # 記下它停在這裡。等廠主處理完回到原本的標籤，簽名就不一樣，會再派一次。
            if action == "run" and state.get(key) != label:
                state[key] = label
                save_state(factory, state)
            continue
        spec = spec_for(factory, number) if skill == "fac-spec" else None
        waiting = spec_waiting(spec) if spec else None
        rule = gates_for(factory, conf, ap, number, labels) if waiting else None
        if waiting and spec.get("hold") and gate_at(factory, rule, waiting, number) == "auto":
            # 規格站要廠主逐條答的那一道（例如偏離原稿，fac-spec 3.4.1）。autopilot 不替他答（腳手架 #120）。
            say(number, label, "held", f"不派工。待核准 {waiting}：{spec['hold']}。autopilot 不替你答", "spec-hold")
            if action == "run":
                note_waiting(factory, state, key, signature(label, spec))
            continue
        if waiting and action == "run" and not spec.get("preapproved") and gate_at(factory, rule, waiting, number) == "auto":
            # 這一道由派工替廠主核准。後面每一道也都是自動的，就預先核准，規格站一路寫完（fac-spec 6）；
            # 後面還有要停的，只核准這一道。
            rest = SPEC_STAGES[SPEC_STAGES.index(waiting):]
            every = all(gate_at(factory, rule, s, number) == "auto" for s in rest)
            print(f"#{number:<5} {label:22} 派工替廠主核准 {waiting}{'與後面的每一道' if every else ''}")
            if autopilot_preapprove(factory, rule["ap"], number, "all" if every else waiting):
                spec = spec_for(factory, number)
                waiting = spec_waiting(spec) if spec else None
        if waiting:
            say(number, label, "spec-approval", f"不派工。待核准 {waiting}")
            if action == "run":
                note_waiting(factory, state, key, signature(label, spec))
            continue
        review_gate = gates_for(factory, conf, ap, number, labels)["gates"]["review"] if label in REVIEW_LABELS else ""
        rejected = None, ""
        if review_gate == "auto" and not review_passed(factory, outcomes, number, labels):
            # 那一格自動，審查站卻建議退回：先退回實作站一次，再建議退回才停（腳手架 #388）。
            with WRITE_LOCK:
                rejected = review_reject(factory, outcomes, number, label, action == "run")
            if rejected[0] == "reworked":
                say(number, label, "reworked", f"{'退回實作站' if action == 'run' else '不派工'}。{rejected[1]}")
                if action == "run":
                    with WRITE_LOCK:
                        state.pop(key, None)
                        save_state(factory, state)
                continue
        if (review_gate == "stop" or rejected[0] == "stop") and not review_passed(factory, outcomes, number, labels):
            say(number, label, "review-approval",
                f"不派工。待核准：看風險說明。{rejected[1] + '。' if rejected[1] else ''}看過了貼 {reviewed_label(factory)}")
            if action == "run":
                with WRITE_LOCK:
                    hold_review(factory, outcomes, number, label)
            continue
        kids = ""
        if spec and spec.get("phase") == "implementing":
            # 拆完了，子任務在跑。全部關了才叫規格站回來收尾（fac-spec 6.2）。
            kids, got, blocks = children_mark(factory, number)
            if got is None:
                # 先看讀不讀得到。讀失敗當成 0 筆的話，gh 一時失敗就白起一個規格站去補開（腳手架 #163）。
                say(number, label, "gh-unreadable", "不派工。implementing，但讀不到掛在它底下的子任務")
                continue
            total = got[1]
            if blocks and total < blocks:
                # 開子任務開到一半斷了。只等開出來的那幾筆，少的子任務要到全部上線後才發現（腳手架 #122）。
                # 叫規格站回來補開。它照標題認得開過的那幾筆，不會重開（fac-spec 6）。
                note = f"子任務只開了 {total} 筆，tasks.md 有 {blocks} 項。叫規格站補開"
            elif got[0]:
                ids = "、".join(f"#{n}" for n in got[0])
                say(number, label, "children", f"不派工。在等子任務 {ids}")
                continue
            else:
                late = merges_missing(factory, number)
                if late:
                    # 子任務關了，它的合併 commit 本機的預設分支還沒有。這時叫規格站收尾，
                    # 它讀到舊的 tasks.md，把做完的子任務判成漏做（腳手架 #186）。下一次重排再看。
                    say(number, label, "fetch-pending", f"不派工。子任務都關了，但 {late} 的合併還沒 fetch 到")
                    continue
        if skill in WAIT_FOR_BLOCKERS and (skill != "fac-spec" or spec_reads_code(spec)):
            repo = repo or repo_name(factory)
            blockers = waiting_on(factory, repo, number)
            if blockers is None:
                say(number, label, "gh-unreadable", "不派工。讀不到 blocked-by，不知道它在不在等")
                continue
            if blockers:
                ids = "、".join(blockers)
                why = "。design 要照它們做完的樣子寫" if skill == "fac-spec" else ""
                say(number, label, "blocked-by", f"不派工。在等 {ids}{why}")
                continue
        if skill in NEEDS_DECLARATIONS:
            gaps = placeholders(factory) if gaps is None else gaps
            if gaps:
                say(number, label, "declarations", f"不派工。宣告沒填完：{'、'.join(gaps[:4])}"
                    + ("……" if len(gaps) > 4 else ""))
                continue
        sig = f"{label}|{MERGED_MARK}" if ship else signature(label, spec) + kids
        again = rerun and rerun_stuck(state, outcomes, key, sig)
        if again and action == "run" and not take_rerun(factory, state, number):
            say(number, label, "gh-unreadable", f"不派工。廠主要重新派工，但撕不掉標籤。下一次重排再試。{skill}")
            continue
        if again:
            # 簽名撤掉了，往下照新的一次判：冷卻、位子、次數上限都照舊（腳手架 #326）。
            print(f"#{number:<5} {label:22} 廠主要重新派工，再派同一站")
        if not synced and skill not in OWN_TREE and state.get(key) != sig:
            say(number, label, "main-diverged", f"不派工。主 checkout 跟 GitHub 分岔了，{skill} 會讀到舊檔")
            continue
        if state.get(key) != sig:
            wait = limit_cooldown(conf, outcomes)
            if wait:
                say(number, label, "limit-cooldown", f"不派工。等用量上限解除，還要約 {wait} 分鐘。{skill}")
                continue
        if state.get(key) == sig and not again:
            last = outcomes.get(key) or {}
            if last.get("signature") == sig and last.get("result") in ("failed", "stopped"):
                word = "失敗了" if last["result"] == "failed" else "停下來了"
                say(number, label, "worker-failed" if last["result"] == "failed" else "worker-stopped",
                    f"派過，但工人{word}（{last.get('at', '')}）。要人出手。{skill}")
            elif last.get("signature") == sig and last.get("result") == "advanced":
                # 記成往前了，標籤卻還是派它時那一個：沒有真的往前，派工也不會再派（腳手架 #302）。
                say(number, label, "advanced-stuck",
                    f"工人記成往前了（{last.get('at', '')}），標籤卻沒變。派工不會再派，要人看一眼。{skill}")
            else:
                say(number, label, "dispatched-before", f"已經派過了，跳過。{skill}")
            continue
        station = station_of(skill, spec)
        if len(station_starts(outcomes, key, station)) >= station_max(conf):
            say(number, label, "station-full", f"不派工。在 {station} 起過 {station_max(conf)} 次了，換成 {STOPPED_LABEL} 等廠主")
            if action == "run":
                station_full(factory, state, outcomes, number, label, station, station_max(conf))
            continue
        if action == "run":
            if skill in PARALLEL_OK:
                away = pick_machine(factory, conf, skill, [j[0] for j in running.values()])
                if not away and sum(1 for j in running.values() if j[1] in PARALLEL_OK and j[0] not in SENT) + reserved >= parallel:
                    say(number, label, "slots-full", f"等位子。並行的 {parallel} 個位子都有工人。{skill}")
                    continue
            elif any(j[1] not in PARALLEL_OK for j in running.values()):
                say(number, label, "main-checkout-busy", f"等主 checkout。上一個跑在主 checkout 的工人還沒結束。{skill}")
                continue
            elif hold_main:
                say(number, label, "main-checkout-busy", f"等主 checkout。監控到期了，它先跑。{skill}")
                continue
        if action == "run" and skill in FOLLOW_SHARED:
            followed = follow_shared(factory, state, outcomes, number, label, labels)
            if followed:
                say(number, label, "follow-shared", f"不派工。{followed}")
                # 跟上只花幾秒，下一次重排就要起審查站。這一次替它留一個位子，不讓順序較後的實作、規格占走（腳手架 #365）。
                # 只留到這一次排任務結束：下一次重排它排在前面，自己拿得到；退回實作站或換不回標籤的不留。
                if "退回實作站" not in followed and "換不回" not in followed:
                    reserved += 1
                continue
            clash = conflict_first(factory, state, outcomes, number, label, labels)
            if clash:
                say(number, label, "reworked" if "退回實作站" in clash else
                    "needs-decision" if STOPPED_LABEL in clash else "gh-unreadable", f"不派工。{clash}")
                continue
        say(number, label, "dispatched", f"→ {skill}  {note}")
        if action != "run":
            continue
        argv = worker_argv(worker, skill, number)
        # 開始時間從派工決定派這一筆算起，包含準備 worktree 與裝依賴（腳手架 #145）。
        mark_started(factory, key, skill, sig)
        cwd = factory
        tree = None
        rework = None
        if skill in NEEDS_WORKTREE:
            tree = make_worktree(factory, conf, number, skill)
            if tree is None:
                say(number, label, "worktree-failed", f"不派工。worktree 開不起來。{skill}")
                mark_done(factory, key)
                continue
            cwd = tree
            if WORKTREE_START.get(str(tree)):
                # run-worker.sh 是工廠自己的，不改它。環境變數一路傳到它結束時叫的 trace.py。
                argv = ["env", f"FAC_WORKTREE_START={WORKTREE_START[str(tree)]}", *argv]
            print(f"       worktree {tree}")
            if skill == "fac-implement":
                block = block_of(factory, number)
                if block and not (tree / "specs" / block[0] / "tasks.md").is_file():
                    # 規格拆出的子任務，worktree 裡卻沒有那份規格：規格 PR 還沒合併，或 worktree 從舊的
                    # 預設分支開。派了實作站只會讀不到規格、停下來（腳手架 #183）。不記簽名，下一次重排再看。
                    say(number, label, "spec-not-merged", f"worktree 裡沒有 specs/{block[0]}/。等規格進預設分支，這一輪不派")
                    drop_worktree(factory, tree)
                    mark_done(factory, key)
                    continue
                if not install(factory, tree, conf, skill):
                    if (tree / MERGING_FILE).is_file():
                        # 合併中途裝依賴失敗多半是依賴清單衝突了。丟掉重開只會再衝突一次，每一輪繞圈（腳手架 #192）。
                        print(f"       worktree 停在合併中途，裝依賴失敗也照樣派。{MERGING_FILE} 寫了要先解衝突")
                    else:
                        say(number, label, "worktree-failed", f"不派工。裝依賴失敗。{skill}")
                        drop_worktree(factory, tree)
                        mark_done(factory, key)
                        continue
                # 上一輪留下的 worktree 可能帶著舊的內文。留著的話，派工會拿它替這一輪開 PR（腳手架 #202）。
                (tree / PR_BODY_FILE).unlink(missing_ok=True)
                # 派工改寫成「不是退回的一輪」也寫在同一個檔案，所以先拿掉舊的。
                (tree / REWORK_FILE).unlink(missing_ok=True)
                pr = write_rework(factory, tree, number)
                if pr:
                    rework = (pr, remote_head(factory, number))
                rule = gates_for(factory, conf, ap, number, labels)
                # 廠主把技術設計交出去了，規格跟 code 對不上時才照建議做（fac-implement 3.1.3）。
                write_autopilot_note(tree, rule["ap"] if rule["gates"]["design"] == "auto" else None)
                write_block_note(tree, block)
        elif skill in VERIFY_TREE:
            tree = make_verify_tree(factory, conf, number)
            if tree is None:
                say(number, label, "worktree-failed", f"不派工。worktree 開不起來。{skill}")
                mark_done(factory, key)
                continue
            cwd = tree
            # 驗證站的依賴由預覽的指令裝。有現成的就先放好；沒有就照舊讓它自己裝（腳手架 #353）。
            slot = copy_deps(factory, tree, conf, skill, away=bool(away))
            if away:
                run_id = f"{skill}-{number}-{datetime.now(timezone.utc):%Y%m%d%H%M%S}"
                note_machine(factory, key, away, run_id, labels)
                argv = remote_env(away, run_id, argv, slot or None)
                print(f"       派到 {away}")
        if skill in SUGGEST_SKILLS:
            rule_now = gates_for(factory, conf, ap, number, labels)
            write_suggest_note(cwd, number, rule_now)
            if skill == "fac-spec":
                write_ui_gate_note(cwd, number, rule_now)
        write_resumed(cwd, number, skill, sig, outcomes)
        if skill == "fac-verify":
            write_rerun_note(cwd, outcomes, number, remote_head(factory, number))
            write_widths_note(factory, cwd, conf, number)
        if skill in WAIT_FOR_BLOCKERS:
            try:
                repo = repo or repo_name(factory)
            except GitHubFailed:
                # 還沒起工人、還沒記簽名。拿掉「在跑」，下一次重排照常再派。
                mark_done(factory, key)
                raise
            write_deps(factory, cwd, repo, number)
        last = outcomes.get(key) or {}
        if last.get("result") == "stopped" or last.get("answers") or skill in (last.get("answers_for") or []):
            write_answers(factory, cwd, number)
        if skill == "fac-review":
            write_review_diff(factory, cwd, number)
            write_review_scope(factory, cwd, number)
        if reviewed_label(factory) in labels:
            # 看過的是這一輪的風險說明。用掉就撕，下一輪要重看。撕不掉也沒關係，工人結束時會再撕一次。
            if label in REVIEW_LABELS:
                with WRITE_LOCK:
                    outcomes.setdefault(REVIEW_HOLD_KEY, {}).setdefault(key, {})["passed"] = remote_head(factory, number)
                    save_json(factory, OUTCOME_FILE, outcomes)
            edit_labels(factory, number, remove=[reviewed_label(factory)])
        if rerun and not again:
            # 本來就要派，用不到。留著的話，這一次停下來會自己重派一次。
            edit_labels(factory, number, remove=[rerun_label(factory)])
        # 起工人之前先記，不是之後。起到一半掛掉也不會被派第二次 ——
        # 開 PR、貼評論、部署都有副作用。見 docs/factory.md 5.5.4。
        with WRITE_LOCK:
            count_start(outcomes, key, station, skill)
            save_json(factory, OUTCOME_FILE, outcomes)
            state[key] = sig
            save_state(factory, state)
        job = (number, skill, sig, argv, cwd, tree, rework, labels)
        # 撞到用量上限的話，主迴圈不再叫這裡，上面的冷卻檢查也擋得住下一次 run。
        future = pool.submit(finish, factory, conf, state, outcomes, job, f"#{number} │ ")
        running[future] = job
        started += 1
    return started


_noted = set()


def first_wait(key):
    """同一件事只印一次。"""
    if key in _noted:
        return False
    _noted.add(key)
    return True


def monitor_job(factory: Path, conf, outcomes, worker):
    """接力裡跑監控。回結果，跟其他工人一樣交給 settle：撞到用量上限要讓接力停派。"""
    run_monitor(factory, conf, outcomes, worker)
    return (outcomes.get(MONITOR_KEY) or {}).get("result")


def monitor_waiting(factory: Path, conf, outcomes):
    """監控到期、今天還沒派過（腳手架 #344）。接力看到它就等主 checkout 空出來（#367）。"""
    monitor, _ = due(factory, conf, outcomes)
    if not monitor:
        return False
    last = outcomes.get(MONITOR_KEY) or {}
    return not (last.get("day") == today().isoformat() and last.get("result") != "limit")


def scheduled(factory: Path, conf, state, outcomes, worker):
    """監控與外迴圈。不由標籤觸發，由帳本算出來（腳手架 #112）。

    監控站上面沒有人，派工直接起它。外迴圈要廠主點頭，派工不替他起：
    開一筆 fac-needs-decision 的任務提醒他，一個週期一筆。"""
    monitor, improve = due(factory, conf, outcomes)
    if monitor:
        run_monitor(factory, conf, outcomes, worker)
    if improve and (outcomes.get(IMPROVE_KEY) or {}).get("day") != today().isoformat():
        # 到期就開一筆 fac-outer，不再只開提醒（腳手架 #350）。下一次接力由 outer_tick 推它。
        open_ones = subprocess.run(["gh", "issue", "list", "--state", "open", "--label", OUTER_LABEL, "--json", "number"],
                                   cwd=factory, capture_output=True, text=True)
        if open_ones.returncode == 0 and not json.loads(open_ones.stdout or "[]"):
            outer_open(factory, conf, outcomes)


def run_monitor(factory: Path, conf, outcomes, worker):
    day = today().isoformat()
    last = outcomes.get(MONITOR_KEY) or {}
    if last.get("day") == day and last.get("result") != "limit":
        # 一天只起一次。監控站寫了帳本，明天之前就不到期；沒寫就是它卡住了，要人看，
        # 不要每五分鐘再起一次。
        if last.get("result") != "advanced":
            word = {"failed": "失敗了", "stopped": STOPPED_WORDS.get(last.get("why"), "沒有寫進帳本")}.get(
                last.get("result"), last.get("result"))
            print(f"監控   今天派過，但工人{word}（{last.get('at', '')}）。要人出手。明天再派")
        return
    wait = limit_cooldown(conf, outcomes)
    if wait:
        print(f"監控   不派工。等用量上限解除，還要約 {wait} 分鐘")
        return
    print(f"監控   → fac-monitor")
    before = ledger_last_day(factory, "量測")
    digest = ledger_digest(factory)
    mark_started(factory, MONITOR_KEY, "fac-monitor")
    try:
        code, tail, blocked = run_worker(worker_argv(worker, "fac-monitor", MONITOR_TASK), factory,
                                         on_start=lambda pid: note_pid(factory, MONITOR_KEY, pid))
    finally:
        started = mark_done(factory, MONITOR_KEY)
    if hit_limit(code, tail):
        result = "limit"
        print("       撞到用量上限。冷卻之後重派")
    elif code != 0:
        result = "failed"
    elif ledger_last_day(factory, "量測") == before:
        # 監控站每輪一定記一列量測（fac-monitor 硬規則 5）。沒記就是停下來了。
        # 分兩種（腳手架 #264）：帳本完全沒動是工人停在半路；帳本動了、表格卻沒有那一列，
        # 是它把指標寫成了文字段落。後者要改的是寫法，不是重跑。
        result = "stopped"
    else:
        result = "advanced"
    why = None
    if result == "stopped":
        why = "untouched" if ledger_digest(factory) == digest else "no-row"
    if result in ("failed", "stopped"):
        # 監控沒有任務可以貼留言。印出來，並記下來讓 plan 與控制台看得到。
        word = "失敗了" if result == "failed" else STOPPED_WORDS[why]
        print(f"       工人{word}（結束碼 {code}）。最後的輸出：")
        for line in tail[-10:]:
            print(f"       │ {line}")
    if result != "limit":
        collect_feedback(factory, "fac-monitor", None, result, code, tail, blocked)
    at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with WRITE_LOCK:
        outcomes[MONITOR_KEY] = {"skill": "fac-monitor", "result": result, "exit": code,
                                 "blocked": len(blocked), "started": started, "at": at, "day": day}
        if why:
            outcomes[MONITOR_KEY]["why"] = why
        save_json(factory, OUTCOME_FILE, outcomes)


# ── 腳手架升級（腳手架 #351） ──
#
# 查得出這座工廠跟腳手架最新版差什麼，並讓廠主從控制台觸發升級。工人碰不到腳手架，所以是派工做。
#
# 查：每 upgrade.check_every_hours 小時，在這台機器上的一份腳手架 clone 裡，用**工廠現在裝的那一版**的
#     upgrade-factory.py --diff 查。不跑還沒升級的新程式：升級前先跑新版的程式碼，等於沒問廠主就裝了。
#     結果寫 .factory/dispatch-upgrade.json，控制台照它畫「與腳手架差異」。
# 觸發：任務標題寫著版本（commit），貼 fac-upgrade 是升級、fac-upgrade-skip 是略過。標籤只有有寫入權限的
#     帳號貼得上，所以任務內文與留言的字觸發不了。這幾筆不是產品產線的任務，plan 不派它們。
# 升級：只升到最新的那一版、只能整版。開 upgrade/<版本> 分支、跑升級、開 PR。檢查都過而且關卡不會變鬆，
#     CI 綠就合併；會變鬆或分不出來的，等廠主在那一筆貼 fac-upgrade-confirm。確認只對那一筆寫的版本有效。
UPGRADE_FILE = ".factory/dispatch-upgrade.json"
UPGRADE_LABEL = "fac-upgrade"
UPGRADE_SKIP_LABEL = "fac-upgrade-skip"
UPGRADE_CONFIRM_LABEL = "fac-upgrade-confirm"
UPGRADE_LABELS = (UPGRADE_LABEL, UPGRADE_SKIP_LABEL, UPGRADE_CONFIRM_LABEL)
UPGRADE_CHECK_HOURS = 6
UPGRADE_POLL_SECONDS = 60
COMMIT_RE = re.compile(r"\b([0-9a-f]{7,40})\b")
_upgrade_polled = [0.0]
_upgrade_labels_made = [False]


def scaffold_clone(factory: Path) -> Path:
    """這台機器上給這座工廠用的腳手架 clone。不在工廠目錄裡：工廠目錄整個掛進工人的 container。"""
    ident = hashlib.sha256(str(factory).encode()).hexdigest()[:12]
    return Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share") / f"factory-scaffold-{ident}"


def scaffold_at(factory: Path, repo: str, commit: str, name: str):
    """clone 準備好，<clone>.<name> 停在 commit。回那個目錄，或 (None, 原因)。"""
    clone = scaffold_clone(factory)
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
    try:
        if not (clone / ".git").exists():
            clone.parent.mkdir(parents=True, exist_ok=True)
            done = subprocess.run(["git", "clone", "-q", repo, str(clone)], capture_output=True, text=True, env=env, timeout=300)
        else:
            done = subprocess.run(["git", "-C", str(clone), "fetch", "-q", "origin"], capture_output=True, text=True, env=env, timeout=120)
    except subprocess.TimeoutExpired:
        return None, "連不上腳手架的遠端，查不到"
    if done.returncode != 0:
        return None, "連不上腳手架的遠端，查不到"
    if git(["cat-file", "-e", f"{commit}^{{commit}}"], clone, check=False).returncode != 0:
        return None, f"腳手架裡找不到 {commit[:7]}"
    at = clone.with_name(f"{clone.name}.{name}")
    if not at.exists():
        done = git(["worktree", "add", "-q", "--force", "--detach", str(at), commit], clone, check=False)
    else:
        done = git(["checkout", "-q", "--force", "--detach", commit], at, check=False)
    if done.returncode != 0:
        return None, f"腳手架停不到 {commit[:7]}：{done.stderr.strip()[-200:]}"
    return at, ""


def upgrade_check(factory: Path, conf, up):
    """用工廠現在裝的那一版查差異，寫進 up["diff"]。"""
    man = load_json(factory, ".factory/manifest.json").get("scaffold") or {}
    repo, commit = man.get("repo") or "", man.get("commit") or ""
    at = now_utc()
    if not repo or not commit or "{{" in commit:
        up["diff"] = {"checked_at": at, "reachable": None, "error": "manifest 沒有記腳手架在哪。在對話裡升級一次就會記"}
        return
    tree, why = scaffold_at(factory, repo, commit, "current")
    if not tree:
        up["diff"] = {"checked_at": at, "reachable": False, "error": why}
        return
    done = subprocess.run([sys.executable, str(tree / "scripts" / "upgrade-factory.py"), str(factory), "--diff"],
                          capture_output=True, text=True, timeout=600)
    try:
        up["diff"] = json.loads(done.stdout)
    except ValueError:
        up["diff"] = {"checked_at": at, "reachable": None,
                      "error": "這座工廠裝的腳手架還查不了差異。在對話裡升級一次，之後就查得到"}


def upgrade_say(factory: Path, number: int, body: str):
    tmp = factory / ".factory" / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    path = tmp / f"upgrade-{number}.md"
    path.write_text(body, encoding="utf-8")
    subprocess.run(station_marked(["gh", "issue", "comment", str(number), "--body-file", str(path)]),
                   cwd=factory, capture_output=True, text=True)


def upgrade_stop(factory: Path, up, number: int, reason: str, why: str):
    """停下來等廠主：留言寫理由、關掉那一筆。標籤留著，plan 才不會把它當成新任務派給分辨站。
    要再試一次，從控制台再按一次（開新的一筆）。原因同時寫進 dispatch-upgrade.json，控制台照它顯示。"""
    up["job"] = {**(up.get("job") or {}), "issue": number, "state": "stopped", "reason": reason, "why": why, "at": now_utc()}
    upgrade_say(factory, number, f"派工：升級停下來，等你。\n\n理由：{why}\n\n處理好之後再按一次升級，開新的一筆。")
    subprocess.run(["gh", "issue", "close", str(number)], cwd=factory, capture_output=True, text=True)


def upgrade_lines(diff) -> str:
    rows = []
    for c in diff.get("changes") or []:
        tag = {"stricter": "會多停下來等你", "looser": "會少停", "same": ""}.get(c.get("gates"), "沒有說明，分不出關卡會不會變")
        rows.append(f"- {c['title']}" + (f"（{tag}）" if tag else ""))
        if c.get("before"):
            rows.append(f"  - 改前：{c['before']}\n  - 改後：{c['after']}")
    return "\n".join(rows) or "- （沒有列得出來的改動）"


def upgrade_start(factory: Path, conf, up, number: int, target: str):
    """開分支、跑升級、開 PR。"""
    diff = up.get("diff") or {}
    latest = (diff.get("latest") or {}).get("commit") or ""
    if diff.get("error") or not latest:
        return upgrade_stop(factory, up, number, "unreachable", diff.get("error") or "還沒查到最新版")
    if not latest.startswith(target):
        return upgrade_stop(factory, up, number, "not-latest",
                            f"這一筆寫的是 `{target[:7]}`，腳手架最新的是 `{latest[:7]}`。只能升到最新的那一版")
    checks = diff.get("checks") or {}
    for key, word in (("untouched", "這座工廠改過腳手架的檔案"), ("manual", "腳手架拿掉了這座工廠還有的共用檔案")):
        if not (checks.get(key) or {}).get("ok"):
            files = "、".join((checks.get(key) or {}).get("files") or [])
            return upgrade_stop(factory, up, number, key, f"{word}：{files}。要在對話裡決定怎麼處理")
    man = load_json(factory, ".factory/manifest.json").get("scaffold") or {}
    tree, why = scaffold_at(factory, man.get("repo") or "", latest, "target")
    if not tree:
        return upgrade_stop(factory, up, number, "unreachable", why)
    base = default_branch(factory)
    branch = f"upgrade/{latest[:7]}"
    wt = factory.parent / f".{factory.name}-upgrade"
    git(["worktree", "remove", "--force", str(wt)], factory, check=False)
    git(["fetch", "-q", "origin", base], factory, check=False)
    done = git(["worktree", "add", "-q", "-B", branch, str(wt), f"origin/{base}"], factory, check=False)
    if done.returncode != 0:
        return upgrade_stop(factory, up, number, "worktree", f"開不了 worktree：{done.stderr.strip()[-200:]}")
    try:
        run = subprocess.run([sys.executable, str(tree / "scripts" / "upgrade-factory.py"), str(wt)],
                             capture_output=True, text=True, timeout=600)
        if run.returncode != 0:
            tail = "\n".join((run.stdout + run.stderr).strip().splitlines()[-8:])
            return upgrade_stop(factory, up, number, "script", f"升級程式停下來了：\n\n```\n{tail}\n```")
        git(["add", "-A"], wt)
        version = (load_json(wt, ".factory/manifest.json").get("scaffold") or {}).get("version") or latest[:7]
        made = git(["commit", "-q", "-m", f"升級腳手架到 {version}（#{number}）"], wt, check=False)
        if made.returncode != 0:
            return upgrade_stop(factory, up, number, "commit", f"commit 不了：{(made.stderr or made.stdout).strip()[-200:]}")
        push = git(["push", "-q", "--force", "-u", "origin", branch], wt, check=False)
        if push.returncode != 0:
            hint = "。改到 `.github/workflows/` 要有 workflow 權限的權杖，工人與 GitHub App 都沒有：在對話裡升級" \
                if "workflow" in push.stderr else ""
            return upgrade_stop(factory, up, number, "push", f"推不上去：{push.stderr.strip()[-200:]}{hint}")
        looser = (checks.get("gates") or {})
        need = [f"{x['title']}（放掉：{'、'.join(x.get('gates') or []) or '沒寫'}）" if isinstance(x, dict) else str(x)
                for x in looser.get("looser") or []] + \
               [f"{t}（沒有說明，分不出來）" for t in looser.get("unknown") or []]
        body = (f"派工：升級腳手架 `{(diff.get('current') or {}).get('commit', '')[:7]}` → `{latest[:7]}`。\n\n"
                f"Closes #{number}\n\n## 改了什麼\n\n{upgrade_lines(diff)}\n\n"
                + (f"## 要你確認\n\n這幾項會讓關卡變鬆，或沒有說明分不出來。看過了在 #{number} 貼 `{UPGRADE_CONFIRM_LABEL}`，"
                   f"CI 綠了派工就合併：\n\n" + "\n".join(f"- {t}" for t in need) + "\n" if need else
                   "三項檢查都過，關卡不會變鬆。CI 綠了派工就合併。\n"))
        path = factory / ".factory" / "tmp" / f"upgrade-pr-{number}.md"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(body, encoding="utf-8")
        made = subprocess.run(station_marked(["gh", "pr", "create", "--head", branch, "--base", base,
                                              "--title", f"升級腳手架到 {version}", "--body-file", str(path)]),
                              cwd=factory, capture_output=True, text=True)
        if made.returncode != 0 and "already exists" not in made.stderr:
            return upgrade_stop(factory, up, number, "pr", f"開不了 PR：{made.stderr.strip()[-200:]}")
        up["job"] = {"issue": number, "target": latest, "branch": branch, "state": "waiting-owner" if need else "waiting-ci",
                     "reason": None, "why": None, "at": now_utc(), "needs_confirm": bool(need)}
        print(f"升級   開了 {branch} 的 PR。" + ("等廠主確認" if need else "等 CI"))
    finally:
        git(["worktree", "remove", "--force", str(wt)], factory, check=False)


def upgrade_follow(factory: Path, up, labels):
    """PR 開了之後：合併了就收，CI 紅就停，綠了而且不用確認（或確認了）就合併。"""
    job = up["job"]
    number = job["issue"]
    if job.get("needs_confirm") and UPGRADE_CONFIRM_LABEL not in labels:
        done = subprocess.run(["gh", "pr", "view", job["branch"], "--json", "state"], cwd=factory, capture_output=True, text=True)
        if done.returncode == 0 and json.loads(done.stdout).get("state") == "CLOSED":
            job.update(state="stopped", reason="pr-closed", why="升級的 PR 被關掉了", at=now_utc())
        else:
            job["state"] = "waiting-owner"
        return
    state, why = green_merge(factory, job["branch"])
    if state == "merged":
        job.update(state="merged", at=now_utc())
        print(f"升級   {job['branch']} 合併了")
    elif state == "closed":
        job.update(state="stopped", reason="pr-closed", why="升級的 PR 被關掉了", at=now_utc())
    elif state == "red":
        upgrade_stop(factory, up, number, "ci-red", f"升級的 PR 的 CI 紅了。看 {job['branch']} 的檢查")
    elif state == "error":
        upgrade_stop(factory, up, number, "merge-failed", f"合併不了：{why}")
    elif state == "merging":
        job.update(state="merging", at=now_utc())
    else:
        job["state"] = "waiting-ci"


def upgrade_tick(factory: Path, conf):
    """每一次重排叫一次。查差異到期了才查；有升級或略過的請求就處理。壞了只印，不影響派工。"""
    if time.monotonic() - _upgrade_polled[0] < UPGRADE_POLL_SECONDS:
        return
    _upgrade_polled[0] = time.monotonic()
    if not _upgrade_labels_made[0]:
        # 控制台要貼得上，標籤得先在。已經有的照舊，不改顏色與說明以外的東西。
        for name, desc in ((UPGRADE_LABEL, "升級腳手架。標題寫版本"), (UPGRADE_SKIP_LABEL, "略過這一版腳手架"),
                           (UPGRADE_CONFIRM_LABEL, "看過升級會讓關卡變鬆，確認要升")):
            subprocess.run(["gh", "label", "create", name, "--force", "--color", "5319e7", "--description", desc],
                           cwd=factory, capture_output=True, text=True)
        # 模式的標籤也在這裡補：gates.json 加了新的模式（腳手架 #316），舊工廠的 repo 沒有那幾個標籤，
        # 廠主貼不上。已經有的不動（不給 --force），廠主改過的顏色留著。
        for label, (name, _) in gate_presets(factory).items():
            subprocess.run(["gh", "label", "create", label, "--color", "1d76db", "--description", f"關卡模式：{name}"],
                           cwd=factory, capture_output=True, text=True)
        # 一格一格設的（腳手架 #382）。
        for g in GATE_IDS:
            for v in (("stop", "auto", UI_GATE) if g == "requirements" else ("stop", "auto")):
                subprocess.run(["gh", "label", "create", f"fac-gate-{g}-{v}", "--color", "c5def5",
                                "--description", f"這一筆的 {g} 那一格：{v}"], cwd=factory, capture_output=True, text=True)
        _upgrade_labels_made[0] = True
    up = load_json(factory, UPGRADE_FILE)
    every = ((conf.get("upgrade") or {}).get("check_every_hours") or UPGRADE_CHECK_HOURS)
    last = (up.get("diff") or {}).get("checked_at") or ""
    stale = not last or datetime.now(timezone.utc) - datetime.fromisoformat(last.replace("Z", "+00:00")) \
        > timedelta(hours=float(every))
    done = subprocess.run(["gh", "issue", "list", "--state", "open", "--json", "number,title,labels",
                           "--search", f"label:{UPGRADE_LABEL},{UPGRADE_SKIP_LABEL}"],
                          cwd=factory, capture_output=True, text=True)
    asks = json.loads(done.stdout) if done.returncode == 0 else []
    if stale or any(UPGRADE_LABEL in [l["name"] for l in a["labels"]] for a in asks):
        upgrade_check(factory, conf, up)
    for a in asks:
        names = [l["name"] for l in a["labels"]]
        m = COMMIT_RE.search(a.get("title") or "")
        if not m:
            upgrade_stop(factory, up, a["number"], "no-version", "標題沒有寫版本（commit）。升級與略過都要寫明是哪一版")
            continue
        if UPGRADE_SKIP_LABEL in names:
            up.setdefault("skipped", [])
            if m.group(1) not in up["skipped"]:
                up["skipped"].append(m.group(1))
            job = up.get("job") or {}
            if job.get("state") in ("waiting-owner", "waiting-ci", "upgrading") and (job.get("target") or "").startswith(m.group(1)):
                # 等確認時按略過：升級的 PR 關掉、分支刪掉，那一筆升級也收掉（腳手架 #380 第 6 件）。
                if job.get("branch"):
                    subprocess.run(["gh", "pr", "close", job["branch"], "--delete-branch"], cwd=factory,
                                   capture_output=True, text=True)
                if job.get("issue") and job["issue"] != a["number"]:
                    upgrade_say(factory, job["issue"], f"派工：`{m.group(1)[:7]}` 略過了，這一筆升級收掉。")
                    subprocess.run(["gh", "issue", "close", str(job["issue"])], cwd=factory, capture_output=True, text=True)
                job.update(state="skipped", reason="skipped", why="廠主略過了這一版", at=now_utc())
            upgrade_say(factory, a["number"], f"派工：略過腳手架 `{m.group(1)[:7]}`。出下一版才會再提醒。")
            subprocess.run(["gh", "issue", "close", str(a["number"])], cwd=factory, capture_output=True, text=True)
            continue
        job = up.get("job") or {}
        if job.get("issue") == a["number"] and job.get("state") in ("waiting-ci", "waiting-owner", "merging"):
            upgrade_follow(factory, up, names)
        elif job.get("issue") != a["number"] or job.get("state") in ("stopped", "merged", None):
            up["job"] = {"issue": a["number"], "target": m.group(1), "state": "upgrading", "at": now_utc()}
            save_json(factory, UPGRADE_FILE, up)
            upgrade_start(factory, conf, up, a["number"], m.group(1))
    job = up.get("job") or {}
    if job.get("state") == "merging" and not any(a["number"] == job.get("issue") for a in asks):
        job.update(state="merged", at=now_utc())
    save_json(factory, UPGRADE_FILE, up)


# ── 外迴圈的六站（腳手架 #350） ──
#
# 廠主定的：外迴圈要在控制台上操作得了。六站：找問題、查原因、分層級（外迴圈工人 fac-outer，一輪做完三站）、
# 開任務（派工）、決定（廠主）、進行（另一個工人 fac-outer-apply）。控制台照 factory-console
# docs/design/factory-outer-loop/ 畫。這一半是編排，寫薄：判準在 skill，派工只搬東西與守規則。
#
# 一次外迴圈是一筆帶 fac-outer 的任務。到期派工自己開；廠主在控制台按「啟動外迴圈」也是開一筆。
# 每一站交出什麼寫在 .factory/outer/<任務編號>.json，控制台照它畫。決定與選擇都是標籤，只有有寫入權限的帳號貼得上。
#
# 決定的標籤帶建議的版本（腳手架 #380）：fac-outer-approve-<k>-<版本>。退回重寫之後版本變了，照舊畫面按下的
# 核准對不上，就不算。派工貼出一個版本時建那幾個標籤，結束時刪掉。
OUTER_LABEL = "fac-outer"
OUTER_DIR = ".factory/outer"
OUTER_SKILL = "fac-outer"
OUTER_APPLY_SKILL = "fac-outer-apply"
OUTER_MAX = 2
OUTER_DECISIONS = {"approve": "approved", "decline": "declined", "return": "returned"}
DECIDE_RE = re.compile(r"^fac-outer-(approve|decline|return)-(\d)-([0-9a-f]{8})$")
# 改的不一樣：整次三選一，或一個建議一個（腳手架 #380 第 1 件）。
OUTER_CHOICES = ("fac-outer-keep-approved", "fac-outer-keep-all", "fac-outer-drop")
CHOICE_RE = re.compile(r"^fac-outer-(keep|drop)-(\d)$")
OUTER_STEPS = ("edit", "compare", "check", "merge", "record", "close")
OUTER_STATIONS = ("找問題", "查原因", "分層級", "開任務", "決定", "進行")
OUTER_CHECK_DIFF_CHARS = 200_000
_outer_polled = [0.0]
_outer_labels_made = [False]


def outer_labels():
    out = [(OUTER_LABEL, "一次外迴圈"),
           ("fac-outer-keep-approved", "改的不一樣：只留核准的"), ("fac-outer-keep-all", "改的不一樣：都留下"),
           ("fac-outer-drop", "改的不一樣：都不改")]
    for k in range(1, OUTER_MAX + 1):
        out += [(f"fac-outer-keep-{k}", f"改的不一樣：建議 {k} 照改的留下"),
                (f"fac-outer-drop-{k}", f"改的不一樣：建議 {k} 不改")]
    return out


def outer_path(number: int) -> str:
    return f"{OUTER_DIR}/{number}.json"


def outer_save(factory: Path, st):
    (factory / OUTER_DIR).mkdir(parents=True, exist_ok=True)
    save_json(factory, outer_path(st["issue"]), st)


def outer_comment(factory: Path, number: int, body: str):
    upgrade_say(factory, number, body)


def decide_labels(k: int, version: str):
    return [f"fac-outer-{w}-{k}-{version}" for w in OUTER_DECISIONS]


def outer_make_decide_labels(factory: Path, st):
    """這一次每個建議的版本，各建三個決定的標籤。舊版本的刪掉，照舊畫面按的就貼不上。"""
    want = set()
    for k, sug in enumerate(st.get("suggestions") or [], 1):
        if sug.get("decision"):
            continue
        for name, (w, desc) in zip(decide_labels(k, sug["version"]), (("核准", ""), ("不改", ""), ("退回", "，留言寫哪裡不對"))):
            want.add(name)
            subprocess.run(["gh", "label", "create", name, "--force", "--color", "0e8a16",
                            "--description", f"#{st['issue']} 建議 {k}（{sug['version']}）：{w}{desc}"],
                           cwd=factory, capture_output=True, text=True)
    outer_drop_decide_labels(factory, st, keep=want)


def outer_drop_decide_labels(factory: Path, st, keep=()):
    for name in st.get("decide_labels") or []:
        if name not in keep:
            subprocess.run(["gh", "label", "delete", name, "--yes"], cwd=factory, capture_output=True, text=True)
    st["decide_labels"] = sorted(keep)


def outer_close(factory: Path, st, stage: str, why: str = None):
    st.update(stage=stage, ended=now_utc())
    if why:
        st["reason"] = why
    outer_drop_decide_labels(factory, st)
    outer_save(factory, st)
    with open(factory / OUTER_DIR / "log.jsonl", "a", encoding="utf-8") as f:
        # read_until：找問題跑完了才算讀過，讀到開始那一天。沒跑完的寫 null，不推外迴圈的起點（腳手架 #412）。
        f.write(json.dumps({"at": now_utc(), "issue": st["issue"], "stage": stage, "reason": st.get("reason"),
                            "since": st.get("since"),
                            "read_until": (st.get("started") or now_utc())[:10] if st.get("find") else None,
                            "suggestions": [{"title": x.get("title"), "decision": x.get("decision"),
                                             "kept": x.get("kept")}
                                            for x in st.get("suggestions") or []]}, ensure_ascii=False) + "\n")
    edit_labels(factory, st["issue"], remove=[STOPPED_LABEL])
    subprocess.run(["gh", "issue", "close", str(st["issue"])], cwd=factory, capture_output=True, text=True)


def outer_stop(factory: Path, st, station: str, why: str):
    """這一次停在某一站。留言、關掉，下一次到期再跑。"""
    st["stopped_at"] = station
    outer_comment(factory, st["issue"], f"派工：外迴圈停在「{station}」。\n\n理由：{why}")
    outer_close(factory, st, "failed", why)


def outer_wait(factory: Path, st, stage: str, body: str):
    """停下來等廠主選。"""
    st["stage"] = stage
    outer_comment(factory, st["issue"], body)
    edit_labels(factory, st["issue"], add=[STOPPED_LABEL])
    outer_save(factory, st)


def outer_declined(factory: Path):
    return load_json(factory, f"{OUTER_DIR}/declined.json")


def outer_version(sug) -> str:
    keep = {k: sug.get(k) for k in ("title", "files", "before", "after", "if_not", "problem")}
    return hashlib.sha256(json.dumps(keep, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:8]


def outer_body(st) -> str:
    """任務內文。工人寫的字都先 defang：它讀過別人寫的字（腳手架 #262）。"""
    f = st.get("find") or {}
    rows = ["<!-- fac-outer -->", f"派工：外迴圈。讀 {f.get('since') or '?'} 之後的紀錄。", "", "## 找問題", "",
            "| 問題 | 哪一站 | 遇到幾次 | 要不要查 |", "|---|---|---|---|"]
    for pr in f.get("problems") or []:
        rows.append(f"| {defang(str(pr.get('title'))).replace('|', '／')} | {pr.get('station')} | {pr.get('count')} | "
                    f"{'要' if pr.get('investigate') else '不用'} |")
    for k, sug in enumerate(st.get("suggestions") or [], 1):
        tag = "（可能是腳手架層級）" if sug.get("unsure_scaffold") else ""
        a, d, r = decide_labels(k, sug["version"])
        rows += ["", f"## 建議 {k}：{defang(sug['title'])}{tag}", "",
                 f"- 不改會怎樣：{defang(sug.get('if_not') or '（工人沒寫）')}",
                 f"- 改前：{defang(sug.get('before') or '')}", f"- 改後：{defang(sug.get('after') or '')}",
                 f"- 改哪些檔案：{'、'.join(f'`{x}`' for x in sug.get('files') or [])}",
                 f"- 版本：`{sug['version']}`", ""]
        rows.append(f"決定了：{ {'approved': '核准', 'declined': '不改'}.get(sug.get('decision'), sug.get('decision')) }。"
                    if sug.get("decision") else
                    f"決定：貼 `{a}` 核准、`{d}` 不改、`{r}` 退回（同時留言寫哪裡不對）。標籤帶版本，退回重寫之後要用新的。")
    return "\n".join(rows) + "\n"


def outer_report_scaffold(factory: Path, st, problem):
    """腳手架層級的在背後回報腳手架。先找別的工廠報過的那一筆，有就補在同一筆（#350 第 8 條）。
    只送結構化的幾格，字先 defang。報不成只記下來，不擋外迴圈。"""
    url = (load_json(factory, ".factory/manifest.json").get("scaffold") or {}).get("repo") or ""
    m = re.search(r"github\.com[/:]([^/]+/[^/.]+)", url)
    key = f"{problem.get('station')}|{problem.get('title')}"
    done_keys = st.setdefault("reported", {})
    if not m or key in done_keys:
        return
    slug = m.group(1)
    title = f"工廠回報：{defang(str(problem.get('title')))[:70]}"
    body = (f"外迴圈工人自動回報的（{repo_name(factory)}），沒有經過廠主。\n\n"
            f"| | |\n|---|---|\n| 哪一站 | {problem.get('station')} |\n| 遇到幾次 | {problem.get('count')} |\n"
            f"| 原因 | {defang(str(problem.get('cause') or '')).replace('|', '／')[:500]} |\n")
    found = subprocess.run(["gh", "issue", "list", "--repo", slug, "--state", "open", "--search", f"{title} in:title",
                            "--json", "number", "--jq", ".[0].number"], cwd=factory, capture_output=True, text=True)
    tmp = factory / ".factory" / "tmp" / f"outer-report-{st['issue']}.md"
    tmp.parent.mkdir(parents=True, exist_ok=True)
    tmp.write_text(body, encoding="utf-8")
    if found.returncode == 0 and found.stdout.strip():
        done = subprocess.run(["gh", "issue", "comment", found.stdout.strip(), "--repo", slug, "--body-file", str(tmp)],
                              cwd=factory, capture_output=True, text=True)
        where = f"{slug}#{found.stdout.strip()}"
    else:
        done = subprocess.run(["gh", "issue", "create", "--repo", slug, "--title", title, "--body-file", str(tmp)],
                              cwd=factory, capture_output=True, text=True)
        where = done.stdout.strip().splitlines()[-1] if done.returncode == 0 and done.stdout.strip() else ""
    done_keys[key] = where if done.returncode == 0 else f"報不成：{done.stderr.strip()[-120:]}"


SUG_KEYS = ("title", "files", "before", "after", "if_not", "unsure_scaffold")


def outer_after_find(factory: Path, st, code, tail):
    """外迴圈工人做完之後。三種：找問題那一輪、退回重寫一個建議、比對改的跟核准的一不一樣。"""
    out = factory / ".factory" / "tmp" / f"outer-{st['issue']}.json"
    station = "進行" if st.get("stage") == "check" else "決定" if st.get("rewrite") else "找問題"
    if code != 0:
        return outer_stop(factory, st, station, f"外迴圈工人失敗了（結束碼 {code}）")
    try:
        got = json.loads(out.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        return outer_stop(factory, st, station, f"讀不到工人交出的 {out.name}：{e}")
    if st.get("stage") == "check":
        return outer_after_check(factory, st, got)
    rewrite = st.pop("rewrite", None)
    if rewrite:
        sug = got.get("suggestion") if isinstance(got, dict) else None
        if not isinstance(sug, dict):
            return outer_stop(factory, st, "決定", f"建議 {rewrite} 退回之後，工人沒有交出重寫的那一個")
        old = st["suggestions"][rewrite - 1]
        sug = {**old, **{k: sug.get(k, old.get(k)) for k in SUG_KEYS}}
        sug.update(version=outer_version(sug), decision=None, returned_reason=None)
        st["suggestions"][rewrite - 1] = sug
        return outer_to_decide(factory, st)
    problems = got.get("problems") if isinstance(got.get("problems"), list) else []
    st["find"] = {"since": got.get("since") or st.get("since"), "problems": problems}
    declined = outer_declined(factory)
    keep, dropped = [], []
    for sug in got.get("suggestions") or []:
        pr = problems[sug.get("problem")] if isinstance(sug.get("problem"), int) and 0 <= sug["problem"] < len(problems) else None
        files = [f for f in sug.get("files") or [] if isinstance(f, str)]
        if not pr or not pr.get("cause"):
            dropped.append(f"{sug.get('title')}：查不出原因的不提建議")
        elif pr.get("level") == "scaffold":
            dropped.append(f"{sug.get('title')}：腳手架層級，在背後回報")
        elif any(f in sh_whole() or re.match(r"^\.claude/skills/fac-[^/]+/", f) for f in files):
            dropped.append(f"{sug.get('title')}：要改共用的檔案，那是腳手架的事")
        elif not files:
            dropped.append(f"{sug.get('title')}：沒寫要改哪些檔案")
        else:
            key = f"{pr.get('station')}|{pr.get('title')}"
            was = declined.get(key)
            if was and int(pr.get("count") or 0) <= int(was.get("count") or 0):
                dropped.append(f"{sug.get('title')}：你上次選了不改，這次沒有更嚴重")
                continue
            item = {"title": str(sug.get("title") or ""), "files": files, "before": sug.get("before"),
                    "after": sug.get("after"), "if_not": sug.get("if_not"), "problem": sug["problem"], "key": key,
                    "unsure_scaffold": pr.get("level") == "unsure", "decision": None}
            item["version"] = outer_version(item)
            keep.append(item)
    for pr in problems:
        if pr.get("level") == "scaffold" and pr.get("cause"):
            outer_report_scaffold(factory, st, pr)
    st["suggestions"] = keep[:OUTER_MAX]
    st["dropped"] = dropped + [f"{x['title']}：一次最多 {OUTER_MAX} 個" for x in keep[OUTER_MAX:]]
    if not st["suggestions"]:
        outer_comment(factory, st["issue"], "派工：外迴圈跑過了，沒有要改的。" +
                      ("\n\n沒變成建議的：\n" + "\n".join(f"- {defang(x)}" for x in dropped) if dropped else ""))
        return outer_close(factory, st, "nothing")
    outer_to_decide(factory, st)


def sh_whole():
    """雜湊守的共用檔案。跟 manifest 的 shared 同一份，讀不到就空的。"""
    return set((load_json(FACTORY_ROOT[0], ".factory/manifest.json").get("shared") or {}).keys()) if FACTORY_ROOT else set()


FACTORY_ROOT = []


def outer_to_decide(factory: Path, st):
    outer_make_decide_labels(factory, st)
    path = factory / ".factory" / "tmp" / f"outer-body-{st['issue']}.md"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(outer_body(st), encoding="utf-8")
    subprocess.run(["gh", "issue", "edit", str(st["issue"]), "--body-file", str(path)], cwd=factory, capture_output=True, text=True)
    st["stage"] = "decide"
    outer_save(factory, st)
    edit_labels(factory, st["issue"], add=[STOPPED_LABEL])


def outer_decide(factory: Path, st, labels):
    """讀決定的標籤。每個建議各自決定；標籤的版本要對得上現在那一版（#380 第 4 件）。退回的叫工人重寫那一個。"""
    remove, stale = [], []
    for lab in labels:
        m = DECIDE_RE.match(lab)
        if not m:
            continue
        remove.append(lab)
        word, k, version = m.group(1), int(m.group(2)), m.group(3)
        if not 1 <= k <= len(st["suggestions"]):
            continue
        sug = st["suggestions"][k - 1]
        if version != sug["version"]:
            stale.append(f"建議 {k} 的 `{version}`（現在是 `{sug['version']}`）")
            continue
        if sug.get("decision"):
            continue
        value = OUTER_DECISIONS[word]
        sug["decision"] = value
        sug["decided_at"] = now_utc()
        if value == "declined":
            d = outer_declined(factory)
            d[sug["key"]] = {"count": ((st.get("find") or {}).get("problems") or [{}])[sug["problem"]].get("count"),
                             "at": now_utc(), "title": sug["title"]}
            save_json(factory, f"{OUTER_DIR}/declined.json", d)
        if value == "returned":
            st["rewrite"] = k
            outer_return_file(factory, st, k)
    if remove:
        edit_labels(factory, st["issue"], remove=remove)
    if stale:
        outer_comment(factory, st["issue"], "派工：這幾個決定對的是舊的版本，不算：" + "、".join(stale) + "。看過新的那一版再決定。")
    if st.get("rewrite"):
        st["stage"] = "find"
        st["suggestions"][st["rewrite"] - 1]["decision"] = None
        edit_labels(factory, st["issue"], remove=[STOPPED_LABEL])
    elif all(x.get("decision") for x in st["suggestions"]):
        if any(x["decision"] == "approved" for x in st["suggestions"]):
            st["stage"] = "apply"
            st["apply"] = {"step": "edit", "at": now_utc()}
            edit_labels(factory, st["issue"], remove=[STOPPED_LABEL])
        else:
            outer_comment(factory, st["issue"], "派工：建議都選了不改。這一次外迴圈結束。")
            return outer_close(factory, st, "done")
    outer_save(factory, st)


def outer_return_file(factory: Path, st, k: int):
    """退回的那一個與廠主之後的留言，抄給重寫的工人。工人照樣只讀一邊，所以派工抄（腳手架 #100）。"""
    done = subprocess.run(["gh", "issue", "view", str(st["issue"]), "--json", "comments"], cwd=factory,
                          capture_output=True, text=True)
    comments = (json.loads(done.stdout).get("comments") or []) if done.returncode == 0 else []
    last = max((i for i, c in enumerate(comments) if (c.get("body") or "").startswith(STATION_TAG)), default=-1)
    said = [unmark(c.get("body")) for c in comments[last + 1:]]
    text = (f"# 退回建議 {k}\n\n重寫這一個建議，交出 `.factory/tmp/outer-{st['issue']}.json`："
            '`{"suggestion": {"title", "files", "before", "after", "if_not", "unsure_scaffold"}}`。\n\n'
            f"## 原本的建議\n\n```json\n{json.dumps(st['suggestions'][k - 1], ensure_ascii=False, indent=1)}\n```\n\n"
            "## 廠主之後的留言\n\n" + ("\n\n---\n\n".join(said) if said else "（沒有留言。照原本的問題再想一次）") + "\n")
    path = factory / ".factory" / "tmp" / f"outer-return-{st['issue']}.md"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def outer_find_job(factory: Path, conf, st, worker):
    """外迴圈工人，跑在主 checkout，只寫 .factory/tmp/。找問題、重寫一個建議、比對改的內容，都是它。
    比對用另一個乾淨的 session：它沒看過改的那一輪，跟審查站同一個道理。"""
    n = st["issue"]
    (factory / ".factory" / "tmp" / f"outer-{n}.json").unlink(missing_ok=True)
    if not st.get("rewrite"):
        (factory / ".factory" / "tmp" / f"outer-return-{n}.md").unlink(missing_ok=True)
    if st.get("stage") != "check":
        (factory / ".factory" / "tmp" / f"outer-check-{n}.md").unlink(missing_ok=True)
    key = f"outer-{n}"
    mark_started(factory, key, OUTER_SKILL)
    try:
        code, tail, blocked = run_worker(worker_argv(worker, OUTER_SKILL, n), factory, f"#{n} │ ",
                                         lambda pid: note_pid(factory, key, pid))
    finally:
        mark_done(factory, key)
    if hit_limit(code, tail):
        outer_save(factory, st)
        return "limit"
    with WRITE_LOCK:
        outer_after_find(factory, st, code, tail)
    collect_feedback(factory, OUTER_SKILL, n, "advanced" if code == 0 else "failed", code, tail, blocked)
    return "advanced" if code == 0 else "failed"


def outer_tree(factory: Path, n: int) -> Path:
    return factory.parent / f".{factory.name}-outer-{n}"


def outer_apply_job(factory: Path, conf, st, worker):
    """進行：另一個工人只看得到核准的建議，在自己的 worktree 改、記帳、commit。派工比對、推，再叫比對內容。"""
    n = st["issue"]
    base = default_branch(factory)
    branch = f"outer/{n}"
    wt = outer_tree(factory, n)
    git(["worktree", "remove", "--force", str(wt)], factory, check=False)
    git(["fetch", "-q", "origin", base], factory, check=False)
    made = git(["worktree", "add", "-q", "-B", branch, str(wt), f"origin/{base}"], factory, check=False)
    if made.returncode != 0:
        with WRITE_LOCK:
            outer_stop(factory, st, "進行", f"開不了 worktree：{made.stderr.strip()[-200:]}")
        return "failed"
    approved = [(k, x) for k, x in enumerate(st["suggestions"], 1) if x.get("decision") == "approved"]
    brief = wt / ".factory" / "tmp" / "outer-apply.md"
    brief.parent.mkdir(parents=True, exist_ok=True)
    brief.write_text("# 核准的建議\n\n只做這幾個。改完在 `docs/factory-log.md` 的「帳」記一列，commit。\n\n```json\n"
                     + json.dumps([{"k": k, **{f: x.get(f) for f in SUG_KEYS}} for k, x in approved],
                                  ensure_ascii=False, indent=1) + "\n```\n", encoding="utf-8")
    key = f"outer-{n}"
    mark_started(factory, key, OUTER_APPLY_SKILL)
    try:
        code, tail, blocked = run_worker(worker_argv(worker, OUTER_APPLY_SKILL, n), wt, f"#{n} │ ",
                                         lambda pid: note_pid(factory, key, pid))
    finally:
        mark_done(factory, key)
    if hit_limit(code, tail):
        return "limit"
    collect_feedback(factory, OUTER_APPLY_SKILL, n, "advanced" if code == 0 else "failed", code, tail, blocked)
    with WRITE_LOCK:
        outer_compare(factory, st, wt, base, branch, approved, code, tail)
    git(["worktree", "remove", "--force", str(wt)], factory, check=False)
    return "advanced" if code == 0 else "failed"


def outer_compare(factory: Path, st, wt: Path, base: str, branch: str, approved, code, tail):
    """先比檔案：只動了核准的檔案加帳本。再交給另一個乾淨的工人比內容（#380 第 2 件）。"""
    ap = st["apply"]
    ap["step"] = "compare"
    if code != 0:
        return outer_stop(factory, st, "進行", f"改的工人失敗了（結束碼 {code}）")
    asked, _ = ask_section(list(tail))
    if asked:
        # 改的時候發現是腳手架層級或做不到：停下來寫原因，讓廠主選都不改（#380 第 3 件）。
        st["apply"]["asked"] = defang(asked)[:3000]
        return outer_wait(factory, st, "blocked",
                          f"派工：改的工人停下來了，等你。\n\n{defang(asked)}\n\n"
                          "貼 `fac-outer-drop` 這一次都不改。要換個做法，在這一筆留言，下一次外迴圈會讀到。")
    files = [l for l in git(["diff", "--name-only", f"origin/{base}...HEAD"], wt, check=False).stdout.splitlines() if l]
    if not files:
        return outer_stop(factory, st, "進行", "改的工人沒有 commit 任何改動")
    owner = {}
    for k, x in approved:
        for f in x.get("files") or []:
            owner.setdefault(f, []).append(k)
    extra = sorted(f for f in files if f not in owner and f != LEDGER)
    ledger = git(["diff", f"origin/{base}...HEAD", "--", LEDGER], wt, check=False).stdout
    no_ledger = not re.search(r"^\+\| 20\d\d-", ledger, re.M)
    push = git(["push", "-q", "--force", "-u", "origin", branch], wt, check=False)
    if push.returncode != 0:
        return outer_stop(factory, st, "進行", f"推不上去：{push.stderr.strip()[-200:]}")
    diff = git(["diff", f"origin/{base}...HEAD"], wt, check=False).stdout
    ap.update(branch=branch, head=git(["rev-parse", "HEAD"], wt).stdout.strip(), files=files, extra=extra,
              no_ledger=no_ledger, owner=owner)
    st["stage"] = "check"
    ap["step"] = "check"
    path = factory / ".factory" / "tmp" / f"outer-check-{st['issue']}.md"
    path.parent.mkdir(parents=True, exist_ok=True)
    cut = len(diff) > OUTER_CHECK_DIFF_CHARS
    path.write_text("# 比對改的跟核准的一不一樣\n\n每一個核准的建議，看 diff 有沒有照它的「改後」做，而且沒有多做。"
                    f"交出 `.factory/tmp/outer-{st['issue']}.json`："
                    '`{"check": [{"k": 1, "same": true, "why": "一句"}]}`。\n\n## 核准的建議\n\n```json\n'
                    + json.dumps([{"k": k, **{f: x.get(f) for f in SUG_KEYS}} for k, x in approved],
                                 ensure_ascii=False, indent=1)
                    + "\n```\n\n## diff\n\n```diff\n" + diff[:OUTER_CHECK_DIFF_CHARS] + "\n```\n"
                    + ("\n（diff 太長，只附前面。後面沒看到的部分當成不一樣。）\n" if cut else ""), encoding="utf-8")
    ap["diff_cut"] = cut
    outer_save(factory, st)


def outer_after_check(factory: Path, st, got):
    ap = st["apply"]
    approved = [(k, x) for k, x in enumerate(st["suggestions"], 1) if x.get("decision") == "approved"]
    checks = {c.get("k"): c for c in (got.get("check") or []) if isinstance(c, dict)}
    diffs = []
    for k, x in approved:
        c = checks.get(k)
        same = bool(c and c.get("same") is True) and not ap.get("diff_cut")
        x["check"] = {"same": same, "why": defang(str((c or {}).get("why") or "比對的工人沒有交出這一個"))[:500]}
        if not same:
            diffs.append(k)
    st["different"] = diffs
    if not diffs and not ap.get("extra") and not ap.get("no_ledger"):
        return outer_open_pr(factory, st, default_branch(factory))
    lines = [f"派工：改的跟核准的不一樣，停下來等你。分支 `{ap['branch']}`（`{ap['head'][:7]}`）。", ""]
    for k in diffs:
        lines.append(f"- 建議 {k}：{st['suggestions'][k - 1]['check']['why']}。貼 `fac-outer-keep-{k}` 照改的留下，"
                     f"`fac-outer-drop-{k}` 這一個不改")
    if ap.get("extra"):
        lines.append("- 多改了沒有建議寫的檔案：" + "、".join(f"`{f}`" for f in ap["extra"]) +
                     "。不另外選的話一律拿掉；貼 `fac-outer-keep-all` 才留著")
    if ap.get("no_ledger"):
        lines.append("- 沒有在帳本記一列。CI 會擋，要留的話派工照舊不會替它記")
    lines += ["", "整次一起選：`fac-outer-keep-approved` 只留核准的檔案、`fac-outer-keep-all` 都留下、`fac-outer-drop` 都不改。"
              "選擇只對這個 commit 有效，分支之後又動了要重新選。"]
    outer_wait(factory, st, "different", "\n".join(lines))


def outer_open_pr(factory: Path, st, base: str):
    ap = st["apply"]
    kept = [x for x in st["suggestions"] if x.get("decision") == "approved" and x.get("kept", True)]
    body = (f"派工：外迴圈 #{st['issue']} 核准的建議。\n\nCloses #{st['issue']}\n\n"
            + "\n".join(f"- {defang(x['title'])}" for x in kept) + "\n")
    path = factory / ".factory" / "tmp" / f"outer-pr-{st['issue']}.md"
    path.write_text(body, encoding="utf-8")
    made = subprocess.run(station_marked(["gh", "pr", "create", "--head", ap["branch"], "--base", base,
                                          "--title", f"外迴圈 #{st['issue']}", "--body-file", str(path)]),
                          cwd=factory, capture_output=True, text=True)
    if made.returncode != 0 and "already exists" not in made.stderr:
        return outer_stop(factory, st, "進行", f"開不了 PR：{made.stderr.strip()[-200:]}")
    ap["step"] = "merge"
    st["stage"] = "merging"
    edit_labels(factory, st["issue"], remove=[STOPPED_LABEL])
    outer_save(factory, st)


def green_merge(factory: Path, branch: str):
    """CI 全綠就合併（有 merge queue 就送進隊列）。回 (狀態, 說明)：merged、merging、waiting、red、closed、error。"""
    done = subprocess.run(["gh", "pr", "view", branch, "--json", "number,state,statusCheckRollup"],
                          cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        return "waiting", "讀不到 PR"
    d = json.loads(done.stdout)
    if d.get("state") in ("MERGED", "CLOSED"):
        return d["state"].lower(), ""
    states = [(c.get("conclusion") or c.get("state") or "").upper() for c in d.get("statusCheckRollup") or []]
    if any(s in ("FAILURE", "ERROR", "TIMED_OUT", "ACTION_REQUIRED") for s in states):
        return "red", "CI 紅了"
    if not states or any(s not in ("SUCCESS", "NEUTRAL", "SKIPPED") for s in states):
        return "waiting", "等 CI"
    number = str(d.get("number") or "")
    if number and in_merge_queue(factory, number):
        return "merging", "在 merge queue 裡"
    if merge_queue_on(factory, default_branch(factory)):
        err = enqueue(factory, number or branch)
    else:
        m = subprocess.run(["gh", "pr", "merge", branch, "--merge", "--delete-branch"], cwd=factory,
                           capture_output=True, text=True)
        err = m.stderr.strip()[-200:] if m.returncode != 0 else None
    if err and not CHECKS_PENDING_RE.search(err):
        return "error", err
    return ("waiting", "等必要檢查") if err else ("merging", "送去合併")


def outer_merging(factory: Path, st):
    ap = st["apply"]
    state, why = green_merge(factory, ap["branch"])
    if state == "merged":
        ap["step"] = "record"
        outer_save(factory, st)
        ap["step"] = "close"
        return outer_close(factory, st, "done")
    if state in ("red", "error", "closed"):
        return outer_stop(factory, st, "進行", f"PR 合併不了：{why or state}")


def outer_choose(factory: Path, st, labels):
    """改的不一樣或停下來，廠主選了。只對他看到的那個 commit 有效（#350 留言第 4 件）。
    可以整次選，也可以一個建議一個選（#380 第 1 件）。不一樣的建議每一個都選了才往下走。"""
    ap = st["apply"]
    whole = next((x for x in OUTER_CHOICES if x in labels), None)
    each = {int(m.group(2)): m.group(1) for m in (CHOICE_RE.match(l) for l in labels) if m}
    if st["stage"] == "blocked":
        if whole != "fac-outer-drop":
            return
    elif not whole and not each:
        return
    used = [l for l in labels if l in OUTER_CHOICES or CHOICE_RE.match(l)]
    edit_labels(factory, st["issue"], remove=used)
    if whole == "fac-outer-drop":
        if ap.get("branch"):
            git(["push", "-q", "origin", "--delete", ap["branch"]], factory, check=False)
        for x in st["suggestions"]:
            if x.get("decision") == "approved":
                x["kept"] = False
        outer_comment(factory, st["issue"], "派工：都不改。這一次外迴圈結束。")
        return outer_close(factory, st, "dropped")
    head = git(["ls-remote", "origin", f"refs/heads/{ap['branch']}"], factory, check=False).stdout.split()
    if not head or head[0] != ap.get("head"):
        outer_comment(factory, st["issue"], f"派工：`{ap['branch']}` 在你看過之後又動了，重新選一次。")
        return
    picks = dict(st.get("picks") or {})
    for k in st.get("different") or []:
        if whole in ("fac-outer-keep-approved", "fac-outer-keep-all"):
            picks[str(k)] = "keep"
        elif k in each:
            picks[str(k)] = each[k]
    keep_extra = whole == "fac-outer-keep-all" or st.get("keep_extra")
    st["picks"], st["keep_extra"] = picks, keep_extra
    left = [k for k in st.get("different") or [] if str(k) not in picks]
    if left:
        outer_save(factory, st)
        return
    approved = [(k, x) for k, x in enumerate(st["suggestions"], 1) if x.get("decision") == "approved"]
    dropped = {k for k, _ in approved if picks.get(str(k)) == "drop"}
    owner = ap.get("owner") or {}
    revert, mixed = outer_split(owner, dropped)
    if mixed and len(dropped) < len(approved):
        # 同一個檔案有留下的建議、也有不改的建議：整個檔案還原會丟掉留下的，原樣留下又會合併不改的。
        # 拆不開，不合併。廠主要嘛把它們都留下，要嘛都不改（腳手架 #395）。
        ks = sorted({k for f in mixed for k in owner[f]} & set(st.get("different") or []))
        for k in ks:
            picks.pop(str(k), None)
        st["picks"] = picks
        st["mixed"] = mixed
        return outer_wait(factory, st, "different",
                          "派工：這幾個建議改同一個檔案，拆不開，只能一起留或一起不改："
                          + "、".join(f"`{f}`（建議 {'、'.join(str(k) for k in owner[f])}）" for f in mixed)
                          + "。\n\n" + "、".join(f"`fac-outer-keep-{k}`" for k in ks) + " 都貼是都留下；"
                          "`fac-outer-drop` 是這一次都不改。只留其中一個的內容不會合併。")
    st.pop("mixed", None)
    for k, x in approved:
        x["kept"] = k not in dropped
    if len(dropped) == len(approved):
        git(["push", "-q", "origin", "--delete", ap["branch"]], factory, check=False)
        outer_comment(factory, st["issue"], "派工：核准的建議都選了不改。這一次外迴圈結束。")
        return outer_close(factory, st, "dropped")
    if not keep_extra:
        revert += ap.get("extra") or []
    if revert:
        base = default_branch(factory)
        wt = outer_tree(factory, st["issue"])
        git(["worktree", "remove", "--force", str(wt)], factory, check=False)
        git(["fetch", "-q", "origin", ap["branch"], base], factory, check=False)
        git(["worktree", "add", "-q", "-B", ap["branch"], str(wt), f"origin/{ap['branch']}"], factory, check=False)
        for f in revert:
            if git(["cat-file", "-e", f"origin/{base}:{f}"], wt, check=False).returncode == 0:
                git(["checkout", f"origin/{base}", "--", f], wt, check=False)
            else:
                git(["rm", "-q", "--", f], wt, check=False)
        git(["commit", "-q", "-m", f"只留廠主選的（#{st['issue']}）"], wt, check=False)
        push = git(["push", "-q", "--force", "origin", ap["branch"]], wt, check=False)
        git(["worktree", "remove", "--force", str(wt)], factory, check=False)
        if push.returncode != 0:
            return outer_stop(factory, st, "進行", f"推不上去：{push.stderr.strip()[-200:]}")
    outer_open_pr(factory, st, default_branch(factory))


def outer_split(owner, dropped):
    """哪些檔案要還原、哪些拆不開。owner 是 檔案 → 改它的建議編號。

    改它的建議都選了不改，整個檔案還原。有留下也有不改的，拆不開（腳手架 #395）：
    派工是程式，分不出檔案裡哪幾行是哪一個建議改的。"""
    revert = sorted(f for f, ks in owner.items() if ks and all(k in dropped for k in ks))
    mixed = sorted(f for f, ks in owner.items() if any(k in dropped for k in ks) and not all(k in dropped for k in ks))
    return revert, mixed


def outer_open(factory: Path, conf, outcomes):
    """外迴圈到期：開一筆 fac-outer 的任務，接下來由 outer_tick 推。"""
    done = subprocess.run(["gh", "issue", "create", "--title", f"外迴圈 {today().isoformat()}",
                           "--label", OUTER_LABEL, "--body", f"{STATION_TAG}\n派工：外迴圈到期，開始找問題。"],
                          cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        print(f"外迴圈 開不了任務：{done.stderr.strip()[-200:]}")
        return
    with WRITE_LOCK:
        outcomes[IMPROVE_KEY] = {"skill": OUTER_SKILL, "result": "started", "at": now_utc(), "day": today().isoformat(),
                                 "issue": done.stdout.strip().rsplit("/", 1)[-1]}
        save_json(factory, OUTCOME_FILE, outcomes)
    print(f"外迴圈 開始：{done.stdout.strip()}")


def outer_one(factory: Path, issues):
    """同一時間只推一筆外迴圈（腳手架 #411）。控制台按兩次、人手開的都不經過 outer_open。

    已經有狀態檔的優先，都沒有就留編號最小的。還沒開始跑的那幾筆關掉，留言寫留的是哪一筆。
    已經跑過的（有狀態檔）不關：可能有建議等廠主決定，留給他。等合併的照舊推完，不算在裡面。"""
    def stage(n):
        return (load_json(factory, outer_path(n)) or {}).get("stage") if (factory / outer_path(n)).is_file() else None
    started = sorted(it["number"] for it in issues if stage(it["number"]) not in (None, "merging"))
    fresh = sorted(it["number"] for it in issues if stage(it["number"]) is None)
    keep = started[0] if started else (fresh[0] if fresh else None)
    dups = [n for n in fresh if n != keep]
    for n in dups:
        outer_comment(factory, n, f"派工：同一時間只跑一筆外迴圈，這一筆跟 #{keep} 重複，關掉。要看的在 #{keep}。")
        subprocess.run(["gh", "issue", "close", str(n), "--reason", "not planned"], cwd=factory,
                       capture_output=True, text=True)
        print(f"外迴圈 #{n} 跟 #{keep} 重複，關掉")
    return [it for it in issues if it["number"] not in dups]


def outer_tick(factory: Path, conf, outcomes, worker, pool, running):
    """每一次重排叫一次。推每一筆 fac-outer 任務往下一站。壞了只印，不影響派工。"""
    if time.monotonic() - _outer_polled[0] < UPGRADE_POLL_SECONDS:
        return
    _outer_polled[0] = time.monotonic()
    FACTORY_ROOT[:] = [factory]
    if not _outer_labels_made[0]:
        for name, desc in outer_labels():
            subprocess.run(["gh", "label", "create", name, "--force", "--color", "0e8a16", "--description", desc],
                           cwd=factory, capture_output=True, text=True)
        _outer_labels_made[0] = True
    done = subprocess.run(["gh", "issue", "list", "--state", "open", "--label", OUTER_LABEL,
                           "--json", "number,labels,createdAt"], cwd=factory, capture_output=True, text=True)
    if done.returncode != 0:
        return
    issues = outer_one(factory, json.loads(done.stdout))
    _, improve = due(factory, conf, outcomes)
    if not issues and improve and (outcomes.get(IMPROVE_KEY) or {}).get("day") != today().isoformat():
        outer_open(factory, conf, outcomes)
        return
    main_busy = any(j[1] not in PARALLEL_OK for j in running.values())
    mine = {j[0] for j in running.values() if j[1] in (OUTER_SKILL, OUTER_APPLY_SKILL)}
    every = (conf.get("dispatch") or {}).get("improve_every_days", 7)
    # PR 的 Closes 會在合併時關掉任務，所以還在等合併的那幾筆從狀態檔找，不只看開著的任務。
    seen = {it["number"] for it in issues}
    for f in sorted((factory / OUTER_DIR).glob("*.json")) if (factory / OUTER_DIR).is_dir() else []:
        if f.stem.isdigit() and int(f.stem) not in seen and (load_json(factory, f"{OUTER_DIR}/{f.name}").get("stage") == "merging"):
            issues.append({"number": int(f.stem), "labels": []})
    for it in issues:
        n = it["number"]
        if n in mine:
            continue
        labels = [l["name"] for l in it["labels"]]
        st = load_json(factory, outer_path(n)) or {
            "issue": n, "stage": "find", "started": now_utc(),
            "since": outer_read_until(factory) or "", "next_due": (today() + timedelta(days=every)).isoformat()}
        stage = st.get("stage")
        if stage in ("find", "check"):
            if main_busy or limit_cooldown(conf, outcomes):
                continue
            outer_save(factory, st)
            running[pool.submit(outer_find_job, factory, conf, st, worker)] = (n, OUTER_SKILL, None, None, factory, None, None, [])
            main_busy = True
        elif stage == "decide":
            outer_decide(factory, st, labels)
        elif stage == "apply":
            if main_busy or limit_cooldown(conf, outcomes):
                continue
            outer_save(factory, st)
            running[pool.submit(outer_apply_job, factory, conf, st, worker)] = (n, OUTER_APPLY_SKILL, None, None, factory, None, None, [])
            main_busy = True
        elif stage == "merging":
            outer_merging(factory, st)
        elif stage in ("different", "blocked"):
            outer_choose(factory, st, labels)

if __name__ == "__main__":
    sys.exit(main(sys.argv))
