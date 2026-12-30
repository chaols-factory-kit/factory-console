#!/usr/bin/env python3
"""監控站算離群的唯一工具。讀 .factory/traces/ 的 span，只印數字。
**整檔共用，腳手架維護。雜湊守它。**

為什麼是一支腳本（腳手架 #137）：

監控站 3.3 要挑「達到同一站其他輪中位數幾倍」的那一輪。這得跨好幾個 span 檔算中位數，
而監控站的允許清單沒有任何能算數的工具。放行 `python3 .factory/tmp/*` 等於放行任意程式，
所以工人只能在推理裡自己算 —— span 一多就算錯，而且算錯了不留痕跡。

這一支把算數從 skill 層推到架構層：門檻照 factory.json 的 monitor.outliers，
沒有那一格就用預設值，並在輸出寫明。工人只讀結果，不自己算。

它讀「一站的 span」（openinference.span.kind 是 AGENT 的那一個）。工具呼叫的子 span 只讀失敗的那幾個，
而且只印指令的種類（工具名，Bash 再加開頭幾個小寫的字，例如 `Bash npx vitest run`），
所以指令全文不會出現在輸出裡。

它印一份 JSON：

    {
      "since": "...",                       # 這段期間從哪裡開始
      "thresholds": {"failed_runs", "ratio_to_median", "min_runs", "baseline_days", "max_listed", "defaults": bool},
      "window": {"runs", "tokens", "cost", "seconds",   # 這段期間的合計，3.4 token 時間用
                 "fresh", "cache_write", "cache_read",   # 送進去的字拆三份：新算的、寫快取、讀快取
                 "cache_hit"},                           # 讀快取占那三份的幾成（0 到 1）。沒有資料是 null
      "previous": {"since", "until", "complete", "runs", "tokens", "cost", "seconds",
                   "fresh", "cache_write", "cache_read", "cache_hit"},
                                            # 一樣長的上一段。complete 是 false：動作紀錄沒那麼早，比不得
      "stations": {"<skill>": {             # 這段期間 token 多的在前
          "runs", "runs_in_window", "median_tokens", "median_seconds",
          "tokens_in_window", "token_share",       # 這一站的 token 合計、占全部幾成（0 到 1）
          "token_outlier_runs", "token_outlier_share",  # token 離群的幾輪、占這一站的 token 幾成
          "previous_tokens", "previous_token_share",   # 上一段的同兩個數字
          "baseline", "baseline_runs",             # 拿哪些輪比：previous 是 since 之前 baseline_days 天；
                                                   # with-window 是那幾天不夠 min_runs 輪，連這段期間的其他輪一起算
          "baseline_median_tokens", "baseline_median_seconds",
          "window_median_tokens", "window_median_seconds",
          "drift": {"tokens", "seconds"}}},        # 這段期間的中位數是前 baseline_days 天的幾倍。整站變重看這裡
                                                   # 前幾天不夠 min_runs 輪就是 null
      "outlier_runs": <離群的輪數>,          # 一輪只數一次。這是全部的數目，outliers 只列前 max_listed 筆
      "outliers": [{"run", "task", "skill", "ratio", "metrics"}],  # 一輪一筆，ratio 大的在前，最多 max_listed 筆
                                            # metrics 是 {"tokens"|"seconds": {"value", "median", "ratio"}}，
                                            # 只有離群的那幾項；ratio 是其中最大的
      "report_outliers": [...],             # 同一個形狀。每一站 token 最多的 3 筆，報告只列這些
      "failed":   [{"task", "skill", "runs": [...]}],     # 同一站對同一筆任務失敗 failed_runs 輪以上
      "tool_errors": [{"kind", "skill", "count", "runs", "tasks"}],
                                            # 單一動作失敗（span status 2、沒有被擋），照種類與站彙總（腳手架 #347）。
                                            # 跨 min_runs 輪以上的才列，輪數多的在前，最多 TOOL_ERRORS_MAX 種。
                                            # 被擋下的不在這裡：派工已經收進 feedback.json
      "skipped":  <讀不懂的檔案數>
    }

中位數拿同一站 since 之前 baseline_days 天的輪算（腳手架 #368）。原本拿全部歷史：工人普遍變重之後，
factory-console 一天 247 輪有 196 輪算離群，挑不出真的在繞圈的那幾筆。前幾天少於 min_runs 輪的站，
連這段期間的其他輪一起算（扣掉那一輪自己），還是不夠就不比。只有這段期間的輪才會被挑出來。

只換基準的話，慢慢變重會跟著基準一起往上，沒有人發現。所以整站變重另外列在 stations 的 drift：
這段期間的中位數對前 baseline_days 天的中位數。那是另一個訊號，不混進離群。
失敗是 fac.result 為 error 或 no-result。limit 與 offline 不算：那是撞到用量上限或斷網，派工已經重派。

用法：.factory/trace-stats.py [--since <YYYY-MM-DD、ISO 8601 或 run 編號 YYYYMMDD-HHMMSS>]
不給 --since 就是過去七天。
"""

