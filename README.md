# Hiragana Quiz

A multiplayer browser game for learning to read hiragana. Put your name on a podium, and hit the buzzer to create a room
with a five-character code. Friends enter that code on the front page to join. Everyone gets the same 15, 20, 50 or 100 questions, hiragana to romaji, romaji to hiragana, or both.
A correct answer is worth 100 points, plus up to 50 for speed when the timer is on.
You can also play alone. There are no accounts.

The questions are everyday Japanese phrases, or single letters. After each phrase the game shows its meaning in Indonesian and English.

## How multiplayer works

The host's browser runs the game. Messages between players go through two free public MQTT relays
([EMQX](https://www.emqx.com/en/mqtt/public-mqtt5-broker) and [HiveMQ](https://www.hivemq.com/mqtt/public-mqtt-broker/)),
so players can be on any network, and there is no server or key to set up. One working relay is enough.
The relays are public and come without guarantees, so names and answers aren't private.
The host has to keep the page open during the game.

- `site/game.js`: the rules and scoring, run by the host
- `site/net.js`: connecting players
- `site/app.js`: the front page and the quiz
- `site/learn.js` and `site/lessons.js`: learning alone, with short lessons, cards and a word list
- `site/progress.js`: XP, day streak, finished lessons and how well each item is known, kept in the browser
- `site/page.js`: what the screens share
- `site/text.js`: every text on the page, in Indonesian and English
- `site/audio`: the right answers read aloud. 73 of the vocabulary words are recordings of native Japanese speakers from
  [Kanji alive](https://kanjialive.com) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), trimmed and with their loudness
  evened out by `scripts/recordings.py`. The others are made with [VOICEVOX Nemo](https://voicevox.hiroshiba.jp/nemo/) (credit: VOICEVOX Nemo)

## Change the letters

Everything is in [`site/hiragana.json`](site/hiragana.json): the title, the choices for the number of questions, seconds per question (0 is no timer), and the pause between questions (0 lets the host go on by hand),
the phrases with their meanings, the letter sets, and which letters look alike. Look-alike letters are used as wrong options.
After adding letters or phrases, add the spelling with kanji to
`scripts/spoken.txt` and make their sounds with `scripts/make-audio.py`, which explains what it needs.
Check the file with `node scripts/check-letters.mjs`. A mistake there stops the site from being updated.

## Run it on your computer

```
npx serve site
```

Every push to `main` publishes the `site` folder to GitHub Pages.

Licences: Archivo font in `site/archivo-LICENSE.txt`, MQTT.js in `site/mqtt-LICENSE.txt`.
