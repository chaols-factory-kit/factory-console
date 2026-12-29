#!/usr/bin/env python3
"""監控站讀 GitHub 的唯一入口。只輸出結構化欄位。
**整檔共用，腳手架維護。雜湊守它。**

為什麼是一支腳本，不給 `gh issue list`、`gh api`（腳手架 #55）：

1. `gh api` 的 Bash 規則只比對開頭。給了 `gh api repos/` 就給了 `-X DELETE`。
2. `gh issue view --comments` 會把留言全文帶進脈絡。監控站的第一條硬規則是
   「只取結構化欄位」，而它原本只是 skill 層。這支腳本只印編號、狀態、時間、
   標籤、誰動的，**不印標題、內文、留言**。字進不來，是架構層。

它印一份 JSON：

    {
      "since": "...",
      "issues": [
        {"number", "state", "created_at", "closed_at", "labels",
         "events": [{"at", "event", "label", "actor"}],          # labeled／unlabeled／closed／reopened
         "spec":   [{"at", "phase", "approved": [...], "generated": [...]}]}  # 有規格的才有
      ]
    }

`events` 拿得到人的時間與判準落差：`fac-evidence` 貼上到合併關閉、貼上之後又退回實作。
`spec` 拿得到規格關卡上的時間：每一次 `specs/<feature>/spec.json` 的 commit 時間與那時的三道狀態。
commit 訊息不印 —— 控制台的 commit 訊息是廠主寫的字。

`--summary` 不印事件，只印帳本那一列要的數字（腳手架 #369）。原始事件一天約 100 KB，監控站不能自己算，
帳本的「人的時間」與「判準落差」每一輪都寫成「沒有來源」。算法跟 trace-stats.py 同一條：數字由程式算。

    {
      "since": "...",
      "delivered": {"count", "issues": [...]},    # 這段期間關掉、貼過 fac-evidence、不是 fac-wont-do 的
      "closed_other": <這段期間關掉的其他任務>,
      "human_time": {                             # 廠主在關卡上等了多久。派工或設定代過的不算
          "spec" | "review" | "evidence": {"count", "median_minutes", "total_minutes"},
          "total_minutes",
          "by_dispatch": {"spec", "evidence"},     # 代過的次數，不進上面的時間
          "waiting_now": {"evidence"}},            # 現在還停在證據關卡的筆數
      "criteria_gap": {                           # 判準落差
          "posted": <這段期間證據關卡有結果的任務數>,
          "owner_returned": [...],                # 廠主退回實作的任務編號。分子
          "dispatch_returned": [...],             # 派工因衝突、CI 紅、走不到畫面退回的。不算判準落差
          "owner_merged", "dispatch_merged", "reverify", "other"},   # 各幾次
      "unknown": [...]                            # 分不出來的是哪一種，寫明
    }

怎麼分廠主與派工：工人、派工與廠主常常是同一個帳號，actor 分不出來。派工自己貼的留言第一行是
`<!-- fac-station: dispatch -->`（腳手架 #311），接著的那一行說它做了什麼：autopilot 合併、退回實作、
重派驗證站。證據關卡那一段時間裡有這種留言，就是派工代過的。只看這兩行，不印、不存留言。

`--issues <編號,…>` 只印那幾筆的編號、狀態、關掉的時間與標籤。監控站查自己先前開的任務還開不開著。

用法：.factory/gh-events.py [--since <YYYY-MM-DD 或 ISO 8601>] [--summary]
      .factory/gh-events.py --issues <編號,…>
不給 --since 就是過去七天。只列這段期間有動過的任務。
"""

import json
import statistics
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KEEP_EVENTS = {"labeled", "unlabeled", "closed", "reopened"}
STAGES = ("requirements", "design", "tasks")
EVIDENCE = "fac-evidence"
READY = "fac-ready"
WONT_DO = "fac-wont-do"
REVIEWED = "fac-gate-reviewed"
REVIEW_LABELS = ("fac-review-clean", "fac-review-flagged")
DISPATCH_TAG = "<!-- fac-station: dispatch -->"
# 派工留言的第二行開頭 → 它做了什麼。字跟 dispatch.py 寫的一樣，那邊改了這裡要跟著改。
DISPATCH_ACTS = (("派工：autopilot", "merge"), ("## autopilot 退回實作", "rework"),
                 ("## 派工退回實作", "rework"), ("派工：驗證站對", "reverify"))
