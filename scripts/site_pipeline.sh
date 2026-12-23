#!/bin/bash
# 由 launchd 執行：每天 07:10、09:10、18:10、22:30，以及台股、美股報告資料夾有變動時。
# 同一次更新 vault 的新報告與 HackMD 的新文章，有變動才發布，最後寫檢查點。
# 報告或文章其中一邊失敗，另一邊照常更新；失敗只寫 log，等下一次排程。
set -euo pipefail
cd "$(dirname "$0")/.."

say() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*"; }

if [ "${1:-}" != "--locked" ]; then
    # 20:30 的每日發布執行中會留下未提交的檔案，這段時間被觸發就等它跑完
    NOW=$((10#$(date +%H) * 60 + 10#$(date +%M)))
    if [ "$NOW" -ge $((20 * 60 + 25)) ] && [ "$NOW" -lt $((20 * 60 + 50)) ]; then
        say "避開 20:30 每日發布，20:50 再開始"
        sleep $(((20 * 60 + 50 - NOW) * 60))
    fi
    exec scripts/with_lock.sh scripts/site_pipeline.sh --locked
fi

FAILED=0
PAGES=(docs/r docs/a docs/assets docs/index.html docs/404.html reader/articles)
STATUS=checkpoint/status.json
DIRTY="$(git status --porcelain -- . "${PAGES[@]/#/:!}" ":!$STATUS")"

# 有人正在這個資料夾改東西時不插手，免得把改到一半的內容一起發布
if [ -n "$DIRTY" ] || ! git diff --cached --quiet; then
    say "資料夾裡有未提交的修改，略過更新，只寫檢查點"
else
    # 報告剛好還在寫入時（結束碼 75）等一下再產生，不要直接跳過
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

    scripts/publish.sh "reports and articles $(date '+%Y-%m-%d %H:%M')" "${PAGES[@]}" || FAILED=1
fi

# 檢查點要在發布之後：它會等正式站部署完再比對日期
RESULT="$(node reader/checkpoint.js 2>&1)" || FAILED=1
say "$RESULT"
if ! git diff --cached --quiet; then
    say "有別人暫存中的修改，檢查點這次不推送"
elif [ -n "$DIRTY" ] && [ -n "$(git log "origin/${PUBLISH_BRANCH:-main}..HEAD" --oneline)" ]; then
    say "有別人還沒推送的提交，檢查點這次不推送"
elif [ -f "$STATUS" ]; then
    scripts/publish.sh "checkpoint $(date '+%Y-%m-%d %H:%M')" "$STATUS" || FAILED=1
fi
exit "$FAILED"
