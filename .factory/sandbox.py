#!/usr/bin/env python3
"""執行層用哪一種。**整檔共用，腳手架維護。雜湊守它。**

派工、合併前檢查、run-worker.sh 都不直接叫 docker，都經過這一份。
要換一種執行層就在這裡加一個類別、登記進 KINDS，別的檔案不用改。
用哪一種讀 .factory/factory.json 的 worker.container.sandbox。沒寫就是 docker。
現在只有 docker 一種。填了別的，派工印出原因、不派，不會偷偷退回 docker。

每一種都要有這十二個動作：

    down()    起不了工人的原因，一句話。起得了回 None。每一次重排都叫，要快
    alive()   帶這些標籤、而且看得到這個目錄的工人還在不在跑
    run()     起一個、等它結束的指令（argv）。結束碼就是裡面那個指令的結束碼
    build()   建映像的指令（argv）
    labels()  映像上的標籤。沒有這個映像回 None。派工每一次重排都叫，要快
    keep()    把現在的映像另外留一個名字，新的壞了換得回去
    watch()   給人看的：怎麼看它的進度
    ps()      帶這個標籤的工人：[{name, task, skill, state}]
    stop()    停掉一個，等它收尾幾秒，不行就砍掉
    entrypoint()  映像自己的起始指令。沒有回空清單
    save()    把映像寫到標準輸出的指令（argv）
    load()    從標準輸入讀回映像的指令（argv）

後五個給輔機用（.factory/remote.py，腳手架 #354）。工人跑在哪一台跟用哪一種執行層是兩件事。

run() 的約定，換哪一種都要守。遠端的執行層沒有這台機器的磁碟，最難的是第 1、2 條：

    1. paths 是 (這台機器的路徑, 裡面的路徑, 唯讀)。指令結束時，裡面寫的東西要在這台機器的原路徑看得到：
       commit、證據、動作紀錄都靠它
    2. 唯讀的那些在跑的途中會變（GitHub 權杖每五分鐘換一次），裡面要讀得到新的
    3. 只看得到 paths 列的。家目錄、~/.ssh、~/.config 一個都不給
    4. env 裡只有名字的，值從這個行程的環境變數拿，不寫進指令列：指令列誰都看得到
    5. 用這台機器的使用者身分跑，寫出來的檔案廠主才改得動
    6. 這個指令被砍掉，結束碼是 129、137、143 或負的。派工靠它分「被砍掉」與「失敗」

用法（run-worker.sh 用）：
    sandbox.py run --image <映像> --cwd <目錄> [--name <名字>] [--label k=v]... [--env NAME[=值]]...
                   [--path <路徑>]... [--read-only <路徑> <裡面的路徑>]... -- <指令>...
"""

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

DEFAULT = "docker"