# 證據關卡結束之後，派工的留言或下一個標籤最晚多久還算同一件事。
SLACK = 600


def run(*argv: str) -> str:
    return subprocess.run(argv, cwd=ROOT, check=True, capture_output=True, text=True).stdout


USAGE = "用法：.factory/gh-events.py [--since <YYYY-MM-DD 或 ISO 8601>] [--summary] ｜ --issues <編號,…>"


def parse_args(argv):
    """回 (since, summary, issues)。"""
    since, summary, issues = None, False, None
    rest = list(argv)
    while rest:
        a = rest.pop(0)
        if a == "--summary":
            summary = True
        elif a in ("--since", "--issues") and rest:
            v = rest.pop(0)
            if a == "--since":
                try:
                    t = datetime.fromisoformat(v.replace("Z", "+00:00"))
                except ValueError:
                    sys.exit(f"gh-events：「{v}」不是日期")
                since = t if t.tzinfo else t.replace(tzinfo=timezone.utc)
            else:
                try:
                    issues = [int(x) for x in v.split(",") if x.strip()]
                except ValueError:
                    sys.exit(f"gh-events：「{v}」要是逗號隔開的編號")
        else:
            sys.exit(USAGE)
    if issues is not None and (summary or since):
        sys.exit(USAGE)
    return since or datetime.now(timezone.utc) - timedelta(days=7), summary, issues


