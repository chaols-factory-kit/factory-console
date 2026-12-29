#!/usr/bin/env python3
"""工人跑在輔機上（腳手架 #354）。**整檔共用，腳手架維護。雜湊守它。**

主機派工，輔機只跑工人。輔機沒有派工程式，不自己找事做；狀態、證據、控制台都留在主機。
哪幾台、各幾個位子寫在 .factory/factory.json 的 dispatch.machines。沒寫就沒有人叫這一份。

接在 sandbox.py 的 run：派工給了環境變數 FAC_MACHINE，那一個工人就由這裡起在輔機上。
run-worker.sh 不用改，它看到的還是一個等得到結束碼的指令。

這一份兩邊都跑。主機把它跟 sandbox.py 一起送到輔機，用內容的雜湊當目錄名，所以兩邊一定同一版。

斷線靠一條規則：**輔機超過 LEASH 秒沒有收到主機的訊號就停掉工人。**
主機從最後一次送訊號算起，等得比它久才放手。所以不會兩個工人做同一筆。

權杖從 SSH 的標準輸入交過去，只放在輔機的記憶體（/dev/shm），唯讀掛進 container。
不進指令列、不進 docker 的設定、不寫進硬碟。

用法：
    remote.py status [工廠]            問每一台輔機，寫 .factory/dispatch-machines.json
    remote.py end <編號> [工廠]        停掉輔機上的那一輪。停不到就等到它一定自己停了
    remote.py image <機器> [工廠]      把主機的工人映像送到那一台
    remote.py agent <動作>             輔機那一側。主機叫的，不要手動跑
"""

import contextlib
import fcntl
import hashlib
import json
import os
import platform
import shlex
import shutil
import signal
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import sandbox  # noqa: E402

# 輔機多久沒收到主機的訊號就停掉工人。FAC_REMOTE_LEASH 只給測試用，會跟著工作送過去。
LEASH = int(os.environ.get("FAC_REMOTE_LEASH") or 600)
# 主機放手之前，在 LEASH 之外再多等的：一次連線最久的時間，加上停掉 container 的時間。
MARGIN = min(120, LEASH)
# 知道工人跑完了、只差收結果的，斷線多久才放棄重跑。沒有人在跑，等久一點不會做重複。
DONE_WAIT = 3600
CONNECT_SECONDS = 5
CALL_SECONDS = min(30, LEASH)
POLL_SECONDS = float(os.environ.get("FAC_REMOTE_POLL") or 2)
CHUNK = 1 << 20
KEEP_DAYS = 7
STATUS_SECONDS = 50
# 連續幾次問不到才記成連不上。
MISSES = 2
# 還沒起工人就出錯。派工看到它就改在主機跑，不記成工人失敗。
NOT_STARTED = 75
# 起了之後救不回來。跟被砍掉一樣，派工放回隊列。
LOST = 137
MACHINES_FILE = ".factory/dispatch-machines.json"
# 每一次真的去問，每一台輔機一行（腳手架 #372）。dispatch-machines.json 只有最新一次，斷過線事後查不到。
# 主機自己的數字已經在 dispatch-rounds.jsonl，不重複記。
MACHINES_LOG = ".factory/dispatch-machines.jsonl"
# 留幾天。跟 dispatch-rounds.jsonl 同一格：factory.json 的 dispatch.round_log_days。
LOG_DAYS = 30
MAIN = "main"
# 工人寫的、要收回來的。只收一般檔案，符號連結不收：它指得到主機上的任何地方。
COLLECT = (".factory/evidence", ".factory/tmp")
RUN_LABEL = "fac.remote"


class Unreachable(Exception):
    """連不到，或連到一半斷了。對方可能做了、也可能沒做。"""


class Refused(Exception):
    """連到了，對方說不行。"""


def say(text):
    print(f"輔機   {text}", file=sys.stderr, flush=True)


