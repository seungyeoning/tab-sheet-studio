#!/bin/bash
set -e
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
cd -- "$(dirname -- "$0")"
if [ ! -x .venv/bin/python ]; then
    python3 -m venv .venv
fi
if [ ! -f .venv/madi-deps ] || [ requirements.txt -nt .venv/madi-deps ] || ! .venv/bin/python -c 'import yt_dlp' >/dev/null 2>&1; then
    .venv/bin/python -m pip install -r requirements.txt
    touch .venv/madi-deps
fi
exec .venv/bin/python server.py --open
