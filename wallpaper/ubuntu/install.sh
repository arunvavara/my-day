#!/usr/bin/env bash
# My Day live wallpaper for Ubuntu (GNOME). Re-renders the wallpaper every 10 minutes.
set -e
DIR="$HOME/MyDayWallpaper"
SRC="$(cd "$(dirname "$0")/.." && pwd)"
if [ "$SRC" != "$DIR" ]; then mkdir -p "$DIR"; cp -r "$SRC"/. "$DIR"/; fi
chmod +x "$DIR/ubuntu/render.sh"
mkdir -p "$HOME/.config/systemd/user"
cat > "$HOME/.config/systemd/user/myday-wallpaper.service" <<UNIT
[Unit]
Description=My Day live wallpaper render
[Service]
Type=oneshot
ExecStart=$DIR/ubuntu/render.sh
UNIT
cat > "$HOME/.config/systemd/user/myday-wallpaper.timer" <<UNIT
[Unit]
Description=Refresh My Day wallpaper every 10 minutes
[Timer]
OnStartupSec=20
OnUnitActiveSec=10min
[Install]
WantedBy=timers.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now myday-wallpaper.timer
"$DIR/ubuntu/render.sh"
echo "Done. Wallpaper refreshes every 10 minutes."
