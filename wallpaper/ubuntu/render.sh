#!/usr/bin/env bash
# Renders index.html to a PNG at your screen size and sets it as the GNOME wallpaper.
DIR="$HOME/MyDayWallpaper"
export DISPLAY="${DISPLAY:-:0}"
BROWSER=$(command -v google-chrome || command -v chromium || command -v chromium-browser || command -v microsoft-edge)
[ -z "$BROWSER" ] && { echo "Install Google Chrome or Chromium first"; exit 1; }
RES=$(xrandr 2>/dev/null | awk '/\*/{print $1; exit}'); RES=${RES:-2560x1440}
W=${RES%x*}; H=${RES#*x}
# alternate file names so GNOME notices the change
OUT="$DIR/wall-$(( $(date +%s) / 600 % 2 )).png"
"$BROWSER" --headless=new --disable-gpu --hide-scrollbars --virtual-time-budget=3000 \
  --window-size="$W,$H" --screenshot="$OUT" "file://$DIR/index.html" >/dev/null 2>&1
gsettings set org.gnome.desktop.background picture-uri "file://$OUT"
gsettings set org.gnome.desktop.background picture-uri-dark "file://$OUT"
gsettings set org.gnome.desktop.background picture-options "zoom"
