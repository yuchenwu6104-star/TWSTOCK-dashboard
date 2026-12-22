#!/bin/bash
# 取得發布鎖後執行指令，最多等 10 分鐘：with_lock.sh <指令...>
exec /usr/bin/lockf -k -t 600 "$(dirname "$0")/../.publish.lock" "$@"
