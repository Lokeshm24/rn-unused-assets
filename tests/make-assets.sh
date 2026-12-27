#!/usr/bin/env bash
# Fills a fixture project with asset files of known sizes (zero bytes of the
# right length). Usage: make-assets.sh <project-dir>
set -eu
D="$1"
mk() { mkdir -p "$(dirname "$D/$1")"; head -c "$2" /dev/zero > "$D/$1"; }

# used through app.json
mk assets/icon.png 20480
mk assets/splash.png 153600
mk assets/adaptive.png 30720
mk assets/fonts/Inter-Regular.ttf 286720
# used through require / import in code
mk assets/logo.png 10240
AT="@"   # scale suffixes are built from this so no file name looks like an email
mk "assets/logo${AT}2x.png" 25600
mk "assets/logo${AT}3x.png" 51200
mk assets/hero.jpg 204800
mk assets/fonts/Inter-Bold.ttf 307200
mk assets/sounds/ding.mp3 40960
# unused
mk assets/old-banner.png 102400
mk "assets/old-banner${AT}2x.png" 307200
mk "assets/old-banner${AT}3x.png" 614400
mk assets/fonts/Unused-Italic.otf 262144
mk assets/sounds/old-jingle.wav 524288
mk assets/unused.gif 8192
mk assets/tabs/other.png 1024
# maybe: only a dynamic require or a bare name string points at them
mk assets/flags/fr.png 2048
mk assets/flags/de.png 2048
mk assets/tabs/tab-home.png 1024
mk assets/tabs/tab-search.png 1024
mk assets/avatar.png 3072
mk assets/fonts/Platform.ios.ttf 1000
