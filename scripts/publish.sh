#!/bin/bash
# 提交指定路徑並推上 GitHub，Cloudflare Pages 會自動部署。
# 用法：publish.sh <commit 訊息> <git add 的參數...>
# 由 with_lock.sh 包住呼叫，避免兩個排程同時動 git。
set -euo pipefail
cd "$(dirname "$0")/.."

MESSAGE="$1"; shift
BRANCH="$(git branch --show-current)"
if [ "$BRANCH" != "main" ]; then
    echo "目前在 $BRANCH 分支，不發布" >&2
    exit 1
fi

git add "$@"
git diff --cached --quiet || git commit -q -m "$MESSAGE"
# 上次推送失敗的 commit 也會在這裡補推
if [ -n "$(git log origin/main..HEAD --oneline)" ]; then
    git push -q origin main
    echo "✓ 已發布：$MESSAGE"
fi