def now_utc():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def write_json(path: Path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def read_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def base_dir() -> Path:
    """主機與輔機各自放自己的東西。不在工廠目錄裡：工廠目錄整個掛進工人的 container。"""
    return Path(os.environ.get("FAC_REMOTE_DIR") or Path.home() / ".cache" / "factory-remote")


def safe_id(name: str) -> str:
    if not name or not all(c.isalnum() or c in "-_." for c in name) or name.startswith("."):
        raise Refused(f"編號不合規則：{name!r}")
    return name


# ── 主機這一側 ──


def machines(conf):
    """登記的輔機：[{name, ssh, slots}]。寫錯的丟 ValueError，不猜。"""
    out = []
    for m in (conf.get("dispatch") or {}).get("machines") or []:
        if not isinstance(m, dict):
            raise ValueError("dispatch.machines 每一台要是 {name, ssh, slots}")
        name, ssh, slots = m.get("name"), m.get("ssh"), m.get("slots")
        if not isinstance(name, str) or not name.strip() or name == MAIN or name in [x["name"] for x in out]:
            raise ValueError(f"dispatch.machines 的 name 要不重複，也不能是 {MAIN}：{name!r}")
        if not isinstance(ssh, str) or not ssh or ssh.startswith("-") or any(c.isspace() for c in ssh):
            raise ValueError(f"dispatch.machines 的 {name} 沒有寫 ssh，要是 ~/.ssh/config 裡的名字")
        if not isinstance(slots, int) or isinstance(slots, bool) or not 0 <= slots <= 32:
            raise ValueError(f"dispatch.machines 的 {name} 的 slots 要是 0 到 32 的整數")
        skills = m.get("skills")
        if skills is not None and (not isinstance(skills, list) or not all(isinstance(x, str) and x for x in skills)):
            raise ValueError(f"dispatch.machines 的 {name} 的 skills 要是站名的清單，或不寫")
        out.append({"name": name, "ssh": ssh, "slots": slots, "skills": skills})
    return out


def machine(conf, name):
    for m in machines(conf):
        if m["name"] == name:
            return m
    raise ValueError(f"factory.json 的 dispatch.machines 沒有 {name}")


def ssh_argv():
    """同一條連線重複用。通道的檔案不能放在工人看得到的地方：拿得到它就連得進輔機。"""
    sockets = base_dir() / "ssh"
    sockets.mkdir(parents=True, exist_ok=True)
    sockets.chmod(0o700)
    return [*shlex.split(os.environ.get("FAC_SSH") or "ssh"),
            "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes",
            "-o", f"ConnectTimeout={CONNECT_SECONDS}",
            "-o", "ServerAliveInterval=5", "-o", "ServerAliveCountMax=2",
            "-o", "ControlMaster=auto", "-o", f"ControlPath={sockets}/%C", "-o", "ControlPersist=120"]


def agent_files():
    here = Path(__file__).resolve().parent
    return {n: (here / n).read_bytes() for n in ("remote.py", "sandbox.py")}


def agent_name():
    files = agent_files()
    return "agent-" + hashlib.sha256(b"\0".join(files[k] for k in sorted(files))).hexdigest()[:16]


def ssh_run(m, command, data=b"", timeout=CALL_SECONDS):
    try:
        done = subprocess.run([*ssh_argv(), m["ssh"], command], input=data, capture_output=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise Unreachable(f"{timeout} 秒沒有回應") from None
    except OSError as e:
        raise Unreachable(f"起不了 ssh：{e}") from None
    if done.returncode == 255:
        lines = done.stderr.decode(errors="replace").strip().splitlines()
        raise Unreachable(lines[-1][-200:] if lines else "SSH 斷了")
    return done


def call(m, op, args=None, data=b"", timeout=CALL_SECONDS):
    """叫輔機做一件事。參數走標準輸入，不進指令列。回 (JSON, 後面的位元組)。"""
    name = agent_name()
    send = json.dumps(args or {}, ensure_ascii=False).encode() + b"\n" + data
    command = (f'f="${{FAC_REMOTE_DIR:-$HOME/.cache/factory-remote}}/{name}/remote.py"; '
               f'[ -f "$f" ] || exit 97; exec python3 "$f" agent {op}')
    done = ssh_run(m, command, send, timeout)
    if done.returncode == 97:
        install_agent(m, name)
        done = ssh_run(m, command, send, timeout)
    if done.returncode != 0:
        lines = done.stderr.decode(errors="replace").strip().splitlines()
        raise Refused(lines[-1][-300:] if lines else f"結束碼 {done.returncode}")
    head, _, rest = done.stdout.partition(b"\n")
    try:
        return json.loads(head), rest
    except ValueError:
        # 答到一半斷線，ssh 不一定回 255。
        raise Unreachable("回答不完整") from None


def install_agent(m, name):
    """一個檔案送一次，大小對了才換成正式的名字。兩個同時送也沒關係，內容一樣。"""
    base = '"${FAC_REMOTE_DIR:-$HOME/.cache/factory-remote}"'
    made = ssh_run(m, f'umask 077; mkdir -p {base} && mktemp -d {base}/.agent-XXXXXX')
    tmp = made.stdout.decode().strip()
    if made.returncode != 0 or not tmp:
        raise Refused(f"建不了目錄：{made.stderr.decode(errors='replace').strip()[-200:]}")
    q = shlex.quote(tmp)
    for k, v in agent_files().items():
        if ssh_run(m, f'cat > {q}/{k} && [ "$(wc -c < {q}/{k})" -eq {len(v)} ]', v).returncode != 0:
            raise Unreachable("送程式過去的時候斷了")
    ssh_run(m, f'if [ -d {base}/{name} ]; then rm -rf {q}; else mv {q} {base}/{name}; fi')


def rsync(m, args, timeout):
    env = {**os.environ, "RSYNC_RSH": shlex.join(ssh_argv())}
    try:
        done = subprocess.run(["rsync", "-a", "--timeout=30", *args], env=env, capture_output=True, text=True,
                              errors="replace", timeout=timeout)
    except subprocess.TimeoutExpired:
        raise Unreachable(f"傳檔 {timeout} 秒沒傳完") from None
    except OSError as e:
        raise Refused(f"起不了 rsync：{e}") from None
    if done.returncode != 0:
        why = (done.stderr.strip().splitlines() or [f"rsync 結束碼 {done.returncode}"])[-1][-200:]
        # 10、12、30、35、255 是連線的問題。24 是傳的途中檔案不見了，其他是真的錯。
        raise (Unreachable if done.returncode in (10, 12, 30, 35, 255) else Refused)(why)


def factory_id(root: Path) -> str:
    return f"{root.name}-{hashlib.sha256(str(root).encode()).hexdigest()[:8]}"


def ticket(root: Path, run_id: str) -> Path:
    """主機記的：這一輪送出去了、最後一次送訊號是什麼時候。主機重開之後靠它接回來。"""
    return base_dir() / "sent" / factory_id(root) / f"{safe_id(run_id)}.json"


def unfinished(root: Path, run_id) -> bool:
    """送出去了，還不知道結局。"""
    return bool(run_id) and ticket(root, run_id).is_file()


@contextlib.contextmanager
def turn(name):
    """同一台輔機一次準備一筆。兩筆同時推同一個 repo 會互相擋。"""
    path = base_dir() / f"{hashlib.sha256(name.encode()).hexdigest()[:12]}.lock"
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        yield


def git(args, cwd, env=None, timeout=300):
    try:
        done = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, errors="replace",
                              env=env, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise Unreachable(f"git {args[0]} {timeout} 秒沒做完") from None
    if done.returncode != 0:
        raise Refused(f"git {args[0]}：{(done.stderr.strip().splitlines() or ['失敗'])[-1][-200:]}")
    return done.stdout.strip()


def deps_of():
    """派工認出來的現成依賴：{slot, paths}。沒有就讓工人自己裝（腳手架 #353）。"""
    try:
        d = json.loads(os.environ.get("FAC_DEPS_SLOT") or "null")
    except ValueError:
        return None
    return d if isinstance(d, dict) and Path(d.get("slot", "")).is_dir() and d.get("paths") else None


def send_work(m, root: Path, tree: Path, run_id: str):
    """把這一筆送過去：commit、沒 commit 的改動、派工寫的 .factory/tmp/、依賴。"""
    deps = deps_of()
    with turn(m["name"]):
        origin = git(["remote", "get-url", "origin"], root)
        got, _ = call(m, "repo", {"root": str(root), "origin": origin,
                                  "slot": Path(deps["slot"]).name if deps else ""})
        # 連 GitHub 上有的 commit 也從這裡推：區網比較快，私有的 repo 也不用把權杖給輔機的 git。
        env = {**os.environ, "GIT_SSH_COMMAND": shlex.join(ssh_argv())}
        git(["push", "-q", "--force", "--prune", f"{m['ssh']}:{root}",
             "+refs/remotes/origin/*:refs/remotes/origin/*", "^refs/remotes/origin/HEAD"], root, env)
        git(["push", "-q", "--force", f"{m['ssh']}:{root}", f"+HEAD:refs/fac/{run_id}"], tree, env)
        default = subprocess.run(["git", "rev-parse", "--abbrev-ref", "origin/HEAD"], cwd=root,
                                 capture_output=True, text=True).stdout.strip()
        if deps and not got.get("slot"):
            say(f"{m['name']} 還沒有這一份依賴，送一次")
            slot = Path(deps["slot"])
            rsync(m, [f"{slot}/", f"{m['ssh']}:{got['deps']}/.in-{slot.name}/"], 1200)
        call(m, "tree", {"root": str(root), "tree": str(tree), "id": run_id, "default": default}, timeout=120)
        skip = [f"--exclude=/{p}" for p in (deps["paths"] if deps else [])]
        rsync(m, ["--delete", "--exclude=/.git", *skip, f"{tree}/", f"{m['ssh']}:{tree}/"], 600)
        if deps:
            call(m, "deps", {"tree": str(tree), "slot": Path(deps["slot"]).name, "paths": deps["paths"]}, timeout=300)


def secrets_of(names, folders):
    """只有名字的環境變數，與唯讀掛進去的目錄（GitHub 權杖那一個）。送的時候才讀，不留。"""
    env = {n: os.environ.get(n, "") for n in names}
    mounts = []
    for src, dst in folders:
        files = {f.name: f.read_text(encoding="utf-8") for f in sorted(Path(src).iterdir())
                 if f.is_file() and not f.name.endswith(".new")}
        mounts.append({"dst": dst, "files": files})
    return {"env": env, "mounts": mounts}


def tidy(m, root, tree, run_id):
    """叫輔機清掉這一輪。沒送到也沒關係，那邊過 KEEP_DAYS 天自己清。"""
    with contextlib.suppress(Unreachable, Refused):
        call(m, "drop", {"id": run_id, "root": str(root), "tree": str(tree)}, timeout=60)


def run(a, command):
    """sandbox.py 的 run，工人在輔機上。回結束碼。"""
    # sandbox.py 在工廠裡的 .factory/ 底下。
    root = Path(__file__).resolve().parent.parent
    conf = json.loads((root / ".factory" / "factory.json").read_text(encoding="utf-8"))
    run_id = safe_id(os.environ.get("FAC_REMOTE_ID") or a.name or "")
    m = machine(conf, os.environ["FAC_MACHINE"])
    tree = Path(a.cwd)
    log_path = next((Path(e.split("=", 1)[1]) for e in a.env if e.startswith("FAC_RUN_LOG=")), None)
    note = ticket(root, run_id)
    names = [e for e in a.env if "=" not in e]
    fresh = not note.is_file()
    if fresh:
        try:
            say(f"送到 {m['name']}")
            started = time.monotonic()
            send_work(m, root, tree, run_id)
            say(f"送好了（{time.monotonic() - started:.0f} 秒）。工人在 {m['name']} 上：{a.name}")
        except (Unreachable, Refused, OSError) as e:
            say(f"{m['name']} 用不了，這一筆還沒起工人：{e}")
            tidy(m, root, tree, run_id)
            return NOT_STARTED
        spec = {"id": run_id, "name": a.name, "image": a.image, "command": command, "root": str(root),
                "tree": str(tree), "labels": dict(x.split("=", 1) for x in a.label), "leash": LEASH,
                "env": [e for e in a.env if "=" in e], "log": str(log_path or ""),
                "paths": sorted({str(root), str(tree), *a.path})}
        # 先記再起。起到一半斷了，也知道那邊可能有一個在跑。
        write_json(note, {"machine": m["name"], "id": run_id, "name": a.name, "tree": str(tree),
                          "log": str(log_path or ""), "leash": LEASH, "beat": time.time() + 60, "acked": False})
        try:
            call(m, "start", spec, json.dumps(secrets_of(names, a.read_only)).encode(), timeout=60)
            write_json(note, {**read_json(note), "acked": True})
        except Refused as e:
            tidy(m, root, tree, run_id)
            note.unlink(missing_ok=True)
            say(f"{m['name']} 起不了工人：{e}")
            return NOT_STARTED
        except Unreachable as e:
            say(f"起工人的時候斷了，不知道起了沒有：{e}")
    else:
        old = read_json(note) or {}
        say(f"接回 {m['name']} 上的 {old.get('name') or run_id}")
        if old.get("log") and old["log"] != str(log_path or ""):
            # 從頭再收一次，寫進這一次的紀錄檔。舊的那半份留著會多算一輪。
            Path(old["log"]).unlink(missing_ok=True)
        write_json(note, {**old, "log": str(log_path or "")})
    return follow(m, root, run_id, log_path, lambda: secrets_of([], a.read_only))


def follow(m, root: Path, run_id: str, log_path, fresh_secrets=None):
    """跟著輔機上的那一輪，直到收齊或放手。輸出照樣印出來，動作紀錄照樣一行一行寫。

    收到回答才算送到訊號，但**放手的時間從最後一次「送出」算**：回答丟了，訊號可能已經到了。
    所以斷線滿 LEASH 秒就不再送訊號，只問狀況；從那時起再過 LEASH + MARGIN 秒，輔機一定停了。"""
    note = ticket(root, run_id)
    rec = read_json(note) or {}
    leash = rec.get("leash") or LEASH
    sent = rec.get("beat") or time.time()
    # 主機離開很久才回來的話，heard 是很久以前：先不送訊號，問了再說。
    heard = min(time.time(), sent)
    done = False
    at = {"out": 0, "log": 0}
    out = None
    if log_path:
        log_path.parent.mkdir(parents=True, exist_ok=True)
        out = open(log_path, "wb")
    known = None
    down = False
    try:
        while True:
            beat = time.time() - heard <= leash
            payload = b""
            if fresh_secrets and beat:
                with contextlib.suppress(OSError):
                    now = fresh_secrets()
                    if now != known:
                        payload = json.dumps(now).encode()
            if beat:
                sent = time.time() + CALL_SECONDS
                write_json(note, {**(read_json(note) or rec), "beat": sent})
            try:
                head, body = call(m, "poll", {"id": run_id, "beat": beat, **at}, payload)
            except (Unreachable, Refused) as e:
                if not down:
                    say(f"{m['name']} 連不上（{e}）。工人照跑，連上再接著收")
                    down = True
                if time.time() > (heard + DONE_WAIT if done else sent + leash + MARGIN):
                    note.unlink(missing_ok=True)
                    say(f"{m['name']} 斷線太久，那邊的工人已經自己停了。這一筆放回隊列")
                    return LOST
                time.sleep(min(10, max(POLL_SECONDS, 1)))
                continue
            if payload:
                known = now
            if down:
                say(f"{m['name']} 接回來了")
                down = False
            if head["state"] != "none":
                heard = time.time()
            n = head["out"]
            sys.stdout.buffer.write(body[:n])
            sys.stdout.buffer.flush()
            if out:
                out.write(body[n:])
                out.flush()
            at = {"out": at["out"] + n, "log": at["log"] + len(body) - n}
            if head["more"]:
                continue
            if head["state"] == "none":
                rec = read_json(note) or {}
                if not rec.get("acked"):
                    try:
                        call(m, "drop", {"id": run_id, "root": str(root), "tree": rec["tree"]}, timeout=120)
                    except (Unreachable, Refused):
                        time.sleep(POLL_SECONDS)
                        continue
                    note.unlink(missing_ok=True)
                    say(f"{m['name']} 沒有起工人")
                    return NOT_STARTED
                tidy(m, root, rec["tree"], run_id)
                note.unlink(missing_ok=True)
                say(f"{m['name']} 上的工人不見了（那一台重開過，或被清掉）。這一筆放回隊列")
                return LOST
            if head["state"] == "done":
                done = True
                got = collect(m, root, run_id, head)
                if got is not False:
                    note.unlink(missing_ok=True)
                    if head.get("expired"):
                        say("斷線太久，輔機自己停掉了工人")
                    return LOST if got is None or head.get("expired") else head["exit"]
            time.sleep(POLL_SECONDS)
    finally:
        if out:
            out.close()


def digest(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for part in iter(lambda: f.read(CHUNK), b""):
            h.update(part)
    return h.hexdigest()


def inside(rel: str) -> bool:
    parts = Path(rel).parts
    return not rel.startswith("/") and ".." not in parts and any(rel.startswith(c + "/") for c in COLLECT)


def collect(m, root: Path, run_id: str, head):
    """收結果。先收進暫存、逐個比對雜湊，全對才換進正式的位置，然後才叫輔機清掉。

    收齊回 True。收到一半斷線回 False，下一次從頭比；正式的位置不會出現半份。永遠收不了的回 None。"""
    tree = Path((read_json(ticket(root, run_id)) or {}).get("tree") or "")
    files = head.get("files") or {}
    bad = [f for f in files if not inside(f)]
    if bad or not tree.is_dir():
        say(f"收不了：{'清單裡有不該有的路徑 ' + bad[0] if bad else f'{tree} 不在了'}")
        return None
    stage = tree / ".factory" / f".in-{run_id}"
    try:
        stage.mkdir(parents=True, exist_ok=True)
        if files:
            listing = stage.with_name(f".list-{run_id}")
            listing.write_text("\0".join(files) + "\0", encoding="utf-8")
            # 不帶 -a 的 -l：符號連結不收。
            rsync(m, ["--no-links", "--from0", f"--files-from={listing}", f"{m['ssh']}:{tree}/", f"{stage}/"], 1200)
            listing.unlink()
        for rel, want in files.items():
            if (stage / rel).is_symlink() or not (stage / rel).is_file() or digest(stage / rel) != want:
                raise Unreachable(f"{rel} 沒有收完整")
    except (Unreachable, Refused, OSError) as e:
        say(f"結果還沒收齊：{e}。再收一次")
        return False
    for part in COLLECT:
        if (tree / part).is_dir():
            shutil.rmtree(tree / part)
        if (stage / part).is_dir():
            (tree / part).parent.mkdir(parents=True, exist_ok=True)
            os.rename(stage / part, tree / part)
    shutil.rmtree(stage, ignore_errors=True)
    say(f"收齊 {len(files)} 個檔案，雜湊都對")
    # 收齊了才叫它清。
    tidy(m, root, tree, run_id)
    return True


def end(root: Path, run_id: str) -> int:
    """停掉那一輪，不收結果。回來的時候，輔機上一定沒有那個工人了。"""
    note = ticket(root, run_id)
    rec = read_json(note)
    if not rec:
        return LOST
    conf = json.loads((root / ".factory" / "factory.json").read_text(encoding="utf-8"))
    while True:
        try:
            call(machine(conf, rec["machine"]), "drop", {"id": run_id, "root": str(root), "tree": rec["tree"]}, timeout=120)
            break
        except ValueError as e:
            say(f"{e}。等它自己停")
        except (Unreachable, Refused) as e:
            say(f"停不到 {rec['machine']} 上的工人：{e}")
        if time.time() > rec.get("beat", 0) + (rec.get("leash") or LEASH) + MARGIN:
            break
        time.sleep(10)
    note.unlink(missing_ok=True)
    return LOST


# ── 每一台的狀況 ──


def local_status(conf, prefix="fac-"):
    """這一台的 CPU、記憶體、映像與在跑的 container。主機與輔機都用它。"""
    def cpu():
        nums = [int(x) for x in Path("/proc/stat").read_text().split("\n", 1)[0].split()[1:9]]
        return sum(nums), nums[3] + nums[4]
    t0, i0 = cpu()
    time.sleep(0.3)
    t1, i1 = cpu()
    mem = {k: int(v.split()[0]) * 1024 for k, v in
           (line.split(":", 1) for line in Path("/proc/meminfo").read_text().splitlines()) if v.split()}
    box = sandbox.pick(conf)
    image = ((conf.get("worker") or {}).get("container") or {}).get("image") or ""
    down = box.down()
    return {"arch": platform.machine(), "cpus": os.cpu_count(),
            "cpu_percent": round(100 * (1 - (i1 - i0) / max(1, t1 - t0))),
            "memory_total": mem.get("MemTotal", 0), "memory_used": mem.get("MemTotal", 0) - mem.get("MemAvailable", 0),
            "sandbox_down": down, "image": box.labels(image) if image and not down else None,
            "workers": [w for w in box.ps("fac.task") if w["name"].startswith(prefix)] if not down else []}


def usable(mine, theirs):
    """這一台現在能不能派。能回空字串，不能回原因。"""
    if theirs.get("sandbox_down"):
        return f"執行層沒起來：{theirs['sandbox_down']}"
    if theirs.get("arch") != mine.get("arch"):
        return f"處理器是 {theirs.get('arch')}，主機是 {mine.get('arch')}，映像不能共用"
    if not (mine.get("image") or {}).get("fac.recipe"):
        return "主機的工人映像沒有版本標記，比不出來。重建一次就有"
    if theirs.get("image") != mine.get("image"):
        return "工人映像跟主機不一樣"
    return ""


def ask(m, conf):
    return call(m, "status", {"conf": {"worker": conf.get("worker")}}, timeout=20)[0]


def refresh(root: Path, conf, force=False):
    """問每一台，寫 dispatch-machines.json。控制台只讀這個檔案，它不連輔機。

    派工每一次重排、cron 每一次叫醒都來這裡；離上次不到 STATUS_SECONDS 秒就不問。
    不用等派工的鎖：一輪派工跑多久，都不會擋住它。沒登記輔機就什麼都不做。"""
    path = root / MACHINES_FILE
    try:
        listed = machines(conf)
    except ValueError:
        return
    if not listed:
        path.unlink(missing_ok=True)
        return
    if not force and path.is_file() and 0 <= time.time() - path.stat().st_mtime < STATUS_SECONDS:
        return
    base_dir().mkdir(parents=True, exist_ok=True)
    with open(base_dir() / f"status-{factory_id(root)}.lock", "w") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        before = {r.get("name"): r for r in (read_json(path) or {}).get("machines") or [] if isinstance(r, dict)}
        mine = local_status(conf)
        at = now_utc()
        rows = [{"name": MAIN, "slots": int((conf.get("dispatch") or {}).get("parallel", 1) or 1),
                 "reachable": True, "usable": True, "reason": "", "last_seen": at, "misses": 0, **mine}]
        for m in listed:
            last = before.get(m["name"]) or {}
            try:
                got = ask(m, conf)
                why = usable(mine, got)
                rows.append({"name": m["name"], "slots": m["slots"], "reachable": True, "usable": not why,
                             "reason": why, "last_seen": at, "misses": 0, **got})
            except (Unreachable, Refused) as e:
                misses = last.get("misses", 0) + 1
                rows.append({**last, "name": m["name"], "slots": m["slots"], "misses": misses, "usable": False,
                             "reachable": bool(last.get("reachable")) and misses < MISSES,
                             "last_seen": last.get("last_seen"), "reason": str(e)})
        write_json(path, {"asked": at, "machines": rows})
        log_machines(root, conf, at, rows[1:])


def log_machines(root: Path, conf, at, rows):
    """每一台輔機記一行。問不到的那一行 CPU 與記憶體是 null，不沿用上一次：照抄就變成斷線時還有用量。
    不寫原因的原文：裡面可能有位址與 SSH 的錯誤。寫不成只印警告。"""
    lines = []
    for r in rows:
        ok = r.get("misses") == 0
        lines.append(json.dumps({
            "at": at, "name": r.get("name"), "answered": ok, "reachable": bool(r.get("reachable")),
            "usable": bool(r.get("usable")), "slots": r.get("slots"),
            "cpus": r.get("cpus") if ok else None, "cpu_percent": r.get("cpu_percent") if ok else None,
            "memory_used": r.get("memory_used") if ok else None,
            "memory_total": r.get("memory_total") if ok else None,
            "workers": len(r.get("workers") or []) if ok else None}, ensure_ascii=False) + "\n")
    path = root / MACHINES_LOG
    try:
        with open(path, "a", encoding="utf-8") as f:
            f.write("".join(lines))
        trim_log(path, (conf.get("dispatch") or {}).get("round_log_days", LOG_DAYS))
    except (OSError, ValueError, TypeError) as e:
        say(f"{MACHINES_LOG} 寫不了：{e}")


def trim_log(path: Path, days):
    """丟掉超過保留天數的行。只讀第一行判斷要不要動，平常不花力氣。"""
    cutoff = (datetime.now(timezone.utc) - timedelta(days=float(days))).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(path, encoding="utf-8") as f:
        try:
            first = json.loads(f.readline() or "{}").get("at", "")
        except ValueError:
            first = ""
    if first and first >= cutoff:
        return
    keep = []
    with open(path, encoding="utf-8") as f:
        for l in f:
            try:
                if json.loads(l).get("at", "") >= cutoff:
                    keep.append(l)
            except ValueError:
                continue
    tmp = path.with_name(f".{path.name}.{os.getpid()}")
    tmp.write_text("".join(keep), encoding="utf-8")
    os.replace(tmp, path)


def ready(root: Path, m, conf) -> str:
    """派之前自己再問一次，不看檔案裡的記號。能派回空字串，不能回原因。

    只差映像不一樣，就在背景把主機的送過去，這一筆先在主機跑。"""
    try:
        why = usable(local_status(conf), ask(m, conf))
    except (Unreachable, Refused) as e:
        return f"連不上：{e}"
    if why == "工人映像跟主機不一樣":
        subprocess.Popen([sys.executable, str(Path(__file__).resolve()), "image", m["name"], str(root)],
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)
        return why + "，正在送過去"
    return why


def send_image(root: Path, name: str) -> int:
    """主機的映像原封不動送過去，不在輔機重建：重建會抓到不同版的基底，兩台就不一樣了。"""
    conf = json.loads((root / ".factory" / "factory.json").read_text(encoding="utf-8"))
    m = machine(conf, name)
    image = conf["worker"]["container"]["image"]
    box = sandbox.pick(conf)
    base_dir().mkdir(parents=True, exist_ok=True)
    with open(base_dir() / f"image-{hashlib.sha256(name.encode()).hexdigest()[:12]}.lock", "w") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 0
        if ask(m, conf).get("image") == box.labels(image):
            return 0
        save = subprocess.Popen(box.save(image), stdout=subprocess.PIPE)
        load = subprocess.run([*ssh_argv(), m["ssh"], shlex.join(box.load())], stdin=save.stdout,
                              capture_output=True, text=True, errors="replace")
        save.stdout.close()
        if save.wait() != 0 or load.returncode != 0:
            say(f"映像送不到 {name}：{load.stderr.strip()[-200:]}")
            return 1
        return 0


# ── 輔機這一側 ──


def run_dir(run_id) -> Path:
    return base_dir() / "runs" / safe_id(run_id)


def secret_dir(run_id) -> Path:
    """權杖只放記憶體。/dev/shm 不在就不起，不退回硬碟。"""
    shm = Path("/dev/shm")
    if not shm.is_dir() or not os.path.ismount(shm):
        raise Refused("這一台沒有 /dev/shm，權杖沒有地方放")
    return shm / f"factory-remote-{os.getuid()}" / safe_id(run_id)


def put_secrets(run_id, data):
    root = secret_dir(run_id)
    root.parent.mkdir(mode=0o700, exist_ok=True)
    root.mkdir(mode=0o700, exist_ok=True)

    def put(folder, files):
        folder.mkdir(mode=0o700, exist_ok=True)
        for k, v in files.items():
            if "/" in k or k.startswith("."):
                raise Refused("權杖的名字不合規則")
            tmp = folder / f".{k}"
            with open(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
                f.write(v)
            os.replace(tmp, folder / k)
    if data.get("env"):
        put(root / "env", data["env"])
    for i, mount in enumerate(data.get("mounts") or []):
        put(root / f"mount-{i}", mount["files"])


def up_for() -> float:
    """開機到現在，睡眠也算。拿來量多久沒訊號：牆上的鐘會被調，睡著的時間又不能不算。"""
    return time.clock_gettime(time.CLOCK_BOOTTIME)


def touch_beat(d: Path):
    (d / "beat").write_text(f"{up_for()} {time.time()}")


def silent_for(d: Path) -> float:
    """兩個鐘都看，取久的：虛擬機跟著主人睡著時，開機的鐘可能沒走。"""
    try:
        boot, wall = (float(x) for x in (d / "beat").read_text().split())
    except (OSError, ValueError):
        return 0
    return max(up_for() - boot, time.time() - wall)


def watcher_alive(d: Path) -> bool:
    try:
        pid = int((d / "pid").read_text())
        return d.name.encode() in Path(f"/proc/{pid}/cmdline").read_bytes()
    except (OSError, ValueError):
        return False


def agent_status(a, _):
    prune()
    return local_status(a["conf"])


def prune():
    old = time.time() - KEEP_DAYS * 86400
    for d in [*(base_dir() / "runs").glob("*"), *(base_dir() / "deps").glob("*"), *base_dir().glob(".agent-*")]:
        with contextlib.suppress(OSError):
            if d.stat().st_mtime < old and not watcher_alive(d):
                spec = read_json(d / "spec.json")
                shutil.rmtree(d)
                if spec:
                    drop_tree(Path(spec["root"]), Path(spec["tree"]))


def quiet(argv, cwd=None):
    done = subprocess.run(argv, cwd=cwd, capture_output=True, text=True, errors="replace")
    if done.returncode != 0:
        raise Refused(f"{argv[0]} {argv[1]}：{(done.stderr.strip().splitlines() or ['失敗'])[-1][-200:]}")
    return done.stdout.strip()


def agent_repo(a, _):
    root = Path(a["root"])
    if not (root / ".git").exists():
        root.mkdir(parents=True, exist_ok=True)
        quiet(["git", "init", "-q"], root)
    if subprocess.run(["git", "remote", "get-url", "origin"], cwd=root, capture_output=True).returncode != 0:
        quiet(["git", "remote", "add", "origin", a["origin"]], root)
    quiet(["git", "remote", "set-url", "origin", a["origin"]], root)
    deps = base_dir() / "deps"
    deps.mkdir(parents=True, exist_ok=True)
    return {"deps": str(deps), "slot": bool(a["slot"]) and (deps / safe_id(a["slot"])).is_dir()}


def agent_tree(a, _):
    root, tree = Path(a["root"]), Path(a["tree"])
    # 同一個 worktree 上一輪還在跑的，先停掉。主機放手了才會再派到這裡。
    for d in (base_dir() / "runs").glob("*"):
        spec = read_json(d / "spec.json") or {}
        if spec.get("tree") == str(tree):
            stop(d)
            shutil.rmtree(d, ignore_errors=True)
    if a.get("default"):
        subprocess.run(["git", "symbolic-ref", "refs/remotes/origin/HEAD", f"refs/remotes/{a['default']}"],
                       cwd=root, capture_output=True)
    drop_tree(root, tree)
    tree.parent.mkdir(parents=True, exist_ok=True)
    quiet(["git", "worktree", "add", "-q", "--detach", str(tree), f"refs/fac/{safe_id(a['id'])}"], root)
    (root / ".factory" / "runs").mkdir(parents=True, exist_ok=True)
    return {}


def drop_tree(root: Path, tree: Path):
    subprocess.run(["git", "worktree", "remove", "--force", str(tree)], cwd=root, capture_output=True)
    if tree.name and tree != root and tree.exists():
        shutil.rmtree(tree, ignore_errors=True)
    subprocess.run(["git", "worktree", "prune"], cwd=root, capture_output=True)


def agent_deps(a, _):
    deps, name, tree = base_dir() / "deps", safe_id(a["slot"]), Path(a["tree"])
    draft = deps / f".in-{name}"
    if not (deps / name).is_dir():
        os.rename(draft, deps / name)
    for p in a["paths"]:
        dst = tree / p
        if ".." in Path(p).parts or not dst.parent.resolve().is_relative_to(tree.resolve()):
            raise Refused(f"{p} 指到 worktree 外面")
        if dst.is_symlink() or dst.is_file():
            dst.unlink()
        elif dst.exists():
            shutil.rmtree(dst)
        quiet(["cp", "-a", str(deps / name / p), str(dst)])
    os.utime(deps / name)
    return {}


def agent_start(a, data):
    d = run_dir(a["id"])
    if (d / "spec.json").is_file():
        return {}
    # 主機說過不要了的，目錄已經在，這裡就失敗：遲到的「起工人」不會留下沒有人管的工人。
    d.parent.mkdir(parents=True, exist_ok=True)
    d.mkdir()
    secrets = json.loads(data)
    put_secrets(a["id"], secrets)
    write_json(d / "spec.json", {**a, "mounts": [x["dst"] for x in secrets["mounts"]]})
    touch_beat(d)
    with open(d / "watch.log", "ab") as log:
        p = subprocess.Popen([sys.executable, str(Path(__file__).resolve()), "agent", "watch", a["id"]],
                             stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True, cwd="/")
    (d / "pid").write_text(str(p.pid))
    return {}


# 權杖從掛進去的檔案讀進環境變數，再照映像原本的方式起工人。docker 的設定裡只有檔案的路徑。
LOADER = 'for f in /run/fac-env/*; do export "${f##*/}=$(cat "$f")"; done; exec "$@"'


def watch(run_id):
    """看著一個工人：等它結束，或太久沒有主機的訊號就停掉它。工人結束後寫結果。"""
    d = run_dir(run_id)
    spec = read_json(d / "spec.json")
    conf = read_json(Path(spec["tree"]) / ".factory" / "factory.json") or {}
    box, sec = sandbox.pick(conf), secret_dir(run_id)
    expired = False
    try:
        mounts = [(str(sec / "env"), "/run/fac-env", True)]
        mounts += [(str(sec / f"mount-{i}"), dst, True) for i, dst in enumerate(spec["mounts"])]
        argv = box.run(spec["image"], ["-c", LOADER, "fac", *box.entrypoint(spec["image"]), *spec["command"]],
                       cwd=spec["tree"], paths=[(p, p, False) for p in spec["paths"]] + mounts, env=spec["env"],
                       labels={**spec["labels"], RUN_LABEL: run_id}, name=spec["name"], entrypoint="/bin/sh")
        with open(d / "out.log", "ab") as out:
            p = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT)
            while p.poll() is None:
                if (d / "stop").exists() or silent_for(d) > spec["leash"]:
                    expired = not (d / "stop").exists()
                    box.stop(spec["name"])
                    with contextlib.suppress(subprocess.TimeoutExpired):
                        p.wait(timeout=30)
                    break
                time.sleep(1)
            code = p.poll()
        # 停的指令沒停到也不能留著它跑。
        for _ in range(30):
            if not box.alive({RUN_LABEL: run_id}, spec["tree"]):
                break
            box.stop(spec["name"])
            time.sleep(2)
    finally:
        shutil.rmtree(sec, ignore_errors=True)
    write_json(d / "result.json", {"exit": LOST if code is None or expired else code % 256, "expired": expired,
                                   "files": inventory(Path(spec["tree"]))})


def inventory(tree: Path):
    """要收回去的檔案與雜湊。只有一般檔案；資料夾是符號連結的也不走進去。"""
    out = {}
    for part in COLLECT:
        top = tree / part
        if top.is_symlink() or not top.resolve().is_relative_to(tree.resolve()):
            continue
        for folder, _, names in os.walk(top):
            for n in names:
                f = Path(folder) / n
                rel = f.relative_to(tree).as_posix()
                if f.is_symlink() or not f.is_file() or "\n" in rel:
                    continue
                out[rel] = digest(f)
    return out


def agent_poll(a, data):
    d = run_dir(a["id"])
    if not (d / "spec.json").is_file():
        return {"state": "none", "out": 0, "more": False}
    spec, result = read_json(d / "spec.json"), read_json(d / "result.json")
    if not result:
        if a.get("beat"):
            touch_beat(d)
            if data:
                put_secrets(a["id"], json.loads(data))
        if not watcher_alive(d) and not (d / "result.json").is_file():
            # 看著它的那個行程不在了（這一台重開過）。沒有人看著的工人不留。
            stop(d)
            return {"state": "none", "out": 0, "more": False}
    parts = []
    for path, start in ((d / "out.log", a["out"]), (Path(spec["log"]) if spec["log"] else None, a["log"])):
        try:
            with open(path, "rb") as f:
                f.seek(start)
                parts.append(f.read(CHUNK))
        except (OSError, TypeError):
            parts.append(b"")
    head = {"state": "done" if result else "running", "out": len(parts[0]),
            "more": any(len(p) == CHUNK for p in parts)}
    if result and not any(parts):
        head.update(result)
    elif result:
        # 還有輸出沒給完。先給完，下一次再說結束了。
        head["more"] = True
    return head, b"".join(parts)


def stop(d: Path):
    """停掉一輪。回來的時候 container 一定不在了，不然丟 Refused。"""
    spec = read_json(d / "spec.json") or {}
    with contextlib.suppress(OSError):
        (d / "stop").touch()
    if spec:
        box = sandbox.pick(read_json(Path(spec["tree"]) / ".factory" / "factory.json") or {})
        for _ in range(20):
            busy = watcher_alive(d) and not (d / "result.json").is_file()
            if not busy and not box.alive({RUN_LABEL: d.name}, spec["tree"]):
                break
            box.stop(spec["name"])
            time.sleep(1)
        else:
            raise Refused("container 停不掉")
    shutil.rmtree(secret_dir(d.name), ignore_errors=True)


def agent_drop(a, _):
    d, root, tree = run_dir(a["id"]), Path(a["root"]), Path(a["tree"])
    if d.is_dir():
        log = (read_json(d / "spec.json") or {}).get("log")
        stop(d)
        if log and Path(log).is_relative_to(root / ".factory" / "runs"):
            Path(log).unlink(missing_ok=True)
        shutil.rmtree(d, ignore_errors=True)
    # 留一個空的目錄占住這個編號，之後才到的 start 起不來。
    d.mkdir(parents=True, exist_ok=True)
    if (root / ".git").exists():
        drop_tree(root, tree)
        subprocess.run(["git", "update-ref", "-d", f"refs/fac/{a['id']}"], cwd=root, capture_output=True)
    return {}


AGENT = {"status": agent_status, "repo": agent_repo, "tree": agent_tree, "deps": agent_deps,
         "start": agent_start, "poll": agent_poll, "drop": agent_drop}


def agent(op):
    head = sys.stdin.buffer.readline()
    data = sys.stdin.buffer.read()
    try:
        got = AGENT[op](json.loads(head), data)
    except (Refused, OSError, ValueError, KeyError) as e:
        sys.exit(f"{type(e).__name__}：{e}" if not isinstance(e, Refused) else str(e))
    info, body = got if isinstance(got, tuple) else (got, b"")
    sys.stdout.buffer.write(json.dumps(info, ensure_ascii=False).encode() + b"\n" + body)
    sys.stdout.buffer.flush()


def main(argv):
    if len(argv) >= 3 and argv[1] == "agent":
        if argv[2] == "watch":
            signal.signal(signal.SIGHUP, signal.SIG_IGN)
            return watch(argv[3])
        return agent(argv[2])
    if len(argv) < 2 or argv[1] not in ("status", "end", "image") or (argv[1] != "status" and len(argv) < 3):
        sys.exit(__doc__)
    at = 2 if argv[1] == "status" else 3
    root = Path(argv[at] if len(argv) > at else ".").resolve()
    if argv[1] == "end":
        return end(root, argv[2])
    if argv[1] == "image":
        return send_image(root, argv[2])
    refresh(root, json.loads((root / ".factory" / "factory.json").read_text(encoding="utf-8")), force=True)
    print((root / MACHINES_FILE).read_text(encoding="utf-8") if (root / MACHINES_FILE).is_file() else "沒有登記輔機")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