import json
import statistics
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULTS = {"failed_runs": 2, "ratio_to_median": 2, "min_runs": 3, "baseline_days": 3, "max_listed": 10}
FAILED = {"error", "no-result"}
# 報告每一站列幾輪離群。全部列出來沒有人讀（腳手架 #210）。
REPORT_PER_STATION = 3
# 失敗的動作最多列幾種。寫測試本來就會紅，列太多就沒人讀（腳手架 #347）。
TOOL_ERRORS_MAX = 15
# Bash 指令的種類：開頭最多幾個字。只收小寫字母開頭、不帶路徑與引號的字，檔名與參數不進輸出。
KIND_WORDS = 3
WORD_RE = __import__("re").compile(r"^[a-z][a-z0-9_.:-]*$")


def config():
    try:
        d = json.loads((ROOT / ".factory" / "factory.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        d = {}
    path = (d.get("trace") or {}).get("path") or ".factory/traces"
    got = ((d.get("monitor") or {}).get("outliers")) or {}
    th, used_default = {}, False
    for k, v in DEFAULTS.items():
        if isinstance(got.get(k), (int, float)) and not isinstance(got.get(k), bool):
            th[k] = got[k]
        else:
            th[k], used_default = v, True
    th["defaults"] = used_default
    return ROOT / path, th


def parse_since(s):
    if s is None:
        return datetime.now(timezone.utc) - timedelta(days=7)
    for fmt in ("%Y%m%d-%H%M%S", "%Y-%m-%d"):
        try:
            # run 編號是派工那台機器的本地時間，跟檔名一樣
            t = datetime.strptime(s, fmt)
            return t.astimezone(timezone.utc) if fmt == "%Y%m%d-%H%M%S" else t.replace(tzinfo=timezone.utc)
        except ValueError:
            pass
    try:
        t = datetime.fromisoformat(s.replace("Z", "+00:00"))
    except ValueError:
        sys.exit(f"trace-stats: 看不懂 --since {s!r}。給 YYYY-MM-DD、ISO 8601 或 YYYYMMDD-HHMMSS")
    return t if t.tzinfo else t.replace(tzinfo=timezone.utc)


def value(v):
    for k in ("intValue", "doubleValue", "stringValue", "boolValue"):
        if k in v:
            x = v[k]
            if k == "intValue":
                return int(x)
            return x
    return None


def kind_of(tool, text):
    """失敗動作的種類。Bash 取開頭幾個字，略過環境變數；遇到旗標、路徑、引號就停。其他工具只看工具名。"""
    if tool != "Bash" or not isinstance(text, str):
        return tool
    words = []
    for w in text.split():
        if not words and "=" in w:
            continue
        w = w.rsplit("/", 1)[-1] if not words and "/" in w else w
        if w in ("&&", "||", "|", ";") or not WORD_RE.match(w) or "/" in w:
            break
        words.append(w)
        if len(words) >= KIND_WORDS:
            break
    return " ".join(["Bash", *words]) if words else "Bash"


def tool_errors(doc):
    """這一輪失敗、沒有被擋的工具呼叫，各自的種類。"""
    out = []
    for rs in doc.get("resourceSpans", []):
        for ss in rs.get("scopeSpans", []):
            for sp in ss.get("spans", []):
                attrs = {a["key"]: value(a.get("value", {})) for a in sp.get("attributes", [])}
                if attrs.get("openinference.span.kind") != "TOOL":
                    continue
                if (sp.get("status") or {}).get("code") != 2 or attrs.get("fac.tool.denied"):
                    continue
                out.append(kind_of(attrs.get("tool.name") or "?", attrs.get("input.value")))
    return out


def agent_span(doc):
    for rs in doc.get("resourceSpans", []):
        for ss in rs.get("scopeSpans", []):
            for sp in ss.get("spans", []):
                attrs = {a["key"]: value(a.get("value", {})) for a in sp.get("attributes", [])}
                if attrs.get("openinference.span.kind") == "AGENT":
                    return sp, attrs
    return None, None


def load(trace_dir):
    runs, skipped = [], 0
    for f in sorted(trace_dir.glob("*.json")):
        try:
            doc = json.loads(f.read_text(encoding="utf-8"))
            sp, a = agent_span(doc)
            start, end = int(sp["startTimeUnixNano"]), int(sp["endTimeUnixNano"])
        except (OSError, ValueError, TypeError, KeyError):
            skipped += 1
            continue
        runs.append({
            "run": f.stem,
            "task": a.get("fac.task"),
            "skill": a.get("fac.skill") or sp.get("name"),
            "result": a.get("fac.result"),
            "start": start,
            "tokens": a.get("llm.token_count.total"),
            "cache_read": a.get("llm.token_count.prompt_details.cache_read"),
            "cache_write": a.get("llm.token_count.prompt_details.cache_write"),
            "fresh": fresh_prompt(a),
            "seconds": round((end - start) / 1e9, 1) if end >= start else None,
            "cost": a.get("llm.cost.total"),
            "tool_errors": tool_errors(doc),
        })
    return runs, skipped


def num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) else 0


def fresh_prompt(a):
    """這一輪真的重算的 input。trace.py 的 prompt 是三份的合計，減掉兩種快取就是它。"""
    whole = a.get("llm.token_count.prompt")
    if not isinstance(whole, (int, float)) or isinstance(whole, bool):
        return None
    return max(0, round(whole - num(a.get("llm.token_count.prompt_details.cache_read"))
                              - num(a.get("llm.token_count.prompt_details.cache_write")), 4))


def total(rs, k):
    return round(sum(num(r[k]) for r in rs), 4)


def share(part, whole):
    return round(part / whole, 3) if whole else None


def med(xs):
    xs = [x for x in xs if isinstance(x, (int, float)) and not isinstance(x, bool)]
    return statistics.median(xs) if xs else None


def drift(base, mine, min_runs):
    """這一站這段期間的中位數，對前幾天的中位數。前幾天不夠 min_runs 輪就不比。"""
    kind, pool = base
    out = {"baseline": kind, "baseline_runs": len(pool),
           "baseline_median_tokens": med(r["tokens"] for r in pool),
           "baseline_median_seconds": med(r["seconds"] for r in pool),
           "window_median_tokens": med(r["tokens"] for r in mine),
           "window_median_seconds": med(r["seconds"] for r in mine), "drift": None}
    if kind == "previous" and mine:
        out["drift"] = {k: (round(out[f"window_median_{k}"] / out[f"baseline_median_{k}"], 2)
                            if out[f"window_median_{k}"] is not None and out[f"baseline_median_{k}"] else None)
                        for k in ("tokens", "seconds")}
    return out


def main(argv):
    since_arg = None
    if argv[:1] == ["--since"] and len(argv) == 2:
        since_arg = argv[1]
    elif argv:
        sys.exit("用法：.factory/trace-stats.py [--since <YYYY-MM-DD、ISO 8601 或 YYYYMMDD-HHMMSS>]")
    since = parse_since(since_arg)
    now = datetime.now(timezone.utc)
    since_ns = int(since.timestamp() * 1e9)
    prev_since = since - max(now - since, timedelta(0))
    prev_ns = int(prev_since.timestamp() * 1e9)
    trace_dir, th = config()
    runs, skipped = load(trace_dir) if trace_dir.is_dir() else ([], 0)

    by_skill = {}
    for r in runs:
        by_skill.setdefault(r["skill"], []).append(r)
    window = [r for r in runs if r["start"] >= since_ns]
    previous = [r for r in runs if prev_ns <= r["start"] < since_ns]

    base_ns = int((since - timedelta(days=th["baseline_days"])).timestamp() * 1e9)
    baseline = {}
    for sk, rs in by_skill.items():
        before = [r for r in rs if base_ns <= r["start"] < since_ns]
        if len(before) >= th["min_runs"]:
            baseline[sk] = ("previous", before)
        else:
            baseline[sk] = ("with-window", [r for r in rs if r["start"] >= base_ns])

    outliers = []
    for r in window:
        kind, pool = baseline[r["skill"]]
        others = [o for o in pool if o is not r]
        if len(others) < th["min_runs"]:
            continue
        metrics = {}
        for metric in ("tokens", "seconds"):
            v, m = r[metric], med(o[metric] for o in others)
            if not isinstance(v, (int, float)) or not m:
                continue
            if v >= th["ratio_to_median"] * m:
                metrics[metric] = {"value": v, "median": m, "ratio": round(v / m, 2)}
        if metrics:
            # 一輪一筆。token 與時間各算一筆的話，同一輪會被數兩次（腳手架 #210）。
            outliers.append({"run": r["run"], "task": r["task"], "skill": r["skill"],
                             "ratio": max(x["ratio"] for x in metrics.values()), "metrics": metrics})

    outliers.sort(key=lambda o: -o["ratio"])

    tokens_of = {r["run"]: num(r["tokens"]) for r in window}
    all_tokens, all_previous = total(window, "tokens"), total(previous, "tokens")
    stations, report_outliers = {}, []
    for s, rs in by_skill.items():
        mine = total((r for r in window if r["skill"] == s), "tokens")
        before = total((r for r in previous if r["skill"] == s), "tokens")
        heavy = [o["run"] for o in outliers if o["skill"] == s and "tokens" in o["metrics"]]
        stations[s] = {
            "runs": len(rs),
            "runs_in_window": sum(1 for r in rs if r["start"] >= since_ns),
            "median_tokens": med(r["tokens"] for r in rs),
            "median_seconds": med(r["seconds"] for r in rs),
            "tokens_in_window": mine,
            "token_share": share(mine, all_tokens),
            "token_outlier_runs": len(heavy),
            "token_outlier_share": share(sum(tokens_of[h] for h in heavy), mine),
            "previous_tokens": before,
            "previous_token_share": share(before, all_previous),
            **drift(baseline[s], [r for r in rs if r["start"] >= since_ns], th["min_runs"]),
        }
    stations = dict(sorted(stations.items(), key=lambda kv: (-kv[1]["tokens_in_window"], str(kv[0]))))
    for s in stations:
        report_outliers += sorted((o for o in outliers if o["skill"] == s),
                                  key=lambda o: -tokens_of[o["run"]])[:REPORT_PER_STATION]

    fails = {}
    for r in window:
        if r["result"] in FAILED:
            fails.setdefault((r["task"], r["skill"]), []).append(r["run"])
    failed = [{"task": t, "skill": s, "runs": rs}
              for (t, s), rs in sorted(fails.items(), key=lambda kv: str(kv[0])) if len(rs) >= th["failed_runs"]]

    errs = {}
    for r in window:
        for k in r["tool_errors"]:
            e = errs.setdefault((k, r["skill"]), {"count": 0, "runs": set(), "tasks": set()})
            e["count"] += 1
            e["runs"].add(r["run"])
            if r["task"] is not None:
                e["tasks"].add(str(r["task"]))
    tool_errs = sorted(({"kind": k, "skill": s, "count": e["count"], "runs": len(e["runs"]),
                         "tasks": len(e["tasks"])}
                        for (k, s), e in errs.items() if len(e["runs"]) >= th["min_runs"]),
                       key=lambda x: (-x["runs"], -x["count"], x["kind"]))[:TOOL_ERRORS_MAX]

    def sums(rs):
        out = {"runs": len(rs),
               **{k: total(rs, k) for k in ("tokens", "cost", "seconds",
                                            "fresh", "cache_write", "cache_read")}}
        out["cache_hit"] = share(out["cache_read"],
                                 out["fresh"] + out["cache_write"] + out["cache_read"])
        return out
    out = {
        "since": since.isoformat(),
        "thresholds": th,
        "window": sums(window),
        "previous": {"since": prev_since.isoformat(), "until": since.isoformat(),
                     "complete": bool(runs) and min(r["start"] for r in runs) <= prev_ns, **sums(previous)},
        "stations": stations,
        "outlier_runs": len(outliers),
        "outliers": outliers[:int(th["max_listed"])],
        "report_outliers": report_outliers,
        "failed": failed,
        "tool_errors": tool_errs,
        "skipped": skipped,
    }
    if not trace_dir.is_dir():
        out["note"] = f"沒有動作紀錄：{trace_dir.relative_to(ROOT) if trace_dir.is_relative_to(ROOT) else trace_dir} 不存在"
    json.dump(out, sys.stdout, ensure_ascii=False, indent=1)
    print()


if __name__ == "__main__":
    main(sys.argv[1:])
