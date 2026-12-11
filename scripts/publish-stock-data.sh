#!/usr/bin/env bash
set -euo pipefail

python3 scripts/update-data.py
git add -- data/
if ! git diff --cached --quiet -- data/; then
    git commit --quiet -m "自動更新收盤與股利（台北 $(TZ=Asia/Taipei date +%F)）" -- data/
fi
git push origin HEAD:main
