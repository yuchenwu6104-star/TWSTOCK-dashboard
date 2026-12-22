#!/bin/bash
# 每天 07:10、18:10 由 launchd 執行：同一次更新 vault 的新報告與 HackMD 的新文章，有變動才發布。
# 報告或文章其中一邊失敗，另一邊照常更新；失敗只寫 log，等下一次排程。
set -euo pipefail
cd "$(dirname "$0")/.."

say() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*"; }

if [ "${1:-}" != "--locked" ]; then
    exec scripts/with_lock.sh scripts/site_pipeline.sh --locked
fi

# 有人正在這個資料夾改東西時不插手，免得把改到一半的內容一起發布
PAGES=(docs/r docs/a docs/assets docs/index.html docs/404.html reader/articles)
if [ -n "$(git status --porcelain -- . "${PAGES[@]/#/:!}")" ] || ! git diff --cached --quiet; then
    say "資料夾裡有未提交的修改，略過"
    exit 0
fi

FAILED=0

# 報告剛好還在寫入時（結束碼 75）等一下再產生，一天只有兩次，不要直接跳過
for TRY in 1 2 3 4; do
    CODE=0
    RESULT="$(node reader/build.js 2>&1)" || CODE=$?
    say "$RESULT"
    [ "$CODE" -eq 75 ] && [ "$TRY" -lt 4 ] || break
    sleep 90
done
[ "$CODE" -eq 0 ] || FAILED=1

RESULT="$(node reader/articles.js sync 2>&1)" || FAILED=1
say "$RESULT"

scripts/publish.sh "reports and articles $(date '+%Y-%m-%d %H:%M')" "${PAGES[@]}"
exit "$FAILED"