def when(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00")) if s else None


def spec_dirs() -> dict:
    """任務編號 → specs/<feature>。從 spec.json 的 issue 欄位找，不從目錄名猜。"""
    out = {}
    for p in sorted((ROOT / "specs").glob("*/spec.json")):
        try:
            n = json.loads(p.read_text(encoding="utf-8")).get("issue")
        except (OSError, ValueError):
            continue
        if isinstance(n, int):
            out[n] = p.relative_to(ROOT).as_posix()
    return out


def spec_history(path: str) -> list:
    rows = []
    for line in run("git", "log", "--reverse", "--format=%H %cI", "--", path).splitlines():
        sha, at = line.split(" ", 1)
        try:
            d = json.loads(run("git", "show", f"{sha}:{path}"))
        except (subprocess.CalledProcessError, ValueError):
            continue
        a = d.get("approvals") or {}
        rows.append({
            "at": at,
            "phase": d.get("phase"),
            "generated": [s for s in STAGES if (a.get(s) or {}).get("generated")],
            "approved": [s for s in STAGES if (a.get(s) or {}).get("approved")],
            "preapproved": bool(d.get("preapproved")),
        })
    return rows


def dispatch_acts(comments) -> list:
    """派工自己貼的留言裡，做了什麼、什麼時候。只看前兩行。"""
    out = []
    for c in comments or []:
        lines = [l.strip() for l in (c.get("body") or "").splitlines() if l.strip()]
        if len(lines) < 2 or lines[0] != DISPATCH_TAG:
            continue
        act = next((k for head, k in DISPATCH_ACTS if lines[1].startswith(head)), None)
        at = when(c.get("createdAt") or c.get("created_at"))
        if act and at:
            out.append((at, act))
    return out


def comments_of(n: int) -> list:
    """任務與 task/<n> 的 PR 兩邊的留言。只交給 dispatch_acts，不印。PR 不在就只有任務那一邊。"""
    got = json.loads(run("gh", "issue", "view", str(n), "--json", "comments")).get("comments") or []
    pr = pr_of(n)
    return got + ((pr or {}).get("comments") or [])


_prs = {}


def pr_of(n: int):
    if n not in _prs:
        try:
            _prs[n] = json.loads(run("gh", "pr", "view", f"task/{n}", "--json", "mergedAt,comments"))
        except subprocess.CalledProcessError:
            _prs[n] = None
    return _prs[n]


def minutes(a, b) -> float:
    return round((b - a).total_seconds() / 60, 1)


def evidence_periods(n: int, events: list):
    """證據關卡的每一段：fac-evidence 貼上到它被撕掉、任務關掉或 PR 合併。回 [(開始, 結束或 None, 結果)]。

    結果：owner-merged、dispatch-merged、owner-returned、dispatch-returned、reverify、other、waiting。"""
    evs = sorted(((when(e["at"]), e) for e in events if e.get("at")), key=lambda x: x[0])
    spans, start = [], None
    for at, e in evs:
        if e["event"] == "labeled" and e.get("label") == EVIDENCE and start is None:
            start = at
        elif start is not None and ((e["event"] == "unlabeled" and e.get("label") == EVIDENCE) or e["event"] == "closed"):
            spans.append((start, at))
            start = None
    if start is not None:
        spans.append((start, None))
    if not spans:
        return []
    pr = pr_of(n) or {}
    merged = when(pr.get("mergedAt"))
    acts = dispatch_acts(comments_of(n))
    out = []
    for a, b in spans:
        if b is None:
            out.append((a, None, "waiting"))
            continue
        near = {k for t, k in acts if a <= t <= b + timedelta(seconds=SLACK)}
        nxt = next((e.get("label") for t, e in evs if e["event"] == "labeled" and b <= t <= b + timedelta(seconds=SLACK)
                    and e.get("label") != EVIDENCE and (e.get("label") or "").startswith("fac-")), None)
        if merged and a <= merged <= b + timedelta(seconds=SLACK):
            out.append((a, min(b, merged), "dispatch-merged" if "merge" in near else "owner-merged"))
        elif nxt == READY:
            out.append((a, b, "dispatch-returned" if "rework" in near else "owner-returned"))
        elif nxt in REVIEW_LABELS or "reverify" in near:
            out.append((a, b, "reverify"))
        else:
            out.append((a, b, "other"))
    return out


def review_waits(events: list) -> list:
    """審查那一格停下來的每一次：任務換成 fac-review-* 到廠主貼 fac-gate-reviewed。回 [(開始, 結束)]。
    沒停的那幾次沒有 fac-gate-reviewed，不會被算進來。"""
    out, start = [], None
    for e in sorted(events, key=lambda e: e.get("at") or ""):
        if e["event"] != "labeled":
            continue
        if e.get("label") in REVIEW_LABELS:
            start = when(e["at"])
        elif e.get("label") == REVIEWED and start:
            out.append((start, when(e["at"])))
            start = None
    return out


def spec_waits(rows: list):
    """規格的每一道：寫出來到核准。回 ([(開始, 結束)], 代過的次數)。核准那一刻已經有 preapproved 的是設定或預先核准。"""
    out, skipped = [], 0
    for stage in STAGES:
        gen = next((r for r in rows if stage in r["generated"]), None)
        if not gen:
            continue
        ok = next((r for r in rows if stage in r["approved"] and when(r["at"]) >= when(gen["at"])), None)
        if not ok:
            continue
        if ok.get("preapproved"):
            skipped += 1
        else:
            out.append((when(gen["at"]), when(ok["at"])))
    return out, skipped


def stat(waits) -> dict:
    xs = [minutes(a, b) for a, b in waits]
    return {"count": len(xs), "median_minutes": round(statistics.median(xs), 1) if xs else None,
            "total_minutes": round(sum(xs), 1)}


def summarize(since: datetime, issues: list) -> dict:
    delivered, closed_other = [], 0
    waits = {"spec": [], "review": [], "evidence": []}
    by_dispatch = {"spec": 0, "evidence": 0}
    waiting_evidence = 0
    gap = {"owner_returned": [], "dispatch_returned": [], "owner_merged": 0, "dispatch_merged": 0,
           "reverify": 0, "other": 0}
    posted = set()
    for it in issues:
        n, events = it["number"], it["events"]
        ever_evidence = any(e["event"] == "labeled" and e.get("label") == EVIDENCE for e in events)
        closed = when(it.get("closed_at"))
        if it["state"] == "CLOSED" and closed and closed >= since:
            if ever_evidence and WONT_DO not in it["labels"]:
                delivered.append(n)
            else:
                closed_other += 1
        for a, b, kind in evidence_periods(n, events) if ever_evidence else []:
            if kind == "waiting":
                waiting_evidence += 1
                continue
            if b < since:
                continue
            posted.add(n)
            if kind in ("owner-merged", "owner-returned"):
                waits["evidence"].append((a, b))
            if kind == "owner-returned":
                gap["owner_returned"].append(n)
            elif kind == "dispatch-returned":
                gap["dispatch_returned"].append(n)
                by_dispatch["evidence"] += 1
            elif kind == "dispatch-merged":
                gap["dispatch_merged"] += 1
                by_dispatch["evidence"] += 1
            elif kind == "owner-merged":
                gap["owner_merged"] += 1
            else:
                gap[kind] += 1
        waits["review"] += [(a, b) for a, b in review_waits(events) if b >= since]
        got, skipped = spec_waits(it.get("spec") or [])
        waits["spec"] += [(a, b) for a, b in got if b >= since]
        by_dispatch["spec"] += skipped
    times = {k: stat(v) for k, v in waits.items()}
    return {
        "since": since.isoformat(),
        "delivered": {"count": len(delivered), "issues": delivered},
        "closed_other": closed_other,
        "human_time": {**times, "total_minutes": round(sum(t["total_minutes"] for t in times.values()), 1),
                       "by_dispatch": by_dispatch, "waiting_now": {"evidence": waiting_evidence}},
        "criteria_gap": {"posted": len(posted), **gap},
        "unknown": [
            "審查那一格只算得到停下來、廠主貼了 fac-gate-reviewed 的那幾次",
            "規格那一格的代過次數只看核准那一刻 spec.json 有沒有 preapproved，算不到這段期間以前寫出來的道",
            "廠主改標籤時沒有在 10 分鐘內貼下一個狀態標籤的，結果記成 other",
        ],
    }


def issue_states(numbers) -> dict:
    out = []
    for n in numbers:
        try:
            d = json.loads(run("gh", "issue", "view", str(n), "--json", "number,state,closedAt,labels"))
        except subprocess.CalledProcessError:
            out.append({"number": n, "state": None})
            continue
        out.append({"number": d["number"], "state": d["state"], "closed_at": d.get("closedAt"),
                    "labels": [l["name"] for l in d.get("labels") or []]})
    return {"issues": out}


def main() -> None:
    since, summary, wanted = parse_args(sys.argv[1:])
    if wanted is not None:
        json.dump(issue_states(wanted), sys.stdout, ensure_ascii=False, indent=1)
        print()
        return
    repo = run("gh", "repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner").strip()
    listed = json.loads(run(
        "gh", "issue", "list", "--state", "all", "--limit", "1000",
        "--json", "number,state,createdAt,closedAt,updatedAt,labels"))
    specs = spec_dirs()

    issues = []
    for it in sorted(listed, key=lambda x: x["number"]):
        if when(it["updatedAt"]) < since:
            continue
        n = it["number"]
        raw = json.loads(run("gh", "api", "--paginate", "--slurp", f"repos/{repo}/issues/{n}/events"))
        events = [
            {
                "at": e.get("created_at"),
                "event": e.get("event"),
                "label": (e.get("label") or {}).get("name"),
                "actor": (e.get("actor") or {}).get("login"),
            }
            for page in raw for e in page
            if e.get("event") in KEEP_EVENTS
        ]
        row = {
            "number": n,
            "state": it["state"],
            "created_at": it["createdAt"],
            "closed_at": it["closedAt"],
            "labels": [l["name"] for l in it["labels"]],
            "events": events,
        }
        if n in specs:
            row["spec"] = spec_history(specs[n])
        issues.append(row)

    out = summarize(since, issues) if summary else {"since": since.isoformat(), "issues": issues}
    json.dump(out, sys.stdout, ensure_ascii=False, indent=1)
    print()


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as e:
        sys.exit(f"gh-events：{' '.join(e.cmd[:3])} 失敗：{(e.stderr or '').strip()[:300]}")
