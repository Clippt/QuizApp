#!/bin/sh
# Adds ?v=<version> to the files the page loads, so that after an update browsers
# don't mix the new page with old files they still have cached.
# Also writes version.txt, which open pages check to know when to reload.
# Usage: stamp-version.sh <site folder> <version>
set -eu
cd "$1"
sed -i -E "s/(href|src)=\"(style\.css|peerjs\.min\.js|app\.js)\"/\1=\"\2?v=$2\"/" index.html
sed -i -E "s/'\.\/(game|net)\.js'/'.\/\1.js?v=$2'/; s/'hiragana\.json'/'hiragana.json?v=$2'/; s/VERSION = 'dev'/VERSION = '$2'/" app.js
echo "$2" > version.txt
for name in style.css peerjs.min.js app.js; do grep -q "\"$name?v=$2\"" index.html; done
grep -q "VERSION = '$2'" app.js
for name in game.js net.js hiragana.json; do grep -q "$name?v=$2'" app.js; done
