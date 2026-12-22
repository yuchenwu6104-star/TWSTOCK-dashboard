#!/bin/bash
# 每 30 分鐘由 launchd 執行：HackMD 有新公開文章就下載、產生網頁並發布，沒有就什麼都不做。
# 失敗只寫 log，不重試，等下一次排程。
set -euo pipefail
cd "$(dirname "$0")/.."

say() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*"; }

# 20:30 是每日漲停流程的時段，讓開
NOW="$(date '+%H%M')"
if [ "$NOW" -ge 2025 ] 2>/dev/null && [ "$NOW" -lt 2100 ]; then
    say "每日流程時段，略過"
    exit 0
fi

if [ "${1:-}" != "--locked" ]; then
    exec scripts/with_lock.sh scripts/articles_pipeline.sh --locked
fi

# 有人正在這個資料夾改東西時不插手，免得把改到一半的內容一起發布
if [ -n "$(git status --porcelain -- . ':!reader/articles' ':!docs/a' ':!docs/index.html')" ] || ! git diff --cached --quiet; then
    say "資料夾裡有未提交的修改，略過"
    exit 0
fi

if ! RESULT="$(node reader/articles.js sync 2>&1)"; then
    say "$RESULT"
    exit 1
fi
say "$RESULT"
scripts/publish.sh "articles $(date '+%Y-%m-%d %H:%M')" reader/articles docs/a docs/index.html
