#!/bin/sh
# Adds ?v=<version> to the files the page loads, so that after an update browsers
# don't mix the new page with old files they still have cached.
# Also writes version.txt, which open pages check to know when to reload.
# Usage: stamp-version.sh <site folder> <version>
set -eu
cd "$1"
sed -i -E "s/(href|src)=\"(style\.css|mqtt\.min\.js|app\.js)\"/\1=\"\2?v=$2\"/" index.html
for file in app.js page.js lessons.js learn.js progress.js admin.js directory.js settings.js kana.js news.js record.js pronounce.js pinyin.js mandarin.js game.js talk.js people.js; do
  sed -i -E "s/'\.\/([a-z]+)\.js'/'.\/\1.js?v=$2'/" "$file"
done
sed -i -E "s/'(japanese|chinese|trivia|talks)\.json'/'\1.json?v=$2'/; s/VERSION = 'dev'/VERSION = '$2'/" app.js
echo "$2" > version.txt
for name in style.css mqtt.min.js app.js; do grep -q "\"$name?v=$2\"" index.html; done
grep -q "VERSION = '$2'" app.js
for name in game.js net.js text.js page.js learn.js admin.js settings.js kana.js japanese.json chinese.json trivia.json talk.js talks.json; do grep -q "$name?v=$2'" app.js; done
! grep -nE "from '\./[a-z]+\.js'" app.js game.js net.js text.js page.js learn.js lessons.js progress.js accounts.js admin.js directory.js settings.js kana.js news.js record.js pronounce.js pinyin.js mandarin.js talk.js people.js
