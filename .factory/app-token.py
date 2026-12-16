#!/usr/bin/env python3
"""派工與工人的 GitHub 身分：用 GitHub App 換一把短效的安裝權杖（腳手架 #261）。

**整檔共用，腳手架維護。雜湊守它。**

為什麼：派工、工人與廠主原本用同一個帳號。GitHub 上分不出一個標籤、一則留言、一次合併
是廠主親手做的還是自動的 —— 控制台寫「誰決定的」時，會把自動過的說成廠主決定的。
那是一枚假的核准章。換成 App 之後，自動做的作者是 `<app>[bot]`，廠主親手做的才是廠主的帳號。

設定在 factory.json 的 `github_app`。`app_id` 是 null 就是沒有設：這支 exit 2，
派工與 run-worker.sh 照舊用現在的憑證，印警告，不擋。

私鑰只在主機上，不進 container、不進 repo：key_file 指到 repo 外面。進 container 的只有
換好的權杖，一小時過期，漏出去也撐不久（docs/security.md 3.5）。

只用 python3 標準庫與 openssl。JWT 要 RS256 簽名，標準庫沒有 RSA。

用法：
    app-token.py [工廠目錄]              印權杖。快取還有十分鐘以上就不換新的
    app-token.py [工廠目錄] --identity   印 bot 的 git 作者：名字<TAB>email

結束碼：0 成功；2 這座工廠沒有設 App；1 設了但換不到（私鑰讀不到、GitHub 拒絕）。
"""

import base64
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

API = "https://api.github.com"
# 快取的權杖還剩這麼多秒以上才沿用。工人拿到之後要撐到下一次換新。
MARGIN = 600
NOT_SET = 2


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def config(factory: Path):
    path = factory / ".factory" / "factory.json"
    try:
        app = json.loads(path.read_text(encoding="utf-8")).get("github_app") or {}
    except (OSError, ValueError):
        return None
    if not app.get("app_id") or not app.get("installation_id"):
        return None
    return app


def token_dir() -> Path:
    return Path(os.environ.get("FAC_TOKEN_DIR") or Path.home() / ".config" / "factory")


def jwt(app) -> str:
    key = Path(os.path.expanduser(app.get("key_file") or str(token_dir() / "github-app.pem")))
    if not key.is_file():
        raise SystemExit(f"app-token：找不到私鑰 {key}。從 App 的設定頁產一把，存在那裡（chmod 600）")
    now = int(time.time())
    head = b64url(json.dumps({"alg": "RS256", "typ": "JWT"}).encode())
    body = b64url(json.dumps({"iat": now - 60, "exp": now + 540, "iss": str(app["app_id"])}).encode())
    signing = f"{head}.{body}".encode()
    done = subprocess.run(["openssl", "dgst", "-sha256", "-sign", str(key)],
                          input=signing, capture_output=True)
    if done.returncode != 0:
        raise SystemExit(f"app-token：openssl 簽不了：{done.stderr.decode(errors='replace').strip()}")
    return f"{head}.{body}.{b64url(done.stdout)}"


def call(method: str, path: str, auth: str):
    req = urllib.request.Request(API + path, method=method, headers={
        "Authorization": auth, "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "factory-dispatch"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        raise SystemExit(f"app-token：GitHub 回 {e.code}（{method} {path}）：{e.read().decode(errors='replace')[:300]}")
    except urllib.error.URLError as e:
        raise SystemExit(f"app-token：連不到 GitHub：{e.reason}")


def cache_path(app) -> Path:
    return token_dir() / f"app-{app['app_id']}-{app['installation_id']}.json"


def load_cache(app):
    try:
        return json.loads(cache_path(app).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def save_cache(app, data):
    path = cache_path(app)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f)
    tmp.replace(path)


def token(app) -> str:
    cached = load_cache(app)
    if cached.get("token") and cached.get("expires", 0) - time.time() > MARGIN:
        return cached["token"]
    got = call("POST", f"/app/installations/{app['installation_id']}/access_tokens", f"Bearer {jwt(app)}")
    expires = datetime.strptime(got["expires_at"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc).timestamp()
    save_cache(app, {**cached, "token": got["token"], "expires": expires})
    return got["token"]


def identity(app):
    """bot 的 git 作者。GitHub 認得這個 email，commit 上顯示的就是 App 的名稱與頭像。"""
    cached = load_cache(app)
    if cached.get("name") and cached.get("email"):
        return cached["name"], cached["email"]
    slug = call("GET", "/app", f"Bearer {jwt(app)}")["slug"]
    name = f"{slug}[bot]"
    uid = call("GET", f"/users/{urllib.request.quote(name)}", f"token {token(app)}")["id"]
    email = f"{uid}+{name}@users.noreply.github.com"
    save_cache(app, {**load_cache(app), "name": name, "email": email})
    return name, email


def main(argv) -> int:
    args = [a for a in argv[1:] if not a.startswith("--")]
    factory = Path(args[0] if args else ".").resolve()
    app = config(factory)
    if app is None:
        return NOT_SET
    if "--identity" in argv:
        name, email = identity(app)
        print(f"{name}\t{email}")
    else:
        print(token(app))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
