#!/usr/bin/env bash
# container 裡的 gh。每次叫都重讀 FAC_GH_TOKEN_FILE，再交給真的 gh（腳手架 #261）。
# GitHub App 的權杖一小時過期，主機那一側的 run-worker.sh 每五分鐘換一次那個檔案。
# 環境變數在 container 起來時就定了，不重讀的話跑超過一小時的工人碰 GitHub 會被拒。
# 沒有那個檔案就照環境變數的 GH_TOKEN，跟以前一樣。
if [[ -n ${FAC_GH_TOKEN_FILE:-} && -s $FAC_GH_TOKEN_FILE ]]; then
  GH_TOKEN=$(<"$FAC_GH_TOKEN_FILE")
  export GH_TOKEN
fi
exec /usr/bin/gh "$@"
