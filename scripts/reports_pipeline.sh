#!/bin/bash
# 每 10 分鐘由 launchd 執行：vault 有新報告就重新產生並發布，沒有變動就什麼都不做。
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "${1:-}" != "--locked" ]; then
    exec scripts/with_lock.sh scripts/reports_pipeline.sh --locked
fi

echo "=== $(date '+%Y-%m-%d %H:%M:%S') ==="
node reader/build.js
scripts/publish.sh "reports $(date '+%Y-%m-%d %H:%M')" docs/r docs/assets docs/index.html docs/404.html