class Docker:
    def down(self):
        try:
            done = subprocess.run(["docker", "version", "--format", "{{.Server.Version}}"],
                                  capture_output=True, text=True, timeout=20)
        except OSError as e:
            return f"起不了 docker：{e}"
        except subprocess.TimeoutExpired:
            return "Docker 20 秒沒回應"
        if done.returncode == 0:
            return None
        return f"Docker 連不到：{(done.stderr or '').strip()[-160:]}"

    def alive(self, labels, path):
        argv = ["docker", "ps", "-q"]
        for k, v in labels.items():
            argv += ["--filter", f"label={k}={v}"]
        done = subprocess.run([*argv, "--filter", f"volume={path}"], capture_output=True, text=True)
        return done.returncode == 0 and bool(done.stdout.strip())

    def run(self, image, command, *, cwd, paths, env=(), labels=None, name=None, entrypoint=None):
        argv = ["docker", "run", "--rm"]
        if name:
            argv += ["--init", "--name", name]
        for k, v in (labels or {}).items():
            argv += ["--label", f"{k}={v}"]
        # HOME 指到 /tmp：--user 給的 uid 在映像裡沒有家目錄，指令要一個寫得進去的地方。
        argv += ["--user", f"{os.getuid()}:{os.getgid()}", "-e", "HOME=/tmp"]
        for e in env:
            argv += ["-e", e]
        for src, dst, read_only in paths:
            argv += ["-v", f"{src}:{dst}" + (":ro" if read_only else "")]
        argv += ["-w", str(cwd)]
        if entrypoint:
            argv += ["--entrypoint", entrypoint]
        return [*argv, image, *command]

    def build(self, image, context, args, labels=None):
        argv = ["docker", "build"]
        for a in args:
            argv += ["--build-arg", a]
        for k, v in (labels or {}).items():
            argv += ["--label", f"{k}={v}"]
        return [*argv, "-t", image, str(context)]

    def labels(self, image):
        done = subprocess.run(["docker", "image", "inspect", "--format", "{{json .Config.Labels}}", image],
                              capture_output=True, text=True, timeout=20)
        return (json.loads(done.stdout) or {}) if done.returncode == 0 else None

    def keep(self, image, name):
        return subprocess.run(["docker", "tag", image, name], capture_output=True, text=True).returncode == 0

    def watch(self, name):
        return f"docker logs -f {name}"

    def ps(self, label):
        done = subprocess.run(["docker", "ps", "--filter", f"label={label}", "--format",
                               '{{.Names}}\t{{.Label "fac.task"}}\t{{.Label "fac.skill"}}\t{{.State}}'],
                              capture_output=True, text=True, timeout=20)
        rows = [line.split("\t") for line in done.stdout.splitlines()] if done.returncode == 0 else []
        return [{"name": r[0], "task": r[1], "skill": r[2], "state": r[3]} for r in rows if len(r) == 4]

    def stop(self, name):
        subprocess.run(["docker", "stop", "-t", "10", name], capture_output=True)
        subprocess.run(["docker", "rm", "-f", name], capture_output=True)

    def entrypoint(self, image):
        done = subprocess.run(["docker", "image", "inspect", "--format", "{{json .Config.Entrypoint}}", image],
                              capture_output=True, text=True, timeout=20)
        return (json.loads(done.stdout) or []) if done.returncode == 0 else []

    def save(self, image):
        return ["docker", "save", image]

    def load(self):
        return ["docker", "load"]


KINDS = {"docker": Docker}


def pick(conf):
    """這座工廠宣告的那一種。不認得就丟 ValueError，不猜。"""
    kind = ((conf.get("worker") or {}).get("container") or {}).get("sandbox") or DEFAULT
    if kind not in KINDS:
        raise ValueError(f"factory.json 的 worker.container.sandbox 是 {kind}，"
                         f"執行層現在只有：{'、'.join(KINDS)}")
    return KINDS[kind]()


def main(argv):
    if len(argv) < 2 or argv[1] != "run" or "--" not in argv:
        sys.exit(__doc__)
    cut = argv.index("--")
    p = argparse.ArgumentParser(prog="sandbox.py run", allow_abbrev=False)
    p.add_argument("--image", required=True)
    p.add_argument("--cwd", required=True)
    p.add_argument("--name")
    p.add_argument("--label", action="append", default=[])
    p.add_argument("--env", action="append", default=[])
    p.add_argument("--path", action="append", default=[])
    p.add_argument("--read-only", nargs=2, action="append", default=[])
    a = p.parse_args(argv[2:cut])
    conf = json.loads((Path(__file__).resolve().parent / "factory.json").read_text(encoding="utf-8"))
    try:
        box = pick(conf)
    except ValueError as e:
        sys.exit(str(e))
    if os.environ.get("FAC_MACHINE"):
        # 派工把這一筆派到輔機（腳手架 #354）。照樣等它結束、回它的結束碼。
        sys.dont_write_bytecode = True
        import remote
        sys.exit(remote.run(a, argv[cut + 1:]))
    if a.name:
        print(f"container：{a.name}（{a.image}）。看進度：{box.watch(a.name)}", file=sys.stderr, flush=True)
    cmd = box.run(a.image, argv[cut + 1:], cwd=a.cwd, name=a.name, env=a.env,
                  labels=dict(x.split("=", 1) for x in a.label),
                  paths=[(x, x, False) for x in a.path] + [(s, d, True) for s, d in a.read_only])
    # 換成那個行程，訊號與結束碼才原封不動傳到 run-worker.sh。
    os.execvp(cmd[0], cmd)


if __name__ == "__main__":
    main(sys.argv)
