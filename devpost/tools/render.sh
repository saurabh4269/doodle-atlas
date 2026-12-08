#!/bin/zsh
# usage: render.sh page.html out.png width height   (CSS px; output is 2x)
CH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
P=$(mktemp -d)
"$CH" --headless=new --user-data-dir=$P --disable-gpu --hide-scrollbars --force-device-scale-factor=${SCALE:-2} \
  --virtual-time-budget=6000 --window-size=$3,$4 --screenshot="$2" "file://$1" >/dev/null 2>&1
rm -rf $P
