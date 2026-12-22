#!/bin/bash
# 提交指定路徑並推上 GitHub，Cloudflare Pages 會自動部署。
# 用法：publish.sh <commit 訊息> <git add 的參數...>
# 預設只在 main 發布；預覽期用 PUBLISH_BRANCH 指定別的分支。
# 由 with_lock.sh 包住呼叫，避免兩個排程同時動 git。
set -euo pipefail
cd "$(dirname "$0")/.."

MESSAGE="$1"; shift
BRANCH="$(git branch --show-current)"
TARGET="${PUBLISH_BRANCH:-main}"
if [ "$BRANCH" != "$TARGET" ]; then
    echo "目前在 $BRANCH 分支，不是 $TARGET，不發布" >&2
    exit 1
fi

git add "$@"
git diff --cached --quiet || git commit -q -m "$MESSAGE"
# 上次推送失敗的 commit 也會在這裡補推
if [ -n "$(git log "origin/$TARGET..HEAD" --oneline)" ]; then
    git push -q origin "$TARGET"
    echo "✓ 已發布：$MESSAGE"
fi
